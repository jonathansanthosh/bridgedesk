import { Router } from 'express';
import { z } from 'zod';
import { actionSchema } from '../domain/actionSchema';
import { DEFAULT_PRIORITY, PRIORITY_LABELS, toStoredPriority } from '../domain/priority';
import { evaluateSla } from '../domain/sla';
import { toCustomerDetail, toCustomerListItem, toSlaDto, toStaffDetail, toStaffListItem } from '../domain/serialize';
import {
  appendHistory,
  countFailedSuites,
  assertActiveRole,
  fetchAllTickets,
  fetchCustomerBundle,
  fetchStaffBundle,
  getSlaSettings,
  getTicketRow,
  insertTicket,
  loadUserMap,
  postMessage,
} from '../domain/store';
import { executeAction } from '../domain/transitions';
import { asyncRoute, HttpError, parseBody } from '../http';
import { requireUser } from '../middleware/auth';
import type { Priority, TicketRow } from '../types';

const prioritySchema = z.enum(PRIORITY_LABELS, {
  errorMap: () => ({ message: 'Choose critical, urgent, medium, or low.' }),
});

const createSchema = z.object({
  title: z.string().trim().min(3, 'Give the request a title.').max(200),
  description: z.string().trim().min(10, 'Describe what happened in at least 10 characters.').max(8000),
  productArea: z.string().trim().min(2, 'Add a product area.').max(80),
  productType: z.string().trim().min(2, 'Enter the product name.').max(120),
  priority: prioritySchema.optional(),
  customerId: z.string().uuid('Choose a customer.').optional(),
});

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Write a message before sending.').max(8000),
  isInternalNote: z.boolean().optional(),
});

function matches(ticket: TicketRow, query: string): boolean {
  return [ticket.id, ticket.title, ticket.product_area, ticket.product_type, ticket.description].some((value) =>
    value?.toLowerCase().includes(query),
  );
}

async function staffTicketResponse(id: string, user: NonNullable<Express.Request['user']>) {
  const bundle = await fetchStaffBundle(id);
  if (!bundle) throw new HttpError(404, 'Ticket not found.');
  const [users, sla] = await Promise.all([loadUserMap(), getSlaSettings()]);
  return toStaffDetail(bundle.ticket, bundle.messages, bundle.qa, bundle.history, users, sla, user, bundle.children, bundle.parent, bundle.fixDocs, bundle.qaResults);
}

export const ticketsRouter = Router();

ticketsRouter.use(requireUser);

ticketsRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const user = req.user!;
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
    let rows = await fetchAllTickets();

    if (user.role === 'customer') {
      rows = rows.filter((ticket) => ticket.customer_id === user.id);
      if (query) rows = rows.filter((ticket) => matches(ticket, query));
      rows.sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at));
      res.json({ tickets: rows.map((ticket) => toCustomerListItem(ticket)) });
      return;
    }

    const priority = typeof req.query.priority === 'string' ? req.query.priority : '';
    const team = typeof req.query.team === 'string' ? req.query.team : '';
    const slaFilter = typeof req.query.sla === 'string' ? req.query.sla : '';
    if ((PRIORITY_LABELS as readonly string[]).includes(priority)) {
      const stored = toStoredPriority(priority as (typeof PRIORITY_LABELS)[number]);
      rows = rows.filter((ticket) => ticket.priority === stored);
    }
    if (team === 'support_qa' || team === 'developer') rows = rows.filter((ticket) => ticket.responsible_team === team);
    if (req.query.mine === '1') rows = rows.filter((ticket) => ticket.assignee_id === user.id);
    if (query) rows = rows.filter((ticket) => matches(ticket, query));

    const [sla, users, failedSuites] = await Promise.all([getSlaSettings(), loadUserMap(), countFailedSuites()]);
    if (slaFilter === 'on_time' || slaFilter === 'at_risk' || slaFilter === 'late') {
      rows = rows.filter((ticket) => evaluateSla({ ...ticket, failed_suite_count: failedSuites.get(ticket.id) ?? 0 }, sla).status === slaFilter);
    }
    if (sort === 'inbox') {
      rows.sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at));
    } else {
      const rank: Record<Priority, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
      rows.sort((a, b) => rank[a.priority] - rank[b.priority] || +new Date(a.stage_entered_at) - +new Date(b.stage_entered_at));
    }

    res.json({
      tickets: rows.map((ticket) => toStaffListItem(ticket, users, sla, user, failedSuites.get(ticket.id) ?? 0)),
      sla: toSlaDto(sla, sla.updated_by ? users.get(sla.updated_by) ?? null : null),
    });
  }),
);

ticketsRouter.post(
  '/',
  asyncRoute(async (req, res) => {
    const user = req.user!;
    const body = parseBody(createSchema, req.body);
    let customerId = user.id;
    if (user.role === 'support_qa') {
      if (!body.customerId) throw new HttpError(400, 'Choose the customer this ticket is for.');
      await assertActiveRole(body.customerId, 'customer');
      customerId = body.customerId;
    } else if (user.role !== 'customer') {
      throw new HttpError(403, 'Only a customer or support can open a ticket.');
    }

    const ticket = await insertTicket({
      title: body.title,
      description: body.description,
      product_area: body.productArea,
      product_type: body.productType,
      priority: user.role === 'customer' ? DEFAULT_PRIORITY : toStoredPriority(body.priority ?? 'medium'),
      customer_id: customerId,
      stage: 'New',
      responsible_team: 'support_qa',
    });
    await appendHistory({
      ticketId: ticket.id,
      fromStage: null,
      toStage: 'New',
      fromTeam: null,
      toTeam: 'support_qa',
      fromAssignee: null,
      toAssignee: null,
      changedBy: user.id,
      note: user.role === 'customer' ? 'Customer submitted ticket' : 'Logged by support on behalf of the customer',
    });

    if (user.role === 'customer') {
      res.status(201).json({ ticket: toCustomerListItem(ticket) });
      return;
    }
    const [users, sla] = await Promise.all([loadUserMap(), getSlaSettings()]);
    res.status(201).json({ ticket: toStaffListItem(ticket, users, sla, user) });
  }),
);

ticketsRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const user = req.user!;
    const id = req.params.id;
    if (!/^T-\d+$/.test(id)) throw new HttpError(400, 'Ticket id should look like T-101.');

    if (user.role === 'customer') {
      const bundle = await fetchCustomerBundle(id);
      if (!bundle || bundle.ticket.customer_id !== user.id) throw new HttpError(404, 'Ticket not found.');
      const users = await loadUserMap();
      res.json({ ticket: toCustomerDetail(bundle.ticket, bundle.messages, users, bundle.children, bundle.parent) });
      return;
    }

    res.json({ ticket: await staffTicketResponse(id, user) });
  }),
);

ticketsRouter.post(
  '/:id/messages',
  asyncRoute(async (req, res) => {
    const user = req.user!;
    const id = req.params.id;
    const body = parseBody(messageSchema, req.body);
    const ticket = await getTicketRow(id);
    if (!ticket || (user.role === 'customer' && ticket.customer_id !== user.id)) {
      throw new HttpError(404, 'Ticket not found.');
    }
    if (user.role === 'admin') {
      throw new HttpError(403, 'Replies to the customer stay with support.');
    }
    if (user.role === 'developer' && !body.isInternalNote) {
      throw new HttpError(403, 'Developers can leave an internal note for support. Customers cannot see a developer reply.');
    }
    if (user.role === 'customer' && body.isInternalNote) {
      throw new HttpError(403, 'Internal notes are only for staff.');
    }
    if (ticket.stage === 'Done') throw new HttpError(409, 'This ticket is closed and cannot be changed.');

    await postMessage(id, user.id, body.body, user.role !== 'customer' && Boolean(body.isInternalNote));

    if (user.role === 'customer') {
      const bundle = await fetchCustomerBundle(id);
      if (!bundle) throw new HttpError(404, 'Ticket not found.');
      const users = await loadUserMap();
      res.status(201).json({ ticket: toCustomerDetail(bundle.ticket, bundle.messages, users, bundle.children, bundle.parent) });
      return;
    }
    res.status(201).json({ ticket: await staffTicketResponse(id, user) });
  }),
);

ticketsRouter.post(
  '/:id/actions',
  asyncRoute(async (req, res) => {
    const user = req.user!;
    const id = req.params.id;
    if (!/^T-\d+$/.test(id)) throw new HttpError(400, 'Ticket id should look like T-101.');
    const input = parseBody(actionSchema, req.body);
    const result = await executeAction(user, id, input);
    res.json({ ticket: await staffTicketResponse(id, user), spawnedTicketId: result.spawnedTicketId });
  }),
);
