-- Initial D1 (SQLite) schema for the ASPIREA CMS.
-- Mirrors prisma/schema.prisma. Apply with:
--   npx wrangler d1 migrations apply aspirea-cms-db --local
--   npx wrangler d1 migrations apply aspirea-cms-db --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT 1,
  "role" TEXT NOT NULL DEFAULT 'EMPLOYEE' CHECK ("role" IN ('ADMIN','SUB_ADMIN','EMPLOYEE')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

CREATE TABLE IF NOT EXISTS "Website" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "Website_domain_key" ON "Website"("domain");

CREATE TABLE IF NOT EXISTS "WebsiteSetting" (
  "websiteId" TEXT NOT NULL PRIMARY KEY,
  "maintenanceMode" BOOLEAN NOT NULL DEFAULT 0,
  "maintenanceMessage" TEXT NOT NULL DEFAULT 'We are updating our website.',
  "approvalRequired" BOOLEAN NOT NULL DEFAULT 1,
  "theme" JSON NOT NULL DEFAULT '{}',
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "WebsiteSetting_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "Page" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "visible" BOOLEAN NOT NULL DEFAULT 1,
  "seo" JSON NOT NULL DEFAULT '{}',
  CONSTRAINT "Page_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Page_websiteId_slug_key" ON "Page"("websiteId","slug");
CREATE INDEX IF NOT EXISTS "Page_websiteId_idx" ON "Page"("websiteId");

CREATE TABLE IF NOT EXISTS "Section" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "pageId" TEXT NOT NULL,
  "sectionKey" TEXT NOT NULL,
  "sectionType" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "visible" BOOLEAN NOT NULL DEFAULT 1,
  CONSTRAINT "Section_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Section_pageId_sectionKey_key" ON "Section"("pageId","sectionKey");
CREATE INDEX IF NOT EXISTS "Section_pageId_sortOrder_idx" ON "Section"("pageId","sortOrder");

CREATE TABLE IF NOT EXISTS "ContentVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "sectionId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "content" JSON NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("state" IN ('DRAFT','PENDING','APPROVED','REJECTED','PUBLISHED')),
  "authorId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContentVersion_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE,
  CONSTRAINT "ContentVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS "ContentVersion_sectionId_number_key" ON "ContentVersion"("sectionId","number");
CREATE UNIQUE INDEX IF NOT EXISTS "ContentVersion_id_sectionId_key" ON "ContentVersion"("id","sectionId");
CREATE INDEX IF NOT EXISTS "ContentVersion_sectionId_createdAt_idx" ON "ContentVersion"("sectionId","createdAt");

CREATE TABLE IF NOT EXISTS "LiveSection" (
  "sectionId" TEXT NOT NULL PRIMARY KEY,
  "versionId" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "LiveSection_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE,
  CONSTRAINT "LiveSection_versionId_sectionId_fkey" FOREIGN KEY ("versionId","sectionId") REFERENCES "ContentVersion"("id","sectionId") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS "LiveSection_versionId_key" ON "LiveSection"("versionId");
CREATE UNIQUE INDEX IF NOT EXISTS "LiveSection_versionId_sectionId_key" ON "LiveSection"("versionId","sectionId");

CREATE TABLE IF NOT EXISTS "ApprovalRequest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "versionId" TEXT NOT NULL,
  "submitterId" TEXT NOT NULL,
  "reviewerId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED')),
  "comment" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" DATETIME,
  CONSTRAINT "ApprovalRequest_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ContentVersion"("id") ON DELETE RESTRICT,
  CONSTRAINT "ApprovalRequest_submitterId_fkey" FOREIGN KEY ("submitterId") REFERENCES "User"("id") ON DELETE RESTRICT,
  CONSTRAINT "ApprovalRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "ApprovalRequest_status_createdAt_idx" ON "ApprovalRequest"("status","createdAt");
CREATE INDEX IF NOT EXISTS "ApprovalRequest_versionId_status_idx" ON "ApprovalRequest"("versionId","status");

CREATE TABLE IF NOT EXISTS "Publication" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "versionId" TEXT NOT NULL,
  "publisherId" TEXT NOT NULL,
  "reason" TEXT,
  "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Publication_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ContentVersion"("id") ON DELETE RESTRICT,
  CONSTRAINT "Publication_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "User"("id") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "Publication_versionId_publishedAt_idx" ON "Publication"("versionId","publishedAt");

CREATE TABLE IF NOT EXISTS "Permission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Permission_code_key" ON "Permission"("code");

CREATE TABLE IF NOT EXISTS "UserPermission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "permissionId" TEXT NOT NULL,
  "scope" TEXT NOT NULL CHECK ("scope" IN ('GLOBAL','PAGE','SECTION')),
  "websiteId" TEXT,
  "pageId" TEXT,
  "sectionId" TEXT,
  "grantedById" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "valid_permission_scope" CHECK (
    ("scope"='GLOBAL' AND "websiteId" IS NOT NULL AND "pageId" IS NULL AND "sectionId" IS NULL) OR
    ("scope"='PAGE'   AND "websiteId" IS NULL AND "pageId" IS NOT NULL AND "sectionId" IS NULL) OR
    ("scope"='SECTION' AND "websiteId" IS NULL AND "pageId" IS NULL AND "sectionId" IS NOT NULL)
  ),
  CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "UserPermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE RESTRICT,
  CONSTRAINT "UserPermission_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT,
  CONSTRAINT "UserPermission_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE,
  CONSTRAINT "UserPermission_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE,
  CONSTRAINT "UserPermission_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "UserPermission_userId_permissionId_scope_idx" ON "UserPermission"("userId","permissionId","scope");
CREATE UNIQUE INDEX IF NOT EXISTS uq_global_grant ON "UserPermission"("userId","permissionId","websiteId") WHERE "scope"='GLOBAL';
CREATE UNIQUE INDEX IF NOT EXISTS uq_page_grant ON "UserPermission"("userId","permissionId","pageId") WHERE "scope"='PAGE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_section_grant ON "UserPermission"("userId","permissionId","sectionId") WHERE "scope"='SECTION';

CREATE TABLE IF NOT EXISTS "Media" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "publicUrl" TEXT,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "altText" TEXT,
  "uploadedById" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Media_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE,
  CONSTRAINT "Media_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS "Media_storageKey_key" ON "Media"("storageKey");
CREATE INDEX IF NOT EXISTS "Media_websiteId_idx" ON "Media"("websiteId");

CREATE TABLE IF NOT EXISTS "NavigationItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "websiteId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "href" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "visible" BOOLEAN NOT NULL DEFAULT 1,
  CONSTRAINT "NavigationItem_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "NavigationItem_websiteId_sortOrder_idx" ON "NavigationItem"("websiteId","sortOrder");

CREATE TABLE IF NOT EXISTS "Session" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "revokedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX IF NOT EXISTS "Session_userId_expiresAt_idx" ON "Session"("userId","expiresAt");

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "details" JSON NOT NULL DEFAULT '{}',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType","entityId");