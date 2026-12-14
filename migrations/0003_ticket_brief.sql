-- Replaces the single developer_summary column from 0002 with separate fields.
-- Safe to run more than once, and safe if 0002 was never applied.
-- Do not re-run migrations/0001_initial_schema.sql. That file drops every table.

ALTER TABLE tickets
    ADD COLUMN IF NOT EXISTS product_type VARCHAR(120);

ALTER TABLE tickets
    ADD COLUMN IF NOT EXISTS what_went_wrong TEXT;

ALTER TABLE tickets
    ADD COLUMN IF NOT EXISTS steps_to_reproduce TEXT;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'tickets'
          AND column_name = 'developer_summary'
    ) THEN
        UPDATE tickets
        SET what_went_wrong = developer_summary
        WHERE what_went_wrong IS NULL
          AND developer_summary IS NOT NULL
          AND char_length(trim(developer_summary)) >= 15;

        ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_developer_summary_length;
        ALTER TABLE tickets DROP COLUMN developer_summary;
    END IF;
END $$;

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_product_type_length;
ALTER TABLE tickets
    ADD CONSTRAINT chk_product_type_length
    CHECK (product_type IS NULL OR char_length(trim(product_type)) >= 2);

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_what_went_wrong_length;
ALTER TABLE tickets
    ADD CONSTRAINT chk_what_went_wrong_length
    CHECK (what_went_wrong IS NULL OR char_length(trim(what_went_wrong)) >= 15);

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_steps_to_reproduce_length;
ALTER TABLE tickets
    ADD CONSTRAINT chk_steps_to_reproduce_length
    CHECK (steps_to_reproduce IS NULL OR char_length(trim(steps_to_reproduce)) >= 15);

COMMENT ON COLUMN tickets.product_type IS
    'The product this ticket is about. Set by the customer, alongside product area.';
COMMENT ON COLUMN tickets.what_went_wrong IS
    'What failed. Written or confirmed when support escalates the ticket to the developer team. Hidden from the customer.';
COMMENT ON COLUMN tickets.steps_to_reproduce IS
    'How to reproduce the failure. Written or confirmed when support escalates to the developer team. Hidden from the customer.';
