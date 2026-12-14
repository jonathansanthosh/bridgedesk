-- Days before the resolution limit when an open ticket becomes SLA at risk,
-- plus a backlog ticket that already sits inside that window.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.
-- Run this after migrations/0009_failed_suite_sla.sql.

ALTER TABLE sla_settings
    ADD COLUMN IF NOT EXISTS resolution_at_risk_days INTEGER NOT NULL DEFAULT 4;

ALTER TABLE sla_settings DROP CONSTRAINT IF EXISTS chk_resolution_at_risk_days;
ALTER TABLE sla_settings
    ADD CONSTRAINT chk_resolution_at_risk_days CHECK (resolution_at_risk_days >= 1);

UPDATE sla_settings
SET resolution_at_risk_days = 4
WHERE id = 1 AND resolution_at_risk_days IS NULL;

INSERT INTO tickets (
    id, title, description, product_area, product_type, priority,
    customer_id, stage, responsible_team, assignee_id,
    what_went_wrong, steps_to_reproduce,
    stage_entered_at, created_at
)
SELECT
    'T-114',
    'Quarterly tax packet is still open ahead of the resolution limit',
    'The quarterly tax packet has been open long enough to be inside the at-risk window, and it is not old enough to breach the 20-day resolution limit.',
    'Billing',
    'Tax packet',
    'P2',
    '11111111-1111-1111-1111-111111111101',
    'Backlog',
    'developer',
    NULL,
    'The quarterly tax packet never finishes building once the tax table is included.',
    'Open Billing, start a quarterly tax packet, and wait for the file. It stays on the building screen.',
    NOW() - INTERVAL '2 days',
    NOW() - INTERVAL '18 days'
WHERE NOT EXISTS (SELECT 1 FROM tickets WHERE id = 'T-114');

INSERT INTO ticket_messages (ticket_id, author_id, body, is_internal_note, created_at)
SELECT
    'T-114',
    '11111111-1111-1111-1111-111111111101',
    'The quarterly tax packet has been sitting unfinished, and the filing date is getting close.',
    FALSE,
    NOW() - INTERVAL '18 days'
WHERE NOT EXISTS (
    SELECT 1 FROM ticket_messages
    WHERE ticket_id = 'T-114' AND body LIKE 'The quarterly tax packet has been sitting unfinished%'
);

INSERT INTO ticket_ownership_history (
    ticket_id, from_stage, to_stage, from_team, to_team,
    from_assignee_id, to_assignee_id, changed_by_id, transition_note, started_at, ended_at
)
SELECT
    'T-114',
    'New'::ticket_stage,
    'Backlog'::ticket_stage,
    'support_qa'::responsible_team,
    'developer'::responsible_team,
    '11111111-1111-1111-1111-111111111102'::uuid,
    NULL,
    '11111111-1111-1111-1111-111111111102'::uuid,
    'Escalated to developer backlog',
    NOW() - INTERVAL '2 days',
    NULL
WHERE NOT EXISTS (
    SELECT 1 FROM ticket_ownership_history
    WHERE ticket_id = 'T-114' AND transition_note = 'Escalated to developer backlog'
);

SELECT setval(
    'ticket_number_seq',
    GREATEST(
        (SELECT last_value FROM ticket_number_seq),
        (SELECT COALESCE(MAX(NULLIF(regexp_replace(id, '\D', '', 'g'), '')::int), 114) FROM tickets)
    )
);
