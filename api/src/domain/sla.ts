import type { SlaRow, Stage, TicketRow } from '../types';

const MS_DAY = 86_400_000;

export type SlaBand = 'on_time' | 'at_risk' | 'late';
export type StageDelay = 'Delayed Testing' | 'Delayed Development' | 'Stuck in Blocked';

export interface SlaEvaluation {
  overall: SlaBand;
  status: SlaBand;
  stageDelay: StageDelay | null;
  suiteBreach: boolean;
  acceptanceDue: boolean;
  flags: string[];
  ageDays: number;
  stageDays: number;
}

type SlaTicket = Pick<TicketRow, 'stage' | 'created_at' | 'closed_at' | 'stage_entered_at' | 'deployed_at'> & {
  failed_suite_count?: number;
};

export function evaluateSla(ticket: SlaTicket, sla: SlaRow, now = Date.now()): SlaEvaluation {
  const created = new Date(ticket.created_at).getTime();
  const end = ticket.stage === 'Done' && ticket.closed_at ? new Date(ticket.closed_at).getTime() : now;
  const ageDays = (end - created) / MS_DAY;
  const stageDays = (now - new Date(ticket.stage_entered_at).getTime()) / MS_DAY;
  const acceptanceAnchor = ticket.deployed_at ?? ticket.stage_entered_at;
  const deployedDays = (now - new Date(acceptanceAnchor).getTime()) / MS_DAY;

  let stageDelay: StageDelay | null = null;
  if (ticket.stage === 'Testing' && stageDays > sla.max_testing_days) stageDelay = 'Delayed Testing';
  else if (ticket.stage === 'In Progress' && stageDays > sla.max_in_progress_days) stageDelay = 'Delayed Development';
  else if (ticket.stage === 'Blocked' && stageDays > sla.max_blocked_days) stageDelay = 'Stuck in Blocked';

  const remaining = sla.max_total_resolution_days - ageDays;
  let overall: SlaBand = 'on_time';
  if (ageDays > sla.max_total_resolution_days) overall = 'late';
  else if (ticket.stage !== 'Done' && remaining <= sla.resolution_at_risk_days) overall = 'at_risk';

  const acceptanceDue = ticket.stage === 'Deployed' && deployedDays >= sla.deployed_acceptance_window_days;

  const failedSuites = ticket.failed_suite_count ?? 0;
  const suiteBreach = failedSuites >= sla.max_failed_test_suites;

  const flags: string[] = [];
  if (ticket.stage !== 'Done' && overall === 'late') flags.push('Overall SLA Breached');
  if (stageDelay) flags.push(stageDelay);
  if (suiteBreach) flags.push('Failed test suites');
  if (acceptanceDue) flags.push('Acceptance window elapsed');

  let status: SlaBand = 'on_time';
  if (overall === 'late' || stageDelay || suiteBreach) status = 'late';
  else if (overall === 'at_risk') status = 'at_risk';

  return { overall, status, stageDelay, suiteBreach, acceptanceDue, flags, ageDays, stageDays };
}

export type CustomerStatus = 'Received' | 'In Progress' | 'Resolved';

export function customerStatus(stage: Stage): CustomerStatus {
  if (stage === 'New') return 'Received';
  if (stage === 'Done') return 'Resolved';
  return 'In Progress';
}

export function publicStatus(stage: Stage): string {
  switch (customerStatus(stage)) {
    case 'Received':
      return 'We received your request.';
    case 'In Progress':
      return 'We are working on this.';
    case 'Resolved':
      return 'This request is resolved.';
  }
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
