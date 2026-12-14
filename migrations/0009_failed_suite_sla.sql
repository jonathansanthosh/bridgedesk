-- SLA limit for failed QA suites, plus a ticket that is already at that limit.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.
-- Run this after migrations/0007_test_result_qa.sql.

ALTER TABLE sla_settings
    ADD COLUMN IF NOT EXISTS max_failed_test_suites INTEGER NOT NULL DEFAULT 3;

ALTER TABLE sla_settings DROP CONSTRAINT IF EXISTS chk_max_failed_test_suites;
ALTER TABLE sla_settings
    ADD CONSTRAINT chk_max_failed_test_suites CHECK (max_failed_test_suites >= 1);

UPDATE sla_settings
SET max_failed_test_suites = 3
WHERE id = 1 AND max_failed_test_suites IS NULL;

INSERT INTO tickets (
    id, title, description, product_area, product_type, priority,
    customer_id, stage, responsible_team, assignee_id, last_fix_developer_id,
    what_went_wrong, steps_to_reproduce, fix_documentation,
    stage_entered_at, picked_up_at, created_at
)
SELECT
    'T-113',
    'Checkout receipt email still drops the tax line',
    'The receipt email leaves out the tax line after three attempts to fix the template.',
    'Billing',
    'Checkout receipts',
    'P2',
    '11111111-1111-1111-1111-111111111101',
    'In Progress',
    'developer',
    '11111111-1111-1111-1111-111111111104',
    '11111111-1111-1111-1111-111111111104',
    'The tax line is missing from the checkout receipt email after the order total is calculated.',
    'Place a taxed order, open the receipt email, and compare the tax line with the checkout total.',
    'The third template change still omitted the tax line when the order used a regional rate.',
    NOW() - INTERVAL '1 day',
    NOW() - INTERVAL '3 days',
    NOW() - INTERVAL '4 days'
WHERE NOT EXISTS (SELECT 1 FROM tickets WHERE id = 'T-113');

INSERT INTO ticket_messages (ticket_id, author_id, body, is_internal_note, created_at)
SELECT
    'T-113',
    '11111111-1111-1111-1111-111111111101',
    'The receipt email still has no tax line, so our books do not match the charge.',
    FALSE,
    NOW() - INTERVAL '4 days'
WHERE NOT EXISTS (
    SELECT 1 FROM ticket_messages
    WHERE ticket_id = 'T-113' AND body LIKE 'The receipt email still has no tax line%'
);

INSERT INTO fix_documents (ticket_id, version, author_id, background, context, steps_to_test, acceptance_criteria, created_at, updated_at)
SELECT
    'T-113',
    v.version,
    '11111111-1111-1111-1111-111111111104',
    v.background,
    v.context,
    v.steps_to_test,
    v.acceptance_criteria,
    NOW() - v.age,
    NOW() - v.age
FROM (VALUES
    (1, 'The receipt template printed the merchandise total and skipped tax.'::text,
        'Add the tax row under the merchandise total.'::text,
        'Place a taxed order and open the receipt email.'::text,
        'Pass when the email shows a tax line. Fail when the tax line is missing.'::text,
        INTERVAL '3 days'),
    (2, 'The tax row was added, but a regional rate still produced a blank amount.'::text,
        'Fill the tax amount from the regional rate instead of leaving it blank.'::text,
        'Place an order that uses a regional tax rate and open the receipt email.'::text,
        'Pass when the tax amount is filled in. Fail when the amount is blank.'::text,
        INTERVAL '2 days'),
    (3, 'The regional amount was filled, but the line disappeared when the rate was not the default.'::text,
        'Keep the tax line for every rate, including rates other than the default.'::text,
        'Place one default-rate order and one regional-rate order, then open both emails.'::text,
        'Pass when both emails show the tax line. Fail when either email drops it.'::text,
        INTERVAL '1 day')
) AS v(version, background, context, steps_to_test, acceptance_criteria, age)
WHERE NOT EXISTS (
    SELECT 1 FROM fix_documents WHERE ticket_id = 'T-113' AND version = v.version
);

INSERT INTO test_result_qa (
    fix_document_id, ticket_id, tester_id, overall_result, overall_summary, next_steps, created_at, updated_at
)
SELECT
    f.id,
    'T-113',
    '11111111-1111-1111-1111-111111111103',
    'FAIL',
    q.summary,
    q.next_steps,
    f.created_at,
    f.created_at
FROM fix_documents f
JOIN (VALUES
    (1, 'The tax line was still missing from the receipt email.'::text,
        'Put the tax line back in the template and submit a new fix document.'::text),
    (2, 'The tax line was present, but the regional amount was blank.'::text,
        'Fill the tax amount for regional rates and submit a new fix document.'::text),
    (3, 'The default-rate email was correct, and the regional-rate email dropped the tax line.'::text,
        'Keep the tax line for non-default rates and submit a new fix document.'::text)
) AS q(version, summary, next_steps) ON q.version = f.version
WHERE f.ticket_id = 'T-113'
  AND NOT EXISTS (SELECT 1 FROM test_result_qa t WHERE t.fix_document_id = f.id);

INSERT INTO test_case_results (
    test_result_qa_id, major_number, minor_number, title, testing_steps, acceptance_criteria, actual_result, evaluation, note
)
SELECT
    t.id,
    1,
    1,
    'Tax line on the receipt',
    f.steps_to_test,
    f.acceptance_criteria,
    t.overall_summary,
    'FAIL',
    NULL
FROM test_result_qa t
JOIN fix_documents f ON f.id = t.fix_document_id
WHERE t.ticket_id = 'T-113'
  AND NOT EXISTS (SELECT 1 FROM test_case_results c WHERE c.test_result_qa_id = t.id);

INSERT INTO ticket_ownership_history (
    ticket_id, from_stage, to_stage, from_team, to_team,
    from_assignee_id, to_assignee_id, changed_by_id, transition_note, started_at, ended_at
)
SELECT
    'T-113', h.from_stage::ticket_stage, h.to_stage::ticket_stage, h.from_team::responsible_team, h.to_team::responsible_team,
    h.from_assignee, h.to_assignee, h.changed_by, h.note, NOW() - h.started, h.ended
FROM (VALUES
    (NULL::text, 'New', NULL::text, 'support_qa', NULL::uuid, '11111111-1111-1111-1111-111111111102'::uuid, '11111111-1111-1111-1111-111111111101'::uuid, 'Customer submitted ticket', INTERVAL '4 days', NOW() - INTERVAL '3 days 12 hours'),
    ('New', 'Backlog', 'support_qa', 'developer', '11111111-1111-1111-1111-111111111102'::uuid, NULL::uuid, '11111111-1111-1111-1111-111111111102'::uuid, 'Escalated to developer backlog', INTERVAL '3 days 12 hours', NOW() - INTERVAL '3 days'),
    ('Backlog', 'In Progress', 'developer', 'developer', NULL::uuid, '11111111-1111-1111-1111-111111111104'::uuid, '11111111-1111-1111-1111-111111111104'::uuid, 'Picked up by Riley Chen', INTERVAL '3 days', NULL::timestamptz)
) AS h(from_stage, to_stage, from_team, to_team, from_assignee, to_assignee, changed_by, note, started, ended)
WHERE NOT EXISTS (
    SELECT 1 FROM ticket_ownership_history
    WHERE ticket_id = 'T-113' AND transition_note = h.note
);

SELECT setval(
    'ticket_number_seq',
    GREATEST(
        (SELECT last_value FROM ticket_number_seq),
        (SELECT COALESCE(MAX(NULLIF(regexp_replace(id, '\D', '', 'g'), '')::int), 113) FROM tickets)
    )
);
