import { z } from 'zod';
import { PRIORITY_LABELS } from './priority';

const testCaseSchema = z.object({
  majorNumber: z.number().int().min(1).max(99),
  minorNumber: z.number().int().min(1).max(99),
  title: z.string().trim().min(3, 'Name the test case.').max(160),
  testingSteps: z.string().trim().min(10, 'Write the test steps in at least 10 characters.').max(4000),
  acceptanceCriteria: z.string().trim().min(10, 'Write the acceptance criteria in at least 10 characters.').max(4000),
  actualResult: z.string().trim().min(5, 'Write the actual result in at least 5 characters.').max(4000),
  evaluation: z.enum(['PASS', 'FAIL', 'UNCERTAIN'], { errorMap: () => ({ message: 'Each test case needs PASS, FAIL, or UNCERTAIN.' }) }),
  note: z.string().trim().max(2000).optional(),
});

const prioritySchema = z.enum(PRIORITY_LABELS, {
  errorMap: () => ({ message: 'Choose critical, urgent, medium, or low.' }),
});

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('claim') }),
  z.object({ type: z.literal('pick_up') }),
  z.object({ type: z.literal('resume') }),
  z.object({
    type: z.literal('reassign'),
    assigneeId: z.string().uuid('Choose a teammate.'),
  }),
  z.object({
    type: z.literal('set_priority'),
    priority: prioritySchema,
  }),
  z.object({
    type: z.literal('escalate_to_backlog'),
    priority: prioritySchema.optional(),
    note: z.string().trim().max(500).optional(),
    productType: z.string().trim().min(2, 'Enter the product name.').max(120),
    whatWentWrong: z.string().trim().min(15, 'Describe what went wrong in at least 15 characters.').max(4000),
    stepsToReproduce: z.string().trim().min(15, 'Write the steps to reproduce in at least 15 characters.').max(4000),
  }),
  z.object({
    type: z.literal('set_developer_brief'),
    productType: z.string().trim().min(2, 'Enter the product name.').max(120),
    whatWentWrong: z.string().trim().min(15, 'Describe what went wrong in at least 15 characters.').max(4000),
    stepsToReproduce: z.string().trim().min(15, 'Write the steps to reproduce in at least 15 characters.').max(4000),
  }),
  z.object({
    type: z.literal('resolve_directly'),
    resolutionSummary: z.string().trim().min(10, 'Enter a resolution note of at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('mark_resolved'),
    resolutionSummary: z.string().trim().min(10, 'Explain why this is resolved, in at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('mark_blocked'),
    blockedReason: z.string().trim().min(10, 'Blocked reason must be at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('submit_to_testing'),
    background: z.string().trim().min(15, 'Describe the background in at least 15 characters.').max(4000),
    context: z.string().trim().min(15, 'Describe the context in at least 15 characters.').max(4000),
    stepsToTest: z.string().trim().min(15, 'Write the steps to test in at least 15 characters.').max(4000),
    acceptanceCriteria: z.string().trim().min(15, 'Write the acceptance criteria in at least 15 characters.').max(4000),
  }),
  z.object({
    type: z.literal('update_fix_document'),
    documentId: z.string().uuid('Choose a fix document.'),
    background: z.string().trim().min(15, 'Describe the background in at least 15 characters.').max(4000),
    context: z.string().trim().min(15, 'Describe the context in at least 15 characters.').max(4000),
    stepsToTest: z.string().trim().min(15, 'Write the steps to test in at least 15 characters.').max(4000),
    acceptanceCriteria: z.string().trim().min(15, 'Write the acceptance criteria in at least 15 characters.').max(4000),
  }),
  z.object({
    type: z.literal('qa_review'),
    verdict: z.enum(['PASS', 'FAIL'], { errorMap: () => ({ message: 'Choose PASS or FAIL.' }) }),
    fixDocumentId: z.string().uuid('Choose a fix document.'),
    overallResult: z.enum(['PASS', 'FAIL', 'UNCERTAIN'], { errorMap: () => ({ message: 'Choose PASS, FAIL, or UNCERTAIN.' }) }),
    overallSummary: z.string().trim().min(10, 'Write an overall summary of at least 10 characters.').max(4000),
    nextSteps: z.string().trim().max(4000).optional(),
    cases: z.array(testCaseSchema).min(1, 'Add at least one test case.').max(30),
  }),
  z.object({
    type: z.literal('update_qa_result'),
    resultId: z.string().uuid('Choose a QA result.'),
    fixDocumentId: z.string().uuid('Choose a fix document.'),
    overallResult: z.enum(['PASS', 'FAIL', 'UNCERTAIN'], { errorMap: () => ({ message: 'Choose PASS, FAIL, or UNCERTAIN.' }) }),
    overallSummary: z.string().trim().min(10, 'Write an overall summary of at least 10 characters.').max(4000),
    nextSteps: z.string().trim().max(4000).optional(),
    cases: z.array(testCaseSchema).min(1, 'Add at least one test case.').max(30),
  }),
  z.object({
    type: z.literal('mark_deployed'),
    deploymentNotes: z.string().trim().min(5, 'Add a deployment note of at least 5 characters.').max(2000),
  }),
  z.object({
    type: z.literal('confirm_acceptance'),
    resolutionSummary: z.string().trim().min(10, 'Enter a resolution note of at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('confirm_silence'),
    resolutionSummary: z.string().trim().min(10, 'Enter a resolution note of at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('reject_fix'),
    rejectionReason: z.string().trim().min(10, 'Enter a rejection reason of at least 10 characters.').max(2000),
  }),
  z.object({
    type: z.literal('spawn_followup'),
    title: z.string().trim().min(5, 'Give the follow-up a title of at least 5 characters.').max(200),
    description: z.string().trim().min(15, 'Describe the edge case in at least 15 characters.').max(8000),
    priority: prioritySchema.optional(),
  }),
]);

export type ActionInput = z.infer<typeof actionSchema>;
