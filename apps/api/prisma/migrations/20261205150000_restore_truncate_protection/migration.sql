DROP TRIGGER IF EXISTS gym_settings_no_truncate ON gym_settings;
CREATE TRIGGER gym_settings_no_truncate
BEFORE TRUNCATE ON gym_settings
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

DROP TRIGGER IF EXISTS payments_no_truncate ON payments;
CREATE TRIGGER payments_no_truncate
BEFORE TRUNCATE ON payments
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

DROP TRIGGER IF EXISTS refunds_no_truncate ON refunds;
CREATE TRIGGER refunds_no_truncate
BEFORE TRUNCATE ON refunds
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

DROP TRIGGER IF EXISTS audit_no_truncate ON audit_logs;
CREATE TRIGGER audit_no_truncate
BEFORE TRUNCATE ON audit_logs
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();