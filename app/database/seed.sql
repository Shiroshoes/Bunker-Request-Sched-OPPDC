-- ============================================================
-- Test data for local development. Run AFTER reqsched_schema.sql.
-- Gives you one working login right away:
--   Account:  juan.delacruz@gmail.com
--   Password: Admin@12345
-- The hash below is bcrypt for that exact password — change it (or add
-- your own user through the Account Management page once login works).
-- ============================================================

INSERT INTO offices (name, official_email, is_internal, is_active) VALUES
  ('Office of the Provincial Planning and Development Coordinator', 'oppdc@bataan.gov.ph', 1, 1),
  ('Provincial Agriculture Office', 'agriculture@bataan.gov.ph', 0, 1),
  ('Provincial Health Office', 'health@bataan.gov.ph', 0, 1),
  ('Provincial Engineering Office', 'engineering@bataan.gov.ph', 0, 1),
  ('Provincial Treasurer''s Office', 'treasurer@bataan.gov.ph', 0, 1);

-- role is one of: staff (Receiving), manager (Releaser), admin (Account Manager)
INSERT INTO users (employee_id, first_name, last_name, account, password_hash, role, office_id, status)
VALUES (
  'OPPDC-0105', 'Juan', 'Dela Cruz', 'juan.delacruz@gmail.com',
  '$2b$10$toFsaUsbSqbCutgNKlsWyOe4sy.LoTAy3d0rcERWJo4JV8hgti2LK',
  'admin', 1, 'active'
);

INSERT INTO users (employee_id, first_name, last_name, account, password_hash, role, office_id, status)
VALUES (
  'OPPDC-0101', 'Maria', 'Santos', 'maria.santos@gmail.com',
  '$2b$10$toFsaUsbSqbCutgNKlsWyOe4sy.LoTAy3d0rcERWJo4JV8hgti2LK',
  'staff', 1, 'active'
);

INSERT INTO users (employee_id, first_name, last_name, account, password_hash, role, office_id, status)
VALUES (
  'OPPDC-0103', 'Pedro', 'Reyes', 'pedro.reyes@gmail.com',
  '$2b$10$toFsaUsbSqbCutgNKlsWyOe4sy.LoTAy3d0rcERWJo4JV8hgti2LK',
  'manager', 1, 'active'
);

-- A deactivated account, to test that AuthController correctly rejects it.
INSERT INTO users (employee_id, first_name, last_name, account, password_hash, role, office_id, status, deactivated_at)
VALUES (
  'OPPDC-0107', 'Ana', 'Cruz', 'ana.cruz@gmail.com',
  '$2b$10$toFsaUsbSqbCutgNKlsWyOe4sy.LoTAy3d0rcERWJo4JV8hgti2LK',
  'manager', 1, 'deactivated', NOW()
);

UPDATE privacy_settings SET dpo_user_id = 1 WHERE id = 1;
