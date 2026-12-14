import { availableActions, reassignPool } from './actions';
import { toPublicPriority } from './priority';
import { customerStatus, evaluateSla, publicStatus, round1 } from './sla';
import type {
  FixDocRow,
  HistoryRow,
  MessageRow,
  QaResultRow,
  QaRow,
  TestCaseRow,
  RelatedRow,
  SessionUser,
  SlaRow,
  TicketRow,
  UserBrief,
} from '../types';

function person(users: Map<string, UserBrief>, id: string | null) {
  if (!id) return null;
  const user = users.get(id);
  if (!user) return { id, fullName: 'Unknown', email: '', role: 'developer' as const };
  return user;
}

function customerAuthor(users: Map<string, UserBrief>, id: string) {
  const user = users.get(id);
  if (user?.role === 'customer') return { fullName: user.fullName, role: 'customer' as const };
  return { fullName: 'Support', role: 'support_qa' as const };
}

function author(users: Map<string, UserBrief>, id: string, staff: boolean) {
  const user = users.get(id);
  if (!user) return { fullName: 'Unknown', role: 'customer' as const };
  if (!staff) return { fullName: user.fullName, role: user.role };
  return user;
}

function slaPayload(ticket: TicketRow, sla: SlaRow, failedSuites = 0) {
  const evaluation = evaluateSla({ ...ticket, failed_suite_count: failedSuites }, sla);
  return {
    status: evaluation.status,
    flags: evaluation.flags,
    ageDays: round1(evaluation.ageDays),
    stageDays: round1(evaluation.stageDays),
    acceptanceDue: evaluation.acceptanceDue,
    failedSuites,
    failedSuiteLimit: sla.max_failed_test_suites,
  };
}

export function toCustomerListItem(ticket: TicketRow) {
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    productArea: ticket.product_area,
    productType: ticket.product_type,
    customerStatus: customerStatus(ticket.stage),
    publicStatus: publicStatus(ticket.stage),
    parentTicketId: ticket.parent_ticket_id,
    resolutionSummary: ticket.resolution_summary,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    closedAt: ticket.closed_at,
  };
}

export function toCustomerDetail(
  ticket: TicketRow,
  messages: MessageRow[],
  users: Map<string, UserBrief>,
  children: RelatedRow[],
  parent: RelatedRow | null,
) {
  return {
    ...toCustomerListItem(ticket),
    messages: messages
      .filter((message) => !message.is_internal_note)
      .map((message) => ({
        id: message.id,
        body: message.body,
        isInternalNote: false,
        createdAt: message.created_at,
        author: customerAuthor(users, message.author_id),
      })),
    children: children.map((child) => ({
      id: child.id,
      title: child.title,
      publicStatus: publicStatus(child.stage),
    })),
    parent: parent ? { id: parent.id, title: parent.title, publicStatus: publicStatus(parent.stage) } : null,
  };
}

export function toStaffListItem(ticket: TicketRow, users: Map<string, UserBrief>, sla: SlaRow, viewer: SessionUser, failedSuites = 0) {
  const evaluation = evaluateSla({ ...ticket, failed_suite_count: failedSuites }, sla);
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    productArea: ticket.product_area,
    productType: ticket.product_type,
    priority: toPublicPriority(ticket.priority),
    stage: ticket.stage,
    customerStatus: customerStatus(ticket.stage),
    publicStatus: publicStatus(ticket.stage),
    responsibleTeam: ticket.responsible_team,
    parentTicketId: ticket.parent_ticket_id,
    assignee: person(users, ticket.assignee_id),
    customer: person(users, ticket.customer_id),
    blockedReason: ticket.blocked_reason,
    stageEnteredAt: ticket.stage_entered_at,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    closedAt: ticket.closed_at,
    sla: {
      status: evaluation.status,
      flags: evaluation.flags,
      ageDays: round1(evaluation.ageDays),
      stageDays: round1(evaluation.stageDays),
      acceptanceDue: evaluation.acceptanceDue,
      failedSuites,
      failedSuiteLimit: sla.max_failed_test_suites,
    },
    availableActions: availableActions(viewer, ticket, {
      acceptanceWindowElapsed: evaluation.acceptanceDue,
      hasFixDeveloper: Boolean(ticket.last_fix_developer_id),
    }),
  };
}

export function toStaffDetail(
  ticket: TicketRow,
  messages: MessageRow[],
  qa: QaRow[],
  history: HistoryRow[],
  users: Map<string, UserBrief>,
  sla: SlaRow,
  viewer: SessionUser,
  children: RelatedRow[],
  parent: RelatedRow | null,
  fixDocs: FixDocRow[] = [],
  qaResults: Array<QaResultRow & { cases: TestCaseRow[] }> = [],
) {
  const open = [...history].reverse().find((row) => row.ended_at == null);
  const failedSuites = qaResults.filter((result) => result.overall_result === 'FAIL').length;
  const evaluation = evaluateSla({ ...ticket, failed_suite_count: failedSuites }, sla);
  return {
    ...toStaffListItem(ticket, users, sla, viewer, failedSuites),
    customer: person(users, ticket.customer_id),
    assignee: person(users, ticket.assignee_id),
    lastFixDeveloper: person(users, ticket.last_fix_developer_id),
    blockedReason: ticket.blocked_reason,
    blockedAt: ticket.blocked_at,
    fixDocumentation: ticket.fix_documentation,
    fixDocuments: fixDocs.map((doc) => ({
      id: doc.id,
      version: doc.version,
      background: doc.background,
      context: doc.context,
      stepsToTest: doc.steps_to_test,
      acceptanceCriteria: doc.acceptance_criteria,
      createdAt: doc.created_at,
      updatedAt: doc.updated_at,
      author: person(users, doc.author_id),
    })),
    deploymentNotes: ticket.deployment_notes,
    resolutionSummary: ticket.resolution_summary,
    whatWentWrong: ticket.what_went_wrong,
    stepsToReproduce: ticket.steps_to_reproduce,
    pickedUpAt: ticket.picked_up_at,
    deployedAt: ticket.deployed_at,
    ownershipStartedAt: open?.started_at ?? ticket.stage_entered_at,
    reassignRole: reassignPool(ticket.stage),
    sla: slaPayload(ticket, sla, failedSuites),
    availableActions: availableActions(viewer, ticket, {
      acceptanceWindowElapsed: evaluation.acceptanceDue,
      hasFixDeveloper: Boolean(ticket.last_fix_developer_id),
    }),
    messages: messages.map((message) => ({
      id: message.id,
      body: message.body,
      isInternalNote: message.is_internal_note,
      createdAt: message.created_at,
      author: author(users, message.author_id, true),
    })),
    qaResults: qaResults
      .map((result) => ({
        id: result.id,
        fixDocumentId: result.fix_document_id,
        version: fixDocs.find((doc) => doc.id === result.fix_document_id)?.version ?? 0,
        tester: person(users, result.tester_id),
        overallResult: result.overall_result,
        overallSummary: result.overall_summary,
        nextSteps: result.next_steps,
        createdAt: result.created_at,
        updatedAt: result.updated_at,
        cases: [...result.cases]
          .sort((a, b) => a.major_number - b.major_number || a.minor_number - b.minor_number)
          .map((item) => ({
            id: item.id,
            majorNumber: item.major_number,
            minorNumber: item.minor_number,
            title: item.title,
            testingSteps: item.testing_steps,
            acceptanceCriteria: item.acceptance_criteria,
            actualResult: item.actual_result,
            evaluation: item.evaluation,
            note: item.note,
          })),
      }))
      .sort((a, b) => b.version - a.version),
    qaRuns: qa.map((run) => ({
      id: run.id,
      runNumber: run.run_number,
      verdict: run.verdict,
      qaNotes: run.qa_notes,
      fixDocSnapshot: run.fix_doc_snapshot,
      testedAt: run.tested_at,
      testerName: users.get(run.tester_id)?.fullName ?? 'Unknown',
      developerName: run.developer_id ? users.get(run.developer_id)?.fullName ?? 'Unknown' : null,
    })),
    history: history.map((row) => ({
      id: row.id,
      fromStage: row.from_stage,
      toStage: row.to_stage,
      fromTeam: row.from_team,
      toTeam: row.to_team,
      fromAssigneeName: row.from_assignee_id ? users.get(row.from_assignee_id)?.fullName ?? 'Unknown' : null,
      toAssigneeName: row.to_assignee_id ? users.get(row.to_assignee_id)?.fullName ?? 'Unknown' : null,
      changedByName: users.get(row.changed_by_id)?.fullName ?? 'Unknown',
      note: row.transition_note,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    })),
    children: children.map((child) => ({ id: child.id, title: child.title, stage: child.stage })),
    parent: parent ? { id: parent.id, title: parent.title, stage: parent.stage } : null,
  };
}

export function toSlaDto(sla: SlaRow, updatedBy: UserBrief | null) {
  return {
    maxTotalResolutionDays: sla.max_total_resolution_days,
    maxTestingDays: sla.max_testing_days,
    maxInProgressDays: sla.max_in_progress_days,
    maxBlockedDays: sla.max_blocked_days,
    deployedAcceptanceWindowDays: sla.deployed_acceptance_window_days,
    maxFailedTestSuites: sla.max_failed_test_suites,
    resolutionAtRiskDays: sla.resolution_at_risk_days,
    updatedAt: sla.updated_at,
    updatedBy: updatedBy ? { id: updatedBy.id, fullName: updatedBy.fullName } : null,
  };
}
