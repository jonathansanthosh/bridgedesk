-- Let a deleted ticket take its ownership history with it.
-- A direct delete of a history row is still rejected.
-- Safe to run more than once. Do not re-run migrations/0001_initial_schema.sql.

CREATE OR REPLACE FUNCTION prevent_history_delete()
RETURNS TRIGGER AS $$
BEGIN
    -- A cascade from DELETE on tickets is nested inside that statement.
    -- A direct DELETE on this table is not.
    IF pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'ticket_ownership_history records cannot be deleted.';
END;
$$ LANGUAGE plpgsql;
