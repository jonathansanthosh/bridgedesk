import { createHash, randomBytes } from 'crypto';
import { db } from '../db';
import { HttpError, mapDbError } from '../http';
import type {
  HistoryRow,
  MessageRow,
  FixDocRow,
  QaResultRow,
  QaRow,
  TestCaseRow,
  RelatedRow,
  Role,
  SessionUser,
  SlaRow,
  TicketRow,
  UserBrief,
} from '../types';

const SLA_DEFAULTS: SlaRow = {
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

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: Role;
  is_active: boolean;
}

function toBrief(row: {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  company_name?: string | null;
  company_role?: string | null;
}): UserBrief {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    companyName: row.company_name ?? null,
    companyRole: row.company_role ?? null,
  };
}

const USER_LIST_COLUMNS = 'id, full_name, email, role, is_active, company_name, company_role';
const USER_LIST_COLUMNS_BASE = 'id, full_name, email, role, is_active';

function missingCompanyColumn(message: string): boolean {
  return message.includes('company_name') || message.includes('company_role');
}

export async function getAuthUser(email: string): Promise<AuthUser | null> {
  const { data, error } = await db
    .from('users')
    .select('id, full_name, email, password_hash, role, is_active')
    .eq('email', email)
    .maybeSingle();
  if (error) throw mapDbError(error);
  return (data as AuthUser | null) ?? null;
}

export async function setPasswordHash(id: string, passwordHash: string): Promise<void> {
  const { error } = await db.from('users').update({ password_hash: passwordHash }).eq('id', id);
  if (error) console.error('Password hash update failed', error.message);
}

export async function insertUser(input: {
  fullName: string;
  email: string;
  passwordHash: string;
  role: Role;
  companyName?: string | null;
  companyRole?: string | null;
}): Promise<SessionUser> {
  const row: Record<string, string | null> = {
    full_name: input.fullName,
    email: input.email,
    password_hash: input.passwordHash,
    role: input.role,
  };
  if (input.companyName) row.company_name = input.companyName;
  if (input.companyRole) row.company_role = input.companyRole;
  const { data, error } = await db
    .from('users')
    .insert(row)
    .select('id, full_name, email, role')
    .single();
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'An account with that email already exists.');
    throw mapDbError(error);
  }
  return toBrief(data as { id: string; full_name: string; email: string; role: Role });
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from('sessions').insert({
    user_id: userId,
    token_hash: tokenHash,
    expires_at: expiresAt,
  });
  if (error) throw mapDbError(error);
  return token;
}

export async function deleteSessionByToken(token: string): Promise<void> {
  if (!token) return;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { error } = await db.from('sessions').delete().eq('token_hash', tokenHash);
  if (error) throw mapDbError(error);
}

export async function userFromToken(token: string): Promise<SessionUser | null> {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data, error } = await db
    .from('sessions')
    .select('id, user_id, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();
  if (error) throw mapDbError(error);
  if (!data) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) {
    await db.from('sessions').delete().eq('id', data.id);
    return null;
  }
  const { data: user, error: userError } = await db
    .from('users')
    .select('id, full_name, email, role, is_active')
    .eq('id', data.user_id)
    .maybeSingle();
  if (userError) throw mapDbError(userError);
  if (!user || !user.is_active) return null;
  return toBrief(user as { id: string; full_name: string; email: string; role: Role });
}

export async function listUsers(role?: Role): Promise<UserBrief[]> {
  const run = (columns: string) => {
    let query = db.from('users').select(columns).eq('is_active', true);
    if (role) query = query.eq('role', role);
    return query;
  };
  let { data, error } = await run(USER_LIST_COLUMNS);
  if (error && missingCompanyColumn(error.message)) {
    ({ data, error } = await run(USER_LIST_COLUMNS_BASE));
  }
  if (error) throw mapDbError(error);
  return ((data ?? []) as unknown as Array<{ id: string; full_name: string; email: string; role: Role; company_name?: string | null; company_role?: string | null }>)
    .map(toBrief)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function loadUserMap(): Promise<Map<string, UserBrief>> {
  const users = await listUsers();
  return new Map(users.map((user) => [user.id, user]));
}

export async function assertActiveRole(id: string, role: Role): Promise<UserBrief> {
  const { data, error } = await db
    .from('users')
    .select('id, full_name, email, role, is_active')
    .eq('id', id)
    .maybeSingle();
  if (error) throw mapDbError(error);
  if (!data || !data.is_active) throw new HttpError(400, 'That person is not available.');
  if (data.role !== role) {
    throw new HttpError(400, 'That person is not on the team that owns this stage.');
  }
  return toBrief(data as { id: string; full_name: string; email: string; role: Role });
}

export async function getSlaSettings(): Promise<SlaRow> {
  const { data, error } = await db.from('sla_settings').select('*').eq('id', 1).maybeSingle();
  if (error) throw mapDbError(error);
  if (!data) return { ...SLA_DEFAULTS };
  const row = data as SlaRow;
  return {
    ...SLA_DEFAULTS,
    ...row,
    max_failed_test_suites: row.max_failed_test_suites ?? SLA_DEFAULTS.max_failed_test_suites,
    resolution_at_risk_days: row.resolution_at_risk_days ?? SLA_DEFAULTS.resolution_at_risk_days,
  };
}

export async function saveSlaSettings(
  input: {
    maxTotalResolutionDays: number;
    maxTestingDays: number;
    maxInProgressDays: number;
    maxBlockedDays: number;
    deployedAcceptanceWindowDays: number;
    maxFailedTestSuites: number;
    resolutionAtRiskDays: number;
  },
  userId: string,
): Promise<SlaRow> {
  const row = {
    id: 1,
    max_total_resolution_days: input.maxTotalResolutionDays,
    max_testing_days: input.maxTestingDays,
    max_in_progress_days: input.maxInProgressDays,
    max_blocked_days: input.maxBlockedDays,
    deployed_acceptance_window_days: input.deployedAcceptanceWindowDays,
    max_failed_test_suites: input.maxFailedTestSuites,
    resolution_at_risk_days: input.resolutionAtRiskDays,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from('sla_settings').upsert(row).select('*').single();
  if (error) throw mapDbError(error);
  return data as SlaRow;
}

export async function getTicketRow(id: string): Promise<TicketRow | null> {
  const { data, error } = await db.from('tickets').select('*').eq('id', id).maybeSingle();
  if (error) throw mapDbError(error);
  return (data as TicketRow | null) ?? null;
}

export async function fetchAllTickets(): Promise<TicketRow[]> {
  const { data, error } = await db.from('tickets').select('*').limit(500);
  if (error) throw mapDbError(error);
  return (data ?? []) as TicketRow[];
}

export async function updateTicket(id: string, fields: Record<string, unknown>): Promise<TicketRow> {
  const { data, error } = await db.from('tickets').update(fields).eq('id', id).select('*').single();
  if (error) throw mapDbError(error);
  return data as TicketRow;
}

export async function insertTicket(fields: Record<string, unknown>): Promise<TicketRow> {
  const { data, error } = await db.from('tickets').insert(fields).select('*').single();
  if (error) throw mapDbError(error);
  return data as TicketRow;
}

export async function deleteTicket(id: string): Promise<void> {
  const { error } = await db.from('tickets').delete().eq('id', id);
  if (error) throw mapDbError(error);
}

export async function postMessage(ticketId: string, authorId: string, body: string, isInternal: boolean): Promise<void> {
  const { error } = await db.from('ticket_messages').insert({
    ticket_id: ticketId,
    author_id: authorId,
    body,
    is_internal_note: isInternal,
  });
  if (error) throw mapDbError(error);
  const { error: touchError } = await db
    .from('tickets')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', ticketId);
  if (touchError) throw mapDbError(touchError);
}

export interface HistoryInput {
  ticketId: string;
  fromStage: TicketRow['stage'] | null;
  toStage: TicketRow['stage'];
  fromTeam: TicketRow['responsible_team'] | null;
  toTeam: TicketRow['responsible_team'];
  fromAssignee: string | null;
  toAssignee: string | null;
  changedBy: string;
  note: string;
}

export async function appendHistory(input: HistoryInput): Promise<void> {
  const now = new Date().toISOString();
  const { error: closeError } = await db
    .from('ticket_ownership_history')
    .update({ ended_at: now })
    .eq('ticket_id', input.ticketId)
    .is('ended_at', null);
  if (closeError) throw mapDbError(closeError);

  const { error } = await db.from('ticket_ownership_history').insert({
    ticket_id: input.ticketId,
    from_stage: input.fromStage,
    to_stage: input.toStage,
    from_team: input.fromTeam,
    to_team: input.toTeam,
    from_assignee_id: input.fromAssignee,
    to_assignee_id: input.toAssignee,
    changed_by_id: input.changedBy,
    transition_note: input.note,
    started_at: now,
  });
  if (error) throw mapDbError(error);
}

function missingFixDocs(message: string | undefined): boolean {
  const text = message ?? '';
  return text.includes('fix_documents') && (text.toLowerCase().includes('does not exist') || text.toLowerCase().includes('schema cache'));
}

export async function listFixDocuments(ticketId: string): Promise<FixDocRow[]> {
  const { data, error } = await db
    .from('fix_documents')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('version', { ascending: false });
  if (error) {
    if (missingFixDocs(error.message)) return [];
    throw mapDbError(error);
  }
  return (data ?? []) as FixDocRow[];
}

export async function getFixDocument(id: string): Promise<FixDocRow | null> {
  const { data, error } = await db.from('fix_documents').select('*').eq('id', id).maybeSingle();
  if (error) throw mapDbError(error);
  return (data as FixDocRow | null) ?? null;
}

export async function nextFixVersion(ticketId: string): Promise<number> {
  const { data, error } = await db
    .from('fix_documents')
    .select('version')
    .eq('ticket_id', ticketId)
    .order('version', { ascending: false })
    .limit(1);
  if (error) throw mapDbError(error);
  const current = (data?.[0] as { version: number } | undefined)?.version ?? 0;
  return current + 1;
}

export async function insertFixDocument(fields: Record<string, unknown>): Promise<FixDocRow> {
  const { data, error } = await db.from('fix_documents').insert(fields).select('*').single();
  if (error) throw mapDbError(error);
  return data as FixDocRow;
}

export async function updateFixDocument(id: string, fields: Record<string, unknown>): Promise<FixDocRow> {
  const { data, error } = await db.from('fix_documents').update(fields).eq('id', id).select('*').single();
  if (error) throw mapDbError(error);
  return data as FixDocRow;
}

function missingQaResults(message: string | undefined): boolean {
  const text = message ?? '';
  return text.includes('test_result_qa') && (text.toLowerCase().includes('does not exist') || text.toLowerCase().includes('schema cache'));
}

export async function countFailedSuites(): Promise<Map<string, number>> {
  const { data, error } = await db.from('test_result_qa').select('ticket_id, overall_result').eq('overall_result', 'FAIL');
  if (error) {
    if (missingQaResults(error.message)) return new Map();
    throw mapDbError(error);
  }
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as Array<{ ticket_id: string }>) {
    counts.set(row.ticket_id, (counts.get(row.ticket_id) ?? 0) + 1);
  }
  return counts;
}

export async function listQaResults(ticketId: string): Promise<Array<QaResultRow & { cases: TestCaseRow[] }>> {
  const { data, error } = await db.from('test_result_qa').select('*').eq('ticket_id', ticketId);
  if (error) {
    if (missingQaResults(error.message)) return [];
    throw mapDbError(error);
  }
  const results = (data ?? []) as QaResultRow[];
  if (results.length === 0) return [];
  const { data: cases, error: caseError } = await db
    .from('test_case_results')
    .select('*')
    .in('test_result_qa_id', results.map((result) => result.id));
  if (caseError) throw mapDbError(caseError);
  const grouped = new Map<string, TestCaseRow[]>();
  for (const item of (cases ?? []) as TestCaseRow[]) {
    const list = grouped.get(item.test_result_qa_id) ?? [];
    list.push(item);
    grouped.set(item.test_result_qa_id, list);
  }
  return results.map((result) => ({ ...result, cases: grouped.get(result.id) ?? [] }));
}

export async function getQaResult(id: string): Promise<QaResultRow | null> {
  const { data, error } = await db.from('test_result_qa').select('*').eq('id', id).maybeSingle();
  if (error) throw mapDbError(error);
  return (data as QaResultRow | null) ?? null;
}

export async function insertQaResult(fields: Record<string, unknown>): Promise<QaResultRow> {
  const { data, error } = await db.from('test_result_qa').insert(fields).select('*').single();
  if (error) throw mapDbError(error);
  return data as QaResultRow;
}

export async function updateQaResult(id: string, fields: Record<string, unknown>): Promise<QaResultRow> {
  const { data, error } = await db.from('test_result_qa').update(fields).eq('id', id).select('*').single();
  if (error) throw mapDbError(error);
  return data as QaResultRow;
}

export async function deleteQaResult(id: string): Promise<void> {
  const { error } = await db.from('test_result_qa').delete().eq('id', id);
  if (error) throw mapDbError(error);
}

export async function replaceTestCases(resultId: string, cases: Array<Record<string, unknown>>): Promise<void> {
  const { error: deleteError } = await db.from('test_case_results').delete().eq('test_result_qa_id', resultId);
  if (deleteError) throw mapDbError(deleteError);
  if (cases.length === 0) return;
  const { error } = await db.from('test_case_results').insert(cases.map((item) => ({ ...item, test_result_qa_id: resultId })));
  if (error) throw mapDbError(error);
}

export async function nextRunNumber(ticketId: string): Promise<number> {
  const { data, error } = await db
    .from('qa_test_runs')
    .select('run_number')
    .eq('ticket_id', ticketId)
    .order('run_number', { ascending: false })
    .limit(1);
  if (error) throw mapDbError(error);
  const current = (data?.[0] as { run_number: number } | undefined)?.run_number ?? 0;
  return current + 1;
}

export async function insertQaRun(fields: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from('qa_test_runs').insert(fields).select('id').single();
  if (error) throw mapDbError(error);
  return (data as { id: string }).id;
}

export async function deleteQaRun(id: string): Promise<void> {
  const { error } = await db.from('qa_test_runs').delete().eq('id', id);
  if (error) throw mapDbError(error);
}

async function rowsOf<T>(result: { data: unknown; error: { message?: string; code?: string } | null }): Promise<T[]> {
  if (result.error) throw mapDbError(result.error);
  return (result.data ?? []) as T[];
}

export async function fetchStaffBundle(id: string): Promise<{
  ticket: TicketRow;
  messages: MessageRow[];
  qa: QaRow[];
  history: HistoryRow[];
  fixDocs: FixDocRow[];
  qaResults: Array<QaResultRow & { cases: TestCaseRow[] }>;
  children: RelatedRow[];
  parent: RelatedRow | null;
} | null> {
  const ticket = await getTicketRow(id);
  if (!ticket) return null;
  const [messages, qa, history, fixDocs, qaResults, children, parentResult] = await Promise.all([
    db.from('ticket_messages').select('*').eq('ticket_id', id).order('created_at', { ascending: true }),
    db.from('qa_test_runs').select('*').eq('ticket_id', id).order('run_number', { ascending: true }),
    db.from('ticket_ownership_history').select('*').eq('ticket_id', id).order('started_at', { ascending: true }),
    listFixDocuments(id),
    listQaResults(id),
    db.from('tickets').select('id, title, stage').eq('parent_ticket_id', id),
    ticket.parent_ticket_id
      ? db.from('tickets').select('id, title, stage').eq('id', ticket.parent_ticket_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (parentResult.error) throw mapDbError(parentResult.error);
  return {
    ticket,
    messages: await rowsOf<MessageRow>(messages),
    qa: await rowsOf<QaRow>(qa),
    history: await rowsOf<HistoryRow>(history),
    fixDocs,
    qaResults,
    children: await rowsOf<RelatedRow>(children),
    parent: (parentResult.data as RelatedRow | null) ?? null,
  };
}

export async function fetchCustomerBundle(id: string): Promise<{
  ticket: TicketRow;
  messages: MessageRow[];
  children: RelatedRow[];
  parent: RelatedRow | null;
} | null> {
  const ticket = await getTicketRow(id);
  if (!ticket) return null;
  const [messages, children, parentResult] = await Promise.all([
    db
      .from('ticket_messages')
      .select('*')
      .eq('ticket_id', id)
      .eq('is_internal_note', false)
      .order('created_at', { ascending: true }),
    db.from('tickets').select('id, title, stage').eq('parent_ticket_id', id),
    ticket.parent_ticket_id
      ? db.from('tickets').select('id, title, stage').eq('id', ticket.parent_ticket_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (parentResult.error) throw mapDbError(parentResult.error);
  return {
    ticket,
    messages: (await rowsOf<MessageRow>(messages)).filter((message) => !message.is_internal_note),
    children: await rowsOf<RelatedRow>(children),
    parent: (parentResult.data as RelatedRow | null) ?? null,
  };
}
