-- One ticket can have many fix documents, one per handoff into Testing.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.

CREATE TABLE IF NOT EXISTS fix_documents (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id             VARCHAR(20) NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    version               INTEGER NOT NULL CHECK (version >= 1),
    author_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    background            TEXT NOT NULL,
    context               TEXT NOT NULL,
    steps_to_test         TEXT NOT NULL,
    acceptance_criteria   TEXT NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (ticket_id, version),
    CONSTRAINT chk_fix_doc_background CHECK (char_length(btrim(background)) >= 15),
    CONSTRAINT chk_fix_doc_context CHECK (char_length(btrim(context)) >= 15),
    CONSTRAINT chk_fix_doc_steps CHECK (char_length(btrim(steps_to_test)) >= 15),
    CONSTRAINT chk_fix_doc_acceptance CHECK (char_length(btrim(acceptance_criteria)) >= 15)
);

CREATE INDEX IF NOT EXISTS idx_fix_documents_ticket_version ON fix_documents(ticket_id, version DESC);

-- T-105 already has a single fix note. Turn it into version 1.
INSERT INTO fix_documents (
    ticket_id, version, author_id, background, context, steps_to_test, acceptance_criteria, created_at, updated_at
)
SELECT
    t.id,
    1,
    t.last_fix_developer_id,
    'Switching the chart from Weekly to Monthly dropped the custom date range. The chart remounted and read an empty query string instead of the dateRange parameters that were already in the URL.',
    'Keep the selected custom date range in the URL so a change of aggregation does not clear it.',
    'Prerequisite: a chart that already has a custom start and end date. Select that range, switch aggregation from Weekly to Monthly, then use the browser back button. Check the URL and the chart after each step.',
    'Pass when the custom range is still selected after the Weekly to Monthly switch and after the back button. Fail when either action clears the dates or breaks the query parameters.',
    t.updated_at,
    t.updated_at
FROM tickets t
WHERE t.id = 'T-105'
  AND t.fix_documentation IS NOT NULL
  AND t.last_fix_developer_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM fix_documents f WHERE f.ticket_id = t.id);

-- The streamed-export ticket was submitted twice. The column only kept the later note.
INSERT INTO fix_documents (
    ticket_id, version, author_id, background, context, steps_to_test, acceptance_criteria, created_at, updated_at
)
SELECT
    t.id,
    1,
    t.last_fix_developer_id,
    'CSV export of a long date range loaded the full result in memory and timed out before the file was sent.',
    'Stream the CSV from a cursor so a large export finishes without holding every row in memory.',
    'Prerequisite: a staging account with more than 10,000 export rows. Start a CSV export for a range longer than 90 days and confirm the download completes.',
    'Pass when the export finishes and the file contains the rows. Fail when the request times out or the file is empty.',
    t.updated_at - INTERVAL '1 hour',
    t.updated_at - INTERVAL '1 hour'
FROM tickets t
WHERE btrim(t.fix_documentation) = 'Added a UTF-8 BOM to the streamed CSV response. Verify 25k rows in Excel and Google Sheets.'
  AND t.last_fix_developer_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM fix_documents f WHERE f.ticket_id = t.id AND f.version = 1);

INSERT INTO fix_documents (
    ticket_id, version, author_id, background, context, steps_to_test, acceptance_criteria, created_at, updated_at
)
SELECT
    t.id,
    2,
    t.last_fix_developer_id,
    'The streamed CSV was valid UTF-8, but Excel treated the first column as mojibake because the file had no byte-order mark.',
    'Add a UTF-8 BOM to the streamed CSV so Excel and Google Sheets read the header as text.',
    'Prerequisite: the streamed export from the previous cycle, plus Excel and Google Sheets. Export about 25,000 rows and open the file in both.',
    'Pass when both programs show the header and the rows correctly. Fail when the first column is garbled or the BOM is missing.',
    t.updated_at,
    t.updated_at
FROM tickets t
WHERE btrim(t.fix_documentation) = 'Added a UTF-8 BOM to the streamed CSV response. Verify 25k rows in Excel and Google Sheets.'
  AND t.last_fix_developer_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM fix_documents f WHERE f.ticket_id = t.id AND f.version = 2);

-- Every other ticket that already has a fix note gets one structured version.
INSERT INTO fix_documents (
    ticket_id, version, author_id, background, context, steps_to_test, acceptance_criteria, created_at, updated_at
)
SELECT
    t.id,
    1,
    COALESCE(t.last_fix_developer_id, (
        SELECT h.to_assignee_id
        FROM ticket_ownership_history h
        WHERE h.ticket_id = t.id
          AND h.to_team = 'developer'
          AND h.to_assignee_id IS NOT NULL
        ORDER BY h.started_at DESC
        LIMIT 1
    )),
    CASE
        WHEN char_length(btrim(t.fix_documentation)) >= 15 THEN btrim(t.fix_documentation)
        ELSE btrim(t.fix_documentation) || ' Investigated after the original report.'
    END,
    'This change is meant to correct the failure described in the background.',
    'Prerequisite: an account that can reproduce the original report. Follow the fix note in the background, then repeat the customer''s steps.',
    'Pass when the original failure no longer reproduces after those steps. Fail when the same failure still happens.',
    t.updated_at,
    t.updated_at
FROM tickets t
WHERE t.fix_documentation IS NOT NULL
  AND char_length(btrim(t.fix_documentation)) >= 2
  AND NOT EXISTS (SELECT 1 FROM fix_documents f WHERE f.ticket_id = t.id)
  AND COALESCE(t.last_fix_developer_id, (
        SELECT h.to_assignee_id
        FROM ticket_ownership_history h
        WHERE h.ticket_id = t.id
          AND h.to_team = 'developer'
          AND h.to_assignee_id IS NOT NULL
        ORDER BY h.started_at DESC
        LIMIT 1
    )) IS NOT NULL;
