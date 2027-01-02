-- Incremental D1 migration: Role-based registration hierarchy, approval preview support,
-- modular/granular RBAC, structured page-wise ActivityLog, and indexed ApplicationLog.
-- Safe and idempotent on existing data.

PRAGMA foreign_keys = ON;

-- 1. Extend User table with Generic Admin vs Registered Admin flag and requestedRole
ALTER TABLE "User" ADD COLUMN "isGenericAdmin" BOOLEAN NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "requestedRole" TEXT;

-- Existing initial admins without an approver retain protected Generic Admin authority.
UPDATE "User"
SET "isGenericAdmin" = 1
WHERE "role" = 'ADMIN' AND "approvedById" IS NULL AND "id" != 'user-system';

UPDATE "User"
SET "requestedRole" = "role"
WHERE "requestedRole" IS NULL AND "id" != 'user-system';

-- 2. Extend Permission catalog with module, action, description
ALTER TABLE "Permission" ADD COLUMN "module" TEXT;
ALTER TABLE "Permission" ADD COLUMN "action" TEXT;
ALTER TABLE "Permission" ADD COLUMN "description" TEXT;

INSERT OR IGNORE INTO "Permission" ("id", "code", "module", "action", "description") VALUES
  ('perm-content-view', 'content.view', 'Page Management', 'view', 'View website page sections'),
  ('perm-content-create', 'content.create', 'Page Section Editing', 'create', 'Create drafts and sections'),
  ('perm-content-edit', 'content.edit', 'Page Section Editing', 'edit', 'Edit section text and images'),
  ('perm-content-delete', 'content.delete', 'Page Section Editing', 'delete', 'Delete drafts'),
  ('perm-content-submit', 'content.submit', 'Page Section Editing', 'submit', 'Submit section drafts for approval'),
  ('perm-content-approve', 'content.approve', 'Content Approvals', 'approve', 'Approve or reject submitted section revisions'),
  ('perm-content-publish', 'content.publish', 'Page Section Editing', 'publish', 'Publish section versions directly'),
  ('perm-media-upload', 'media.upload', 'Media Management', 'upload', 'Upload and manage media assets'),
  ('perm-navigation-manage', 'navigation.manage', 'Website Management', 'manage', 'Edit website navigation links'),
  ('perm-pages-manage', 'pages.manage', 'Page Management', 'manage', 'Create and manage website pages and sections'),
  ('perm-users-manage', 'users.manage', 'User Management', 'manage', 'Manage user accounts'),
  ('perm-permissions-manage', 'permissions.manage', 'Permission Management', 'manage', 'Assign and revoke user permissions'),
  ('perm-website-maintenance', 'website.maintenance', 'Website Status', 'manage', 'Toggle public maintenance mode'),
  ('perm-settings-manage', 'settings.manage', 'System Settings', 'manage', 'Update system configuration'),
  ('perm-versions-rollback', 'versions.rollback', 'Version History', 'rollback', 'Roll back published sections'),
  ('perm-audit-view', 'audit.view', 'Activity History', 'view', 'View audit history'),
  ('perm-blog-view', 'blog.view', 'Blog Management', 'view', 'View blog posts'),
  ('perm-blog-create', 'blog.create', 'Blog Management', 'create', 'Create new blog posts'),
  ('perm-blog-edit', 'blog.edit', 'Blog Management', 'edit', 'Edit blog posts'),
  ('perm-blog-draft', 'blog.draft', 'Blog Management', 'draft', 'Save blog drafts'),
  ('perm-blog-submit', 'blog.submit', 'Blog Management', 'submit', 'Submit blog posts for approval'),
  ('perm-blog-approve', 'blog.approve', 'Blog Management', 'approve', 'Approve or reject submitted blogs'),
  ('perm-blog-publish', 'blog.publish', 'Blog Management', 'publish', 'Publish blog posts directly'),
  ('perm-blog-delete', 'blog.delete', 'Blog Management', 'delete', 'Delete or archive blog posts'),
  ('perm-blog-categories', 'blog.categories', 'Blog Management', 'categories', 'Manage blog categories'),
  ('perm-blog-media', 'blog.media', 'Blog Management', 'media', 'Manage blog images and media'),
  ('perm-mod-dashboard', 'module.dashboard', 'Dashboard', 'access', 'Access dashboard overview'),
  ('perm-mod-pages', 'module.pages', 'Page Management', 'access', 'Access website pages module'),
  ('perm-mod-section-editor', 'module.section_editor', 'Page Section Editing', 'access', 'Access section editor and preview'),
  ('perm-mod-media', 'module.media', 'Media Management', 'access', 'Access media library module'),
  ('perm-mod-blogs', 'module.blogs', 'Blog Management', 'access', 'Access blog management module'),
  ('perm-mod-drafts', 'module.drafts', 'Draft Management', 'access', 'Access My Drafts website page-section drafts'),
  ('perm-mod-activity', 'module.activity', 'Activity History', 'access', 'Access My Activity history module'),
  ('perm-mod-approvals', 'module.approvals', 'Content Approvals', 'access', 'Access Content Approvals queue'),
  ('perm-mod-logs', 'module.logs', 'Application Logs', 'access', 'Access Application Logs viewer');

UPDATE "Permission" SET "module" = COALESCE("module", 'General'), "action" = COALESCE("action", 'access');

-- 3. Extend UserPermission to support revocation audit timestamps
ALTER TABLE "UserPermission" ADD COLUMN "revokedAt" DATETIME;
ALTER TABLE "UserPermission" ADD COLUMN "revokedById" TEXT;

DROP INDEX IF EXISTS "uq_global_grant";
DROP INDEX IF EXISTS "uq_page_grant";
DROP INDEX IF EXISTS "uq_section_grant";
CREATE UNIQUE INDEX IF NOT EXISTS "uq_global_grant" ON "UserPermission"("userId","permissionId","websiteId") WHERE "scope"='GLOBAL' AND "revokedAt" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "uq_page_grant" ON "UserPermission"("userId","permissionId","pageId") WHERE "scope"='PAGE' AND "revokedAt" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "uq_section_grant" ON "UserPermission"("userId","permissionId","sectionId") WHERE "scope"='SECTION' AND "revokedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "UserPermission_userId_revokedAt_idx" ON "UserPermission"("userId","revokedAt");

-- 4. RegistrationApproval table
CREATE TABLE IF NOT EXISTS "RegistrationApproval" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "requestedRole" TEXT NOT NULL DEFAULT 'EMPLOYEE' CHECK ("requestedRole" IN ('ADMIN','SUB_ADMIN','EMPLOYEE')),
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED')),
  "reviewedById" TEXT,
  "reviewerRole" TEXT,
  "reviewedAt" DATETIME,
  "rejectionReason" TEXT,
  "remarks" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RegistrationApproval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "RegistrationApproval_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "RegistrationApproval_status_createdAt_idx" ON "RegistrationApproval"("status","createdAt");
CREATE INDEX IF NOT EXISTS "RegistrationApproval_userId_status_idx" ON "RegistrationApproval"("userId","status");
CREATE INDEX IF NOT EXISTS "RegistrationApproval_requestedRole_status_idx" ON "RegistrationApproval"("requestedRole","status");

-- Backfill existing users into RegistrationApproval if not already present
INSERT OR IGNORE INTO "RegistrationApproval" (
  "id", "userId", "requestedRole", "status", "reviewedById", "reviewerRole", "reviewedAt", "createdAt"
)
SELECT
  'reg-' || u."id",
  u."id",
  COALESCE(u."requestedRole", u."role"),
  CASE
    WHEN u."accountStatus" = 'PENDING_APPROVAL' THEN 'PENDING'
    WHEN u."accountStatus" = 'REJECTED' THEN 'REJECTED'
    ELSE 'APPROVED'
  END,
  u."approvedById",
  CASE WHEN u."approvedById" IS NOT NULL THEN 'ADMIN' ELSE NULL END,
  u."approvedAt",
  u."createdAt"
FROM "User" u
WHERE u."id" != 'user-system' AND (u."isGenericAdmin" = 0 OR u."approvedById" IS NOT NULL OR u."accountStatus" = 'PENDING_APPROVAL');

-- 5. Structured Page-Wise ActivityLog table
CREATE TABLE IF NOT EXISTS "ActivityLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "pageId" TEXT,
  "sectionId" TEXT,
  "actionType" TEXT NOT NULL,
  "contentType" TEXT NOT NULL DEFAULT 'Text',
  "fieldName" TEXT,
  "oldValue" TEXT,
  "newValue" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SUCCESS',
  "details" JSON NOT NULL DEFAULT '{}',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "ActivityLog_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE SET NULL,
  CONSTRAINT "ActivityLog_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "ActivityLog_userId_createdAt_idx" ON "ActivityLog"("userId","createdAt");
CREATE INDEX IF NOT EXISTS "ActivityLog_userId_pageId_createdAt_idx" ON "ActivityLog"("userId","pageId","createdAt");
CREATE INDEX IF NOT EXISTS "ActivityLog_pageId_sectionId_idx" ON "ActivityLog"("pageId","sectionId");
CREATE INDEX IF NOT EXISTS "ActivityLog_actionType_status_idx" ON "ActivityLog"("actionType","status");

-- Backfill existing ContentVersion entries as historical ActivityLog rows
INSERT OR IGNORE INTO "ActivityLog" (
  "id", "userId", "pageId", "sectionId", "actionType", "contentType", "fieldName", "oldValue", "newValue", "status", "details", "createdAt"
)
SELECT
  'act-ver-' || v."id",
  v."authorId",
  s."pageId",
  v."sectionId",
  CASE v."state"
    WHEN 'PUBLISHED' THEN 'Content Published'
    WHEN 'APPROVED' THEN 'Change Approved'
    WHEN 'REJECTED' THEN 'Change Rejected'
    WHEN 'PENDING' THEN 'Draft Submitted'
    ELSE 'Draft Created'
  END,
  'Section',
  s."sectionKey",
  NULL,
  'Version v' || v."number",
  v."state",
  json_object('versionId', v."id", 'number', v."number"),
  v."createdAt"
FROM "ContentVersion" v
JOIN "Section" s ON s."id" = v."sectionId"
WHERE v."authorId" != 'user-system';

-- 6. Indexed ApplicationLog table
CREATE TABLE IF NOT EXISTS "ApplicationLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "userName" TEXT,
  "userRole" TEXT,
  "eventType" TEXT NOT NULL,
  "module" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "targetType" TEXT,
  "targetId" TEXT,
  "previousValue" TEXT,
  "newValue" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SUCCESS',
  "errorDetails" TEXT,
  "details" TEXT NOT NULL DEFAULT '{}',
  "ipAddress" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ApplicationLog_createdAt_idx" ON "ApplicationLog"("createdAt");
CREATE INDEX IF NOT EXISTS "ApplicationLog_eventType_createdAt_idx" ON "ApplicationLog"("eventType","createdAt");
CREATE INDEX IF NOT EXISTS "ApplicationLog_module_createdAt_idx" ON "ApplicationLog"("module","createdAt");
CREATE INDEX IF NOT EXISTS "ApplicationLog_userRole_status_createdAt_idx" ON "ApplicationLog"("userRole","status","createdAt");
CREATE INDEX IF NOT EXISTS "ApplicationLog_userId_createdAt_idx" ON "ApplicationLog"("userId","createdAt");

-- Preserve existing AuditLog history inside ApplicationLog
INSERT OR IGNORE INTO "ApplicationLog" (
  "id", "userId", "userName", "userRole", "eventType", "module", "action", "targetType", "targetId", "status", "details", "createdAt"
)
SELECT
  'applog-' || a."id",
  a."actorId",
  u."name",
  u."role",
  CASE
    WHEN a."action" LIKE 'auth.register%' THEN 'Registration'
    WHEN a."action" LIKE 'auth.%' THEN 'Authentication'
    WHEN a."action" LIKE 'approval.%' OR a."action" LIKE 'user.approve%' OR a."action" LIKE 'user.reject%' OR a."action" LIKE 'registration.%' THEN 'Approval'
    WHEN a."action" LIKE 'user.%' THEN 'User Management'
    WHEN a."action" LIKE 'assignments.%' OR a."action" LIKE 'permission%' THEN 'Permission Management'
    WHEN a."action" LIKE 'blog.%' THEN 'Blog Management'
    WHEN a."action" LIKE 'media.%' THEN 'Media Management'
    WHEN a."action" LIKE 'page.%' OR a."action" LIKE 'section.%' OR a."action" LIKE 'version.%' OR a."action" LIKE 'draft.%' THEN 'Page Management'
    WHEN a."action" LIKE 'error.%' THEN 'Errors'
    ELSE 'System Events'
  END,
  a."entityType",
  a."action",
  a."entityType",
  a."entityId",
  CASE WHEN a."action" LIKE '%failed%' OR a."action" LIKE 'error.%' THEN 'FAILURE' ELSE 'SUCCESS' END,
  a."details",
  a."createdAt"
FROM "AuditLog" a
LEFT JOIN "User" u ON u."id" = a."actorId";

-- Ensure existing active SUB_ADMIN/EMPLOYEE users with page assignments retain module.pages + module.section_editor + module.drafts + module.activity + module.dashboard
INSERT OR IGNORE INTO "UserPermission" ("id", "userId", "permissionId", "scope", "websiteId", "grantedById", "createdAt")
SELECT
  lower(hex(randomblob(16))),
  pa."userId",
  p."id",
  'GLOBAL',
  'site-aspirea',
  pa."assignedById",
  CURRENT_TIMESTAMP
FROM "PageAssignment" pa
JOIN "User" u ON u."id" = pa."userId"
JOIN "Permission" p ON p."code" IN ('module.dashboard','module.pages','module.section_editor','module.drafts','module.activity')
WHERE u."role" IN ('SUB_ADMIN','EMPLOYEE')
GROUP BY pa."userId", p."id";
