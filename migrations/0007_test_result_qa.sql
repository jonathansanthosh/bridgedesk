-- One QA result per fix document, plus the test cases inside that result.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.

DO $$ BEGIN
    CREATE TYPE test_evaluation AS ENUM ('PASS', 'FAIL', 'UNCERTAIN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS test_result_qa (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fix_document_id     UUID NOT NULL UNIQUE REFERENCES fix_documents(id) ON DELETE CASCADE,
    ticket_id           VARCHAR(20) NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    tester_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    overall_result      qa_verdict NOT NULL,
    overall_summary     TEXT NOT NULL,
    next_steps          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_qa_summary_length CHECK (char_length(btrim(overall_summary)) >= 10),
    CONSTRAINT chk_qa_next_steps CHECK (
        (overall_result = 'PASS' AND next_steps IS NULL)
        OR (overall_result = 'FAIL' AND next_steps IS NOT NULL AND char_length(btrim(next_steps)) >= 10)
    )
);

CREATE INDEX IF NOT EXISTS idx_test_result_qa_ticket ON test_result_qa(ticket_id);

CREATE TABLE IF NOT EXISTS test_case_results (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_result_qa_id     UUID NOT NULL REFERENCES test_result_qa(id) ON DELETE CASCADE,
    major_number          INTEGER NOT NULL CHECK (major_number >= 1),
    minor_number          INTEGER NOT NULL CHECK (minor_number >= 1),
    title                 TEXT NOT NULL,
    testing_steps         TEXT NOT NULL,
    acceptance_criteria   TEXT NOT NULL,
    actual_result         TEXT NOT NULL,
    evaluation            test_evaluation NOT NULL,
    note                  TEXT,
    CONSTRAINT chk_case_title CHECK (char_length(btrim(title)) >= 3),
    CONSTRAINT chk_case_steps CHECK (char_length(btrim(testing_steps)) >= 10),
    CONSTRAINT chk_case_acceptance CHECK (char_length(btrim(acceptance_criteria)) >= 10),
    CONSTRAINT chk_case_actual CHECK (char_length(btrim(actual_result)) >= 5),
    UNIQUE (test_result_qa_id, major_number, minor_number)
);

-- Pair each existing QA run with the fix document of the same version.
INSERT INTO test_result_qa (
    fix_document_id, ticket_id, tester_id, overall_result, overall_summary, next_steps, created_at, updated_at
)
SELECT
    f.id,
    f.ticket_id,
    q.tester_id,
    q.verdict,
    CASE
        WHEN char_length(btrim(q.qa_notes)) >= 10 THEN btrim(q.qa_notes)
        ELSE btrim(q.qa_notes) || ' Recorded during QA.'
    END,
    CASE
        WHEN q.verdict = 'FAIL' THEN 'Fix the failed checks described in the actual result, then submit a new fix document.'
        ELSE NULL
    END,
    q.tested_at,
    q.tested_at
FROM qa_test_runs q
JOIN fix_documents f ON f.ticket_id = q.ticket_id AND f.version = q.run_number
WHERE NOT EXISTS (SELECT 1 FROM test_result_qa t WHERE t.fix_document_id = f.id);

INSERT INTO test_case_results (
    test_result_qa_id, major_number, minor_number, title, testing_steps, acceptance_criteria, actual_result, evaluation, note
)
SELECT
    t.id,
    1,
    1,
    'Primary check',
    CASE
        WHEN char_length(btrim(f.steps_to_test)) >= 10 THEN btrim(f.steps_to_test)
        ELSE 'Follow the steps on fix document v' || f.version::text || '.'
    END,
    CASE
        WHEN char_length(btrim(f.acceptance_criteria)) >= 10 THEN btrim(f.acceptance_criteria)
        ELSE 'The behavior matches the acceptance criteria on the fix document.'
    END,
    CASE
        WHEN char_length(btrim(t.overall_summary)) >= 5 THEN btrim(t.overall_summary)
        ELSE 'See the overall summary.'
    END,
    t.overall_result::text::test_evaluation,
    NULL
FROM test_result_qa t
JOIN fix_documents f ON f.id = t.fix_document_id
WHERE NOT EXISTS (SELECT 1 FROM test_case_results c WHERE c.test_result_qa_id = t.id);
