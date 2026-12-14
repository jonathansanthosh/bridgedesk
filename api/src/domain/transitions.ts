import { availableActions } from './actions';
import type { ActionInput } from './actionSchema';
import { composeFixDocument } from './fixDoc';
import { toStoredPriority } from './priority';
import { evaluateSla } from './sla';
import {
  appendHistory,
  assertActiveRole,
  deleteQaResult,
  deleteTicket,
  getFixDocument,
  getQaResult,
  getSlaSettings,
  getTicketRow,
  insertFixDocument,
  insertQaResult,
  insertTicket,
  listFixDocuments,
  listQaResults,
  nextFixVersion,
  replaceTestCases,
  updateFixDocument,
  updateQaResult,
  postMessage,
  updateTicket,
} from './store';
import { HttpError } from '../http';
import type { SessionUser, TicketRow } from '../types';

function suiteNote(result: 'PASS' | 'FAIL' | 'UNCERTAIN', summary: string): string {
  if (result === 'PASS') return `QA passed: ${summary}`;
  if (result === 'FAIL') return `QA failed: ${summary}`;
  return `QA uncertain: ${summary}`;
}

function nextStepsFor(result: 'PASS' | 'FAIL' | 'UNCERTAIN', nextSteps: string | undefined): string | null {
  if (result === 'PASS') return null;
  if (!nextSteps || nextSteps.trim().length < 10) {
    throw new HttpError(400, 'Write the next steps for the developer, at least 10 characters.');
  }
  return nextSteps.trim();
}

async function chosenFixDocument(ticketId: string, fixDocumentId: string, exceptResultId?: string) {
  const docs = await listFixDocuments(ticketId);
  const target = docs.find((doc) => doc.id === fixDocumentId);
  if (!target) throw new HttpError(400, 'Choose a fix document on this ticket.');
  const taken = (await listQaResults(ticketId)).some((result) => result.fix_document_id === fixDocumentId && result.id !== exceptResultId);
  if (taken) throw new HttpError(409, 'That fix document already has a QA result.');
  return target;
}

function assertUniqueCases(cases: Array<{ majorNumber: number; minorNumber: number }>): void {
  const seen = new Set<string>();
  for (const item of cases) {
    const key = `${item.majorNumber}.${item.minorNumber}`;
    if (seen.has(key)) throw new HttpError(400, `Test case ${key} is listed twice.`);
    seen.add(key);
  }
}

function caseRows(cases: Array<{
  majorNumber: number;
  minorNumber: number;
  title: string;
  testingSteps: string;
  acceptanceCriteria: string;
  actualResult: string;
  evaluation: 'PASS' | 'FAIL' | 'UNCERTAIN';
  note?: string;
}>): Array<Record<string, unknown>> {
  return cases.map((item) => ({
    major_number: item.majorNumber,
    minor_number: item.minorNumber,
    title: item.title,
    testing_steps: item.testingSteps,
    acceptance_criteria: item.acceptanceCriteria,
    actual_result: item.actualResult,
    evaluation: item.evaluation,
    note: item.note ? item.note : null,
  }));
}

async function record(
  ticket: TicketRow,
  userId: string,
  next: { stage: TicketRow['stage']; team: TicketRow['responsible_team']; assignee: string | null; note: string },
): Promise<void> {
  await appendHistory({
    ticketId: ticket.id,
    fromStage: ticket.stage,
    toStage: next.stage,
    fromTeam: ticket.responsible_team,
    toTeam: next.team,
    fromAssignee: ticket.assignee_id,
    toAssignee: next.assignee,
    changedBy: userId,
    note: next.note,
  });
}

async function closeAsDone(ticket: TicketRow, user: SessionUser, summary: string, message: string): Promise<void> {
  const now = new Date().toISOString();
  await updateTicket(ticket.id, {
    stage: 'Done',
    responsible_team: 'none',
    assignee_id: null,
    closed_at: now,
    resolution_summary: summary,
  });
  await record(ticket, user.id, { stage: 'Done', team: 'none', assignee: null, note: summary });
  await postMessage(ticket.id, user.id, message, false);
}

export async function executeAction(
  user: SessionUser,
  ticketId: string,
  input: ActionInput,
): Promise<{ spawnedTicketId: string | null }> {
  const ticket = await getTicketRow(ticketId);
  if (!ticket || (user.role === 'customer' && ticket.customer_id !== user.id)) {
    throw new HttpError(404, 'Ticket not found.');
  }

  const sla = await getSlaSettings();
  const evaluation = evaluateSla(ticket, sla);
  if (input.type !== 'update_fix_document' && input.type !== 'update_qa_result') {
    const allowed = availableActions(user, ticket, {
      acceptanceWindowElapsed: evaluation.acceptanceDue,
      hasFixDeveloper: Boolean(ticket.last_fix_developer_id),
    });
    if (!allowed.includes(input.type)) {
      throw new HttpError(403, 'That action is not available for your role on this ticket.');
    }
  }

  switch (input.type) {
    case 'set_priority': {
      const priority = toStoredPriority(input.priority);
      if (priority !== ticket.priority) await updateTicket(ticket.id, { priority });
      return { spawnedTicketId: null };
    }
    case 'claim': {
      await updateTicket(ticket.id, { assignee_id: user.id });
      await record(ticket, user.id, {
        stage: ticket.stage,
        team: ticket.responsible_team,
        assignee: user.id,
        note: 'Took ownership',
      });
      return { spawnedTicketId: null };
    }
    case 'reassign': {
      if (input.assigneeId === ticket.assignee_id) {
        throw new HttpError(400, 'That person already owns this ticket.');
      }
      const pool = ticket.responsible_team === 'developer' ? 'developer' : 'support_qa';
      await assertActiveRole(input.assigneeId, pool);
      await updateTicket(ticket.id, { assignee_id: input.assigneeId });
      await record(ticket, user.id, {
        stage: ticket.stage,
        team: ticket.responsible_team,
        assignee: input.assigneeId,
        note: 'Reassigned within the team',
      });
      return { spawnedTicketId: null };
    }
    case 'escalate_to_backlog': {
      await updateTicket(ticket.id, {
        stage: 'Backlog',
        responsible_team: 'developer',
        assignee_id: null,
        priority: input.priority ? toStoredPriority(input.priority) : ticket.priority,
        product_type: input.productType,
        what_went_wrong: input.whatWentWrong,
        steps_to_reproduce: input.stepsToReproduce,
      });
      await record(ticket, user.id, {
        stage: 'Backlog',
        team: 'developer',
        assignee: null,
        note: input.note?.trim() || 'Escalated to the developer team',
      });
      return { spawnedTicketId: null };
    }
    case 'update_fix_document': {
      if (user.role !== 'developer') {
        throw new HttpError(403, 'Only the developer who wrote this version can edit it.');
      }
      if (ticket.stage === 'Done') throw new HttpError(409, 'This ticket is closed and cannot be changed.');
      const existing = await getFixDocument(input.documentId);
      if (!existing || existing.ticket_id !== ticket.id) throw new HttpError(404, 'Fix document not found.');
      if (existing.author_id !== user.id) {
        throw new HttpError(403, 'Only the developer who wrote this version can edit it.');
      }
      const fields = {
        background: input.background,
        context: input.context,
        stepsToTest: input.stepsToTest,
        acceptanceCriteria: input.acceptanceCriteria,
      };
      await updateFixDocument(existing.id, {
        background: fields.background,
        context: fields.context,
        steps_to_test: fields.stepsToTest,
        acceptance_criteria: fields.acceptanceCriteria,
        updated_at: new Date().toISOString(),
      });
      const latest = await listFixDocuments(ticket.id);
      if (latest[0]?.id === existing.id) {
        await updateTicket(ticket.id, { fix_documentation: composeFixDocument(fields) });
      }
      return { spawnedTicketId: null };
    }
    case 'set_developer_brief': {
      if (ticket.responsible_team !== 'developer') {
        throw new HttpError(400, 'This brief is edited while the ticket is with the developer team.');
      }
      await updateTicket(ticket.id, {
        product_type: input.productType,
        what_went_wrong: input.whatWentWrong,
        steps_to_reproduce: input.stepsToReproduce,
      });
      return { spawnedTicketId: null };
    }
    case 'resolve_directly':
    case 'mark_resolved': {
      await closeAsDone(ticket, user, input.resolutionSummary, `Resolved by support: ${input.resolutionSummary}`);
      return { spawnedTicketId: null };
    }
    case 'pick_up': {
      const now = new Date().toISOString();
      await updateTicket(ticket.id, {
        stage: 'In Progress',
        responsible_team: 'developer',
        assignee_id: user.id,
        picked_up_at: now,
      });
      await record(ticket, user.id, {
        stage: 'In Progress',
        team: 'developer',
        assignee: user.id,
        note: 'Picked up from the developer backlog',
      });
      return { spawnedTicketId: null };
    }
    case 'mark_blocked': {
      await updateTicket(ticket.id, {
        stage: 'Blocked',
        blocked_reason: input.blockedReason,
        blocked_at: new Date().toISOString(),
      });
      await record(ticket, user.id, {
        stage: 'Blocked',
        team: 'developer',
        assignee: ticket.assignee_id,
        note: input.blockedReason,
      });
      return { spawnedTicketId: null };
    }
    case 'resume': {
      await updateTicket(ticket.id, { stage: 'In Progress' });
      await record(ticket, user.id, {
        stage: 'In Progress',
        team: 'developer',
        assignee: ticket.assignee_id,
        note: 'Blocker cleared',
      });
      return { spawnedTicketId: null };
    }
    case 'submit_to_testing': {
      const fields = {
        background: input.background,
        context: input.context,
        stepsToTest: input.stepsToTest,
        acceptanceCriteria: input.acceptanceCriteria,
      };
      const version = await nextFixVersion(ticket.id);
      await insertFixDocument({
        ticket_id: ticket.id,
        version,
        author_id: ticket.assignee_id,
        background: fields.background,
        context: fields.context,
        steps_to_test: fields.stepsToTest,
        acceptance_criteria: fields.acceptanceCriteria,
      });
      await updateTicket(ticket.id, {
        stage: 'Testing',
        responsible_team: 'support_qa',
        assignee_id: null,
        fix_documentation: composeFixDocument(fields),
        last_fix_developer_id: ticket.assignee_id,
      });
      await record(ticket, user.id, {
        stage: 'Testing',
        team: 'support_qa',
        assignee: null,
        note: 'Submitted fix documentation to QA',
      });
      return { spawnedTicketId: null };
    }
    case 'qa_review': {
      if (!ticket.last_fix_developer_id || !ticket.fix_documentation) {
        throw new HttpError(400, 'This ticket has no recorded fix to verify.');
      }
      await assertActiveRole(ticket.last_fix_developer_id, 'developer');
      assertUniqueCases(input.cases);
      const failing = input.verdict === 'FAIL';
      const nextSteps = nextStepsFor(input.overallResult, input.nextSteps);
      const target = await chosenFixDocument(ticket.id, input.fixDocumentId);
      const saved = await insertQaResult({
        fix_document_id: target.id,
        ticket_id: ticket.id,
        tester_id: user.id,
        overall_result: input.overallResult,
        overall_summary: input.overallSummary,
        next_steps: nextSteps,
      });
      const now = new Date().toISOString();
      try {
        await replaceTestCases(saved.id, caseRows(input.cases));
        await updateTicket(
          ticket.id,
          failing
            ? {
                stage: 'In Progress',
                responsible_team: 'developer',
                assignee_id: ticket.last_fix_developer_id,
                picked_up_at: now,
              }
            : {
                stage: 'Ready to Deploy',
                responsible_team: 'developer',
                assignee_id: ticket.last_fix_developer_id,
              },
        );
      } catch (error) {
        await deleteQaResult(saved.id);
        throw error;
      }
      await record(ticket, user.id, {
        stage: failing ? 'In Progress' : 'Ready to Deploy',
        team: 'developer',
        assignee: ticket.last_fix_developer_id,
        note: suiteNote(input.overallResult, input.overallSummary),
      });
      return { spawnedTicketId: null };
    }
    case 'update_qa_result': {
      if (user.role !== 'support_qa') throw new HttpError(403, 'Only the tester who wrote this result can edit it.');
      if (ticket.stage === 'Done') throw new HttpError(409, 'This ticket is closed and cannot be changed.');
      const existing = await getQaResult(input.resultId);
      if (!existing || existing.ticket_id !== ticket.id) throw new HttpError(404, 'QA result not found.');
      if (existing.tester_id !== user.id) throw new HttpError(403, 'Only the tester who wrote this result can edit it.');
      assertUniqueCases(input.cases);
      const nextSteps = nextStepsFor(input.overallResult, input.nextSteps);
      const target = await chosenFixDocument(ticket.id, input.fixDocumentId, existing.id);
      await updateQaResult(existing.id, {
        fix_document_id: target.id,
        overall_result: input.overallResult,
        overall_summary: input.overallSummary,
        next_steps: nextSteps,
        updated_at: new Date().toISOString(),
      });
      await replaceTestCases(existing.id, caseRows(input.cases));
      return { spawnedTicketId: null };
    }
    case 'mark_deployed': {
      await updateTicket(ticket.id, {
        stage: 'Deployed',
        responsible_team: 'support_qa',
        assignee_id: null,
        deployment_notes: input.deploymentNotes,
        deployed_at: new Date().toISOString(),
      });
      await record(ticket, user.id, {
        stage: 'Deployed',
        team: 'support_qa',
        assignee: null,
        note: input.deploymentNotes,
      });
      return { spawnedTicketId: null };
    }
    case 'confirm_acceptance': {
      await closeAsDone(ticket, user, input.resolutionSummary, `Resolution confirmed: ${input.resolutionSummary}`);
      return { spawnedTicketId: null };
    }
    case 'confirm_silence': {
      await closeAsDone(
        ticket,
        user,
        input.resolutionSummary,
        `Closed after the customer acceptance window elapsed. ${input.resolutionSummary}`,
      );
      return { spawnedTicketId: null };
    }
    case 'reject_fix': {
      if (!ticket.last_fix_developer_id) throw new HttpError(400, 'This ticket has no recorded fix developer.');
      await assertActiveRole(ticket.last_fix_developer_id, 'developer');
      await updateTicket(ticket.id, {
        stage: 'In Progress',
        responsible_team: 'developer',
        assignee_id: ticket.last_fix_developer_id,
        picked_up_at: new Date().toISOString(),
      });
      await record(ticket, user.id, {
        stage: 'In Progress',
        team: 'developer',
        assignee: ticket.last_fix_developer_id,
        note: input.rejectionReason,
      });
      await postMessage(ticket.id, user.id, `Customer rejected the fix. ${input.rejectionReason}`, true);
      return { spawnedTicketId: null };
    }
    case 'spawn_followup': {
      if (!ticket.last_fix_developer_id) {
        throw new HttpError(400, 'This ticket has no recorded fix developer to assign.');
      }
      await assertActiveRole(ticket.last_fix_developer_id, 'developer');
      const now = new Date().toISOString();
      const child = await insertTicket({
        title: input.title,
        description: input.description,
        product_area: ticket.product_area,
        product_type: ticket.product_type,
        priority: input.priority ? toStoredPriority(input.priority) : ticket.priority,
        customer_id: ticket.customer_id,
        parent_ticket_id: ticket.id,
        stage: 'In Progress',
        responsible_team: 'developer',
        assignee_id: ticket.last_fix_developer_id,
        last_fix_developer_id: ticket.last_fix_developer_id,
        picked_up_at: now,
        what_went_wrong: input.description,
        steps_to_reproduce: ticket.steps_to_reproduce,
      });
      try {
        await updateTicket(ticket.id, {
          stage: 'Done',
          responsible_team: 'none',
          assignee_id: null,
          closed_at: now,
          resolution_summary: `Primary issue accepted. Linked follow-up ${child.id} was opened for the remaining edge case.`,
        });
      } catch (error) {
        await deleteTicket(child.id);
        throw error;
      }
      await record(ticket, user.id, {
        stage: 'Done',
        team: 'none',
        assignee: null,
        note: `Closed and spawned linked follow-up ${child.id}`,
      });
      await appendHistory({
        ticketId: child.id,
        fromStage: null,
        toStage: 'In Progress',
        fromTeam: null,
        toTeam: 'developer',
        fromAssignee: null,
        toAssignee: ticket.last_fix_developer_id,
        changedBy: user.id,
        note: `Linked follow-up spawned from ${ticket.id}`,
      });
      await postMessage(
        ticket.id,
        user.id,
        `We closed this request and opened ${child.id} for the remaining edge case: ${input.title}`,
        false,
      );
      await postMessage(child.id, user.id, `Linked follow-up from ${ticket.id}.`, true);
      return { spawnedTicketId: child.id };
    }
    default:
      throw new HttpError(400, 'Unknown action.');
  }
}
