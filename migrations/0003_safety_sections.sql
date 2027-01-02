-- Migration 0003: Upgrade Safety Performance Section 02 ("Two Dimensions. One Safety Commitment.")
-- and register Section 05 ("Download Our Safety Reports") as a CMS-managed section with default PDFs.

UPDATE "Section" SET "sortOrder" = 6 WHERE "id" = 'sec-safety-callout';

INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-safety-reports', 'page-safety-performance', 'safety-reports', 'safety-reports', 5, 1);

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt")
SELECT
  'cv-safety-indicators-v2',
  'sec-safety-indicators',
  COALESCE((SELECT MAX("number") FROM "ContentVersion" WHERE "sectionId" = 'sec-safety-indicators'), 0) + 1,
  '{"heading":"Two Dimensions. One Safety Commitment.","subheading":"Our safety approach combines proactive prevention with transparent performance monitoring to drive a safer and healthier workplace.","items":[{"icon":"shield-check","title":"Prevention","body":"Training, inspections, hazard identification and preventive actions.","image":"/images/safety/prevention.jpg"},{"icon":"bar-chart","title":"Performance","body":"Incident records, injury frequency, lost workdays and outcomes.","image":"/images/safety/performance.jpg"}]}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Section" WHERE "id" = 'sec-safety-indicators')
  AND NOT EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-safety-indicators-v2');

INSERT INTO "LiveSection" ("sectionId", "versionId", "updatedAt")
SELECT 'sec-safety-indicators', 'cv-safety-indicators-v2', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "ContentVersion" WHERE "id" = 'cv-safety-indicators-v2')
ON CONFLICT("sectionId") DO UPDATE SET "versionId" = excluded."versionId", "updatedAt" = excluded."updatedAt";

INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  (
    'cv-safety-reports',
    'sec-safety-reports',
    1,
    '{"heading":"05. Download Our Safety Reports","subheading":"Access our key safety documents to understand our commitment, practices and performance.","items":[{"title":"Annual Safety Performance Report","body":"Annual EHS performance and key indicators.","image":"/images/safety/report-annual.jpg","pdfUrl":"/reports/annual-safety-performance-report.pdf"},{"title":"Construction Safety Report","body":"Site safety performance, incidents and corrective actions across active sites.","image":"/images/safety/report-construction.jpg","pdfUrl":"/reports/construction-safety-report.pdf"},{"title":"Environmental Safety Report","body":"Environmental compliance, waste management and workplace safety practices.","image":"/images/safety/report-environmental.jpg","pdfUrl":"/reports/environmental-safety-report.pdf"}]}',
    'PUBLISHED',
    'user-system',
    CURRENT_TIMESTAMP
  );

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-safety-reports', 'cv-safety-reports', CURRENT_TIMESTAMP);
