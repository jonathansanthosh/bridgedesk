-- Fills product name, what went wrong, and steps to reproduce on tickets that do not have them yet.
-- Run after migrations/0003_ticket_brief.sql. Safe to run more than once. Does not drop data.
-- Do not re-run migrations/0001_initial_schema.sql.

-- Seeded sample tickets.
UPDATE tickets SET
    product_type = 'Invoices',
    what_went_wrong = 'Multi-line invoices with 8.25% tax show a PDF total that is two cents off the ledger.',
    steps_to_reproduce = 'Generate a multi-line invoice at 8.25% tax, download the PDF, and compare the total with the ledger.'
WHERE id = 'T-101'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Reports',
    what_went_wrong = 'Export CSV hangs and returns HTTP 504 when the date range is longer than 90 days.',
    steps_to_reproduce = 'Open Reports, select a range longer than 90 days, click Export CSV, and wait for the request to finish.'
WHERE id = 'T-102'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Webhooks',
    what_went_wrong = 'Signature verification rejects valid v2 payloads when the raw body has a trailing newline.',
    steps_to_reproduce = 'Send a v2 webhook payload that ends with a trailing CRLF and check the signature. About 15% of settlement events fail with Invalid Signature.'
WHERE id = 'T-103'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Enterprise login',
    what_went_wrong = 'OAuth token refresh returns 401 for a legacy enterprise identity provider.',
    steps_to_reproduce = 'Sign in as the enterprise tenant, wait for the access token to expire, and refresh. The refresh fails while the vendor sandbox is unavailable.'
WHERE id = 'T-104'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Analytics charts',
    what_went_wrong = 'Switching the chart from Weekly to Monthly clears the selected date range.',
    steps_to_reproduce = 'Open a chart, set a custom date range, switch aggregation from Weekly to Monthly, and check whether the dates remain.'
WHERE id = 'T-105'
  AND product_type IS NULL;

-- Tickets created while exercising the app, when those rows are still present.
UPDATE tickets SET
    product_type = 'Monthly export',
    what_went_wrong = 'The monthly export button spins and never downloads a file.',
    steps_to_reproduce = 'Open Reports, choose last month, click Export, and wait 30 seconds.'
WHERE id = 'T-107'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Invoices',
    what_went_wrong = 'The billing address on the next invoice needs to be changed.',
    steps_to_reproduce = 'Open Billing, choose the invoice profile, and save the new address.'
WHERE id = 'T-108'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Date filter',
    what_went_wrong = 'Filtering by a custom date range still returns an error after the last release.',
    steps_to_reproduce = 'Open Analytics, set a custom date range, and apply the filter.'
WHERE id = 'T-109'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Fiscal export',
    what_went_wrong = 'Archived fiscal years before 2020 are still wrong after the main export fix.',
    steps_to_reproduce = 'Export an archived fiscal year and compare it with the ledger.'
WHERE id = 'T-110'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Fiscal export',
    what_went_wrong = 'Exporting archived fiscal years prior to 2020 is a separate edge case from the main export bug.',
    steps_to_reproduce = 'Export an archived fiscal year prior to 2020 and compare the file with the ledger.'
WHERE id = 'T-111'
  AND product_type IS NULL;

UPDATE tickets SET
    product_type = 'Receipts',
    what_went_wrong = 'The receipt download asks the customer to confirm twice.',
    steps_to_reproduce = 'Open Billing, download a receipt, and count the confirmation prompts.'
WHERE id = 'T-112'
  AND product_type IS NULL;

-- Any other existing ticket that is still missing a field.
UPDATE tickets
SET product_type = left(trim(title), 120)
WHERE product_type IS NULL OR char_length(trim(product_type)) < 2;

UPDATE tickets
SET what_went_wrong = left(trim(description), 4000)
WHERE (what_went_wrong IS NULL OR char_length(trim(what_went_wrong)) < 15)
  AND char_length(trim(description)) >= 15;

UPDATE tickets
SET steps_to_reproduce = 'Open ' || left(trim(product_type), 80) || ', follow the request description, and confirm the failure.'
WHERE steps_to_reproduce IS NULL OR char_length(trim(steps_to_reproduce)) < 15;
