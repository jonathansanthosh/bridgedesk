-- ============================================================================
-- Migration: 0001_initial_schema.sql
-- Product:   Unified Customer <-> Support/QA <-> Developer Workflow Platform
-- Dialect:   PostgreSQL 15+ (Idempotent: safe to re-run on existing dev DBs)
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. CLEAN TEARDOWN (Removes prior schema objects if re-running migration)
-- ----------------------------------------------------------------------------

-- Drop current schema tables & sequences if present
DROP TABLE IF EXISTS ticket_ownership_history CASCADE;
DROP TABLE IF EXISTS qa_test_runs CASCADE;
DROP TABLE IF EXISTS ticket_messages CASCADE;
DROP TABLE IF EXISTS tickets CASCADE;
DROP TABLE IF EXISTS sla_settings CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP SEQUENCE IF EXISTS ticket_number_seq CASCADE;

-- Drop prior schema tables & sequences if present from earlier iteration
DROP TABLE IF EXISTS audit_events CASCADE;
DROP TABLE IF EXISTS telemetry_records CASCADE;
DROP TABLE IF EXISTS customer_reports CASCADE;
DROP TABLE IF EXISTS work_items CASCADE;
DROP TABLE IF EXISTS module_routing_rules CASCADE;
DROP TABLE IF EXISTS system_config CASCADE;
DROP TABLE IF EXISTS tenants CASCADE;
DROP SEQUENCE IF EXISTS work_item_seq CASCADE;
DROP SEQUENCE IF EXISTS customer_report_seq CASCADE;

-- Drop functions if present
DROP FUNCTION IF EXISTS validate_ticket_assignee_role() CASCADE;
DROP FUNCTION IF EXISTS prevent_history_delete() CASCADE;
DROP FUNCTION IF EXISTS prevent_audit_mutation() CASCADE;
DROP FUNCTION IF EXISTS set_updated_at() CASCADE;

-- Drop custom enum types if present
DROP TYPE IF EXISTS qa_verdict CASCADE;
DROP TYPE IF EXISTS ticket_stage CASCADE;
DROP TYPE IF EXISTS ticket_priority CASCADE;
DROP TYPE IF EXISTS responsible_team CASCADE;
DROP TYPE IF EXISTS user_role CASCADE;
DROP TYPE IF EXISTS sla_tier CASCADE;
DROP TYPE IF EXISTS module_name CASCADE;
DROP TYPE IF EXISTS customer_urgency CASCADE;
DROP TYPE IF EXISTS intent_category CASCADE;
DROP TYPE IF EXISTS workflow_stage CASCADE;
DROP TYPE IF EXISTS priority_level CASCADE;
DROP TYPE IF EXISTS pipeline_layer CASCADE;
DROP TYPE IF EXISTS pipeline_mode CASCADE;

-- ----------------------------------------------------------------------------
-- 1. ENUMERATED TYPES (Strict Deterministic Domain Rules)
-- ----------------------------------------------------------------------------

CREATE TYPE user_role AS ENUM (
    'customer',
    'support_qa',
    'developer',
    'admin'
);

CREATE TYPE responsible_team AS ENUM (
    'support_qa',
    'developer',
    'none'
);

CREATE TYPE ticket_priority AS ENUM (
    'P0',
    'P1',
    'P2',
    'P3'
);

CREATE TYPE ticket_stage AS ENUM (
    'New',
    'Backlog',
    'In Progress',
    'Blocked',
    'Testing',
    'Ready to Deploy',
    'Deployed',
    'Done'
);

CREATE TYPE qa_verdict AS ENUM (
    'PASS',
    'FAIL'
);

-- ----------------------------------------------------------------------------
-- 2. AUTHENTICATION, ROLES & ADMIN SLA SETTINGS
-- ----------------------------------------------------------------------------

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name       VARCHAR(120) NOT NULL,
    email           VARCHAR(180) UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    role            user_role NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      VARCHAR(255) UNIQUE NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Singleton Admin SLA & Per-Stage Delay Configuration (FR-4.4 & FR-4.5)
CREATE TABLE sla_settings (
    id                              SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    max_total_resolution_days       INTEGER NOT NULL DEFAULT 20 CHECK (max_total_resolution_days >= 1),
    max_testing_days                INTEGER NOT NULL DEFAULT 5  CHECK (max_testing_days >= 1),
    max_in_progress_days            INTEGER NOT NULL DEFAULT 10 CHECK (max_in_progress_days >= 1),
    max_blocked_days                INTEGER NOT NULL DEFAULT 3  CHECK (max_blocked_days >= 1),
    deployed_acceptance_window_days INTEGER NOT NULL DEFAULT 7  CHECK (deployed_acceptance_window_days >= 1),
    updated_by                      UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. CORE UNIFIED TICKET TABLE (8-State Deterministic State Machine)
-- ----------------------------------------------------------------------------

CREATE SEQUENCE ticket_number_seq START WITH 101 INCREMENT BY 1;

CREATE TABLE tickets (
    id                      VARCHAR(20) PRIMARY KEY DEFAULT ('T-' || nextval('ticket_number_seq')::TEXT),
    title                   VARCHAR(200) NOT NULL,
    description             TEXT NOT NULL,
    product_area            VARCHAR(80) NOT NULL DEFAULT 'General',
    priority                ticket_priority NOT NULL DEFAULT 'P2',

    -- Customer & Parent Edge-Case Linkage (FR-2.1 & FR-2.7)
    customer_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    parent_ticket_id        VARCHAR(20) REFERENCES tickets(id) ON DELETE SET NULL,

    -- Current Workflow State & Team-Pool Ownership (FR-2.1 to FR-2.8)
    stage                   ticket_stage NOT NULL DEFAULT 'New',
    responsible_team        responsible_team NOT NULL DEFAULT 'support_qa',
    assignee_id             UUID REFERENCES users(id) ON DELETE SET NULL,
    last_fix_developer_id   UUID REFERENCES users(id) ON DELETE SET NULL,

    -- Stage-Specific Documentation & Guard Fields
    blocked_reason          TEXT,
    blocked_at              TIMESTAMPTZ,
    fix_documentation       TEXT,
    deployment_notes        TEXT,
    resolution_summary      TEXT,

    -- Key Lifecycle Timestamps (FR-3.1 & FR-3.2)
    stage_entered_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    picked_up_at            TIMESTAMPTZ,
    deployed_at             TIMESTAMPTZ,
    closed_at               TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Deterministic Database Guards
    CONSTRAINT chk_blocked_requires_reason CHECK (
        stage <> 'Blocked'
        OR (blocked_reason IS NOT NULL AND char_length(trim(blocked_reason)) >= 10)
    ),
    CONSTRAINT chk_testing_requires_fix_doc CHECK (
        stage NOT IN ('Testing', 'Ready to Deploy', 'Deployed')
        OR (fix_documentation IS NOT NULL AND char_length(trim(fix_documentation)) >= 15)
    ),
    CONSTRAINT chk_pool_stages_have_right_team CHECK (
        (stage = 'New'             AND responsible_team = 'support_qa') OR
        (stage = 'Backlog'         AND responsible_team = 'developer'  AND assignee_id IS NULL) OR
        (stage = 'In Progress'     AND responsible_team = 'developer'  AND assignee_id IS NOT NULL) OR
        (stage = 'Blocked'         AND responsible_team = 'developer'  AND assignee_id IS NOT NULL) OR
        (stage = 'Testing'         AND responsible_team = 'support_qa') OR
        (stage = 'Ready to Deploy' AND responsible_team = 'developer'  AND assignee_id IS NOT NULL) OR
        (stage = 'Deployed'        AND responsible_team = 'support_qa') OR
        (stage = 'Done'            AND responsible_team = 'none'       AND assignee_id IS NULL)
    )
);

-- ----------------------------------------------------------------------------
-- 4. CRM CONVERSATION THREAD & INTERNAL COLLABORATION NOTES (FR-4.1)
-- ----------------------------------------------------------------------------

CREATE TABLE ticket_messages (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id           VARCHAR(20) NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    author_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    body                TEXT NOT NULL CHECK (char_length(trim(body)) >= 1),
    is_internal_note    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. QA VERIFICATION MODULE HISTORY (FR-2.5 & FR-4.3)
-- ----------------------------------------------------------------------------

CREATE TABLE qa_test_runs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id           VARCHAR(20) NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    run_number          INTEGER NOT NULL CHECK (run_number >= 1),
    tester_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    developer_id        UUID REFERENCES users(id) ON DELETE SET NULL,
    verdict             qa_verdict NOT NULL,
    qa_notes            TEXT NOT NULL CHECK (char_length(trim(qa_notes)) >= 5),
    fix_doc_snapshot    TEXT NOT NULL,
    tested_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (ticket_id, run_number)
);

-- ----------------------------------------------------------------------------
-- 6. IMMUTABLE OWNERSHIP & STAGE DURATION LEDGER (FR-3.1 & FR-3.2)
-- ----------------------------------------------------------------------------

CREATE TABLE ticket_ownership_history (
    id                  BIGSERIAL PRIMARY KEY,
    ticket_id           VARCHAR(20) NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    from_stage          ticket_stage,
    to_stage            ticket_stage NOT NULL,
    from_team           responsible_team,
    to_team             responsible_team NOT NULL,
    from_assignee_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    to_assignee_id      UUID REFERENCES users(id) ON DELETE SET NULL,
    changed_by_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    transition_note     TEXT,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at            TIMESTAMPTZ,
    duration_seconds    INTEGER GENERATED ALWAYS AS (
        CASE
            WHEN ended_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (ended_at - started_at))::INTEGER)
            ELSE NULL
        END
    ) STORED
);

-- ----------------------------------------------------------------------------
-- 7. TRIGGERS FOR ROLE-POOL INTEGRITY, AUDIT IMMUTABILITY & TIMESTAMPS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION validate_ticket_assignee_role()
RETURNS TRIGGER AS $$
DECLARE
    v_role user_role;
BEGIN
    IF NEW.assignee_id IS NOT NULL THEN
        SELECT role INTO v_role FROM users WHERE id = NEW.assignee_id;
        IF v_role IS NULL THEN
            RAISE EXCEPTION 'Assigned user % does not exist.', NEW.assignee_id;
        END IF;
        IF NEW.responsible_team = 'developer' AND v_role <> 'developer' THEN
            RAISE EXCEPTION 'Stage % requires a developer assignee, got role %.', NEW.stage, v_role;
        END IF;
        IF NEW.responsible_team = 'support_qa' AND v_role <> 'support_qa' THEN
            RAISE EXCEPTION 'Stage % requires a support_qa assignee, got role %.', NEW.stage, v_role;
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND (OLD.stage IS DISTINCT FROM NEW.stage) THEN
        NEW.stage_entered_at = NOW();
    END IF;

    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_ticket_assignee
    BEFORE INSERT OR UPDATE ON tickets
    FOR EACH ROW EXECUTE FUNCTION validate_ticket_assignee_role();

CREATE OR REPLACE FUNCTION prevent_history_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'ticket_ownership_history records cannot be deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_no_delete_ownership_history
    BEFORE DELETE ON ticket_ownership_history
    FOR EACH ROW EXECUTE FUNCTION prevent_history_delete();

-- ----------------------------------------------------------------------------
-- 8. INDEXES FOR KANBAN FILTERING, CRM THREADS & SLA DASHBOARD QUERIES
-- ----------------------------------------------------------------------------

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX idx_tickets_stage_priority ON tickets(stage, priority);
CREATE INDEX idx_tickets_responsible_team ON tickets(responsible_team, stage);
CREATE INDEX idx_tickets_assignee_id ON tickets(assignee_id);
CREATE INDEX idx_tickets_customer_id ON tickets(customer_id);
CREATE INDEX idx_tickets_parent_ticket_id ON tickets(parent_ticket_id);
CREATE INDEX idx_tickets_stage_entered_at ON tickets(stage, stage_entered_at);
CREATE INDEX idx_ticket_messages_ticket_created ON ticket_messages(ticket_id, created_at ASC);
CREATE INDEX idx_qa_test_runs_ticket_run ON qa_test_runs(ticket_id, run_number ASC);
CREATE INDEX idx_ownership_history_ticket ON ticket_ownership_history(ticket_id, started_at ASC);

-- ----------------------------------------------------------------------------
-- 9. INITIAL SEED DATA (Users, Default SLA Config & Sample Lifecycle Tickets)
-- ----------------------------------------------------------------------------

INSERT INTO users (id, full_name, email, password_hash, role) VALUES
    ('11111111-1111-1111-1111-111111111101', 'Alex Rivera (Customer)',     'customer@demo.io',  'demo_hash_customer',  'customer'),
    ('11111111-1111-1111-1111-111111111102', 'Sam Patel (Support/QA)',     'support@demo.io',   'demo_hash_support',   'support_qa'),
    ('11111111-1111-1111-1111-111111111103', 'Jordan Lee (Support/QA)',    'qa@demo.io',        'demo_hash_qa',        'support_qa'),
    ('11111111-1111-1111-1111-111111111104', 'Riley Chen (Developer)',     'dev@demo.io',       'demo_hash_dev',       'developer'),
    ('11111111-1111-1111-1111-111111111105', 'Casey Brooks (Developer)',   'dev2@demo.io',      'demo_hash_dev2',      'developer'),
    ('11111111-1111-1111-1111-111111111106', 'Taylor Morgan (Admin)',      'admin@demo.io',     'demo_hash_admin',     'admin');

INSERT INTO sla_settings (
    id, max_total_resolution_days, max_testing_days,
    max_in_progress_days, max_blocked_days, deployed_acceptance_window_days, updated_by
) VALUES (
    1, 20, 5, 10, 3, 7, '11111111-1111-1111-1111-111111111106'
);

INSERT INTO tickets (
    id, title, description, product_area, priority,
    customer_id, stage, responsible_team, assignee_id, last_fix_developer_id,
    blocked_reason, fix_documentation, stage_entered_at, picked_up_at, created_at
) VALUES
(
    'T-101',
    'Invoice PDF downloads show $0.02 tax rounding mismatch',
    'When generating multi-line invoices with 8.25% tax, the downloaded PDF total differs by two cents from the ledger total.',
    'Billing', 'P2',
    '11111111-1111-1111-1111-111111111101',
    'New', 'support_qa', NULL, NULL,
    NULL, NULL, NOW() - INTERVAL '4 hours', NULL, NOW() - INTERVAL '4 hours'
),
(
    'T-102',
    'CSV export fails with timeout on >90-day date range',
    'Selecting more than 90 days in Reports and clicking Export CSV hangs and returns HTTP 504.',
    'Reporting', 'P1',
    '11111111-1111-1111-1111-111111111101',
    'Backlog', 'developer', NULL, NULL,
    NULL, NULL, NOW() - INTERVAL '1 day', NULL, NOW() - INTERVAL '2 days'
),
(
    'T-103',
    'Webhook signature verification rejects valid v2 payloads',
    'Customer webhooks fail intermittently when trailing newline characters appear in raw request body.',
    'Webhooks', 'P1',
    '11111111-1111-1111-1111-111111111101',
    'In Progress', 'developer', '11111111-1111-1111-1111-111111111104', '11111111-1111-1111-1111-111111111104',
    NULL, NULL, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '3 days'
),
(
    'T-104',
    'OAuth token refresh fails against legacy enterprise IdP',
    'Enterprise tenant encounters 401 on refresh token rotation due to upstream vendor sandbox outage.',
    'Authentication', 'P1',
    '11111111-1111-1111-1111-111111111101',
    'Blocked', 'developer', '11111111-1111-1111-1111-111111111105', '11111111-1111-1111-1111-111111111105',
    'Waiting on vendor sandbox credentials and updated IdP metadata XML from customer IT.',
    NULL, NOW() - INTERVAL '4 days', NOW() - INTERVAL '5 days', NOW() - INTERVAL '6 days'
),
(
    'T-105',
    'Weekly-to-monthly chart filter resets selected date range',
    'Switching aggregation dropdown from Weekly to Monthly clears custom start/end date filters.',
    'Analytics', 'P2',
    '11111111-1111-1111-1111-111111111101',
    'Testing', 'support_qa', '11111111-1111-1111-1111-111111111103', '11111111-1111-1111-1111-111111111104',
    NULL,
    'Preserved dateRange state in URL query params across aggregation switches. Test: select custom range, toggle Weekly -> Monthly, verify dates remain.',
    NOW() - INTERVAL '6 days', NOW() - INTERVAL '8 days', NOW() - INTERVAL '22 days'
);

SELECT setval('ticket_number_seq', 106, false);

INSERT INTO ticket_messages (ticket_id, author_id, body, is_internal_note, created_at) VALUES
    ('T-103', '11111111-1111-1111-1111-111111111101', 'Our webhook listener rejects roughly 15% of settlement events with Invalid Signature.', FALSE, NOW() - INTERVAL '3 days'),
    ('T-103', '11111111-1111-1111-1111-111111111102', 'Confirmed with customer payload logs—only happens on payloads with trailing CRLF.', TRUE, NOW() - INTERVAL '2 days 18 hours'),
    ('T-105', '11111111-1111-1111-1111-111111111101', 'Every time I switch from Weekly to Monthly view, I have to re-enter my Q3 dates.', FALSE, NOW() - INTERVAL '22 days');

INSERT INTO qa_test_runs (ticket_id, run_number, tester_id, developer_id, verdict, qa_notes, fix_doc_snapshot, tested_at) VALUES
    ('T-105', 1, '11111111-1111-1111-1111-111111111103', '11111111-1111-1111-1111-111111111104', 'FAIL',
     'Date range stayed intact on desktop, but browser back button broke query param sync.',
     'Initial state preservation patch in AnalyticsFilterBar.tsx.', NOW() - INTERVAL '9 days');

INSERT INTO ticket_ownership_history (
    ticket_id, from_stage, to_stage, from_team, to_team,
    from_assignee_id, to_assignee_id, changed_by_id, transition_note, started_at, ended_at
) VALUES
    ('T-105', NULL, 'New', NULL, 'support_qa', NULL, '11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111101', 'Customer submitted ticket', NOW() - INTERVAL '22 days', NOW() - INTERVAL '20 days'),
    ('T-105', 'New', 'Backlog', 'support_qa', 'developer', '11111111-1111-1111-1111-111111111102', NULL, '11111111-1111-1111-1111-111111111102', 'Escalated to developer backlog', NOW() - INTERVAL '20 days', NOW() - INTERVAL '14 days'),
    ('T-105', 'Backlog', 'In Progress', 'developer', 'developer', NULL, '11111111-1111-1111-1111-111111111104', '11111111-1111-1111-1111-111111111104', 'Picked up by Riley Chen', NOW() - INTERVAL '14 days', NOW() - INTERVAL '6 days'),
    ('T-105', 'In Progress', 'Testing', 'developer', 'support_qa', '11111111-1111-1111-1111-111111111104', '11111111-1111-1111-1111-111111111103', '11111111-1111-1111-1111-111111111104', 'Submitted fix documentation to QA', NOW() - INTERVAL '6 days', NULL);

COMMIT;