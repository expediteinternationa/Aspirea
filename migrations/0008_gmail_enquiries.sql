-- Additive Gmail SMTP / OAuth 2.0 Configuration, Enquiries, Email Templates, and Email Delivery Logs
-- Safe and idempotent on existing Cloudflare D1 data.

PRAGMA foreign_keys = ON;

-- 1. Email configuration metadata + AES-256-GCM encrypted credentials (no plaintext SMTP secrets)
CREATE TABLE IF NOT EXISTS "EmailSetting" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'GMAIL' CHECK ("provider" IN ('GMAIL')),
  "smtpHost" TEXT NOT NULL DEFAULT 'smtp.gmail.com',
  "smtpPort" INTEGER NOT NULL DEFAULT 587,
  "encryption" TEXT NOT NULL DEFAULT 'STARTTLS' CHECK ("encryption" IN ('STARTTLS', 'TLS')),
  "authMode" TEXT NOT NULL DEFAULT 'OAUTH2' CHECK ("authMode" IN ('OAUTH2', 'APP_PASSWORD')),
  "senderEmail" TEXT NOT NULL DEFAULT '',
  "senderDisplayName" TEXT NOT NULL DEFAULT 'ASPIREA Enquiries',
  "receiverEmail" TEXT NOT NULL DEFAULT '',
  "additionalReceiverEmails" TEXT NOT NULL DEFAULT '[]',
  "ccEmail" TEXT NOT NULL DEFAULT '',
  "bccEmail" TEXT NOT NULL DEFAULT '',
  "replyToEmail" TEXT NOT NULL DEFAULT '',
  "subjectTemplate" TEXT NOT NULL DEFAULT 'New Enquiry [{{reference}}] from {{name}} — {{service}}',
  "notificationsEnabled" BOOLEAN NOT NULL DEFAULT 1,
  "customerAutoReplyEnabled" BOOLEAN NOT NULL DEFAULT 1,
  "oauthClientId" TEXT NOT NULL DEFAULT '',
  "encryptedSecrets" TEXT,
  "hasAppPassword" BOOLEAN NOT NULL DEFAULT 0,
  "hasOAuthCredentials" BOOLEAN NOT NULL DEFAULT 0,
  "credentialsUpdatedAt" DATETIME,
  "lastTestedAt" DATETIME,
  "lastTestStatus" TEXT,
  "lastTestMessage" TEXT,
  "updatedById" TEXT,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailSetting_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailSetting_websiteId_key" ON "EmailSetting"("websiteId");

INSERT OR IGNORE INTO "EmailSetting" (
  "id", "websiteId", "provider", "smtpHost", "smtpPort", "encryption", "authMode",
  "senderEmail", "senderDisplayName", "receiverEmail", "additionalReceiverEmails",
  "ccEmail", "bccEmail", "replyToEmail", "subjectTemplate",
  "notificationsEnabled", "customerAutoReplyEnabled"
)
SELECT
  'email-config-' || w."id",
  w."id",
  'GMAIL',
  'smtp.gmail.com',
  587,
  'STARTTLS',
  'OAUTH2',
  '',
  'ASPIREA Enquiries',
  '',
  '[]',
  '',
  '',
  '',
  'New Enquiry [{{reference}}] from {{name}} — {{service}}',
  1,
  1
FROM "Website" w
LIMIT 1;

-- 2. Customizable Email Templates (Admin Notification + Customer Auto-Reply)
CREATE TABLE IF NOT EXISTS "EmailTemplate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "templateKey" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "subjectTemplate" TEXT NOT NULL,
  "bodyTextTemplate" TEXT NOT NULL,
  "bodyHtmlTemplate" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT 1,
  "updatedById" TEXT,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailTemplate_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailTemplate_websiteId_templateKey_key" ON "EmailTemplate"("websiteId", "templateKey");

INSERT OR IGNORE INTO "EmailTemplate" (
  "id", "websiteId", "templateKey", "name", "subjectTemplate", "bodyTextTemplate", "bodyHtmlTemplate", "enabled"
)
SELECT
  'tpl-admin-' || w."id",
  w."id",
  'ADMIN_ENQUIRY_NOTIFICATION',
  'Admin Enquiry Notification',
  'New Enquiry [{{reference}}] from {{name}} — {{service}}',
  'New enquiry received on ASPIREA website.' || char(10) ||
  'Reference: {{reference}}' || char(10) ||
  'Source: {{source}}' || char(10) ||
  'Name: {{name}}' || char(10) ||
  'Email: {{email}}' || char(10) ||
  'Phone: {{phone}}' || char(10) ||
  'Company: {{company}}' || char(10) ||
  'Service: {{service}}' || char(10) ||
  'Submitted: {{submittedAt}}' || char(10) || char(10) ||
  'Message:' || char(10) || '{{message}}',
  '<h2>New Enquiry Received ({{reference}})</h2><p><strong>Source:</strong> {{source}}<br/><strong>Name:</strong> {{name}}<br/><strong>Email:</strong> {{email}}<br/><strong>Phone:</strong> {{phone}}<br/><strong>Company:</strong> {{company}}<br/><strong>Service:</strong> {{service}}<br/><strong>Submitted:</strong> {{submittedAt}}</p><hr/><p><strong>Message:</strong></p><p>{{message}}</p>',
  1
FROM "Website" w
LIMIT 1;

INSERT OR IGNORE INTO "EmailTemplate" (
  "id", "websiteId", "templateKey", "name", "subjectTemplate", "bodyTextTemplate", "bodyHtmlTemplate", "enabled"
)
SELECT
  'tpl-customer-' || w."id",
  w."id",
  'CUSTOMER_AUTO_REPLY',
  'Customer Enquiry Acknowledgement',
  'We received your enquiry [{{reference}}] — ASPIREA',
  'Dear {{name}},' || char(10) || char(10) ||
  'Thank you for reaching out to ASPIREA regarding {{service}}.' || char(10) ||
  'Your reference ID is {{reference}}.' || char(10) || char(10) ||
  'Our team has received your enquiry and will respond shortly.' || char(10) || char(10) ||
  'Warm regards,' || char(10) || 'ASPIREA Team',
  '<h2>Thank you for contacting ASPIREA</h2><p>Dear {{name}},</p><p>We have received your enquiry regarding <strong>{{service}}</strong> (Reference: <strong>{{reference}}</strong>).</p><p>Our team will review your details and follow up shortly.</p><p>Warm regards,<br/>ASPIREA Team</p>',
  1
FROM "Website" w
LIMIT 1;

-- 3. Website Enquiries Table
CREATE TABLE IF NOT EXISTS "Enquiry" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "referenceCode" TEXT NOT NULL,
  "websiteId" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'CONTACT_US',
  "pageUrl" TEXT,
  "fullName" TEXT NOT NULL,
  "email" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "company" TEXT,
  "service" TEXT NOT NULL DEFAULT 'General Enquiry',
  "message" TEXT NOT NULL,
  "metadataJson" TEXT NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL DEFAULT 'NEW' CHECK ("status" IN ('NEW', 'IN_PROGRESS', 'CONTACTED', 'RESOLVED', 'CLOSED')),
  "notificationStatus" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("notificationStatus" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED', 'PARTIAL')),
  "customerAutoReplyStatus" TEXT NOT NULL DEFAULT 'SKIPPED' CHECK ("customerAutoReplyStatus" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
  "lastDeliveryError" TEXT,
  "assignedToId" TEXT,
  "assignedById" TEXT,
  "assignedAt" DATETIME,
  "notes" TEXT,
  "ipAddress" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Enquiry_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE,
  CONSTRAINT "Enquiry_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL,
  CONSTRAINT "Enquiry_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Enquiry_referenceCode_key" ON "Enquiry"("referenceCode");
CREATE INDEX IF NOT EXISTS "Enquiry_status_createdAt_idx" ON "Enquiry"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Enquiry_notificationStatus_createdAt_idx" ON "Enquiry"("notificationStatus", "createdAt");
CREATE INDEX IF NOT EXISTS "Enquiry_assignedToId_createdAt_idx" ON "Enquiry"("assignedToId", "createdAt");
CREATE INDEX IF NOT EXISTS "Enquiry_source_createdAt_idx" ON "Enquiry"("source", "createdAt");
CREATE INDEX IF NOT EXISTS "Enquiry_email_idx" ON "Enquiry"("email");

-- 4. Email Delivery Logs Table (never stores secrets or credentials)
CREATE TABLE IF NOT EXISTS "EmailDeliveryLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "enquiryId" TEXT,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('ADMIN_NOTIFICATION', 'CUSTOMER_AUTO_REPLY', 'TEST_EMAIL', 'SMTP_CHECK')),
  "provider" TEXT NOT NULL DEFAULT 'GMAIL',
  "authMode" TEXT NOT NULL DEFAULT 'OAUTH2',
  "senderEmail" TEXT NOT NULL DEFAULT '',
  "recipientEmails" TEXT NOT NULL DEFAULT '[]',
  "ccEmails" TEXT NOT NULL DEFAULT '[]',
  "bccEmails" TEXT NOT NULL DEFAULT '[]',
  "replyToEmail" TEXT,
  "subject" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL CHECK ("status" IN ('SENT', 'FAILED', 'SKIPPED')),
  "smtpResponse" TEXT,
  "errorMessage" TEXT,
  "triggeredById" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailDeliveryLog_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE SET NULL,
  CONSTRAINT "EmailDeliveryLog_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "EmailDeliveryLog_createdAt_idx" ON "EmailDeliveryLog"("createdAt");
CREATE INDEX IF NOT EXISTS "EmailDeliveryLog_status_createdAt_idx" ON "EmailDeliveryLog"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "EmailDeliveryLog_kind_createdAt_idx" ON "EmailDeliveryLog"("kind", "createdAt");
CREATE INDEX IF NOT EXISTS "EmailDeliveryLog_enquiryId_createdAt_idx" ON "EmailDeliveryLog"("enquiryId", "createdAt");

-- 5. Granular Permissions for Enquiries & Email Settings
INSERT OR IGNORE INTO "Permission" ("id", "code", "module", "action", "description") VALUES
  ('perm-mod-enquiries', 'module.enquiries', 'Enquiry Management', 'access', 'Access Enquiry Management module'),
  ('perm-mod-email-settings', 'module.email_settings', 'Email Configuration', 'access', 'Access Gmail SMTP & Email Configuration module'),
  ('perm-enquiries-view', 'enquiries.view', 'Enquiry Management', 'view', 'View enquiries and visitor details'),
  ('perm-enquiries-manage', 'enquiries.manage', 'Enquiry Management', 'manage', 'Update enquiry status, retry failed emails, and export enquiries'),
  ('perm-enquiries-assign', 'enquiries.assign', 'Enquiry Management', 'assign', 'Assign enquiries to employees'),
  ('perm-email-settings-manage', 'email.settings.manage', 'Email Configuration', 'manage', 'Configure Gmail SMTP, OAuth2, and test email delivery');
