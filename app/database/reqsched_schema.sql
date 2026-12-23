-- ============================================================
-- REQSched (OPPDC Bataan) - MySQL/MariaDB schema
-- Converted from DBML (PostgreSQL) for use with XAMPP / phpMyAdmin
--
-- Role model (confirmed against the actual UI):
--   staff   - Receiving: intake, classify, forward requests
--   manager - Releaser: review, schedule, release data
--   admin   - Account Manager: accounts, roles, privacy settings
-- (previously drafted as admin_1 / admin_2 / admin_3 / manager / staff
--  before the UI's real role names were confirmed)
--
-- Other conversion notes:
--   - jsonb -> JSON
--   - timestamp -> DATETIME (avoids MySQL TIMESTAMP's 2038 limit
--     and its auto-update quirks)
--   - bigint pk kept for audit_logs (expected to grow large)
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------------- OFFICES ----------------

CREATE TABLE offices (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(150) NOT NULL UNIQUE,
  official_email VARCHAR(150),
  focal_person   VARCHAR(150),
  is_internal    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'True for OPPDC (staff accounts belong here)',
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------- ACCOUNTS ----------------

CREATE TABLE users (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id          VARCHAR(20)  NOT NULL UNIQUE COMMENT 'e.g. OPPDC-0105',
  first_name           VARCHAR(80)  NOT NULL,
  last_name            VARCHAR(80)  NOT NULL,
  middle_initial       VARCHAR(2),
  suffix               VARCHAR(10)  COMMENT 'Jr., Sr., III',
  account              VARCHAR(80)  NOT NULL UNIQUE COMMENT 'Login / username',
  password_hash        VARCHAR(255) NOT NULL COMMENT 'Hashed only. Never visible to Admin',
  password_changed_at  DATETIME,
  must_change_password TINYINT(1)   NOT NULL DEFAULT 0,
  role                 ENUM('staff','manager','admin') NOT NULL COMMENT 'staff=Receiving, manager=Releaser, admin=Account Manager',
  office_id            INT UNSIGNED NOT NULL,
  profile_picture_path VARCHAR(500),
  avatar_file_id       INT UNSIGNED NULL COMMENT 'profile photo, kept in stored_files',
  status               ENUM('active','deactivated') NOT NULL DEFAULT 'active',
  last_sign_in_at      DATETIME,
  created_by           INT UNSIGNED,
  created_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by           INT UNSIGNED,
  updated_at           DATETIME,
  deactivated_at       DATETIME,
  deactivated_by       INT UNSIGNED,
  reactivated_at       DATETIME,
  CONSTRAINT fk_users_office      FOREIGN KEY (office_id)      REFERENCES offices(id),
  CONSTRAINT fk_users_created_by  FOREIGN KEY (created_by)     REFERENCES users(id),
  CONSTRAINT fk_users_updated_by  FOREIGN KEY (updated_by)     REFERENCES users(id),
  CONSTRAINT fk_users_deact_by    FOREIGN KEY (deactivated_by) REFERENCES users(id),
  INDEX idx_users_role (role),
  INDEX idx_users_status (status),
  INDEX idx_users_office (office_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE password_history (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pwhist_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_pwhist_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Used to block reuse of the last 5 passwords';

CREATE TABLE password_reset_tokens (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  token_hash   VARCHAR(255) NOT NULL UNIQUE COMMENT 'One-time link sent to staff member',
  requested_by INT UNSIGNED,
  expires_at   DATETIME     NOT NULL,
  used_at      DATETIME,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prt_user         FOREIGN KEY (user_id)      REFERENCES users(id),
  CONSTRAINT fk_prt_requested_by FOREIGN KEY (requested_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE user_sessions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  VARCHAR(255) NOT NULL UNIQUE,
  ip_address  VARCHAR(45),
  user_agent  VARCHAR(255),
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME     NOT NULL,
  revoked_at  DATETIME     COMMENT 'Set on Sign Out or deactivation',
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------- REQUESTS ----------------

CREATE TABLE requests (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no         VARCHAR(20)  NOT NULL UNIQUE COMMENT 'e.g. OPPDC-2026-0139',
  office_id            INT UNSIGNED NOT NULL,
  contact_person       VARCHAR(150) COMMENT 'Internal use only. Never shown on public board',
  description          TEXT         NOT NULL,
  type                 ENUM('dataset','other') NOT NULL COMMENT 'other = "Other data transaction" in the UI',
  is_sensitive         TINYINT(1)   NOT NULL DEFAULT 0,
  status               ENUM('pending','on_going','completed') NOT NULL DEFAULT 'pending',
  proposal_date        DATE         NULL COMMENT 'Set by Staff; the deadline is 1 month after it',
  deadline_at          DATETIME     NOT NULL,
  received_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  received_by          INT UNSIGNED NOT NULL,
  forwarded_at         DATETIME,
  completed_at         DATETIME,
  show_on_public_board TINYINT(1)   NOT NULL DEFAULT 1,
  archived_at          DATETIME     COMMENT 'Set when Staff archive it from My Submissions (tidy-up only; the workflow is unchanged)',
  archived_by          INT UNSIGNED,
  intake_step          TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1 Details, 2 Classification, 3 Forward',
  created_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME,
  CONSTRAINT fk_requests_office      FOREIGN KEY (office_id)    REFERENCES offices(id),
  CONSTRAINT fk_requests_received_by FOREIGN KEY (received_by)  REFERENCES users(id),
  INDEX idx_requests_status (status),
  INDEX idx_requests_deadline (deadline_at),
  INDEX idx_requests_office (office_id),
  INDEX idx_requests_type (type),
  INDEX idx_requests_status_deadline (status, deadline_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every uploaded file lives in the database (no uploads folder): one row here, its bytes in 512 KB pieces below.
CREATE TABLE stored_files (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  mime       VARCHAR(120) NOT NULL DEFAULT 'application/octet-stream',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE stored_file_chunks (
  file_id INT UNSIGNED NOT NULL,
  seq     INT UNSIGNED NOT NULL,
  data    MEDIUMBLOB   NOT NULL,
  PRIMARY KEY (file_id, seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE request_attachments (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id   INT UNSIGNED NOT NULL,
  file_name    VARCHAR(255) NOT NULL,
  file_path    VARCHAR(500) NULL COMMENT 'unused: the file is in stored_files',
  stored_file_id INT UNSIGNED NULL,
  link_url     VARCHAR(500) NULL COMMENT 'Google Drive link, used instead of an uploaded file',
  file_size_kb INT UNSIGNED,
  uploaded_by  INT UNSIGNED NOT NULL,
  uploaded_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reqatt_request     FOREIGN KEY (request_id)  REFERENCES requests(id),
  CONSTRAINT fk_reqatt_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Visible to Manager (Releaser) only';

-- ---------------- REVIEW (MANAGER / RELEASER) ----------------

CREATE TABLE request_reviews (
  id                          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id                  INT UNSIGNED NOT NULL UNIQUE,
  reviewed_by                 INT UNSIGNED NOT NULL,
  priority_mode               ENUM('auto_by_deadline','urgent','not_urgent') NOT NULL DEFAULT 'auto_by_deadline',
  priority_override_reason    TEXT,
  is_urgent                   TINYINT(1)   NOT NULL DEFAULT 0,

  chk_details_complete        TINYINT(1)   NOT NULL DEFAULT 0,
  chk_data_available          TINYINT(1)   NOT NULL DEFAULT 0,
  chk_sensitivity_checked     TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'RA 10173',
  chk_approved_for_processing TINYINT(1)   NOT NULL DEFAULT 0,

  start_date                  DATE,
  target_completion_at        DATETIME,
  assigned_to                 INT UNSIGNED,

  message_to_office           TEXT,
  notify_on_status_change     TINYINT(1)   NOT NULL DEFAULT 1,

  created_at                  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  DATETIME,
  CONSTRAINT fk_reviews_request     FOREIGN KEY (request_id)   REFERENCES requests(id),
  CONSTRAINT fk_reviews_reviewed_by FOREIGN KEY (reviewed_by)  REFERENCES users(id),
  CONSTRAINT fk_reviews_assigned_to FOREIGN KEY (assigned_to)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE info_requests (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id   INT UNSIGNED NOT NULL,
  requested_by INT UNSIGNED NOT NULL,
  message      TEXT         NOT NULL,
  response     TEXT,
  responded_at DATETIME,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inforeq_request     FOREIGN KEY (request_id)   REFERENCES requests(id),
  CONSTRAINT fk_inforeq_requested_by FOREIGN KEY (requested_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------- RELEASE ----------------

CREATE TABLE releases (
  id                       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id               INT UNSIGNED NOT NULL UNIQUE,
  released_by               INT UNSIGNED NOT NULL,
  delivery_method          ENUM('secure_download_link','official_email','hand_over') NOT NULL,
  message_to_office        TEXT,
  official_email           VARCHAR(255) NULL,
  chk_pii_removed          TINYINT(1)   NOT NULL DEFAULT 0,
  chk_fields_only          TINYINT(1)   NOT NULL DEFAULT 0,
  chk_authorized_recipient TINYINT(1)   NOT NULL DEFAULT 0,
  released_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_releases_request     FOREIGN KEY (request_id)  REFERENCES requests(id),
  CONSTRAINT fk_releases_released_by FOREIGN KEY (released_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE release_files (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  release_id   INT UNSIGNED NOT NULL,
  file_name    VARCHAR(255) NOT NULL,
  file_path    VARCHAR(500) NULL COMMENT 'unused: the file is in stored_files',
  stored_file_id INT UNSIGNED NULL,
  link_url     VARCHAR(500) NULL COMMENT 'Google Drive link, used instead of an uploaded file',
  file_size_kb INT UNSIGNED,
  prepared_by  INT UNSIGNED NOT NULL,
  is_current   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_relfiles_release     FOREIGN KEY (release_id)  REFERENCES releases(id),
  CONSTRAINT fk_relfiles_prepared_by FOREIGN KEY (prepared_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE download_links (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  release_id          INT UNSIGNED NOT NULL,
  release_file_id     INT UNSIGNED NOT NULL,
  token_hash          VARCHAR(255) NOT NULL UNIQUE,
  expires_at          DATETIME     NOT NULL COMMENT 'created_at + 7 days',
  download_count      INT UNSIGNED NOT NULL DEFAULT 0,
  first_downloaded_at DATETIME,
  last_downloaded_at  DATETIME,
  last_downloaded_ip  VARCHAR(45),
  created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dl_release      FOREIGN KEY (release_id)      REFERENCES releases(id),
  CONSTRAINT fk_dl_release_file FOREIGN KEY (release_file_id) REFERENCES release_files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE handover_acknowledgments (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  release_id          INT UNSIGNED NOT NULL UNIQUE,
  received_by_name    VARCHAR(150) NOT NULL,
  signed_at           DATETIME     NOT NULL,
  signature_file_path VARCHAR(500),
  CONSTRAINT fk_handover_release FOREIGN KEY (release_id) REFERENCES releases(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------- TIMELINE / NOTIFICATIONS / AUDIT ----------------

CREATE TABLE request_timeline (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id  INT UNSIGNED NOT NULL,
  event       VARCHAR(150) NOT NULL,
  from_status ENUM('pending','on_going','completed'),
  to_status   ENUM('pending','on_going','completed'),
  actor_id    INT UNSIGNED NOT NULL,
  occurred_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_timeline_request FOREIGN KEY (request_id) REFERENCES requests(id),
  CONSTRAINT fk_timeline_actor   FOREIGN KEY (actor_id)   REFERENCES users(id),
  INDEX idx_timeline_request_occurred (request_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE notifications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  office_id  INT UNSIGNED NOT NULL,
  channel    ENUM('in_app','email') NOT NULL DEFAULT 'in_app',
  message    TEXT         NOT NULL,
  sent_by    INT UNSIGNED,
  sent_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at    DATETIME,
  CONSTRAINT fk_notif_request FOREIGN KEY (request_id) REFERENCES requests(id),
  CONSTRAINT fk_notif_office  FOREIGN KEY (office_id)  REFERENCES offices(id),
  CONSTRAINT fk_notif_sent_by FOREIGN KEY (sent_by)    REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE audit_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT UNSIGNED,
  action      VARCHAR(160) NOT NULL COMMENT 'Human-readable, matching the Audit page (e.g. "Recorded new request", "Status set to On-going") rather than a fixed code list',
  role_label  VARCHAR(60)  COMMENT 'The page/context the actor was in: Receiving, Review & Scheduling, Data Release, Account Management',
  entity_type VARCHAR(50)  NOT NULL,
  entity_id   INT UNSIGNED,
  request_id  INT UNSIGNED,
  reason      TEXT,
  old_value   JSON,
  new_value   JSON,
  ip_address  VARCHAR(45),
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_actor   FOREIGN KEY (actor_id)   REFERENCES users(id),
  CONSTRAINT fk_audit_request FOREIGN KEY (request_id) REFERENCES requests(id),
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_request (request_id),
  INDEX idx_audit_actor (actor_id),
  INDEX idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------- PRIVACY SETTINGS ----------------
-- Single-row table (id is always 1) backing the Privacy & Access page's
-- switches and Data Protection Officer picker.

CREATE TABLE privacy_settings (
  id                        TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,
  public_office_only        TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Public board shows office name only',
  hide_contacts              TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Hide contact persons from public views',
  restrict_sensitive         TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Restrict sensitive requests to Manager',
  attachments_manager_only   TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Attachments visible to Manager only',
  verify_code_on_signin      TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Verification code at every sign-in',
  auto_signout               TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Auto sign-out after 10 minutes idle',
  delete_attachments_days    SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  dpo_user_id                INT UNSIGNED,
  updated_by                 INT UNSIGNED,
  updated_at                 DATETIME,
  CONSTRAINT fk_privacy_dpo        FOREIGN KEY (dpo_user_id) REFERENCES users(id),
  CONSTRAINT fk_privacy_updated_by FOREIGN KEY (updated_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO privacy_settings (id) VALUES (1);

-- Manager / Admin archive of requests (each role has its own list; Staff use requests.archived_at)
CREATE TABLE request_archives (
  request_id  INT UNSIGNED NOT NULL,
  role        VARCHAR(10)  NOT NULL,
  archived_at DATETIME     NOT NULL,
  archived_by INT UNSIGNED,
  PRIMARY KEY (request_id, role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
