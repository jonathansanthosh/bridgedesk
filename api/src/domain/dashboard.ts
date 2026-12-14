import { evaluateSla } from './sla';
import type { SlaRow, Stage, TicketRow, UserBrief } from '../types';
import { STAGES } from '../types';

export interface ChartBar {
  label: string;
  count: number;
  key: string;
}

export function meanResolutionDays(tickets: Array<Pick<TicketRow, 'stage' | 'closed_at' | 'created_at'>>): number | null {
  const closed = tickets.filter((ticket) => ticket.stage === 'Done' && ticket.closed_at);
  if (closed.length === 0) return null;
  const total = closed.reduce((sum, ticket) => {
    const ms = new Date(ticket.closed_at as string).getTime() - new Date(ticket.created_at).getTime();
    return sum + Math.max(0, ms) / 86_400_000;
  }, 0);
  return total / closed.length;
}

export function buildDashboard(
  tickets: TicketRow[],
  users: UserBrief[],
  sla: SlaRow,
  now = Date.now(),
  failedSuites: Map<string, number> = new Map(),
) {
  const scored = (ticket: TicketRow) => evaluateSla({ ...ticket, failed_suite_count: failedSuites.get(ticket.id) ?? 0 }, sla, now);
  const open = tickets.filter((ticket) => ticket.stage !== 'Done');
  const breached = open.filter((ticket) => scored(ticket).overall === 'late').length;
  const stageDelayed = open.filter((ticket) => scored(ticket).stageDelay).length;
  const avgResolutionDays = meanResolutionDays(tickets);

  const late = tickets.filter((ticket) => scored(ticket).overall === 'late').length;

  const staff = users
    .filter((user) => user.role === 'developer' || user.role === 'support_qa')
    .map((user) => ({
      key: user.id,
      label: `${user.fullName.replace(/\s*\([^)]*\)\s*$/, '').trim()} · ${user.role === 'developer' ? 'Developer' : 'Support / QA'}`,
      role: user.role,
      count: open.filter((ticket) => ticket.assignee_id === user.id).length,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    kpis: {
      openTickets: open.length,
      overallSlaBreached: breached,
      stageDelayed,
      avgResolutionDays,
    },
    stages: STAGES.map((stage: Stage) => ({
      key: stage,
      label: stage,
      count: tickets.filter((ticket) => ticket.stage === stage).length,
    })),
    resolution: [
      { key: 'on_time', label: 'On time', count: tickets.length - late },
      { key: 'late', label: `Late (> ${sla.max_total_resolution_days} days)`, count: late },
    ] satisfies ChartBar[],
    delays: [
      {
        key: 'testing',
        label: `Delayed Testing > ${sla.max_testing_days}d`,
        count: tickets.filter((ticket) => scored(ticket).stageDelay === 'Delayed Testing').length,
      },
      {
        key: 'in_progress',
        label: `Delayed In Progress > ${sla.max_in_progress_days}d`,
        count: tickets.filter((ticket) => scored(ticket).stageDelay === 'Delayed Development').length,
      },
      {
        key: 'blocked',
        label: `Stuck in Blocked > ${sla.max_blocked_days}d`,
        count: tickets.filter((ticket) => scored(ticket).stageDelay === 'Stuck in Blocked').length,
      },
      {
        key: 'failed_suites',
        label: `Failed test suites ≥ ${sla.max_failed_test_suites}`,
        count: tickets.filter((ticket) => scored(ticket).suiteBreach).length,
      },
    ] satisfies ChartBar[],
    workload: staff,
    thresholds: {
      maxTotalResolutionDays: sla.max_total_resolution_days,
      maxTestingDays: sla.max_testing_days,
      maxInProgressDays: sla.max_in_progress_days,
      maxBlockedDays: sla.max_blocked_days,
      deployedAcceptanceWindowDays: sla.deployed_acceptance_window_days,
      maxFailedTestSuites: sla.max_failed_test_suites,
      resolutionAtRiskDays: sla.resolution_at_risk_days,
    },
    generatedAt: new Date(now).toISOString(),
  };
}
