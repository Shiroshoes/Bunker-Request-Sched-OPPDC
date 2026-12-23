-- REQSched update: archive for every request list
-- Run once in phpMyAdmin (select the reqsched database > SQL tab > Go).
-- Safe to run again: it only adds what is missing. XAMPP (MariaDB 10.0+) supported.
-- (The app also does this by itself on first load, this file is for doing it by hand.)

-- 1. Staff archive (My Submissions, Staff dashboard)
ALTER TABLE requests ADD COLUMN IF NOT EXISTS archived_at DATETIME NULL;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS archived_by INT UNSIGNED NULL;

-- 2. Manager and Admin archive (one row per request per role)
CREATE TABLE IF NOT EXISTS request_archives (
  request_id  INT UNSIGNED NOT NULL,
  role        VARCHAR(10)  NOT NULL,
  archived_at DATETIME     NOT NULL,
  archived_by INT UNSIGNED NULL,
  PRIMARY KEY (request_id, role)
);

-- 3. Official-email delivery: the Gmail account the Manager sends the
-- release to, entered in the Data Release page's "Add Gmail account" modal.
ALTER TABLE releases ADD COLUMN IF NOT EXISTS official_email VARCHAR(255) NULL;
