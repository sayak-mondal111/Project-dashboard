-- ============================================================================
-- Centralized Project Management Dashboard with Gmail Integration
-- Normalized MySQL / MariaDB Schema (Phase 4)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `project_dashboard`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `project_dashboard`;

-- ----------------------------------------------------------------------------
-- 1. Users (Local Dashboard Authentication)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'manager', 'member') NOT NULL DEFAULT 'admin',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Connected Gmail Accounts (Encrypted OAuth 2.0 Tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `connected_accounts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `gmail_address` VARCHAR(190) NOT NULL,
  `encrypted_access_token` TEXT NULL,
  `encrypted_refresh_token` TEXT NULL,
  `token_expires_at` DATETIME NULL,
  `scopes` TEXT NULL,
  `status` ENUM('connected', 'expired', 'revoked', 'disconnected') NOT NULL DEFAULT 'disconnected',
  `last_synced_at` DATETIME NULL,
  `last_error` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_gmail` (`user_id`, `gmail_address`),
  CONSTRAINT `fk_connected_accounts_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Clients
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `clients` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_name` VARCHAR(150) NOT NULL,
  `company_name` VARCHAR(180) NULL,
  `email` VARCHAR(190) NOT NULL,
  `secondary_emails` TEXT NULL,
  `phone` VARCHAR(40) NULL,
  `notes` TEXT NULL,
  `created_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_clients_email` (`email`),
  KEY `idx_clients_name` (`client_name`),
  KEY `idx_clients_company` (`company_name`),
  CONSTRAINT `fk_clients_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Projects
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `projects` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NULL,
  `name` VARCHAR(180) NOT NULL,
  `description` TEXT NULL,
  `start_date` DATE NULL,
  `expected_completion_date` DATE NULL,
  `status` ENUM(
    'Not Started',
    'In Progress',
    'On Hold',
    'Pending Client Approval',
    'Completed',
    'Cancelled'
  ) NOT NULL DEFAULT 'Not Started',
  `priority` ENUM('Low', 'Medium', 'High', 'Urgent') NOT NULL DEFAULT 'Medium',
  `assigned_members` VARCHAR(255) NULL,
  `is_archived` TINYINT(1) NOT NULL DEFAULT 0,
  `created_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_projects_client` (`client_id`),
  KEY `idx_projects_status` (`status`),
  KEY `idx_projects_archived` (`is_archived`),
  CONSTRAINT `fk_projects_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_projects_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Email Threads (Gmail Conversation Grouping)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `email_threads` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `connected_account_id` INT UNSIGNED NOT NULL,
  `gmail_thread_id` VARCHAR(128) NOT NULL,
  `subject` VARCHAR(500) NULL,
  `last_message_at` DATETIME NULL,
  `message_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_account_thread` (`connected_account_id`, `gmail_thread_id`),
  KEY `idx_threads_last_message` (`last_message_at`),
  CONSTRAINT `fk_threads_account`
    FOREIGN KEY (`connected_account_id`) REFERENCES `connected_accounts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. Emails (Synced Inbox & Sent Messages — No Duplicate Copies)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `emails` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `connected_account_id` INT UNSIGNED NOT NULL,
  `thread_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NULL,
  `gmail_message_id` VARCHAR(128) NOT NULL,
  `sender_name` VARCHAR(190) NULL,
  `sender_email` VARCHAR(190) NOT NULL,
  `recipient_emails` TEXT NULL,
  `cc_emails` TEXT NULL,
  `subject` VARCHAR(500) NULL,
  `snippet` TEXT NULL,
  `body_text` MEDIUMTEXT NULL,
  `body_html` MEDIUMTEXT NULL,
  `direction` ENUM('inbox', 'sent') NOT NULL DEFAULT 'inbox',
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `gmail_labels` VARCHAR(255) NULL,
  `custom_category` VARCHAR(100) NULL,
  `response_status` ENUM('none', 'pending_reply', 'pending_approval', 'replied', 'approved') NOT NULL DEFAULT 'none',
  `sent_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_account_message` (`connected_account_id`, `gmail_message_id`),
  KEY `idx_emails_thread` (`thread_id`),
  KEY `idx_emails_client` (`client_id`),
  KEY `idx_emails_sender` (`sender_email`),
  KEY `idx_emails_direction` (`direction`),
  KEY `idx_emails_read` (`is_read`),
  KEY `idx_emails_response` (`response_status`),
  KEY `idx_emails_sent_at` (`sent_at`),
  CONSTRAINT `fk_emails_account`
    FOREIGN KEY (`connected_account_id`) REFERENCES `connected_accounts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_emails_thread`
    FOREIGN KEY (`thread_id`) REFERENCES `email_threads` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_emails_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. Email Attachments (Metadata Only; Fetched via Gmail API on Download)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `email_attachments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email_id` INT UNSIGNED NOT NULL,
  `gmail_attachment_id` VARCHAR(255) NOT NULL,
  `filename` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(150) NOT NULL DEFAULT 'application/octet-stream',
  `size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_attachments_email` (`email_id`),
  CONSTRAINT `fk_attachments_email`
    FOREIGN KEY (`email_id`) REFERENCES `emails` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. Project-Email Mapping (Many-to-Many Junction Table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `project_emails` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `project_id` INT UNSIGNED NOT NULL,
  `email_id` INT UNSIGNED NOT NULL,
  `assigned_by` INT UNSIGNED NULL,
  `is_confirmed` TINYINT(1) NOT NULL DEFAULT 1,
  `assigned_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_project_email` (`project_id`, `email_id`),
  KEY `idx_pe_email` (`email_id`),
  CONSTRAINT `fk_pe_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pe_email`
    FOREIGN KEY (`email_id`) REFERENCES `emails` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pe_user`
    FOREIGN KEY (`assigned_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. Tasks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tasks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `project_id` INT UNSIGNED NOT NULL,
  `source_email_id` INT UNSIGNED NULL,
  `title` VARCHAR(220) NOT NULL,
  `description` TEXT NULL,
  `assigned_to` VARCHAR(120) NULL,
  `priority` ENUM('Low', 'Medium', 'High', 'Urgent') NOT NULL DEFAULT 'Medium',
  `due_date` DATE NULL,
  `status` ENUM('Pending', 'In Progress', 'Completed', 'On Hold') NOT NULL DEFAULT 'Pending',
  `notes` TEXT NULL,
  `created_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tasks_project` (`project_id`),
  KEY `idx_tasks_status` (`status`),
  KEY `idx_tasks_due_date` (`due_date`),
  KEY `idx_tasks_email` (`source_email_id`),
  CONSTRAINT `fk_tasks_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tasks_email`
    FOREIGN KEY (`source_email_id`) REFERENCES `emails` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_tasks_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. Internal Notes (Polymorphic Link to Project, Email, Client, or Task)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `notes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NULL,
  `entity_type` ENUM('project', 'email', 'client', 'task') NOT NULL,
  `entity_id` INT UNSIGNED NOT NULL,
  `content` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notes_entity` (`entity_type`, `entity_id`),
  CONSTRAINT `fk_notes_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 11. Activity Logs (Audit Trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NULL,
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(50) NULL,
  `entity_id` INT UNSIGNED NULL,
  `details` TEXT NULL,
  `ip_address` VARCHAR(45) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_logs_created` (`created_at`),
  KEY `idx_logs_action` (`action`),
  CONSTRAINT `fk_logs_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
