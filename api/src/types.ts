export const ROLES = ['customer', 'support_qa', 'developer', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const STAGES = [
  'New',
  'Backlog',
  'In Progress',
  'Blocked',
  'Testing',
  'Ready to Deploy',
  'Deployed',
  'Done',
] as const;
export type Stage = (typeof STAGES)[number];

export const PRIORITIES = ['P0', 'P1', 'P2', 'P3'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TEAMS = ['support_qa', 'developer', 'none'] as const;
export type Team = (typeof TEAMS)[number];

export type ActionType =
  | 'claim'
  | 'reassign'
  | 'set_priority'
  | 'escalate_to_backlog'
  | 'resolve_directly'
  | 'mark_resolved'
  | 'pick_up'
  | 'mark_blocked'
  | 'resume'
  | 'submit_to_testing'
  | 'qa_review'
  | 'mark_deployed'
  | 'confirm_acceptance'
  | 'confirm_silence'
  | 'reject_fix'
  | 'spawn_followup'
  | 'set_developer_brief'
  | 'update_fix_document'
  | 'update_qa_result';

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export interface UserBrief {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  companyName?: string | null;
  companyRole?: string | null;
}

export interface FixDocRow {
  id: string;
  ticket_id: string;
  version: number;
  author_id: string;
  background: string;
  context: string;
  steps_to_test: string;
  acceptance_criteria: string;
  created_at: string;
  updated_at: string;
}

export interface QaResultRow {
  id: string;
  fix_document_id: string;
  ticket_id: string;
  tester_id: string;
  overall_result: 'PASS' | 'FAIL' | 'UNCERTAIN';
  overall_summary: string;
  next_steps: string | null;
  created_at: string;
  updated_at: string;
}

export interface TestCaseRow {
  id: string;
  test_result_qa_id: string;
  major_number: number;
  minor_number: number;
  title: string;
  testing_steps: string;
  acceptance_criteria: string;
  actual_result: string;
  evaluation: 'PASS' | 'FAIL' | 'UNCERTAIN';
  note: string | null;
}

export interface TicketRow {
  id: string;
  title: string;
  description: string;
  product_area: string;
  product_type: string | null;
  priority: Priority;
  customer_id: string;
  parent_ticket_id: string | null;
  stage: Stage;
  responsible_team: Team;
  assignee_id: string | null;
  last_fix_developer_id: string | null;
  blocked_reason: string | null;
  blocked_at: string | null;
  fix_documentation: string | null;
  deployment_notes: string | null;
  resolution_summary: string | null;
  what_went_wrong: string | null;
  steps_to_reproduce: string | null;
  stage_entered_at: string;
  picked_up_at: string | null;
  deployed_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  is_internal_note: boolean;
  created_at: string;
}

export interface QaRow {
  id: string;
  ticket_id: string;
  run_number: number;
  tester_id: string;
  developer_id: string | null;
  verdict: 'PASS' | 'FAIL';
  qa_notes: string;
  fix_doc_snapshot: string;
  tested_at: string;
}

export interface HistoryRow {
  id: number;
  ticket_id: string;
  from_stage: Stage | null;
  to_stage: Stage;
  from_team: Team | null;
  to_team: Team;
  from_assignee_id: string | null;
  to_assignee_id: string | null;
  changed_by_id: string;
  transition_note: string | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
}

export interface RelatedRow {
  id: string;
  title: string;
  stage: Stage;
}

export interface SlaRow {
  max_total_resolution_days: number;
  max_testing_days: number;
  max_in_progress_days: number;
  max_blocked_days: number;
  deployed_acceptance_window_days: number;
  max_failed_test_suites: number;
  resolution_at_risk_days: number;
  updated_by: string | null;
  updated_at: string | null;
}
