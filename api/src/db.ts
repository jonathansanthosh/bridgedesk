import { createClient } from '@supabase/supabase-js';
import { config } from './config';
import { mapDbError } from './http';

export const db = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

async function backfillHistory(): Promise<void> {
  const { data: tickets, error } = await db
    .from('tickets')
    .select('id, stage, responsible_team, assignee_id, customer_id, stage_entered_at');
  if (error) throw mapDbError(error);

  const { data: existing, error: historyError } = await db.from('ticket_ownership_history').select('ticket_id');
  if (historyError) throw mapDbError(historyError);

  const seen = new Set((existing ?? []).map((row: { ticket_id: string }) => row.ticket_id));
  for (const ticket of tickets ?? []) {
    if (seen.has(ticket.id)) continue;
    const { error: insertError } = await db.from('ticket_ownership_history').insert({
      ticket_id: ticket.id,
      from_stage: null,
      to_stage: ticket.stage,
      from_team: null,
      to_team: ticket.responsible_team,
      from_assignee_id: null,
      to_assignee_id: ticket.assignee_id,
      changed_by_id: ticket.assignee_id ?? ticket.customer_id,
      transition_note: 'Current stage recorded',
      started_at: ticket.stage_entered_at,
    });
    if (insertError) console.error('History backfill skipped', ticket.id, insertError.message);
  }
}

let pending: Promise<void> | null = null;

export function ensureReady(): Promise<void> {
  if (!pending) {
    pending = backfillHistory().catch((error) => {
      pending = null;
      console.error(error);
    });
  }
  return pending;
}
