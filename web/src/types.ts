export type Role = 'customer' | 'support_qa' | 'developer' | 'admin';
export type Stage = 'New' | 'Backlog' | 'In Progress' | 'Blocked' | 'Testing' | 'Ready to Deploy' | 'Deployed' | 'Done';
export const PRIORITIES = ['critical', 'urgent', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const DEFAULT_PRIORITY: Priority = 'medium';
export type Team = 'support_qa' | 'developer' | 'none';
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

export const STAGES: Stage[] = ['New', 'Backlog', 'In Progress', 'Blocked', 'Testing', 'Ready to Deploy', 'Deployed', 'Done'];

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}

export interface Person {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  companyName?: string | null;
  companyRole?: string | null;
}

export interface Author {
  id?: string;
  fullName: string;
  email?: string;
  role: Role;
}

export interface SlaInfo {
  status: 'on_time' | 'at_risk' | 'late';
  flags: string[];
  ageDays: number;
  stageDays: number;
  acceptanceDue: boolean;
  failedSuites?: number;
  failedSuiteLimit?: number;
}

export interface Message {
  id: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
  author: Author;
}

export interface QaRun {
  id: string;
  runNumber: number;
  verdict: 'PASS' | 'FAIL';
  qaNotes: string;
  fixDocSnapshot: string;
  testedAt: string;
  testerName: string;
  developerName: string | null;
}

export interface HistoryEvent {
  id: number;
  fromStage: Stage | null;
  toStage: Stage;
  fromTeam: Team | null;
  toTeam: Team;
  fromAssigneeName: string | null;
  toAssigneeName: string | null;
  changedByName: string;
  note: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
}

export interface TicketSummary {
  id: string;
  title: string;
  description: string;
  productArea: string;
  productType?: string | null;
  priority?: Priority;
  stage: Stage;
  customerStatus?: string;
  publicStatus: string;
  parentTicketId: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
  resolutionSummary?: string | null;
  responsibleTeam?: Team;
  assignee?: Person | null;
  customer?: Person | null;
  blockedReason?: string | null;
  stageEnteredAt?: string;
  sla?: SlaInfo;
  availableActions?: ActionType[];
}

export interface FixDocument {
  id: string;
  version: number;
  background: string;
  context: string;
  stepsToTest: string;
  acceptanceCriteria: string;
  createdAt: string;
  updatedAt: string;
  author: Person | null;
}

export interface QaTestCase {
  id: string;
  majorNumber: number;
  minorNumber: number;
  title: string;
  testingSteps: string;
  acceptanceCriteria: string;
  actualResult: string;
  evaluation: 'PASS' | 'FAIL' | 'UNCERTAIN';
  note: string | null;
}

export interface QaResult {
  id: string;
  fixDocumentId: string;
  version: number;
  tester: Person | null;
  overallResult: 'PASS' | 'FAIL' | 'UNCERTAIN';
  overallSummary: string;
  nextSteps: string | null;
  createdAt: string;
  updatedAt: string;
  cases: QaTestCase[];
}

export interface TicketDetail extends TicketSummary {
  messages: Message[];
  children: Array<{ id: string; title: string; stage?: Stage; publicStatus?: string }>;
  parent: { id: string; title: string; stage?: Stage; publicStatus?: string } | null;
  lastFixDeveloper?: Person | null;
  blockedAt?: string | null;
  fixDocumentation?: string | null;
  fixDocuments?: FixDocument[];
  deploymentNotes?: string | null;
  whatWentWrong?: string | null;
  stepsToReproduce?: string | null;
  pickedUpAt?: string | null;
  deployedAt?: string | null;
  ownershipStartedAt?: string;
  reassignRole?: 'support_qa' | 'developer' | null;
  qaRuns?: QaRun[];
  qaResults?: QaResult[];
  history?: HistoryEvent[];
}

export interface SlaSettings {
  maxTotalResolutionDays: number;
  maxTestingDays: number;
  maxInProgressDays: number;
  maxBlockedDays: number;
  deployedAcceptanceWindowDays: number;
  maxFailedTestSuites: number;
  resolutionAtRiskDays: number;
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

export interface DashboardData {
  kpis: {
    openTickets: number;
    overallSlaBreached: number;
    stageDelayed: number;
    avgResolutionDays: number | null;
  };
  stages: Array<{ key: string; label: string; count: number }>;
  resolution: Array<{ key: string; label: string; count: number }>;
  delays: Array<{ key: string; label: string; count: number }>;
  workload: Array<{ key: string; label: string; role: Role; count: number }>;
  thresholds: SlaSettings;
  generatedAt: string;
}
