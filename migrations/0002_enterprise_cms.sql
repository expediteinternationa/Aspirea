-- Additive enterprise CMS migration for Cloudflare D1 (SQLite).
-- Preserves all existing tables and production data.

PRAGMA foreign_keys = ON;

-- 1. Extend User table with enterprise registration, status, and disable fields
ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "User" ADD COLUMN "department" TEXT;
ALTER TABLE "User" ADD COLUMN "accountStatus" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "User" ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT 1;
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "approvedById" TEXT;
ALTER TABLE "User" ADD COLUMN "approvedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "disabledById" TEXT;
ALTER TABLE "User" ADD COLUMN "disabledAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "disabledUntil" DATETIME;
ALTER TABLE "User" ADD COLUMN "disableReason" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username") WHERE "username" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "User_role_accountStatus_idx" ON "User"("role", "accountStatus");

-- Backfill username for existing users if NULL
UPDATE "User"
SET "username" = lower(substr("email", 1, instr("email", '@') - 1)) || '-' || substr("id", 1, 4)
WHERE "username" IS NULL AND instr("email", '@') > 1;

-- 2. Extend Session table with rememberMe, CSRF hash, and request context
ALTER TABLE "Session" ADD COLUMN "rememberMe" BOOLEAN NOT NULL DEFAULT 0;
ALTER TABLE "Session" ADD COLUMN "csrfTokenHash" TEXT;
ALTER TABLE "Session" ADD COLUMN "userAgent" TEXT;
ALTER TABLE "Session" ADD COLUMN "ipAddress" TEXT;

-- 3. Extend WebsiteSetting & ApprovalRequest
ALTER TABLE "WebsiteSetting" ADD COLUMN "blogFeedUrl" TEXT;
ALTER TABLE "WebsiteSetting" ADD COLUMN "updatedById" TEXT;

ALTER TABLE "ApprovalRequest" ADD COLUMN "assignedReviewerId" TEXT;
ALTER TABLE "ApprovalRequest" ADD COLUMN "overrideById" TEXT;
ALTER TABLE "ApprovalRequest" ADD COLUMN "overrideAction" TEXT;
ALTER TABLE "ApprovalRequest" ADD COLUMN "overrideAt" DATETIME;

-- 4. Password reset & email verification tokens
CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "usedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken"("userId", "expiresAt");

CREATE TABLE IF NOT EXISTS "EmailVerificationToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "usedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "EmailVerificationToken_userId_expiresAt_idx" ON "EmailVerificationToken"("userId", "expiresAt");

-- 5. Account disable settings & history
CREATE TABLE IF NOT EXISTS "AccountDisableSetting" (
  "websiteId" TEXT NOT NULL PRIMARY KEY,
  "defaultDisableDays" INTEGER NOT NULL DEFAULT 5,
  "updatedById" TEXT,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountDisableSetting_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "AccountDisableHistory" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "disabledById" TEXT NOT NULL,
  "disabledAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "disabledUntil" DATETIME NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DISABLED' CHECK ("status" IN ('DISABLED', 'REACTIVATED')),
  "reactivatedById" TEXT,
  "reactivatedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountDisableHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "AccountDisableHistory_disabledById_fkey" FOREIGN KEY ("disabledById") REFERENCES "User"("id") ON DELETE RESTRICT,
  CONSTRAINT "AccountDisableHistory_reactivatedById_fkey" FOREIGN KEY ("reactivatedById") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "AccountDisableHistory_userId_status_idx" ON "AccountDisableHistory"("userId", "status");
CREATE INDEX IF NOT EXISTS "AccountDisableHistory_disabledUntil_idx" ON "AccountDisableHistory"("disabledUntil");

-- 6. Page & Section Assignments
CREATE TABLE IF NOT EXISTS "PageAssignment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "scope" TEXT NOT NULL CHECK ("scope" IN ('GLOBAL', 'PAGE', 'SECTION')),
  "websiteId" TEXT,
  "pageId" TEXT,
  "sectionId" TEXT,
  "assignedById" TEXT NOT NULL,
  "canView" BOOLEAN NOT NULL DEFAULT 0,
  "canCreate" BOOLEAN NOT NULL DEFAULT 0,
  "canEdit" BOOLEAN NOT NULL DEFAULT 0,
  "canDelete" BOOLEAN NOT NULL DEFAULT 0,
  "canSubmit" BOOLEAN NOT NULL DEFAULT 0,
  "canApprove" BOOLEAN NOT NULL DEFAULT 0,
  "canPublish" BOOLEAN NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "valid_assignment_scope" CHECK (
    ("scope"='GLOBAL' AND "websiteId" IS NOT NULL AND "pageId" IS NULL AND "sectionId" IS NULL) OR
    ("scope"='PAGE'   AND "websiteId" IS NULL AND "pageId" IS NOT NULL AND "sectionId" IS NULL) OR
    ("scope"='SECTION' AND "websiteId" IS NULL AND "pageId" IS NULL AND "sectionId" IS NOT NULL)
  ),
  CONSTRAINT "PageAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "PageAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT,
  CONSTRAINT "PageAssignment_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE,
  CONSTRAINT "PageAssignment_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE,
  CONSTRAINT "PageAssignment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_assignment_global" ON "PageAssignment"("userId", "websiteId") WHERE "scope"='GLOBAL';
CREATE UNIQUE INDEX IF NOT EXISTS "uq_assignment_page" ON "PageAssignment"("userId", "pageId") WHERE "scope"='PAGE';
CREATE UNIQUE INDEX IF NOT EXISTS "uq_assignment_section" ON "PageAssignment"("userId", "sectionId") WHERE "scope"='SECTION';
CREATE INDEX IF NOT EXISTS "PageAssignment_userId_scope_idx" ON "PageAssignment"("userId", "scope");

-- 7. Blog management tables
CREATE TABLE IF NOT EXISTS "BlogCategory" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "BlogCategory_slug_key" ON "BlogCategory"("slug");

CREATE TABLE IF NOT EXISTS "BlogTag" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "BlogTag_slug_key" ON "BlogTag"("slug");

CREATE TABLE IF NOT EXISTS "BlogPost" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "excerpt" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL DEFAULT '',
  "featuredImageUrl" TEXT,
  "categoryId" TEXT,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','PENDING_APPROVAL','APPROVED','PUBLISHED','REJECTED','ARCHIVED')),
  "authorId" TEXT NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" DATETIME,
  "reviewComment" TEXT,
  "scheduledAt" DATETIME,
  "publishedAt" DATETIME,
  "currentVersionId" TEXT,
  "liveVersionId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BlogPost_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE,
  CONSTRAINT "BlogPost_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BlogCategory"("id") ON DELETE SET NULL,
  CONSTRAINT "BlogPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT,
  CONSTRAINT "BlogPost_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "BlogPost_websiteId_slug_key" ON "BlogPost"("websiteId", "slug");
CREATE INDEX IF NOT EXISTS "BlogPost_status_publishedAt_idx" ON "BlogPost"("status", "publishedAt");
CREATE INDEX IF NOT EXISTS "BlogPost_authorId_status_idx" ON "BlogPost"("authorId", "status");

CREATE TABLE IF NOT EXISTS "BlogVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "blogPostId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "excerpt" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL DEFAULT '',
  "featuredImageUrl" TEXT,
  "categoryId" TEXT,
  "tagsJson" TEXT NOT NULL DEFAULT '[]',
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','PENDING_APPROVAL','APPROVED','PUBLISHED','REJECTED','ARCHIVED')),
  "authorId" TEXT NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" DATETIME,
  "reviewComment" TEXT,
  "scheduledAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BlogVersion_blogPostId_fkey" FOREIGN KEY ("blogPostId") REFERENCES "BlogPost"("id") ON DELETE CASCADE,
  CONSTRAINT "BlogVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS "BlogVersion_blogPostId_number_key" ON "BlogVersion"("blogPostId", "number");
CREATE INDEX IF NOT EXISTS "BlogVersion_blogPostId_createdAt_idx" ON "BlogVersion"("blogPostId", "createdAt");

CREATE TABLE IF NOT EXISTS "BlogPostTag" (
  "blogPostId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  PRIMARY KEY ("blogPostId", "tagId"),
  CONSTRAINT "BlogPostTag_blogPostId_fkey" FOREIGN KEY ("blogPostId") REFERENCES "BlogPost"("id") ON DELETE CASCADE,
  CONSTRAINT "BlogPostTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "BlogTag"("id") ON DELETE CASCADE
);

-- 8. Notifications & Rate Limiting
CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "recipientId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "referenceId" TEXT,
  "referenceType" TEXT,
  "isRead" BOOLEAN NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "Notification_recipientId_isRead_createdAt_idx" ON "Notification"("recipientId", "isRead", "createdAt");

CREATE TABLE IF NOT EXISTS "RateLimit" (
  "key" TEXT NOT NULL PRIMARY KEY,
  "count" INTEGER NOT NULL DEFAULT 0,
  "resetAt" DATETIME NOT NULL
);

-- 9. Backfill existing UserPermission rows into PageAssignment
INSERT OR IGNORE INTO "PageAssignment" (
  "id", "userId", "scope", "websiteId", "pageId", "sectionId", "assignedById",
  "canView", "canCreate", "canEdit", "canDelete", "canSubmit", "canApprove", "canPublish",
  "createdAt", "updatedAt"
)
SELECT
  lower(hex(randomblob(16))),
  up."userId",
  up."scope",
  up."websiteId",
  up."pageId",
  up."sectionId",
  MIN(up."grantedById"),
  MAX(CASE WHEN p."code" = 'content.view' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.create' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.edit' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.delete' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.submit' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.approve' THEN 1 ELSE 0 END),
  MAX(CASE WHEN p."code" = 'content.publish' THEN 1 ELSE 0 END),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "UserPermission" up
JOIN "Permission" p ON p."id" = up."permissionId"
GROUP BY up."userId", up."scope", up."websiteId", up."pageId", up."sectionId";

-- 10. Default AccountDisableSetting row (5 days)
INSERT OR IGNORE INTO "AccountDisableSetting" ("websiteId", "defaultDisableDays", "updatedAt")
SELECT "id", 5, CURRENT_TIMESTAMP FROM "Website";
