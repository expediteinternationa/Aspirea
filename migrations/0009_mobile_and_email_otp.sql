-- Additive Mobile Number storage, Country Code, Email OTP verification flag, and D1 Email OTP table
-- Safe and non-destructive on existing Cloudflare D1 records.

PRAGMA foreign_keys = ON;

ALTER TABLE "EmailSetting" ADD COLUMN "emailOtpEnabled" BOOLEAN NOT NULL DEFAULT 1;

ALTER TABLE "Enquiry" ADD COLUMN "mobile_number" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Enquiry" ADD COLUMN "country_code" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Enquiry" ADD COLUMN "email_verified" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Enquiry" ADD COLUMN "created_at" INTEGER;
ALTER TABLE "Enquiry" ADD COLUMN "updated_at" INTEGER;

UPDATE "Enquiry"
SET
  "mobile_number" = CASE WHEN "mobile_number" = '' THEN "phone" ELSE "mobile_number" END,
  "country_code" = CASE WHEN "country_code" = '' THEN '+91' ELSE "country_code" END,
  "created_at" = COALESCE("created_at", CAST(strftime('%s', "createdAt") AS INTEGER) * 1000),
  "updated_at" = COALESCE("updated_at", CAST(strftime('%s', "updatedAt") AS INTEGER) * 1000);

CREATE INDEX IF NOT EXISTS "Enquiry_mobile_number_idx" ON "Enquiry"("mobile_number");
CREATE INDEX IF NOT EXISTS "Enquiry_phone_idx" ON "Enquiry"("phone");
CREATE INDEX IF NOT EXISTS "Enquiry_country_code_idx" ON "Enquiry"("country_code");
CREATE INDEX IF NOT EXISTS "Enquiry_createdAt_idx" ON "Enquiry"("createdAt");

CREATE TABLE IF NOT EXISTS "EnquiryEmailOtp" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "otpHash" TEXT NOT NULL,
  "salt" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "verifiedAt" DATETIME,
  "verificationTokenHash" TEXT,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "ipAddress" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EnquiryEmailOtp_email_expiresAt_idx" ON "EnquiryEmailOtp"("email", "expiresAt");
CREATE INDEX IF NOT EXISTS "EnquiryEmailOtp_expiresAt_idx" ON "EnquiryEmailOtp"("expiresAt");
