-- Additive change. Safe to run more than once.
-- Do not re-run migrations/0001_initial_schema.sql. That file drops every table.

ALTER TABLE tickets
    ADD COLUMN IF NOT EXISTS developer_summary TEXT;

ALTER TABLE tickets
    DROP CONSTRAINT IF EXISTS chk_developer_summary_length;

ALTER TABLE tickets
    ADD CONSTRAINT chk_developer_summary_length
    CHECK (
        developer_summary IS NULL
        OR char_length(trim(developer_summary)) >= 15
    );

COMMENT ON COLUMN tickets.developer_summary IS
    'Engineering brief written when support moves the ticket to Backlog. Shown to staff while the ticket is with development. Hidden from the customer.';
