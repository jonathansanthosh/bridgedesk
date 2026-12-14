import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function asyncRoute(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((issue) => issue.message).join(' '));
  }
  return parsed.data;
}

export function mapDbError(error: { message?: string; code?: string }): HttpError {
  const message = error.message || 'Database error';
  console.error('Database error:', error.code, message);
  if (message.includes('chk_blocked_requires_reason')) {
    return new HttpError(400, 'A blocked reason of at least 10 characters is required.');
  }
  if (message.includes('chk_testing_requires_fix_doc')) {
    return new HttpError(400, 'A fix document is required before this stage.');
  }
  if (message.includes('chk_fix_doc_')) {
    return new HttpError(400, 'Each part of the fix document needs at least 15 characters.');
  }
  if (message.includes('chk_qa_next_steps')) {
    return new HttpError(400, 'A failed or uncertain suite needs next steps of at least 10 characters.');
  }
  if (message.includes('max_failed_test_suites') && (message.toLowerCase().includes('does not exist') || message.toLowerCase().includes('schema cache'))) {
    return new HttpError(500, 'Apply migrations/0009_failed_suite_sla.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.includes('resolution_at_risk_days') && (message.toLowerCase().includes('does not exist') || message.toLowerCase().includes('schema cache'))) {
    return new HttpError(500, 'Apply migrations/0010_resolution_at_risk.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.includes('invalid input value for enum qa_verdict')) {
    return new HttpError(500, 'Apply migrations/0008_qa_overall_result.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if ((message.includes('test_result_qa') || message.includes('test_case_results')) && (message.toLowerCase().includes('does not exist') || message.toLowerCase().includes('schema cache'))) {
    return new HttpError(500, 'Apply migrations/0007_test_result_qa.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.includes('fix_documents') && (message.toLowerCase().includes('does not exist') || message.toLowerCase().includes('schema cache'))) {
    return new HttpError(500, 'Apply migrations/0006_fix_documents.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.includes('requires a developer assignee')) {
    return new HttpError(400, 'This stage can only be assigned to a developer.');
  }
  if (message.includes('requires a support_qa assignee')) {
    return new HttpError(400, 'This stage can only be assigned to a support / QA user.');
  }
  if (message.includes('chk_pool_stages') || message.includes('tickets_check')) {
    return new HttpError(400, 'That change breaks the ownership rules for this stage.');
  }
  if (error.code === '23505') {
    return new HttpError(409, 'That record already exists.');
  }
  if (message.includes('chk_what_went_wrong_length')) {
    return new HttpError(400, 'Describe what went wrong in at least 15 characters.');
  }
  if (message.includes('chk_steps_to_reproduce_length')) {
    return new HttpError(400, 'Write the steps to reproduce in at least 15 characters.');
  }
  if (message.includes('chk_product_type_length')) {
    return new HttpError(400, 'Name the product in at least 2 characters.');
  }
  if (message.includes('company_name') || message.includes('company_role')) {
    return new HttpError(500, 'Apply migrations/0005_customer_company.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.includes('product_type') || message.includes('what_went_wrong') || message.includes('steps_to_reproduce')) {
    return new HttpError(500, 'Apply migrations/0003_ticket_brief.sql in the Supabase SQL editor. Do not re-run 0001.');
  }
  if (message.toLowerCase().includes('schema cache') || message.toLowerCase().includes('does not exist')) {
    return new HttpError(500, 'The database schema is not ready. Apply the SQL files in migrations/ in order. Do not re-run 0001 if the tables already exist.');
  }
  return new HttpError(500, 'The database rejected that request.');
}
