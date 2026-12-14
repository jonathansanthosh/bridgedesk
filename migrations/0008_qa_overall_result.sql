-- Let a QA suite be PASS, FAIL, or UNCERTAIN, and require next steps for FAIL and UNCERTAIN.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.
-- Run this after migrations/0007_test_result_qa.sql.

ALTER TABLE test_result_qa DROP CONSTRAINT IF EXISTS chk_qa_next_steps;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'test_result_qa'
          AND column_name = 'overall_result'
          AND udt_name = 'qa_verdict'
    ) THEN
        ALTER TABLE test_result_qa
            ALTER COLUMN overall_result TYPE test_evaluation
            USING overall_result::text::test_evaluation;
    END IF;
END $$;

ALTER TABLE test_result_qa DROP CONSTRAINT IF EXISTS chk_qa_next_steps;
ALTER TABLE test_result_qa ADD CONSTRAINT chk_qa_next_steps CHECK (
    (overall_result = 'PASS' AND next_steps IS NULL)
    OR (overall_result IN ('FAIL', 'UNCERTAIN') AND next_steps IS NOT NULL AND char_length(btrim(next_steps)) >= 10)
);
