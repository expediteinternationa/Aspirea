-- Per-user security policy exemptions in D1 User table:
-- Allows disabling automatic idle sign-out and password expiry for specific accounts in DB.

PRAGMA foreign_keys = ON;

ALTER TABLE "User" ADD COLUMN "disableIdleTimeout" BOOLEAN NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "disablePasswordExpiry" BOOLEAN NOT NULL DEFAULT 0;

UPDATE "User"
SET "disableIdleTimeout" = 1,
    "disablePasswordExpiry" = 1
WHERE lower("email") = 'qa-admin@test.local';
