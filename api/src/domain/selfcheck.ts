import { availableActions } from './actions';
import { meanResolutionDays } from './dashboard';
import { evaluateSla } from './sla';
import type { SlaRow } from '../types';

let failed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    failed += 1;
    console.error('FAIL', message);
  }
}

const sla: SlaRow = {
  max_total_resolution_days: 20,
  max_testing_days: 5,
  max_in_progress_days: 10,
  max_blocked_days: 3,
  deployed_acceptance_window_days: 7,
  max_failed_test_suites: 3,
  resolution_at_risk_days: 4,
  updated_by: null,
  updated_at: null,
};

const now = Date.parse('2026-12-13T00:00:00Z');
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

const testing = evaluateSla(
  {
    stage: 'Testing',
    created_at: daysAgo(22),
    closed_at: null,
    stage_entered_at: daysAgo(6),
    deployed_at: null,
  },
  sla,
  now,
);
assert(testing.flags.includes('Delayed Testing'), '6 days in testing is Delayed Testing at a 5 day cap');
assert(testing.flags.includes('Overall SLA Breached'), '22 day ticket is overall breached at 20 days');
assert(testing.status === 'late', 'breached testing ticket filters as late');

const relaxed = evaluateSla(
  {
    stage: 'Testing',
    created_at: daysAgo(22),
    closed_at: null,
    stage_entered_at: daysAgo(6),
    deployed_at: null,
  },
  { ...sla, max_testing_days: 8 },
  now,
);
assert(!relaxed.flags.includes('Delayed Testing'), 'raising the testing cap clears Delayed Testing without a history change');
assert(relaxed.flags.includes('Overall SLA Breached'), 'overall breach stays when only the stage cap changes');

const exact = evaluateSla(
  {
    stage: 'Testing',
    created_at: daysAgo(1),
    closed_at: null,
    stage_entered_at: daysAgo(5),
    deployed_at: null,
  },
  sla,
  now,
);
assert(!exact.flags.includes('Delayed Testing'), 'exactly the testing cap is not over the limit');
assert(exact.status === 'on_time', 'exactly the testing cap is not late, and a 1 day old ticket is outside the resolution window');

const building = evaluateSla(
  {
    stage: 'In Progress',
    created_at: daysAgo(12),
    closed_at: null,
    stage_entered_at: daysAgo(11),
    deployed_at: null,
  },
  sla,
  now,
);
assert(building.stageDelay === 'Delayed Development', '11 days in progress is Delayed Development');

const deployed = evaluateSla(
  {
    stage: 'Deployed',
    created_at: daysAgo(10),
    closed_at: null,
    stage_entered_at: daysAgo(7),
    deployed_at: daysAgo(7),
  },
  sla,
  now,
);
assert(deployed.acceptanceDue, 'exactly 7 deployed days opens the silence window');

const freshDeploy = evaluateSla(
  {
    stage: 'Deployed',
    created_at: daysAgo(3),
    closed_at: null,
    stage_entered_at: daysAgo(2),
    deployed_at: daysAgo(2),
  },
  sla,
  now,
);
assert(!freshDeploy.acceptanceDue, 'a 2 day deploy is inside the silence window');

const repeated = evaluateSla(
  {
    stage: 'In Progress',
    created_at: daysAgo(4),
    closed_at: null,
    stage_entered_at: daysAgo(1),
    deployed_at: null,
    failed_suite_count: 3,
  },
  sla,
  now,
);
assert(repeated.suiteBreach && repeated.flags.includes('Failed test suites') && repeated.status === 'late', '3 failed suites breach a limit of 3');
assert(!repeated.flags.includes('Delayed Development'), 'a 1 day in-progress age is not a stage delay');

const under = evaluateSla(
  {
    stage: 'In Progress',
    created_at: daysAgo(4),
    closed_at: null,
    stage_entered_at: daysAgo(1),
    deployed_at: null,
    failed_suite_count: 2,
  },
  sla,
  now,
);
assert(!under.suiteBreach && under.status === 'on_time', '2 failed suites stay inside a limit of 3');

const approaching = evaluateSla(
  {
    stage: 'Backlog',
    created_at: daysAgo(18),
    closed_at: null,
    stage_entered_at: daysAgo(2),
    deployed_at: null,
  },
  sla,
  now,
);
assert(approaching.overall === 'at_risk' && approaching.status === 'at_risk', '18 days into a 20 day cap with a 4 day window is at risk');
assert(!approaching.flags.includes('Overall SLA Breached'), 'at risk is not a breach');

const outsideWindow = evaluateSla(
  {
    stage: 'Backlog',
    created_at: daysAgo(15),
    closed_at: null,
    stage_entered_at: daysAgo(2),
    deployed_at: null,
  },
  sla,
  now,
);
assert(outsideWindow.overall === 'on_time', '15 days leaves 5 days, outside a 4 day window');

const onCap = evaluateSla(
  {
    stage: 'Backlog',
    created_at: daysAgo(20),
    closed_at: null,
    stage_entered_at: daysAgo(1),
    deployed_at: null,
  },
  sla,
  now,
);
assert(onCap.overall === 'at_risk' && onCap.status === 'at_risk', 'exactly the resolution cap is at risk, not late');

const pastCap = evaluateSla(
  {
    stage: 'Backlog',
    created_at: daysAgo(21),
    closed_at: null,
    stage_entered_at: daysAgo(1),
    deployed_at: null,
  },
  sla,
  now,
);
assert(pastCap.overall === 'late' && pastCap.status === 'late', 'one day past the resolution cap is late');

const narrow = evaluateSla(
  {
    stage: 'Backlog',
    created_at: daysAgo(18),
    closed_at: null,
    stage_entered_at: daysAgo(2),
    deployed_at: null,
  },
  { ...sla, resolution_at_risk_days: 1 },
  now,
);
assert(narrow.overall === 'on_time' && narrow.status === 'on_time', 'a 1 day window leaves a ticket with 2 days remaining on time');

const quickClose = meanResolutionDays([
  { stage: 'Done', created_at: new Date(now - 7_000).toISOString(), closed_at: new Date(now).toISOString() },
]);
assert(quickClose != null && quickClose > 0 && quickClose < 0.1, 'a ticket closed in seconds still has a resolution time');
const tenDay = meanResolutionDays([
  { stage: 'Done', created_at: daysAgo(10), closed_at: new Date(now).toISOString() },
]);
assert(tenDay != null && Math.abs(tenDay - 10) < 0.001, 'a ticket closed after 10 days averages to 10 days');

const support = { id: 's', role: 'support_qa' as const };
const dev = { id: 'd', role: 'developer' as const };
const otherDev = { id: 'd2', role: 'developer' as const };
const opts = { acceptanceWindowElapsed: false, hasFixDeveloper: true };

assert(!availableActions(dev, { stage: 'New', assignee_id: null }, opts).includes('claim'), 'developer cannot claim New');
assert(availableActions(support, { stage: 'New', assignee_id: null }, opts).includes('claim'), 'support can claim New');
assert(!availableActions(support, { stage: 'New', assignee_id: null }, opts).includes('reassign'), 'an unassigned ticket cannot be reassigned');
assert(availableActions(support, { stage: 'New', assignee_id: 's' }, opts).includes('reassign'), 'an owned ticket can be reassigned inside the team');
assert(
  !availableActions(support, { stage: 'New', assignee_id: null }, opts).includes('escalate_to_backlog'),
  'unclaimed New cannot be escalated',
);
assert(
  availableActions(support, { stage: 'New', assignee_id: 's' }, opts).includes('resolve_directly'),
  'claimed New can be resolved by that support user',
);
assert(availableActions(dev, { stage: 'Backlog', assignee_id: null }, opts).includes('pick_up'), 'developer can pick up backlog');
assert(
  !availableActions(support, { stage: 'Backlog', assignee_id: null }, opts).includes('pick_up'),
  'support cannot pick up backlog',
);

const progress = availableActions(dev, { stage: 'In Progress', assignee_id: 'd' }, opts);
assert(progress.includes('mark_blocked') && progress.includes('submit_to_testing') && progress.includes('reassign'), 'owner can block, document, and reassign');
assert(availableActions(otherDev, { stage: 'In Progress', assignee_id: 'd' }, opts).includes('reassign'), 'another developer can reassign an owned ticket inside the team');
assert(!availableActions(otherDev, { stage: 'In Progress', assignee_id: 'd' }, opts).includes('mark_blocked'), 'another developer cannot change the stage');
assert(!availableActions(support, { stage: 'In Progress', assignee_id: 'd' }, opts).includes('reassign'), 'support cannot reassign a developer-owned ticket');
assert(availableActions(support, { stage: 'Backlog', assignee_id: null }, opts).includes('set_developer_brief'), 'support can edit the developer brief on a backlog ticket');
assert(!availableActions(dev, { stage: 'Backlog', assignee_id: null }, opts).includes('set_developer_brief'), 'a developer cannot rewrite the developer brief');
assert(availableActions(dev, { stage: 'Blocked', assignee_id: 'd' }, opts).includes('resume'), 'owner can resume');
assert(
  availableActions(support, { stage: 'Testing', assignee_id: 's' }, opts).includes('qa_review'),
  'assigned QA can record a verdict',
);
assert(
  !availableActions(support, { stage: 'Testing', assignee_id: null }, opts).includes('qa_review'),
  'unclaimed testing has no verdict yet',
);
assert(availableActions(dev, { stage: 'Ready to Deploy', assignee_id: 'd' }, opts).includes('mark_deployed'), 'owner can deploy');

const deployedActions = availableActions(support, { stage: 'Deployed', assignee_id: 's' }, opts);
assert(deployedActions.includes('confirm_acceptance') && deployedActions.includes('reject_fix') && deployedActions.includes('spawn_followup'), 'deployed owner can accept, reject, or spawn');
assert(!deployedActions.includes('confirm_silence'), 'silence close stays hidden inside the window');
assert(
  availableActions(support, { stage: 'Deployed', assignee_id: 's' }, { acceptanceWindowElapsed: true, hasFixDeveloper: true }).includes('confirm_silence'),
  'silence close appears after the window',
);
assert(
  !availableActions(support, { stage: 'Deployed', assignee_id: 's' }, { acceptanceWindowElapsed: true, hasFixDeveloper: false }).includes('spawn_followup'),
  'spawn requires a fix developer',
);
assert(availableActions(support, { stage: 'In Progress', assignee_id: 'd' }, opts).includes('mark_resolved'), 'support can resolve any open ticket');
assert(!availableActions(dev, { stage: 'In Progress', assignee_id: 'd' }, opts).includes('mark_resolved'), 'a developer cannot mark a ticket resolved');
assert(availableActions({ id: 'c', role: 'customer' }, { stage: 'In Progress', assignee_id: 'd' }, opts).length === 0, 'customers have no workflow actions');
assert(availableActions({ id: 'a', role: 'admin' }, { stage: 'In Progress', assignee_id: 'd' }, opts).length === 0, 'admins do not take workflow actions');
assert(availableActions(support, { stage: 'Done', assignee_id: null }, opts).length === 0, 'done is terminal');

if (failed) {
  console.error(`${failed} self-check assertion(s) failed`);
  process.exit(1);
}
console.log('Self-check passed');
