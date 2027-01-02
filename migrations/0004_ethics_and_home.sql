-- Migration 0004: Upgrade Ethics sections (Hero, 3-column MD Message, Video + Booklet showcase,
-- Core Policies + Operational Guidelines w/ PDFs, Helpline & Callout) and Home CMS sections (Sectors & Marquee Clients).

-- ============================================================
-- 1. Ethics Page Section Reorder & New Sections
-- ============================================================
UPDATE "Section" SET "sortOrder" = 3 WHERE "id" = 'sec-ethics-conduct';
UPDATE "Section" SET "sortOrder" = 4 WHERE "id" = 'sec-ethics-policies';
UPDATE "Section" SET "sortOrder" = 7 WHERE "id" = 'sec-ethics-callout';

INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-ethics-guidelines', 'page-ethics', 'operational-guidelines', 'operational-guidelines', 5, 1),
  ('sec-ethics-helpline', 'page-ethics', 'helpline', 'helpline', 6, 1);

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-ethics-hero-v2',
  'sec-ethics-hero',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-ethics-hero'), 0) + 1,
  '{"eyebrow":"Ethics at ASPIREA","title":"A Culture of <span>Integrity, Responsibility and Trust.</span>","body":"We are committed to the highest standards of ethical conduct in everything we do.","image":"/images/ethics/ethics-hero.jpg"}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-ethics-hero')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-hero-v2');

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-ethics-md-v2',
  'sec-ethics-md',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-ethics-md'), 0) + 1,
  '{"eyebrow":"MD Message","title":"Building with Integrity","body":"At Aspirea, ethics is the foundation of our business. We believe that lasting value is created through honesty, transparency, fairness and respect — for our people, partners, clients and the communities we work in.\n\nOur Code of Conduct and related policies guide our decisions and actions, helping us build a responsible, inclusive and trusted organisation.","quoteText":"“We are committed to conducting our business with the highest standards of integrity, compliance and professional ethics.”","signature":"Soumit Kumar Dey","role":"Managing Director & Founder","image":"/images/ethics/md-soumit.jpg","video":null}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-ethics-md')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-md-v2');

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-ethics-conduct-v2',
  'sec-ethics-conduct',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-ethics-conduct'), 0) + 1,
  '{"eyebrow":"Code of conduct booklet","title":"Aspirea Code of Conduct","body":"Our commitment to ethical, lawful and responsible business practices.","videoTitle":"Aspirea Code of Conduct","videoSubtitle":"Our Principles in Action","videoPoster":"/images/ethics/ethics-hero.jpg","videoUrl":"/videos/code-of-conduct.mp4","bookletTitle":"Aspirea Code of Conduct Booklet","bookletBody":"Our commitment to ethical, lawful and responsible business practices.","pdfUrl":"/reports/ethics/code-of-conduct-booklet.pdf","buttonLabel":"Download Booklet (PDF)"}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-ethics-conduct')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-conduct-v2');

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-ethics-policies-v2',
  'sec-ethics-policies',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-ethics-policies'), 0) + 1,
  '{"eyebrow":"Our policy","heading":"Our Core Policies","subheading":"Key policies that define our commitment to a safe, fair, transparent and corruption-free workplace.","policies":[{"title":"Policy on Prevention of Sexual Harassment (POSH)","body":"A safe, respectful and inclusive workplace for all.","icon":"posh","pdfUrl":"/reports/ethics/posh-policy.pdf"},{"title":"Anti Bribery & Corruption Policy","body":"Zero tolerance towards bribery and any form of corruption.","icon":"bribery","pdfUrl":"/reports/ethics/anti-bribery-policy.pdf"},{"title":"Whistle Blower Policy","body":"A secure and confidential channel to report concerns in good faith.","icon":"whistleblower","pdfUrl":"/reports/ethics/whistle-blower-policy.pdf"}]}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-ethics-policies')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-policies-v2');

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  (
    'cv-ethics-guidelines',
    'sec-ethics-guidelines',
    1,
    '{"eyebrow":"Our guidelines","heading":"Operational Guidelines","subheading":"Practical guidelines that support compliance, transparency and ethical decision-making across our operations.","policies":[{"title":"Anti Money Laundering (AML)","body":"Controls and practices to prevent money laundering and related financial risks.","icon":"aml","pdfUrl":"/reports/ethics/aml-guidelines.pdf"},{"title":"Gift Policy Guidelines","body":"A clear framework on giving and receiving gifts, hospitality and other benefits.","icon":"gift","pdfUrl":"/reports/ethics/gift-policy-guidelines.pdf"}]}',
    'PUBLISHED',
    'user-system',
    CURRENT_TIMESTAMP
  ),
  (
    'cv-ethics-helpline',
    'sec-ethics-helpline',
    1,
    '{"eyebrow":"Ethics Helpline","title":"Report a Concern","body":"A confidential and secure channel to report ethical concerns, policy violations or misconduct.","phoneLabel":"Ethics Helpline","phone":"+91 1800 309 7770","email":"ethics@aspirea.in","image":"/images/ethics/ethics-hero.jpg"}',
    'PUBLISHED',
    'user-system',
    CURRENT_TIMESTAMP
  );

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-ethics-callout-v2',
  'sec-ethics-callout',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-ethics-callout'), 0) + 1,
  '{"eyebrow":"Build Responsibly","title":"Ethics drives sustainable growth.","body":"Together, we build a transparent, respectful and future-ready organisation.","actionLabel":"Learn more about our ethics","actionHref":"/contact","image":"/images/ethics/ethics-hero.jpg"}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-ethics-callout')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-callout-v2');

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-ethics-hero', 'cv-ethics-hero-v2', CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-hero-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-ethics-md', 'cv-ethics-md-v2', CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-md-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-ethics-conduct', 'cv-ethics-conduct-v2', CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-conduct-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-ethics-policies', 'cv-ethics-policies-v2', CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-policies-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-ethics-guidelines', 'cv-ethics-guidelines', CURRENT_TIMESTAMP),
  ('sec-ethics-helpline', 'cv-ethics-helpline', CURRENT_TIMESTAMP);

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-ethics-callout', 'cv-ethics-callout-v2', CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-ethics-callout-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

-- ============================================================
-- 2. Home Sectors & Clients Marquee Sections
-- ============================================================
UPDATE "Section" SET "sortOrder" = 5 WHERE "id" = 'sec-home-callout';

INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-home-sectors', 'page-home', 'sectors', 'values', 3, 1),
  ('sec-home-clients', 'page-home', 'clients', 'clients', 4, 1);

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  (
    'cv-home-sectors',
    'sec-home-sectors',
    1,
    '{"items":[{"icon":"residential","title":"Residential","body":"Villas · Bungalows\nHomes · Apartments"},{"icon":"corporate","title":"Corporate","body":"Offices · Workplaces\nCampus spaces"},{"icon":"commercial","title":"Commercial","body":"Retail · Hospitality\nMixed-use"},{"icon":"industrial","title":"Industrial","body":"Plants · Warehouses\nUtilities centres"},{"icon":"institutional","title":"Institutional","body":"Schools · Colleges\nTraining centres"}]}',
    'PUBLISHED',
    'user-system',
    CURRENT_TIMESTAMP
  ),
  (
    'cv-home-clients',
    'sec-home-clients',
    1,
    '{"clients":[{"name":"Tata Steel","logoUrl":"/logos/clients/tata-steel.svg","websiteUrl":null},{"name":"Metalsa","logoUrl":"/logos/clients/metalsa.svg","websiteUrl":null},{"name":"Sika","logoUrl":"/logos/clients/sika.svg","websiteUrl":null},{"name":"Jaguar Land Rover","logoUrl":"/logos/clients/jaguar-land-rover.svg","websiteUrl":null},{"name":"Aditya Birla Group","logoUrl":"/logos/clients/aditya-birla.svg","websiteUrl":null},{"name":"Wipro","logoUrl":"/logos/clients/wipro.svg","websiteUrl":null},{"name":"Infosys","logoUrl":"/logos/clients/infosys.svg","websiteUrl":null}]}',
    'PUBLISHED',
    'user-system',
    CURRENT_TIMESTAMP
  );

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-home-sectors', 'cv-home-sectors', CURRENT_TIMESTAMP),
  ('sec-home-clients', 'cv-home-clients', CURRENT_TIMESTAMP);
