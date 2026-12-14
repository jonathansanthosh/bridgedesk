import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ACCOUNTS, PASSWORD } from './accounts';

export const API = 'http://localhost:4000/api';

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

export interface Session {
  token: string;
  user: SessionUser;
}

export interface SlaBody {
  maxTotalResolutionDays: number;
  maxTestingDays: number;
  maxInProgressDays: number;
  maxBlockedDays: number;
  deployedAcceptanceWindowDays: number;
  maxFailedTestSuites: number;
  resolutionAtRiskDays: number;
}

const FIX = {
  background: 'The export loaded every row into memory and the request timed out before a file was written.',
  context: 'Stream the rows so a long export can finish without holding the whole file in memory.',
  stepsToTest: 'Open a staging export with more than 10,000 rows and download the file.',
  acceptanceCriteria: 'Pass when the file downloads. Fail when the export times out or the file is empty.',
};

export async function login(request: APIRequestContext, email: string, password = PASSWORD): Promise<Session> {
  const response = await request.post(`${API}/auth/login`, { data: { email, password } });
  const body = await read(response);
  expect(response.status(), JSON.stringify(body)).toBe(200);
  return body as Session;
}

export async function read(response: APIResponse): Promise<Record<string, any>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, any>;
  } catch {
    return { raw: text };
  }
}

export async function api(
  request: APIRequestContext,
  token: string | undefined,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  data?: unknown,
): Promise<{ status: number; body: Record<string, any> }> {
  const response = await request.fetch(`${API}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data,
  });
  return { status: response.status(), body: await read(response) };
}

export function expectStatus(status: number, body: Record<string, any>, expected: number, label: string): void {
  expect(status, `${label}: ${body.message || JSON.stringify(body)}`).toBe(expected);
}

export async function sessions(request: APIRequestContext): Promise<Record<keyof typeof ACCOUNTS, Session>> {
  const entries = await Promise.all(
    (Object.keys(ACCOUNTS) as Array<keyof typeof ACCOUNTS>).map(async (key) => [key, await login(request, ACCOUNTS[key].email)] as const),
  );
  return Object.fromEntries(entries) as Record<keyof typeof ACCOUNTS, Session>;
}

export function slaBody(sla: SlaBody): SlaBody {
  return {
    maxTotalResolutionDays: sla.maxTotalResolutionDays,
    maxTestingDays: sla.maxTestingDays,
    maxInProgressDays: sla.maxInProgressDays,
    maxBlockedDays: sla.maxBlockedDays,
    deployedAcceptanceWindowDays: sla.deployedAcceptanceWindowDays,
    maxFailedTestSuites: sla.maxFailedTestSuites,
    resolutionAtRiskDays: sla.resolutionAtRiskDays,
  };
}

function qaBody(verdict: 'PASS' | 'FAIL', summary: string, fixDocumentId: string, nextSteps?: string) {
  return {
    type: 'qa_review',
    verdict,
    fixDocumentId,
    overallResult: verdict,
    overallSummary: summary,
    nextSteps: verdict === 'PASS' ? undefined : nextSteps,
    cases: [{
      majorNumber: 1,
      minorNumber: 1,
      title: 'Primary check',
      testingSteps: 'Follow the steps on the newest fix document and record what happens.',
      acceptanceCriteria: 'Pass when the behavior matches the acceptance criteria on that fix document.',
      actualResult: summary,
      evaluation: verdict,
    }],
  };
}

/** Builds a deployed ticket owned by nobody, with the named developer as the last fixer. */
export async function walkToDeployed(
  request: APIRequestContext,
  people: Record<keyof typeof ACCOUNTS, Session>,
  fixer: 'riley' | 'casey',
  title: string,
): Promise<{ id: string; fixerId: string }> {
  const created = await api(request, people.alex.token, 'POST', '/tickets', {
    title,
    description: 'Created by the end-to-end suite so a release check has a deployed ticket.',
    productArea: 'Reporting',
    productType: 'Export',
  });
  expectStatus(created.status, created.body, 201, 'create ticket');
  const id = created.body.ticket.id as string;
  const claim = await api(request, people.sam.token, 'POST', `/tickets/${id}/actions`, { type: 'claim' });
  expectStatus(claim.status, claim.body, 200, 'claim');
  const escalated = await api(request, people.sam.token, 'POST', `/tickets/${id}/actions`, {
    type: 'escalate_to_backlog',
    priority: 'medium',
    productType: 'Export',
    whatWentWrong: 'The export still fails after the last attempt to fix it.',
    stepsToReproduce: 'Open Reports, choose a long range, and start the export.',
  });
  expectStatus(escalated.status, escalated.body, 200, 'escalate');
  const picked = await api(request, people[fixer].token, 'POST', `/tickets/${id}/actions`, { type: 'pick_up' });
  expectStatus(picked.status, picked.body, 200, 'pick up');
  const testing = await api(request, people[fixer].token, 'POST', `/tickets/${id}/actions`, { type: 'submit_to_testing', ...FIX });
  expectStatus(testing.status, testing.body, 200, 'submit to testing');
  const fixId = testing.body.ticket.fixDocuments[0].id as string;
  const qaClaim = await api(request, people.jordan.token, 'POST', `/tickets/${id}/actions`, { type: 'claim' });
  expectStatus(qaClaim.status, qaClaim.body, 200, 'qa claim');
  const passed = await api(request, people.jordan.token, 'POST', `/tickets/${id}/actions`, qaBody('PASS', 'The export downloaded and the rows matched the source.', fixId));
  expectStatus(passed.status, passed.body, 200, 'qa pass');
  const deployed = await api(request, people[fixer].token, 'POST', `/tickets/${id}/actions`, {
    type: 'mark_deployed',
    deploymentNotes: 'Deployed by the end-to-end suite.',
  });
  expectStatus(deployed.status, deployed.body, 200, 'deploy');
  return { id, fixerId: people[fixer].user.id };
}
