-- Customer company and stakeholder role. Safe to run more than once.
-- Do not re-run migrations/0001_initial_schema.sql.

ALTER TABLE users ADD COLUMN IF NOT EXISTS company_name VARCHAR(160);
ALTER TABLE users ADD COLUMN IF NOT EXISTS company_role VARCHAR(120);

ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_company_name_length;
ALTER TABLE users
    ADD CONSTRAINT chk_company_name_length
    CHECK (company_name IS NULL OR char_length(btrim(company_name)) >= 2);

ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_company_role_length;
ALTER TABLE users
    ADD CONSTRAINT chk_company_role_length
    CHECK (company_role IS NULL OR char_length(btrim(company_role)) >= 2);

-- Alex Rivera is the seeded customer. Other customer accounts get a company
-- name too, so the conversation card is never blank for people already in the database.
UPDATE users
SET company_name = 'Northwind Commerce',
    company_role = 'Finance lead'
WHERE email = 'customer@demo.io'
  AND company_name IS NULL;

UPDATE users
SET company_name = 'Northwind Commerce'
WHERE role = 'customer'
  AND company_name IS NULL;

UPDATE users
SET company_role = 'Stakeholder'
WHERE role = 'customer'
  AND company_role IS NULL;
