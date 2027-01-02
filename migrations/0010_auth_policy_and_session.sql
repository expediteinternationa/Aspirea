-- Incremental security policy migration:
-- 1. Stores 10-minute session idle timeout and 90-day (3-month) password expiry in D1 WebsiteSetting.
-- 2. Tracks Session.lastActivityAt and User.passwordChangedAt non-destructively.

PRAGMA foreign_keys = ON;

ALTER TABLE "WebsiteSetting" ADD COLUMN "sessionIdleTimeoutMinutes" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "WebsiteSetting" ADD COLUMN "passwordExpiryDays" INTEGER NOT NULL DEFAULT 90;

ALTER TABLE "Session" ADD COLUMN "lastActivityAt" DATETIME;
UPDATE "Session"
SET "lastActivityAt" = COALESCE("lastActivityAt", "createdAt", CURRENT_TIMESTAMP);

ALTER TABLE "User" ADD COLUMN "passwordChangedAt" DATETIME;
UPDATE "User"
SET "passwordChangedAt" = COALESCE("passwordChangedAt", "updatedAt", "createdAt", CURRENT_TIMESTAMP)
WHERE "id" != 'user-system';
