-- Gym Management System: PostgreSQL 16 database, version 1.2 (schema, functions, views, seed data, comments)
-- Load once on an empty database:  psql -v ON_ERROR_STOP=1 -d yourdb -f gym_database_v1.2.sql


-- ################ 01_schema.sql ################
-- =====================================================================
-- Gym Management System: PostgreSQL 16 schema, version 1.0
-- One gym. Time zone Africa/Addis_Ababa. Currency ETB.
-- Run order: 01_schema.sql, 02_functions_views.sql, 03_seed.sql
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;   -- no-overlap constraints
CREATE EXTENSION IF NOT EXISTS pg_trgm;      -- fast name search

-- ---------------------------------------------------------------------
-- Helper functions and sequences
-- ---------------------------------------------------------------------
CREATE FUNCTION gym_local_date(ts timestamptz) RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (ts AT TIME ZONE 'Africa/Addis_Ababa')::date $$;

CREATE FUNCTION gym_today() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT gym_local_date(now()) $$;

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

CREATE FUNCTION forbid_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'rows in % cannot be deleted', TG_TABLE_NAME; END $$;

CREATE FUNCTION forbid_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% cannot be emptied', TG_TABLE_NAME; END $$;

CREATE FUNCTION forbid_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;

CREATE SEQUENCE member_code_seq START 1;

-- ---------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------
CREATE TYPE language_code        AS ENUM ('en', 'am', 'om');   -- English, Amharic, Afan Oromo
CREATE TYPE gateway_status       AS ENUM ('initiated', 'pending', 'success', 'failed', 'cancelled', 'expired');
CREATE TYPE user_status          AS ENUM ('active', 'disabled');
CREATE TYPE gender_type          AS ENUM ('male', 'female', 'other');
CREATE TYPE member_manual_status AS ENUM ('none', 'suspended', 'frozen', 'inactive');
CREATE TYPE employment_status    AS ENUM ('active', 'on_leave', 'terminated');
CREATE TYPE code_purpose         AS ENUM ('activation', 'password_reset');
CREATE TYPE code_channel         AS ENUM ('email', 'sms');
CREATE TYPE membership_event     AS ENUM ('assigned', 'renewed', 'extended', 'frozen', 'unfrozen', 'suspended', 'cancelled', 'price_override');
CREATE TYPE payment_type         AS ENUM ('membership', 'personal_training', 'product_sale', 'other');
CREATE TYPE payment_method       AS ENUM ('cash', 'bank_transfer', 'telebirr', 'online');
CREATE TYPE payment_status       AS ENUM ('pending', 'verified', 'voided');
CREATE TYPE expense_category     AS ENUM ('rent', 'electricity', 'water', 'salaries', 'equipment_purchase', 'equipment_maintenance', 'cleaning', 'other');
CREATE TYPE checkin_method       AS ENUM ('qr', 'manual');
CREATE TYPE checkin_result       AS ENUM ('success', 'expired', 'suspended', 'frozen', 'inactive', 'already_checked_in', 'already_checked_out', 'invalid_qr', 'not_checked_in');
CREATE TYPE exercise_type        AS ENUM ('strength', 'cardio', 'mobility');
CREATE TYPE difficulty_level     AS ENUM ('beginner', 'intermediate', 'advanced');
CREATE TYPE fitness_goal         AS ENUM ('muscle_building', 'weight_loss', 'strength', 'general_fitness', 'endurance', 'body_recomposition');
CREATE TYPE assignment_status    AS ENUM ('active', 'paused', 'ended');
CREATE TYPE session_status       AS ENUM ('in_progress', 'completed', 'abandoned');
CREATE TYPE notification_type    AS ENUM (
  'membership_expiring', 'membership_expired', 'new_registration', 'payment_received', 'payment_pending',
  'outstanding_payment', 'member_inactive', 'member_assigned', 'plan_assigned', 'plan_updated',
  'workout_completed', 'member_off_plan', 'plan_ending', 'workout_today', 'renewal_reminder', 'alert');
CREATE TYPE import_status        AS ENUM ('previewed', 'committed', 'undone', 'partially_undone', 'failed');
CREATE TYPE equipment_condition  AS ENUM ('good', 'needs_service', 'broken', 'retired');

-- =====================================================================
-- 1. ACCESS: roles, permissions, users, sessions
-- =====================================================================
CREATE TABLE roles (
  id    smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code  text NOT NULL UNIQUE,
  name  text NOT NULL
);

CREATE TABLE permissions (
  id          smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text NOT NULL UNIQUE,
  description text NOT NULL
);

CREATE TABLE role_permissions (
  role_id       smallint NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id smallint NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id            smallint NOT NULL REFERENCES roles(id),
  full_name          text NOT NULL CHECK (length(btrim(full_name)) > 0),
  phone              text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email              text CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  photo_url          text,
  preferred_language language_code NOT NULL DEFAULT 'en',
  password_hash      text,
  status             user_status NOT NULL DEFAULT 'active',
  activated_at       timestamptz,
  last_login_at      timestamptz,
  failed_login_count integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_activated_has_password CHECK (activated_at IS NULL OR password_hash IS NOT NULL)
);
CREATE UNIQUE INDEX users_phone_key ON users (phone);
CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX users_name_trgm ON users USING gin (full_name gin_trgm_ops);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE auth_codes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     code_purpose NOT NULL,
  channel     code_channel NOT NULL,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  attempts    smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_codes_user_idx ON auth_codes (user_id, purpose, created_at DESC);

CREATE TABLE refresh_tokens (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  device_info text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

CREATE TABLE push_tokens (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token        text NOT NULL UNIQUE,
  platform     text NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON push_tokens (user_id);

-- =====================================================================
-- 2. STAFF AND TRAINERS
-- =====================================================================
CREATE TABLE staff_profiles (
  user_id           bigint PRIMARY KEY REFERENCES users(id),
  job_title         text,
  employment_status employment_status NOT NULL DEFAULT 'active',
  hired_on          date,
  notes             text
);

CREATE TABLE trainers (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        bigint NOT NULL UNIQUE REFERENCES staff_profiles(user_id),
  specialization text,
  bio            text,
  is_active      boolean NOT NULL DEFAULT true
);

-- =====================================================================
-- 3. SETTINGS (single row)
-- =====================================================================
CREATE TABLE gym_settings (
  id                      smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  gym_name                text NOT NULL DEFAULT 'My Gym',
  logo_url                text,
  phone                   text,
  email                   text,
  address                 text,
  currency                char(3) NOT NULL DEFAULT 'ETB',
  timezone                text NOT NULL DEFAULT 'Africa/Addis_Ababa',
  default_language        language_code NOT NULL DEFAULT 'en',
  capacity                integer CHECK (capacity IS NULL OR capacity > 0),
  opening_time            time NOT NULL DEFAULT '06:00',
  closing_time            time NOT NULL DEFAULT '21:00',
  grace_days              smallint NOT NULL DEFAULT 0 CHECK (grace_days >= 0),
  auto_close_open_visits  boolean NOT NULL DEFAULT true,
  busy_quiet_below_pct    smallint NOT NULL DEFAULT 20 CHECK (busy_quiet_below_pct BETWEEN 1 AND 99),
  busy_busy_above_pct     smallint NOT NULL DEFAULT 60 CHECK (busy_busy_above_pct BETWEEN 1 AND 100),
  updated_by              bigint REFERENCES users(id),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT busy_thresholds_ordered CHECK (busy_quiet_below_pct < busy_busy_above_pct)
);
CREATE TRIGGER gym_settings_no_delete BEFORE DELETE ON gym_settings FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE TRIGGER gym_settings_no_truncate BEFORE TRUNCATE ON gym_settings FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

-- =====================================================================
-- 4. MEMBER IMPORT (created before members because members reference it)
-- =====================================================================
CREATE TABLE import_batches (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file_name    text NOT NULL,
  status       import_status NOT NULL DEFAULT 'previewed',
  total_rows   integer NOT NULL DEFAULT 0,
  created_rows integer NOT NULL DEFAULT 0,
  error_rows   integer NOT NULL DEFAULT 0,
  created_by   bigint NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz,
  undone_at    timestamptz,
  undone_by    bigint REFERENCES users(id)
);

-- =====================================================================
-- 5. MEMBERS
-- =====================================================================
CREATE TABLE members (
  id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id                  bigint NOT NULL UNIQUE REFERENCES users(id),
  membership_code          text NOT NULL UNIQUE DEFAULT ('GYM-' || lpad(nextval('member_code_seq')::text, 6, '0')),
  gender                   gender_type,
  date_of_birth            date CHECK (date_of_birth IS NULL OR date_of_birth < current_date),
  address                  text,
  emergency_contact_name   text,
  emergency_contact_phone  text,
  registered_on            date NOT NULL DEFAULT gym_today(),
  manual_status            member_manual_status NOT NULL DEFAULT 'none',
  manual_status_reason     text,
  manual_status_changed_at timestamptz,
  manual_status_changed_by bigint REFERENCES users(id),
  import_batch_id          bigint REFERENCES import_batches(id),
  created_by               bigint REFERENCES users(id),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT members_status_reason CHECK (manual_status = 'none' OR manual_status_reason IS NOT NULL)
);
CREATE INDEX members_import_idx ON members (import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE TRIGGER members_updated BEFORE UPDATE ON members FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE member_notes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id  bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  author_id  bigint NOT NULL REFERENCES users(id),
  body       text NOT NULL CHECK (length(btrim(body)) > 0),
  is_private boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX member_notes_member_idx ON member_notes (member_id, created_at DESC);

CREATE TABLE member_trainer_assignments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  trainer_id  bigint NOT NULL REFERENCES trainers(id),
  start_date  date NOT NULL DEFAULT gym_today(),
  end_date    date,
  reason      text,
  assigned_by bigint REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trainer_assignment_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT trainer_assignment_no_overlap EXCLUDE USING gist
    (member_id WITH =, daterange(start_date, end_date, '[]') WITH &&)
);
CREATE INDEX trainer_assignments_trainer_idx ON member_trainer_assignments (trainer_id, end_date);
CREATE INDEX trainer_assignments_member_idx ON member_trainer_assignments (member_id, start_date DESC);

CREATE TABLE import_batch_rows (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id      bigint NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number    integer NOT NULL,
  raw           jsonb NOT NULL,
  status        text NOT NULL CHECK (status IN ('ok', 'error', 'skipped')),
  error_message text,
  member_id     bigint REFERENCES members(id) ON DELETE SET NULL,
  UNIQUE (batch_id, row_number)
);

-- =====================================================================
-- 6. MEMBERSHIPS
-- =====================================================================
CREATE TABLE membership_plans (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL UNIQUE,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price         numeric(12,2) NOT NULL CHECK (price >= 0),
  description   text,
  benefits      text[] NOT NULL DEFAULT '{}',
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER plans_updated BEFORE UPDATE ON membership_plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE membership_plan_translations (
  plan_id     bigint NOT NULL REFERENCES membership_plans(id) ON DELETE CASCADE,
  language    language_code NOT NULL CHECK (language <> 'en'),
  name        text NOT NULL CHECK (length(btrim(name)) > 0),
  description text,
  updated_by  bigint REFERENCES users(id),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, language)
);

CREATE TABLE special_offers (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id         bigint REFERENCES membership_plans(id),
  name            text NOT NULL,
  discount_percent numeric(5,2) CHECK (discount_percent > 0 AND discount_percent <= 100),
  discount_amount numeric(12,2) CHECK (discount_amount > 0),
  starts_on       date NOT NULL,
  ends_on         date NOT NULL,
  is_active       boolean NOT NULL DEFAULT true,
  created_by      bigint REFERENCES users(id),
  CONSTRAINT offer_one_discount CHECK ((discount_percent IS NULL) <> (discount_amount IS NULL)),
  CONSTRAINT offer_dates CHECK (ends_on >= starts_on)
);

CREATE TABLE memberships (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id        bigint NOT NULL REFERENCES members(id),
  plan_id          bigint NOT NULL REFERENCES membership_plans(id),
  offer_id         bigint REFERENCES special_offers(id),
  plan_name        text NOT NULL,
  duration_days    integer NOT NULL CHECK (duration_days > 0),
  price_charged    numeric(12,2) NOT NULL CHECK (price_charged >= 0),
  prepaid_amount   numeric(12,2) NOT NULL DEFAULT 0 CHECK (prepaid_amount >= 0),
  import_batch_id  bigint REFERENCES import_batches(id),
  start_date       date NOT NULL,
  end_date         date NOT NULL,
  renewed_from_id  bigint REFERENCES memberships(id),
  cancelled_at     timestamptz,
  cancelled_by     bigint REFERENCES users(id),
  cancel_reason    text,
  created_by       bigint REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT membership_dates CHECK (end_date >= start_date),
  CONSTRAINT membership_prepaid_within_price CHECK (prepaid_amount <= price_charged),
  CONSTRAINT membership_cancel_reason CHECK (cancelled_at IS NULL OR cancel_reason IS NOT NULL),
  CONSTRAINT membership_no_overlap EXCLUDE USING gist
    (member_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (cancelled_at IS NULL)
);
CREATE INDEX memberships_member_idx ON memberships (member_id, end_date DESC);
CREATE INDEX memberships_import_idx ON memberships (import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX memberships_end_idx ON memberships (end_date) WHERE cancelled_at IS NULL;

CREATE TABLE membership_freezes (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  membership_id bigint NOT NULL REFERENCES memberships(id),
  freeze_start  date NOT NULL,
  freeze_end    date,
  reason        text NOT NULL,
  created_by    bigint REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT freeze_dates CHECK (freeze_end IS NULL OR freeze_end >= freeze_start),
  CONSTRAINT freeze_no_overlap EXCLUDE USING gist
    (membership_id WITH =, daterange(freeze_start, freeze_end, '[]') WITH &&)
);

CREATE TABLE membership_events (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  membership_id bigint NOT NULL REFERENCES memberships(id),
  event_type    membership_event NOT NULL,
  details       jsonb NOT NULL DEFAULT '{}',
  actor_id      bigint REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_events_idx ON membership_events (membership_id, created_at);

-- =====================================================================
-- 7. PAYMENTS AND EXPENSES
-- =====================================================================
-- Gapless receipt numbers: a one-row counter updated inside the same transaction as the payment
-- (a sequence would leave gaps whenever an insert is rolled back).
CREATE TABLE receipt_counter (
  id      smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_no bigint NOT NULL DEFAULT 0
);
INSERT INTO receipt_counter DEFAULT VALUES;

CREATE TABLE payments (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receipt_no    bigint NOT NULL UNIQUE,
  member_id     bigint REFERENCES members(id),
  membership_id bigint REFERENCES memberships(id),
  trainer_id    bigint REFERENCES trainers(id),
  payment_type  payment_type NOT NULL,
  method        payment_method NOT NULL,
  status        payment_status NOT NULL DEFAULT 'pending',
  amount        numeric(12,2) NOT NULL CHECK (amount > 0),
  paid_at       timestamptz NOT NULL DEFAULT now(),
  reference_no  text,
  note          text,
  recorded_by   bigint NOT NULL REFERENCES users(id),
  verified_by   bigint REFERENCES users(id),
  verified_at   timestamptz,
  voided_by     bigint REFERENCES users(id),
  voided_at     timestamptz,
  void_reason   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pay_pending_clean CHECK (status <> 'pending' OR (verified_at IS NULL AND verified_by IS NULL AND voided_at IS NULL)),
  CONSTRAINT pay_verified_complete CHECK (status <> 'verified' OR (verified_at IS NOT NULL AND (verified_by IS NOT NULL OR method = 'online') AND voided_at IS NULL)),
  CONSTRAINT pay_voided_complete CHECK (status <> 'voided' OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)),
  CONSTRAINT pay_transfer_needs_reference CHECK (method NOT IN ('bank_transfer', 'telebirr', 'online') OR reference_no IS NOT NULL),
  CONSTRAINT pay_member_required CHECK (payment_type NOT IN ('membership', 'personal_training') OR member_id IS NOT NULL),
  CONSTRAINT pay_membership_link CHECK (payment_type <> 'membership' OR membership_id IS NOT NULL),
  CONSTRAINT pay_trainer_link CHECK (payment_type <> 'personal_training' OR trainer_id IS NOT NULL),
  CONSTRAINT pay_product_note CHECK (payment_type <> 'product_sale' OR note IS NOT NULL)
);
CREATE UNIQUE INDEX payments_reference_key ON payments (method, reference_no)
  WHERE reference_no IS NOT NULL AND status <> 'voided';
CREATE INDEX payments_member_idx ON payments (member_id, paid_at DESC);
CREATE INDEX payments_membership_idx ON payments (membership_id);
CREATE INDEX payments_paid_at_idx ON payments (paid_at);
CREATE INDEX payments_pending_idx ON payments (paid_at) WHERE status = 'pending';

CREATE FUNCTION payments_assign_receipt_no() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE receipt_counter SET last_no = last_no + 1 WHERE id = 1 RETURNING last_no INTO NEW.receipt_no;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_receipt BEFORE INSERT ON payments FOR EACH ROW EXECUTE FUNCTION payments_assign_receipt_no();

CREATE FUNCTION payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'voided' THEN
    RAISE EXCEPTION 'voided payments are final';
  END IF;
  IF NEW.status = 'voided' AND EXISTS (SELECT 1 FROM refunds WHERE payment_id = OLD.id) THEN
    RAISE EXCEPTION 'a payment with refunds cannot be voided';
  END IF;
  IF NEW.status = 'pending' AND OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'a % payment cannot go back to pending', OLD.status;
  END IF;
  IF NEW.amount <> OLD.amount OR NEW.receipt_no <> OLD.receipt_no OR NEW.method <> OLD.method
     OR NEW.payment_type <> OLD.payment_type OR NEW.member_id IS DISTINCT FROM OLD.member_id
     OR NEW.recorded_by <> OLD.recorded_by THEN
    RAISE EXCEPTION 'payment amount, method, type, member and receipt number cannot be edited (void and re-record)';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_guard_upd BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payments_guard();
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE TRIGGER payments_no_truncate BEFORE TRUNCATE ON payments FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

CREATE TABLE payment_attachments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id  bigint NOT NULL REFERENCES payments(id),
  file_url    text NOT NULL,
  mime_type   text NOT NULL,
  uploaded_by bigint NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_attachments_idx ON payment_attachments (payment_id);

CREATE TABLE refunds (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id  bigint NOT NULL REFERENCES payments(id),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  reason      text NOT NULL,
  approved_by bigint NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refunds_payment_idx ON refunds (payment_id);

-- A refund must be against a verified payment and refunds together can never exceed the payment.
-- The payment row is locked so two refunds at the same moment cannot both pass the check.
CREATE FUNCTION refunds_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  p       payments%ROWTYPE;
  already numeric;
BEGIN
  SELECT * INTO p FROM payments WHERE id = NEW.payment_id FOR UPDATE;
  IF p.status <> 'verified' THEN
    RAISE EXCEPTION 'only a verified payment can be refunded (this one is %)', p.status;
  END IF;
  SELECT COALESCE(sum(amount), 0) INTO already FROM refunds WHERE payment_id = NEW.payment_id;
  IF already + NEW.amount > p.amount THEN
    RAISE EXCEPTION 'refunds (%) would exceed the payment amount (%)', already + NEW.amount, p.amount;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER refunds_check     BEFORE INSERT ON refunds FOR EACH ROW EXECUTE FUNCTION refunds_guard();
CREATE TRIGGER refunds_no_update BEFORE UPDATE ON refunds FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER refunds_no_delete BEFORE DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER refunds_no_truncate BEFORE TRUNCATE ON refunds FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

-- Online payments through the gateway (Chapa). The server must verify every transaction with
-- the gateway before it creates a verified payment; webhook data and return URLs are never trusted alone.
CREATE TABLE payment_gateway_transactions (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider           text NOT NULL DEFAULT 'chapa' CHECK (length(provider) > 0),
  tx_ref             text NOT NULL UNIQUE,
  member_id          bigint NOT NULL REFERENCES members(id),
  membership_id      bigint REFERENCES memberships(id),
  payment_type       payment_type NOT NULL DEFAULT 'membership',
  amount             numeric(12,2) NOT NULL CHECK (amount > 0),
  currency           char(3) NOT NULL DEFAULT 'ETB',
  status             gateway_status NOT NULL DEFAULT 'initiated',
  checkout_url       text,
  provider_reference text,
  payment_id         bigint UNIQUE REFERENCES payments(id),
  initiated_by       bigint NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  verified_at        timestamptz,
  completed_at       timestamptz,
  CONSTRAINT gateway_success_complete CHECK (status <> 'success' OR (verified_at IS NOT NULL AND payment_id IS NOT NULL))
);
CREATE INDEX gateway_tx_member_idx ON payment_gateway_transactions (member_id, created_at DESC);
CREATE INDEX gateway_tx_open_idx ON payment_gateway_transactions (created_at) WHERE status IN ('initiated', 'pending');

CREATE TABLE gateway_webhook_events (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider        text NOT NULL,
  tx_ref          text,
  event_type      text,
  payload         jsonb NOT NULL,
  payload_hash    text NOT NULL UNIQUE,
  signature_valid boolean NOT NULL,
  received_at     timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz
);
CREATE INDEX gateway_events_tx_idx ON gateway_webhook_events (tx_ref);

CREATE TABLE expenses (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category    expense_category NOT NULL,
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  spent_on    date NOT NULL DEFAULT gym_today(),
  description text,
  receipt_url text,
  recorded_by bigint NOT NULL REFERENCES users(id),
  voided_at   timestamptz,
  voided_by   bigint REFERENCES users(id),
  void_reason text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expense_void_complete CHECK (voided_at IS NULL OR (voided_by IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX expenses_spent_idx ON expenses (spent_on) WHERE voided_at IS NULL;
CREATE TRIGGER expenses_updated BEFORE UPDATE ON expenses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =====================================================================
-- 8. ATTENDANCE
-- =====================================================================
CREATE TABLE qr_tokens (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  is_active  boolean NOT NULL DEFAULT true,
  created_by bigint NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by bigint REFERENCES users(id),
  CONSTRAINT qr_revoked_consistent CHECK (is_active OR revoked_at IS NOT NULL)
);
CREATE UNIQUE INDEX qr_tokens_one_active ON qr_tokens ((is_active)) WHERE is_active;

CREATE TABLE attendance (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id         bigint NOT NULL REFERENCES members(id),
  membership_id     bigint REFERENCES memberships(id),
  local_date        date NOT NULL,
  checked_in_at     timestamptz NOT NULL DEFAULT now(),
  checked_out_at    timestamptz,
  auto_closed       boolean NOT NULL DEFAULT false,
  check_in_method   checkin_method NOT NULL,
  check_out_method  checkin_method,
  qr_token_id       bigint REFERENCES qr_tokens(id),
  recorded_by       bigint REFERENCES users(id),
  override_reason   text,
  CONSTRAINT attendance_one_per_day UNIQUE (member_id, local_date),
  CONSTRAINT attendance_out_after_in CHECK (checked_out_at IS NULL OR checked_out_at >= checked_in_at),
  CONSTRAINT attendance_auto_has_out CHECK (NOT auto_closed OR checked_out_at IS NOT NULL),
  CONSTRAINT attendance_manual_has_staff CHECK (check_in_method <> 'manual' OR recorded_by IS NOT NULL)
);
CREATE INDEX attendance_date_idx ON attendance (local_date);
CREATE INDEX attendance_open_idx ON attendance (local_date) WHERE checked_out_at IS NULL;

CREATE FUNCTION attendance_set_local_date() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.local_date := gym_local_date(NEW.checked_in_at); RETURN NEW; END $$;
CREATE TRIGGER attendance_local_date BEFORE INSERT ON attendance
  FOR EACH ROW EXECUTE FUNCTION attendance_set_local_date();

CREATE TABLE checkin_attempts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id    bigint REFERENCES members(id),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  method       checkin_method NOT NULL,
  result       checkin_result NOT NULL,
  qr_token_id  bigint REFERENCES qr_tokens(id),
  recorded_by  bigint REFERENCES users(id),
  ip_address   inet,
  user_agent   text
);
CREATE INDEX checkin_attempts_time_idx ON checkin_attempts (attempted_at DESC);
CREATE INDEX checkin_attempts_member_idx ON checkin_attempts (member_id, attempted_at DESC);

-- =====================================================================
-- 9. EXERCISE LIBRARY
-- =====================================================================
CREATE TABLE muscle_groups (
  id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE equipment_types (
  id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE exercises (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name              text NOT NULL,
  primary_muscle_id smallint NOT NULL REFERENCES muscle_groups(id),
  equipment_id      smallint NOT NULL REFERENCES equipment_types(id),
  exercise_type     exercise_type NOT NULL DEFAULT 'strength',
  difficulty        difficulty_level NOT NULL DEFAULT 'beginner',
  instructions      text,
  is_active         boolean NOT NULL DEFAULT true,
  created_by        bigint REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exercises_name_key ON exercises (lower(name));
CREATE INDEX exercises_filter_idx ON exercises (primary_muscle_id, equipment_id, difficulty) WHERE is_active;
CREATE TRIGGER exercises_updated BEFORE UPDATE ON exercises FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE exercise_secondary_muscles (
  exercise_id     bigint   NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  muscle_group_id smallint NOT NULL REFERENCES muscle_groups(id),
  PRIMARY KEY (exercise_id, muscle_group_id)
);

CREATE TABLE exercise_translations (
  exercise_id  bigint NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  language     language_code NOT NULL CHECK (language <> 'en'),
  name         text NOT NULL CHECK (length(btrim(name)) > 0),
  instructions text,
  updated_by   bigint REFERENCES users(id),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (exercise_id, language)
);

CREATE TABLE muscle_group_translations (
  muscle_group_id smallint NOT NULL REFERENCES muscle_groups(id) ON DELETE CASCADE,
  language        language_code NOT NULL CHECK (language <> 'en'),
  name            text NOT NULL CHECK (length(btrim(name)) > 0),
  PRIMARY KEY (muscle_group_id, language)
);

CREATE TABLE equipment_type_translations (
  equipment_type_id smallint NOT NULL REFERENCES equipment_types(id) ON DELETE CASCADE,
  language          language_code NOT NULL CHECK (language <> 'en'),
  name              text NOT NULL CHECK (length(btrim(name)) > 0),
  PRIMARY KEY (equipment_type_id, language)
);

-- =====================================================================
-- 10. WORKOUT PLANS (templates) AND ASSIGNMENTS
-- =====================================================================
CREATE TABLE workout_plans (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL,
  description    text,
  goal           fitness_goal NOT NULL,
  difficulty     difficulty_level NOT NULL,
  duration_weeks smallint CHECK (duration_weeks > 0),
  days_per_week  smallint NOT NULL CHECK (days_per_week BETWEEN 1 AND 7),
  trainer_id     bigint NOT NULL REFERENCES trainers(id),
  for_member_id  bigint REFERENCES members(id),
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workout_plans_trainer_idx ON workout_plans (trainer_id) WHERE is_active;
CREATE TRIGGER workout_plans_updated BEFORE UPDATE ON workout_plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE workout_days (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id  bigint NOT NULL REFERENCES workout_plans(id) ON DELETE CASCADE,
  weekday  smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  title    text NOT NULL,
  is_rest  boolean NOT NULL DEFAULT false,
  notes    text,
  UNIQUE (plan_id, weekday)
);

CREATE TABLE workout_day_exercises (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day_id           bigint NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
  exercise_id      bigint NOT NULL REFERENCES exercises(id),
  position         smallint NOT NULL CHECK (position > 0),
  sets             smallint NOT NULL CHECK (sets > 0),
  target_reps      smallint NOT NULL CHECK (target_reps > 0),
  target_reps_max  smallint,
  rest_seconds     integer NOT NULL DEFAULT 60 CHECK (rest_seconds >= 0),
  target_weight_kg numeric(6,2) CHECK (target_weight_kg >= 0),
  instructions     text,
  CONSTRAINT reps_range CHECK (target_reps_max IS NULL OR target_reps_max >= target_reps),
  CONSTRAINT day_position_unique UNIQUE (day_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE member_workout_plans (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  plan_id     bigint NOT NULL REFERENCES workout_plans(id),
  assigned_by bigint NOT NULL REFERENCES trainers(id),
  start_date  date NOT NULL,
  end_date    date,
  status      assignment_status NOT NULL DEFAULT 'active',
  ended_at    timestamptz,
  end_reason  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT assignment_ended_fields CHECK (status <> 'ended' OR ended_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_active_plan_per_member ON member_workout_plans (member_id) WHERE status = 'active';
CREATE INDEX assignments_member_idx ON member_workout_plans (member_id, start_date DESC);
CREATE INDEX assignments_plan_idx ON member_workout_plans (plan_id);

-- =====================================================================
-- 11. WORKOUT LOGGING (what members actually did)
-- =====================================================================
CREATE TABLE workout_sessions (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id        uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  member_id        bigint NOT NULL REFERENCES members(id),
  assignment_id    bigint REFERENCES member_workout_plans(id),
  day_id           bigint REFERENCES workout_days(id) ON DELETE SET NULL,
  session_date     date NOT NULL DEFAULT gym_today(),
  started_at       timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz,
  status           session_status NOT NULL DEFAULT 'in_progress',
  duration_seconds integer GENERATED ALWAYS AS (
    CASE WHEN finished_at IS NULL THEN NULL
         ELSE (EXTRACT(EPOCH FROM (finished_at - started_at)))::integer END) STORED,
  notes            text,
  CONSTRAINT session_finish_consistent CHECK (status <> 'completed' OR finished_at IS NOT NULL),
  CONSTRAINT session_time_order CHECK (finished_at IS NULL OR finished_at >= started_at)
);
CREATE INDEX sessions_member_idx ON workout_sessions (member_id, session_date DESC);

CREATE TABLE workout_logs (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id           bigint NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id          bigint NOT NULL REFERENCES exercises(id),
  source_day_exercise_id bigint REFERENCES workout_day_exercises(id) ON DELETE SET NULL,
  position             smallint NOT NULL CHECK (position > 0),
  exercise_name        text NOT NULL,
  target_sets          smallint,
  target_reps          smallint,
  target_weight_kg     numeric(6,2),
  rest_seconds         integer,
  notes                text,
  UNIQUE (session_id, position)
);
CREATE INDEX workout_logs_exercise_idx ON workout_logs (exercise_id);

CREATE TABLE set_logs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id      uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  workout_log_id bigint NOT NULL REFERENCES workout_logs(id) ON DELETE CASCADE,
  set_number     smallint NOT NULL CHECK (set_number > 0),
  reps_done      smallint NOT NULL CHECK (reps_done >= 0),
  weight_kg      numeric(6,2) NOT NULL DEFAULT 0 CHECK (weight_kg >= 0),
  is_completed   boolean NOT NULL DEFAULT true,
  completed_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_log_id, set_number)
);

-- =====================================================================
-- 12. PROGRESS
-- =====================================================================
CREATE TABLE body_measurements (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id    bigint NOT NULL REFERENCES members(id),
  measured_on  date NOT NULL DEFAULT gym_today(),
  weight_kg    numeric(5,2) CHECK (weight_kg > 0),
  height_cm    numeric(5,1) CHECK (height_cm > 0),
  chest_cm     numeric(5,1) CHECK (chest_cm > 0),
  waist_cm     numeric(5,1) CHECK (waist_cm > 0),
  arm_cm       numeric(5,1) CHECK (arm_cm > 0),
  thigh_cm     numeric(5,1) CHECK (thigh_cm > 0),
  body_fat_pct numeric(4,1) CHECK (body_fat_pct BETWEEN 2 AND 70),
  notes        text,
  recorded_by  bigint NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT measurement_not_empty CHECK (num_nonnulls(weight_kg, height_cm, chest_cm, waist_cm, arm_cm, thigh_cm, body_fat_pct) > 0)
);
CREATE INDEX measurements_member_idx ON body_measurements (member_id, measured_on DESC);

CREATE TABLE fitness_assessments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  trainer_id  bigint NOT NULL REFERENCES trainers(id),
  assessed_on date NOT NULL DEFAULT gym_today(),
  summary     text NOT NULL,
  goals       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assessments_member_idx ON fitness_assessments (member_id, assessed_on DESC);

-- =====================================================================
-- 13. NOTIFICATIONS
-- =====================================================================
CREATE TABLE notifications (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        notification_type NOT NULL,
  title       text NOT NULL,
  body        text,
  data        jsonb NOT NULL DEFAULT '{}',
  dedupe_key  text,
  is_read     boolean NOT NULL DEFAULT false,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX notifications_dedupe_key ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX notifications_user_idx ON notifications (user_id, is_read, created_at DESC);

-- =====================================================================
-- 14. EQUIPMENT (optional module)
-- =====================================================================
CREATE TABLE equipment_items (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  category      text,
  purchased_on  date,
  purchase_cost numeric(12,2) CHECK (purchase_cost >= 0),
  condition     equipment_condition NOT NULL DEFAULT 'good',
  location      text,
  notes         text,
  is_active     boolean NOT NULL DEFAULT true
);

CREATE TABLE equipment_maintenance (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id      bigint NOT NULL REFERENCES equipment_items(id),
  performed_on date NOT NULL,
  description  text NOT NULL,
  cost         numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  recorded_by  bigint REFERENCES users(id)
);

-- =====================================================================
-- 15. AUDIT LOG (append-only)
-- =====================================================================
CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    bigint REFERENCES users(id),
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  before_data jsonb,
  after_data  jsonb,
  ip_address  inet,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX audit_actor_idx ON audit_logs (actor_id, created_at DESC);
CREATE INDEX audit_time_idx ON audit_logs (created_at DESC);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_logs FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

-- ################ 02_functions_views.sql ################
-- =====================================================================
-- Business functions and reporting views
-- =====================================================================

-- Is the member allowed to check in right now? (does not write anything)
CREATE FUNCTION evaluate_checkin(p_member_id bigint) RETURNS checkin_result
LANGUAGE plpgsql STABLE AS $$
DECLARE
  m        members%ROWTYPE;
  v_grace  smallint;
  v_today  date := gym_today();
  v_att    attendance%ROWTYPE;
BEGIN
  SELECT * INTO m FROM members WHERE id = p_member_id;
  IF NOT FOUND THEN RETURN 'invalid_qr'; END IF;
  SELECT grace_days INTO v_grace FROM gym_settings WHERE id = 1;

  IF m.manual_status = 'suspended' THEN RETURN 'suspended'; END IF;
  IF m.manual_status = 'frozen'    THEN RETURN 'frozen'; END IF;
  IF m.manual_status = 'inactive'  THEN RETURN 'inactive'; END IF;

  IF EXISTS (SELECT 1 FROM membership_freezes f JOIN memberships ms ON ms.id = f.membership_id
              WHERE ms.member_id = p_member_id AND ms.cancelled_at IS NULL
                AND v_today BETWEEN f.freeze_start AND COALESCE(f.freeze_end, 'infinity'::date)) THEN
    RETURN 'frozen';
  END IF;

  SELECT * INTO v_att FROM attendance WHERE member_id = p_member_id AND local_date = v_today;
  IF FOUND THEN
    IF v_att.checked_out_at IS NULL THEN RETURN 'already_checked_in'; END IF;
    RETURN 'already_checked_out';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM memberships ms
                  WHERE ms.member_id = p_member_id AND ms.cancelled_at IS NULL
                    AND v_today BETWEEN ms.start_date AND ms.end_date + v_grace) THEN
    RETURN 'expired';
  END IF;
  RETURN 'success';
END $$;

-- Record a check-in (QR or manual). Always logs the attempt. Safe under concurrency:
-- the UNIQUE (member_id, local_date) constraint is the final guard.
CREATE FUNCTION checkin_member(p_member_id bigint, p_method checkin_method,
                               p_qr_token_id bigint DEFAULT NULL, p_recorded_by bigint DEFAULT NULL,
                               p_ip inet DEFAULT NULL, p_user_agent text DEFAULT NULL)
RETURNS TABLE (result checkin_result, attendance_id bigint)
LANGUAGE plpgsql AS $$
DECLARE
  v_result checkin_result;
  v_att_id bigint;
  v_ms_id  bigint;
BEGIN
  v_result := evaluate_checkin(p_member_id);
  IF v_result = 'success' THEN
    SELECT id INTO v_ms_id FROM memberships
     WHERE member_id = p_member_id AND cancelled_at IS NULL
       AND gym_today() BETWEEN start_date AND end_date + (SELECT grace_days FROM gym_settings WHERE id = 1)
     ORDER BY end_date DESC LIMIT 1;
    INSERT INTO attendance (member_id, membership_id, check_in_method, qr_token_id, recorded_by)
    VALUES (p_member_id, v_ms_id, p_method, p_qr_token_id, p_recorded_by)
    ON CONFLICT ON CONSTRAINT attendance_one_per_day DO NOTHING
    RETURNING id INTO v_att_id;
    IF v_att_id IS NULL THEN v_result := 'already_checked_in'; END IF;
  END IF;
  INSERT INTO checkin_attempts (member_id, method, result, qr_token_id, recorded_by, ip_address, user_agent)
  VALUES ((SELECT id FROM members WHERE id = p_member_id), p_method, v_result, p_qr_token_id, p_recorded_by, p_ip, p_user_agent);
  RETURN QUERY SELECT v_result, v_att_id;
END $$;

-- Check out today's open visit.
CREATE FUNCTION checkout_member(p_member_id bigint, p_method checkin_method DEFAULT 'qr')
RETURNS checkin_result LANGUAGE plpgsql AS $$
DECLARE v_updated integer;
BEGIN
  UPDATE attendance SET checked_out_at = now(), check_out_method = p_method
   WHERE member_id = p_member_id AND local_date = gym_today() AND checked_out_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN RETURN 'not_checked_in'; END IF;
  RETURN 'success';
END $$;

-- Scheduled job (run once a day, after midnight gym time): close visits left open past closing time
-- or from earlier days. The busy view already ignores visits left open after closing time.
CREATE FUNCTION auto_close_open_visits() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  s gym_settings%ROWTYPE;
  n integer;
BEGIN
  SELECT * INTO s FROM gym_settings WHERE id = 1;
  IF NOT s.auto_close_open_visits THEN RETURN 0; END IF;
  UPDATE attendance a
     SET checked_out_at = GREATEST(a.checked_in_at,
           ((a.local_date + s.closing_time) AT TIME ZONE 'Africa/Addis_Ababa')),
         auto_closed = true
   WHERE a.checked_out_at IS NULL
     AND (a.local_date < gym_today()
          OR (a.local_date = gym_today() AND (now() AT TIME ZONE 'Africa/Addis_Ababa')::time > s.closing_time));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Rotate the printed QR code: revoke the active token, store the new one.
CREATE FUNCTION rotate_qr_token(p_new_hash text, p_by bigint) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  UPDATE qr_tokens SET is_active = false, revoked_at = now(), revoked_by = p_by WHERE is_active;
  INSERT INTO qr_tokens (token_hash, created_by) VALUES (p_new_hash, p_by) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- ---------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------

-- Member status computed from dates (never stored): active / expired / suspended / frozen / inactive
CREATE VIEW v_member_status AS
SELECT m.id AS member_id, m.membership_code, u.full_name, u.phone, u.email,
       CASE
         WHEN m.manual_status <> 'none' THEN m.manual_status::text
         WHEN fr.membership_id IS NOT NULL THEN 'frozen'
         WHEN cur.id IS NOT NULL THEN 'active'
         ELSE 'expired'
       END AS status,
       cur.id AS current_membership_id,
       COALESCE(cur.end_date, lastm.end_date) AS membership_end_date,
       (cur.id IS NULL AND lastm.id IS NULL) AS never_had_membership
FROM members m
JOIN users u ON u.id = m.user_id
LEFT JOIN LATERAL (
  SELECT ms.id, ms.end_date FROM memberships ms
   WHERE ms.member_id = m.id AND ms.cancelled_at IS NULL
     AND gym_today() BETWEEN ms.start_date AND ms.end_date + (SELECT grace_days FROM gym_settings WHERE id = 1)
   ORDER BY ms.end_date DESC LIMIT 1) cur ON true
LEFT JOIN LATERAL (
  SELECT ms.id, ms.end_date FROM memberships ms
   WHERE ms.member_id = m.id AND ms.cancelled_at IS NULL
   ORDER BY ms.end_date DESC LIMIT 1) lastm ON true
LEFT JOIN LATERAL (
  SELECT f.membership_id FROM membership_freezes f JOIN memberships ms ON ms.id = f.membership_id
   WHERE ms.member_id = m.id AND ms.cancelled_at IS NULL
     AND gym_today() BETWEEN f.freeze_start AND COALESCE(f.freeze_end, 'infinity'::date) LIMIT 1) fr ON true;

-- Money per membership. Pending (unverified) payments are NOT counted as received money.
--   collected             = prepaid before go-live + verified payments - refunds
--   awaiting_verification = pending payments
--   outstanding           = price - collected             (not yet confirmed as received)
--   not_yet_paid          = outstanding - awaiting        (nothing submitted for it yet)
CREATE VIEW v_membership_balance AS
SELECT ms.id AS membership_id, ms.member_id, ms.price_charged, ms.prepaid_amount,
       c.collected,
       COALESCE(p.pending, 0) AS awaiting_verification,
       GREATEST(ms.price_charged - c.collected, 0) AS outstanding,
       GREATEST(ms.price_charged - c.collected - COALESCE(p.pending, 0), 0) AS not_yet_paid,
       GREATEST(c.collected - ms.price_charged, 0) AS overpaid
FROM memberships ms
LEFT JOIN LATERAL (
  SELECT sum(py.amount) FILTER (WHERE py.status = 'verified') AS verified,
         sum(py.amount) FILTER (WHERE py.status = 'pending')  AS pending
  FROM payments py WHERE py.membership_id = ms.id AND py.payment_type = 'membership') p ON true
CROSS JOIN LATERAL (
  SELECT ms.prepaid_amount + COALESCE(p.verified, 0)
         - COALESCE((SELECT sum(r.amount) FROM refunds r JOIN payments px ON px.id = r.payment_id
                      WHERE px.membership_id = ms.id AND px.payment_type = 'membership'), 0) AS collected) c
WHERE ms.cancelled_at IS NULL;

-- Dashboard list: expiring in 7 / 3 / 1 days or already expired (latest membership only)
CREATE VIEW v_expiring_memberships AS
SELECT ms.id AS membership_id, ms.member_id, u.full_name, u.phone, ms.end_date,
       (ms.end_date - gym_today()) AS days_left,
       CASE WHEN ms.end_date < gym_today() THEN 'expired'
            ELSE (ms.end_date - gym_today())::text || '_days' END AS bucket
FROM memberships ms
JOIN members m ON m.id = ms.member_id
JOIN users u ON u.id = m.user_id
WHERE ms.cancelled_at IS NULL
  AND ms.end_date = (SELECT max(x.end_date) FROM memberships x
                      WHERE x.member_id = ms.member_id AND x.cancelled_at IS NULL)
  AND ((ms.end_date - gym_today()) IN (7, 3, 1) OR ms.end_date < gym_today());

CREATE VIEW v_today_checkins AS
SELECT a.id, a.member_id, m.membership_code, u.full_name, a.checked_in_at, a.checked_out_at,
       a.check_in_method, a.auto_closed
FROM attendance a JOIN members m ON m.id = a.member_id JOIN users u ON u.id = m.user_id
WHERE a.local_date = gym_today();

-- Who is inside now and how busy is the gym (Quiet / Moderate / Busy)
CREATE VIEW v_gym_busy_now AS
SELECT x.inside_now, s.capacity,
       CASE WHEN s.capacity IS NULL THEN NULL ELSE round(100.0 * x.inside_now / s.capacity, 1) END AS pct_full,
       CASE WHEN s.capacity IS NULL THEN 'unknown'
            WHEN 100.0 * x.inside_now / s.capacity < s.busy_quiet_below_pct THEN 'quiet'
            WHEN 100.0 * x.inside_now / s.capacity > s.busy_busy_above_pct  THEN 'busy'
            ELSE 'moderate' END AS level
FROM gym_settings s
CROSS JOIN LATERAL (
  -- visits still open after closing time do not count as inside (they are closed by the daily job)
  SELECT count(*)::int AS inside_now FROM attendance
   WHERE local_date = gym_today() AND checked_out_at IS NULL
     AND (now() AT TIME ZONE 'Africa/Addis_Ababa')::time <= s.closing_time) x
WHERE s.id = 1;

-- Typical busy hours: average check-ins per weekday and hour over the last 8 weeks
CREATE VIEW v_busy_by_hour AS
SELECT EXTRACT(ISODOW FROM (checked_in_at AT TIME ZONE 'Africa/Addis_Ababa'))::int AS weekday,
       EXTRACT(HOUR   FROM (checked_in_at AT TIME ZONE 'Africa/Addis_Ababa'))::int AS hour,
       round(count(*) / 8.0, 1) AS avg_checkins
FROM attendance
WHERE local_date >= gym_today() - 56
GROUP BY 1, 2;

-- Revenue counts verified payments only
CREATE VIEW v_daily_revenue AS
SELECT gym_local_date(paid_at) AS day, payment_type, method, sum(amount) AS revenue, count(*) AS payments
FROM payments WHERE status = 'verified'
GROUP BY 1, 2, 3;

CREATE VIEW v_daily_refunds AS
SELECT gym_local_date(created_at) AS day, sum(amount) AS refunded, count(*) AS refunds
FROM refunds GROUP BY 1;

-- Net profit = verified revenue - refunds - expenses (each counted in the month it happened)
CREATE VIEW v_monthly_finance AS
WITH rev AS (
  SELECT date_trunc('month', gym_local_date(paid_at))::date AS month, sum(amount) AS revenue
  FROM payments WHERE status = 'verified' GROUP BY 1),
ref AS (
  SELECT date_trunc('month', gym_local_date(created_at))::date AS month, sum(amount) AS refunds
  FROM refunds GROUP BY 1),
exp AS (
  SELECT date_trunc('month', spent_on)::date AS month, sum(amount) AS expenses
  FROM expenses WHERE voided_at IS NULL GROUP BY 1),
months AS (SELECT month FROM rev UNION SELECT month FROM ref UNION SELECT month FROM exp)
SELECT m.month,
       COALESCE(rev.revenue, 0)  AS revenue,
       COALESCE(ref.refunds, 0)  AS refunds,
       COALESCE(exp.expenses, 0) AS expenses,
       COALESCE(rev.revenue, 0) - COALESCE(ref.refunds, 0) - COALESCE(exp.expenses, 0) AS net_profit
FROM months m
LEFT JOIN rev ON rev.month = m.month
LEFT JOIN ref ON ref.month = m.month
LEFT JOIN exp ON exp.month = m.month;

CREATE VIEW v_pending_payments AS
SELECT p.id, p.receipt_no, p.payment_type, p.method, p.amount, p.reference_no, p.paid_at,
       u.full_name AS member_name, r.full_name AS recorded_by_name
FROM payments p
LEFT JOIN members m ON m.id = p.member_id LEFT JOIN users u ON u.id = m.user_id
JOIN users r ON r.id = p.recorded_by
WHERE p.status = 'pending';

CREATE VIEW v_member_attendance_stats AS
SELECT m.id AS member_id,
       count(a.id)::int AS total_visits,
       count(a.id) FILTER (WHERE a.local_date >= date_trunc('week', gym_today())::date)::int  AS visits_this_week,
       count(a.id) FILTER (WHERE a.local_date >= date_trunc('month', gym_today())::date)::int AS visits_this_month,
       max(a.local_date) AS last_visit,
       CASE WHEN count(a.id) = 0 THEN 0
            ELSE round(count(a.id) / GREATEST(1, ((gym_today() - min(a.local_date)) / 7.0)), 1) END AS avg_visits_per_week
FROM members m LEFT JOIN attendance a ON a.member_id = m.id
GROUP BY m.id;

-- Strength progress per member and exercise (best set per session)
CREATE VIEW v_strength_progress AS
SELECT ws.member_id, wl.exercise_id, wl.exercise_name, ws.session_date,
       max(sl.weight_kg) AS best_weight_kg, sum(sl.reps_done) AS total_reps, count(sl.id) AS sets_done
FROM workout_sessions ws
JOIN workout_logs wl ON wl.session_id = ws.id
JOIN set_logs sl ON sl.workout_log_id = wl.id AND sl.is_completed
WHERE ws.status = 'completed'
GROUP BY ws.member_id, wl.exercise_id, wl.exercise_name, ws.session_date;

-- Weekly workout completion: sessions completed this week vs training days in the active plan
CREATE VIEW v_weekly_completion AS
SELECT a.member_id, a.id AS assignment_id, wp.days_per_week AS planned_days,
       count(ws.id) FILTER (WHERE ws.status = 'completed'
         AND ws.session_date >= date_trunc('week', gym_today())::date)::int AS completed_this_week
FROM member_workout_plans a
JOIN workout_plans wp ON wp.id = a.plan_id
LEFT JOIN workout_sessions ws ON ws.assignment_id = a.id
WHERE a.status = 'active'
GROUP BY a.member_id, a.id, wp.days_per_week;

-- Daily job (run around 08:00 local time): create expiry reminders for members.
-- 7, 3 and 1 days before expiry, and "expired" for memberships that ended in the last 3 days.
-- The dedupe key makes the job safe to run more than once a day.
CREATE FUNCTION generate_expiry_notifications() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  INSERT INTO notifications (user_id, type, title, body, data, dedupe_key)
  SELECT m.user_id,
         CASE WHEN e.days_left < 0 THEN 'membership_expired'::notification_type
              ELSE 'membership_expiring'::notification_type END,
         CASE WHEN e.days_left < 0 THEN 'Your membership has expired'
              WHEN e.days_left = 1 THEN 'Your membership expires tomorrow'
              ELSE 'Your membership expires in ' || e.days_left || ' days' END,
         'Membership end date: ' || e.end_date,
         jsonb_build_object('membership_id', e.membership_id, 'end_date', e.end_date),
         CASE WHEN e.days_left < 0 THEN 'expired:' || e.membership_id
              ELSE 'expiry:' || e.membership_id || ':' || e.days_left END
  FROM v_expiring_memberships e
  JOIN members m ON m.id = e.member_id
  WHERE e.days_left >= -3
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;



-- Current trainer of each member (history lives in member_trainer_assignments)
CREATE VIEW v_current_trainer AS
SELECT mta.member_id, mta.trainer_id, mta.start_date AS since
FROM member_trainer_assignments mta
WHERE mta.start_date <= gym_today() AND (mta.end_date IS NULL OR mta.end_date >= gym_today());

-- Localized library text with English fallback
CREATE FUNCTION localized_exercises(p_lang language_code)
RETURNS TABLE (id bigint, name text, instructions text) LANGUAGE sql STABLE AS $$
  SELECT e.id, COALESCE(t.name, e.name), COALESCE(t.instructions, e.instructions)
  FROM exercises e LEFT JOIN exercise_translations t ON t.exercise_id = e.id AND t.language = p_lang
$$;

CREATE FUNCTION localized_membership_plans(p_lang language_code)
RETURNS TABLE (id bigint, name text, description text) LANGUAGE sql STABLE AS $$
  SELECT p.id, COALESCE(t.name, p.name), COALESCE(t.description, p.description)
  FROM membership_plans p LEFT JOIN membership_plan_translations t ON t.plan_id = p.id AND t.language = p_lang
$$;

CREATE FUNCTION localized_muscle_groups(p_lang language_code)
RETURNS TABLE (id smallint, name text) LANGUAGE sql STABLE AS $$
  SELECT g.id, COALESCE(t.name, g.name)
  FROM muscle_groups g LEFT JOIN muscle_group_translations t ON t.muscle_group_id = g.id AND t.language = p_lang
$$;

CREATE FUNCTION localized_equipment_types(p_lang language_code)
RETURNS TABLE (id smallint, name text) LANGUAGE sql STABLE AS $$
  SELECT q.id, COALESCE(t.name, q.name)
  FROM equipment_types q LEFT JOIN equipment_type_translations t ON t.equipment_type_id = q.id AND t.language = p_lang
$$;

-- Undo a committed member import WITHOUT destroying operational history.
-- A member is removed only if nothing has happened to them since the import: no check-ins, payments,
-- gateway attempts, workouts, plans, measurements, notes, trainer assignments, no login activation,
-- and no memberships other than the ones created by this import. Everyone else is kept and counted.
-- Imported opening balances live in memberships.prepaid_amount, so the payment ledger is never touched.
CREATE FUNCTION undo_import_batch(p_batch_id bigint, p_by bigint)
RETURNS TABLE (removed integer, kept integer) LANGUAGE plpgsql AS $$
DECLARE
  r         record;
  v_removed integer := 0;
  v_kept    integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM import_batches WHERE id = p_batch_id AND status = 'committed') THEN
    RAISE EXCEPTION 'only a committed import can be undone';
  END IF;
  FOR r IN SELECT m.id AS member_id, m.user_id FROM members m WHERE m.import_batch_id = p_batch_id LOOP
    IF EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id AND u.activated_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM attendance WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM checkin_attempts WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM payments WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM payment_gateway_transactions WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM workout_sessions WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM member_workout_plans WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM workout_plans WHERE for_member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM body_measurements WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM fitness_assessments WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM member_notes WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM member_trainer_assignments WHERE member_id = r.member_id)
       OR EXISTS (SELECT 1 FROM memberships ms WHERE ms.member_id = r.member_id
                   AND ms.import_batch_id IS DISTINCT FROM p_batch_id) THEN
      v_kept := v_kept + 1;
    ELSE
      DELETE FROM membership_events WHERE membership_id IN (SELECT id FROM memberships WHERE member_id = r.member_id);
      DELETE FROM memberships WHERE member_id = r.member_id;
      DELETE FROM members WHERE id = r.member_id;
      DELETE FROM users WHERE id = r.user_id;
      v_removed := v_removed + 1;
    END IF;
  END LOOP;
  UPDATE import_batches
     SET status = CASE WHEN v_kept = 0 THEN 'undone'::import_status ELSE 'partially_undone'::import_status END,
         undone_at = now(), undone_by = p_by
   WHERE id = p_batch_id;
  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, after_data)
  VALUES (p_by, 'import.undo', 'import_batch', p_batch_id::text,
          jsonb_build_object('removed', v_removed, 'kept', v_kept));
  RETURN QUERY SELECT v_removed, v_kept;
END $$;

-- ################ 03_seed.sql ################
-- =====================================================================
-- Seed data (safe to run once on an empty database)
-- Membership plan prices are NOT seeded: the owner sets them.
-- =====================================================================

INSERT INTO roles (code, name) VALUES
  ('owner', 'Owner'), ('admin', 'Admin'), ('receptionist', 'Receptionist'),
  ('trainer', 'Trainer'), ('member', 'Member');

INSERT INTO permissions (code, description) VALUES
  ('members.read',            'View members'),
  ('members.write',           'Register and edit members'),
  ('members.private_notes',   'Read and write private member notes'),
  ('members.import',          'Import members from Excel/CSV'),
  ('memberships.manage',      'Assign, renew, extend, freeze, suspend and cancel memberships'),
  ('plans.manage',            'Create membership plans, change prices, create offers'),
  ('payments.record',         'Record payments and attach receipt photos'),
  ('payments.verify',         'Verify pending payments'),
  ('payments.void',           'Void or reverse payments'),
  ('payments.refund',         'Approve refunds'),
  ('expenses.manage',         'Record and void expenses'),
  ('finance.view',            'View revenue, expenses and profit'),
  ('attendance.view',         'View attendance and busy hours'),
  ('attendance.manual',       'Check members in or out manually'),
  ('attendance.override',     'Override a rejected check-in (logged)'),
  ('qr.manage',               'Print and regenerate the gym QR code'),
  ('trainers.manage',         'Manage trainer profiles and member assignment'),
  ('exercises.manage',        'Manage the exercise library'),
  ('workout_plans.manage',    'Create and edit workout plan templates'),
  ('workout_plans.assign',    'Assign, pause and end workout plans'),
  ('progress.read',           'View member progress and measurements'),
  ('progress.write',          'Record measurements and assessments'),
  ('reports.view',            'View reports'),
  ('reports.export',          'Export reports to PDF and Excel'),
  ('equipment.manage',        'Manage equipment and maintenance'),
  ('settings.manage',         'Change gym settings'),
  ('staff.manage',            'Create staff accounts and assign permissions'),
  ('audit.view',              'View audit and activity logs');

-- Owner: everything
INSERT INTO role_permissions SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'owner';

-- Admin: operations, no finance dashboard, no settings or staff management
INSERT INTO role_permissions SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'members.read','members.write','members.private_notes','members.import','memberships.manage',
  'payments.record','payments.verify','payments.void','payments.refund',
  'attendance.view','attendance.manual','attendance.override','qr.manage',
  'trainers.manage','exercises.manage','workout_plans.manage','workout_plans.assign',
  'progress.read','reports.view','reports.export','equipment.manage')
WHERE r.code = 'admin';

-- Receptionist: front desk only
INSERT INTO role_permissions SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'members.read','members.write','memberships.manage','payments.record','payments.verify',
  'attendance.view','attendance.manual')
WHERE r.code = 'receptionist';

-- Trainer: training side (the API limits members to the trainer's own)
INSERT INTO role_permissions SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'members.read','members.private_notes','exercises.manage','workout_plans.manage','workout_plans.assign',
  'progress.read','progress.write','attendance.view')
WHERE r.code = 'trainer';
-- Member: no staff permissions; members only ever read their own data through member endpoints.

INSERT INTO muscle_groups (name) VALUES
  ('Chest'), ('Back'), ('Shoulders'), ('Biceps'), ('Triceps'),
  ('Legs'), ('Abs'), ('Glutes'), ('Full body'), ('Cardio');

INSERT INTO equipment_types (name) VALUES
  ('Barbell'), ('Dumbbells'), ('Cable machine'), ('Smith machine'),
  ('Resistance bands'), ('Bodyweight'), ('Machines');

INSERT INTO gym_settings (id) VALUES (1);

-- A few starter exercises the trainers can edit (instructions are short examples)
WITH e(name, muscle, equip, etype, diff, instr) AS (VALUES
  ('Bench Press',       'Chest',     'Barbell',       'strength', 'intermediate', 'Lie on the bench, lower the bar to mid-chest, press up.'),
  ('Incline Press',     'Chest',     'Dumbbells',     'strength', 'intermediate', 'Set the bench to a slight incline and press the dumbbells up.'),
  ('Cable Fly',         'Chest',     'Cable machine', 'strength', 'beginner',     'Bring the handles together in front of the chest with soft elbows.'),
  ('Triceps Pushdown',  'Triceps',   'Cable machine', 'strength', 'beginner',     'Keep elbows at your sides and extend the arms down.'),
  ('Lat Pulldown',      'Back',      'Cable machine', 'strength', 'beginner',     'Pull the bar to the upper chest, squeeze the shoulder blades.'),
  ('Seated Row',        'Back',      'Cable machine', 'strength', 'beginner',     'Pull the handle to the stomach, keep the back straight.'),
  ('Dumbbell Curl',     'Biceps',    'Dumbbells',     'strength', 'beginner',     'Curl the dumbbells up without swinging the body.'),
  ('Shoulder Press',    'Shoulders', 'Dumbbells',     'strength', 'intermediate', 'Press the dumbbells overhead and lower with control.'),
  ('Lateral Raise',     'Shoulders', 'Dumbbells',     'strength', 'beginner',     'Raise the arms to shoulder height with a slight elbow bend.'),
  ('Plank',             'Abs',       'Bodyweight',    'strength', 'beginner',     'Hold a straight line from head to heels.'),
  ('Squat',             'Legs',      'Barbell',       'strength', 'intermediate', 'Sit back and down, keep the chest up, drive through the heels.'),
  ('Leg Press',         'Legs',      'Machines',      'strength', 'beginner',     'Press the platform away and return without locking the knees.'),
  ('Leg Curl',          'Legs',      'Machines',      'strength', 'beginner',     'Curl the weight toward the glutes with control.'),
  ('Treadmill Run',     'Cardio',    'Machines',      'cardio',   'beginner',     'Warm up, then run at a steady pace.'))
INSERT INTO exercises (name, primary_muscle_id, equipment_id, exercise_type, difficulty, instructions)
SELECT e.name, mg.id, et.id, e.etype::exercise_type, e.diff::difficulty_level, e.instr
FROM e JOIN muscle_groups mg ON mg.name = e.muscle JOIN equipment_types et ON et.name = e.equip;

INSERT INTO exercise_secondary_muscles
SELECT x.id, mg.id FROM exercises x, muscle_groups mg
WHERE (x.name = 'Bench Press'    AND mg.name IN ('Triceps', 'Shoulders'))
   OR (x.name = 'Incline Press'  AND mg.name IN ('Triceps', 'Shoulders'))
   OR (x.name = 'Lat Pulldown'   AND mg.name = 'Biceps')
   OR (x.name = 'Seated Row'     AND mg.name = 'Biceps')
   OR (x.name = 'Shoulder Press' AND mg.name = 'Triceps')
   OR (x.name = 'Squat'          AND mg.name IN ('Glutes', 'Abs'))
   OR (x.name = 'Leg Press'      AND mg.name = 'Glutes');

-- ################ 04_comments.sql ################
-- Table comments
COMMENT ON TABLE roles IS 'The five roles: owner, admin, receptionist, trainer, member.';
COMMENT ON TABLE permissions IS 'Fine-grained permission codes checked by the API.';
COMMENT ON TABLE role_permissions IS 'Which permissions each role has. The owner can adjust this per gym.';
COMMENT ON TABLE users IS 'One login identity for every person (staff and members). Phone is the main identifier; email is optional.';
COMMENT ON TABLE auth_codes IS 'One-time codes for account activation and password reset (stored hashed).';
COMMENT ON TABLE refresh_tokens IS 'Mobile and web sessions. Revoking a row logs that device out.';
COMMENT ON TABLE push_tokens IS 'Device tokens for push notifications on the mobile app.';
COMMENT ON TABLE staff_profiles IS 'Extra details for staff users (owner, admin, receptionist, trainer).';
COMMENT ON TABLE trainers IS 'Trainer details. A trainer is a staff user with this extra row.';
COMMENT ON TABLE gym_settings IS 'Single-row table with gym details, closing time, capacity, grace period and busy thresholds.';
COMMENT ON TABLE import_batches IS 'One row per Excel/CSV member import, so an import can be traced and undone.';
COMMENT ON TABLE import_batch_rows IS 'Every row of an import with its result and error message.';
COMMENT ON TABLE members IS 'Gym member profile. Login and contact details live in users. Status is computed, not stored.';
COMMENT ON TABLE member_notes IS 'Notes by trainers and admins. Private notes are visible to staff only.';
COMMENT ON TABLE membership_plans IS 'Plans the gym sells (weekly, monthly, and so on) with price in ETB.';
COMMENT ON TABLE special_offers IS 'Optional discounts on one plan or all plans for a date range.';
COMMENT ON TABLE memberships IS 'A member''s subscription period. Stores a snapshot of plan name, duration and price so later plan edits never change history.';
COMMENT ON TABLE membership_freezes IS 'Periods when a membership is frozen.';
COMMENT ON TABLE membership_events IS 'History of membership actions (assigned, renewed, extended, frozen, cancelled).';
COMMENT ON TABLE receipt_counter IS 'Single-row counter that gives gapless, sequential receipt numbers.';
COMMENT ON TABLE payments IS 'Every payment. Never deleted: pending, verified or voided. Amount cannot be edited.';
COMMENT ON TABLE payment_attachments IS 'Photos of transfer screenshots and receipts attached to a payment.';
COMMENT ON TABLE refunds IS 'Approved refunds against a payment.';
COMMENT ON TABLE expenses IS 'Gym expenses (rent, electricity, salaries, and so on).';
COMMENT ON TABLE qr_tokens IS 'The secret token inside the printed QR code. Only one can be active.';
COMMENT ON TABLE attendance IS 'One row per member per local day: check-in, optional check-out.';
COMMENT ON TABLE checkin_attempts IS 'Every scan or manual attempt with its result, including rejected ones.';
COMMENT ON TABLE muscle_groups IS 'Muscle categories used by the exercise library.';
COMMENT ON TABLE equipment_types IS 'Equipment categories used by the exercise library.';
COMMENT ON TABLE exercises IS 'Exercise library: name, muscles, equipment, difficulty, instructions.';
COMMENT ON TABLE exercise_secondary_muscles IS 'Secondary muscles worked by an exercise.';
COMMENT ON TABLE workout_plans IS 'Reusable workout plan templates, or an individual plan for one member.';
COMMENT ON TABLE workout_days IS 'Days of the week in a plan (training or rest).';
COMMENT ON TABLE workout_day_exercises IS 'Exercises in a workout day with sets, reps, rest and optional target weight.';
COMMENT ON TABLE member_workout_plans IS 'Assignment of a plan template to a member with dates and status. Progress belongs to the assignment.';
COMMENT ON TABLE workout_sessions IS 'One workout a member performed. client_id makes offline sync safe to retry.';
COMMENT ON TABLE workout_logs IS 'Exercises performed in a session, with a snapshot of the plan targets.';
COMMENT ON TABLE set_logs IS 'The actual weight and repetitions for each set.';
COMMENT ON TABLE body_measurements IS 'Body measurements recorded by trainers over time.';
COMMENT ON TABLE fitness_assessments IS 'Written fitness assessments by a trainer.';
COMMENT ON TABLE notifications IS 'In-app notifications for all roles. The dedupe key stops reminders being sent twice.';
COMMENT ON TABLE equipment_items IS 'Optional: gym equipment register.';
COMMENT ON TABLE equipment_maintenance IS 'Optional: maintenance history and cost per equipment item.';
COMMENT ON TABLE audit_logs IS 'Append-only log of sensitive actions. Rows can never be edited or deleted.';

-- Column comments (the non-obvious ones)
COMMENT ON COLUMN users.phone IS 'Normalized international format, for example +251911234567.';
COMMENT ON COLUMN users.password_hash IS 'Hashed password. NULL until the person activates the account.';
COMMENT ON COLUMN users.activated_at IS 'NULL means invited or imported but not yet activated.';
COMMENT ON COLUMN gym_settings.grace_days IS 'Days after expiry when check-in is still allowed. 0 = none.';
COMMENT ON COLUMN gym_settings.busy_quiet_below_pct IS 'Quiet if people inside are below this percent of capacity.';
COMMENT ON COLUMN gym_settings.busy_busy_above_pct IS 'Busy if people inside are above this percent of capacity.';
COMMENT ON COLUMN members.membership_code IS 'Readable ID shown on cards and searches, for example GYM-000123.';
COMMENT ON COLUMN members.manual_status IS 'none, suspended, frozen or inactive. Active and expired are computed from dates (view v_member_status).';
COMMENT ON COLUMN members.import_batch_id IS 'Set when the member was created by an Excel import.';
COMMENT ON COLUMN memberships.plan_name IS 'Snapshot of the plan name at purchase.';
COMMENT ON COLUMN memberships.price_charged IS 'Snapshot of the price at purchase (after any offer).';
COMMENT ON COLUMN memberships.renewed_from_id IS 'Previous membership when this row is a renewal.';
COMMENT ON COLUMN payments.receipt_no IS 'Sequential receipt number, assigned automatically, never reused.';
COMMENT ON COLUMN payments.status IS 'pending (recorded, waiting), verified (counts as revenue), voided (cancelled, final).';
COMMENT ON COLUMN payments.reference_no IS 'Bank or Telebirr reference. Required for transfers and unique among non-voided payments.';
COMMENT ON COLUMN payments.note IS 'For product sales: what was sold (for example 2 water bottles).';
COMMENT ON COLUMN payments.trainer_id IS 'Set for personal training payments.';
COMMENT ON COLUMN qr_tokens.token_hash IS 'Hash of the secret in the QR link. The raw token is never stored.';
COMMENT ON COLUMN attendance.local_date IS 'Calendar day in Africa/Addis_Ababa time, filled by a trigger. Unique per member.';
COMMENT ON COLUMN attendance.auto_closed IS 'True when the system closed a forgotten visit at closing time.';
COMMENT ON COLUMN attendance.override_reason IS 'Reason when staff overrode a rejected check-in.';
COMMENT ON COLUMN checkin_attempts.result IS 'success, expired, suspended, frozen, inactive, already_checked_in, already_checked_out, invalid_qr, not_checked_in.';
COMMENT ON COLUMN workout_plans.for_member_id IS 'Set when the plan was made for one specific member.';
COMMENT ON COLUMN workout_days.weekday IS '1 = Monday ... 7 = Sunday.';
COMMENT ON COLUMN workout_day_exercises.position IS 'Order in the day. Unique per day, checked at commit so reordering works.';
COMMENT ON COLUMN member_workout_plans.status IS 'active, paused or ended. Only one active plan per member.';
COMMENT ON COLUMN workout_sessions.client_id IS 'Generated by the mobile app so a retried upload does not create a duplicate.';
COMMENT ON COLUMN workout_sessions.duration_seconds IS 'Calculated automatically from start and finish times.';
COMMENT ON COLUMN workout_logs.exercise_name IS 'Snapshot of the exercise name so history survives library edits.';
COMMENT ON COLUMN workout_logs.target_reps IS 'Snapshot of the plan target at the time of the workout.';
COMMENT ON COLUMN set_logs.client_id IS 'Generated by the mobile app for safe retry of offline uploads.';
COMMENT ON COLUMN notifications.dedupe_key IS 'For example expiry:123:7 so the 7-day reminder is created once.';
COMMENT ON COLUMN audit_logs.before_data IS 'Row values before the change (when relevant).';
COMMENT ON COLUMN audit_logs.after_data IS 'Row values after the change (when relevant).';

COMMENT ON TABLE payment_gateway_transactions IS 'Online payment attempts through the gateway (Chapa). Becomes a verified payment only after the server verifies it with the gateway.';
COMMENT ON TABLE gateway_webhook_events IS 'Every webhook received from the gateway, stored once (payload hash is unique) with the result of the signature check.';
COMMENT ON COLUMN users.preferred_language IS 'en, am (Amharic) or om (Afan Oromo). Used for app screens, emails and SMS.';
COMMENT ON COLUMN gym_settings.default_language IS 'Language used when a person has not chosen one.';
COMMENT ON COLUMN payment_gateway_transactions.tx_ref IS 'Our unique reference sent to the gateway for each attempt.';
COMMENT ON COLUMN payment_gateway_transactions.provider_reference IS 'The gateway''s own reference for the transaction.';
COMMENT ON COLUMN payment_gateway_transactions.payment_id IS 'The verified payment created after a successful, server-verified transaction.';
COMMENT ON COLUMN gateway_webhook_events.signature_valid IS 'Result of checking the webhook signature. Invalid events are stored but never acted on.';
COMMENT ON TABLE exercise_translations IS 'Amharic and Afan Oromo name and instructions for an exercise. English stays in exercises and is the fallback.';
COMMENT ON TABLE muscle_group_translations IS 'Amharic and Afan Oromo names for muscle groups.';
COMMENT ON TABLE equipment_type_translations IS 'Amharic and Afan Oromo names for equipment types.';
COMMENT ON TABLE membership_plan_translations IS 'Amharic and Afan Oromo name and description for a membership plan.';
COMMENT ON TABLE member_trainer_assignments IS 'History of which trainer looked after which member and when. The current trainer is in the view v_current_trainer.';
COMMENT ON COLUMN member_trainer_assignments.end_date IS 'Last day with this trainer (inclusive). NULL = current. A new trainer starts the next day. Periods cannot overlap.';
COMMENT ON COLUMN memberships.prepaid_amount IS 'Amount the member had already paid before the system was used (imported opening balance). Not a payment record and not counted as revenue.';
COMMENT ON COLUMN memberships.import_batch_id IS 'Set when the membership was created by an Excel import.';
COMMENT ON TABLE refunds IS 'Approved refunds against a verified payment. Together they can never exceed the payment amount. Append-only.';
