# Full Website CMS Setup Guide: Cloudflare D1 + Prisma + Workers + R2

**This version replaces PostgreSQL and Hyperdrive with Cloudflare D1 (serverless SQLite-compatible SQL), retains Prisma ORM and Cloudflare R2, and preserves the original admin and employee workflows. This is a design and implementation note, not an already deployed system.**

## 1. Agreed system requirements

- Exactly three roles: **ADMIN**, **SUB_ADMIN**, **EMPLOYEE**. ADMIN is the highest authority; no separate super-admin.
- ADMIN has full control of website status, pages, sections, content, theme, media, navigation, employee accounts, grants, publishing, rollback and audit.
- SUB_ADMIN and EMPLOYEE only access assigned website/page/section capabilities; default deny.
- **Admin approval required by default**: draft -> submit -> review -> approve/reject -> publish.
- Admin may grant **direct publish** on specific sections, revocable at any time.
- Public maintenance mode hides normal site, but admin login and APIs remain available.
- Upload images directly from CMS to R2; published content updates without a new GitHub push or Cloudflare deployment.
- Preserve existing content, branding, routes, projects, blog, chat, forms and working navigation while migrating.

## 2. Architecture

```text
Public Next.js website (existing static export)
    -> public Worker API -> Cloudflare D1 (published data)
                         -> Cloudflare R2 (media)
Admin / Sub-Admin / Employee UI (/admin)
    -> authenticated Worker API -> D1 (users, grants, drafts, approvals, versions, logs)
                                -> R2 (uploaded files)
```

**No PostgreSQL, DATABASE_URL, Hyperdrive or external SQL server is required.** D1 is SQLite-compatible, not PostgreSQL; PostgreSQL-specific Prisma native types and migrations cannot be reused unchanged. Cloudflare D1 uses a Worker binding (`env.DB`). Prisma 7 uses the D1 adapter. New code, schema changes and new static routes still need deployment.

## 3. Setup commands (run from VS Code terminal in the project directory)

Before editing: back up your existing code, Prisma schema, and deployed database; work in a separate development branch.

```bash
npm install -D prisma@7 wrangler
npm install @prisma/client@7 @prisma/adapter-d1@7 dotenv
npx prisma --version
npx wrangler login
npx wrangler d1 create aspirea-cms-db
npx wrangler r2 bucket create aspirea-website-media
```

Record the D1 `database_id` returned by `d1 create`. Do **not** repeat the create commands if the resources already exist. Use a separate D1 database for staging and production.

### Recommended layout

```text
website/
  app/                     # existing Next.js site and /admin UI
  components/              # existing section renderers
  worker/src/index.ts      # secure API routes
  worker/wrangler.jsonc    # D1 + R2 bindings
  prisma/schema.prisma     # schema below
  prisma.config.ts         # Prisma CLI config
  migrations/              # reviewed D1 SQL migrations
```

### Worker configuration (`worker/wrangler.jsonc`)

Merge the bindings into the **existing** Worker configuration, preserving its name, main, routes and compatibility date:

```jsonc
{
  "name": "aspirea-cms-api",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-29",
  "d1_databases": [
    { "binding": "DB", "database_name": "aspirea-cms-db", "database_id": "REPLACE_WITH_REAL_D1_DATABASE_ID" }
  ],
  "r2_buckets": [
    { "binding": "MEDIA_BUCKET", "bucket_name": "aspirea-website-media" }
  ]
}
```

Use the actual date supported by your deployed Wrangler/runtime. Do not copy a placeholder database ID into production. Do not expose D1 binding access directly in browser JavaScript.

### Prisma CLI configuration (`prisma.config.ts`)

```ts
import { defineConfig } from 'prisma/config';
export default defineConfig({ schema: 'prisma/schema.prisma' });
```

D1 migration execution is handled by **Wrangler**, not by `prisma migrate deploy` against a PostgreSQL URL. Pin Prisma 7: newer Prisma versions have different commands and contract formats.

## 4. Complete Prisma 7 schema for D1

Copy into `prisma/schema.prisma`. IDs are application-generated UUID **strings** (SQLite TEXT), not PostgreSQL UUID columns. Role/status/scope are validated strings because SQLite has no PostgreSQL enums. JSON content is stored through Prisma `Json` with SQLite semantics. Additional D1 constraints and tests are needed below.

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
  runtime  = "cloudflare"
}

datasource db {
  provider = "sqlite"
}

model User {
  id String @id @default(uuid())
  name          String
  email         String   @unique
  passwordHash  String
  active        Boolean  @default(true)
  role          String @default("EMPLOYEE")
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  permissions   UserPermission[] @relation("PermissionSubject")
  grants        UserPermission[] @relation("PermissionGrantor")
  versions      ContentVersion[] @relation("VersionAuthor")
  submissions   ApprovalRequest[] @relation("RequestSubmitter")
  reviews       ApprovalRequest[] @relation("RequestReviewer")
  publications  Publication[] @relation("Publisher")
  uploads       Media[] @relation("Uploader")
  sessions      Session[]
  audits        AuditLog[] @relation("AuditActor")
}

model Website {
  id String @id @default(uuid())
  name        String
  domain      String   @unique
  createdAt   DateTime @default(now())
  settings    WebsiteSetting?
  pages       Page[]
  media       Media[]
  navigation  NavigationItem[]
  permissions UserPermission[]
}

model WebsiteSetting {
  websiteId String @id
  maintenanceMode       Boolean  @default(false)
  maintenanceMessage    String   @default("We are updating our website.")
  approvalRequired      Boolean  @default(true)
  theme                 Json     @default("{}")
  updatedAt             DateTime @updatedAt
  website               Website  @relation(fields: [websiteId], references: [id], onDelete: Cascade)
}

model Page {
  id String @id @default(uuid())
  websiteId String
  slug        String
  title       String
  visible     Boolean  @default(true)
  seo         Json     @default("{}")
  website     Website  @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  sections    Section[]
  permissions UserPermission[]
  @@unique([websiteId, slug])
  @@index([websiteId])
}

model Section {
  id String @id @default(uuid())
  pageId String
  sectionKey  String
  sectionType String
  sortOrder   Int      @default(0)
  visible     Boolean  @default(true)
  page        Page     @relation(fields: [pageId], references: [id], onDelete: Cascade)
  versions    ContentVersion[]
  live        LiveSection?
  permissions UserPermission[]
  @@unique([pageId, sectionKey])
  @@index([pageId, sortOrder])
}

model ContentVersion {
  id String @id @default(uuid())
  sectionId String
  number      Int
  content     Json
  state       String @default("DRAFT")
  authorId String
  createdAt   DateTime    @default(now())
  section     Section     @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  author      User        @relation("VersionAuthor", fields: [authorId], references: [id])
  requests    ApprovalRequest[]
  liveFor     LiveSection? @relation("LiveVersion")
  publications Publication[]
  @@unique([sectionId, number])
  @@unique([id, sectionId])
  @@index([sectionId, createdAt])
}

model LiveSection {
  sectionId String @id
  versionId String @unique
  updatedAt   DateTime @updatedAt
  section     Section  @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  version     ContentVersion @relation("LiveVersion", fields: [versionId, sectionId], references: [id, sectionId])
}

model ApprovalRequest {
  id String @id @default(uuid())
  versionId String
  submitterId String
  reviewerId String?
  status      String @default("PENDING")
  comment     String?
  createdAt   DateTime       @default(now())
  reviewedAt  DateTime?
  version     ContentVersion @relation(fields: [versionId], references: [id])
  submitter   User           @relation("RequestSubmitter", fields: [submitterId], references: [id])
  reviewer    User?          @relation("RequestReviewer", fields: [reviewerId], references: [id])
  @@index([status, createdAt])
  @@index([versionId, status])
}

model Publication {
  id String @id @default(uuid())
  versionId String
  publisherId String
  reason      String?
  publishedAt DateTime @default(now())
  version     ContentVersion @relation(fields: [versionId], references: [id])
  publisher   User     @relation("Publisher", fields: [publisherId], references: [id])
  @@index([versionId, publishedAt])
}

model Permission {
  id String @id @default(uuid())
  code     String   @unique
  grants   UserPermission[]
}

model UserPermission {
  id String @id @default(uuid())
  userId String
  permissionId String
  scope        String
  websiteId String?
  pageId String?
  sectionId String?
  grantedById String
  createdAt    DateTime        @default(now())
  user         User            @relation("PermissionSubject", fields: [userId], references: [id], onDelete: Cascade)
  permission   Permission      @relation(fields: [permissionId], references: [id])
  grantor      User            @relation("PermissionGrantor", fields: [grantedById], references: [id])
  website      Website?        @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  page         Page?           @relation(fields: [pageId], references: [id], onDelete: Cascade)
  section      Section?        @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  @@index([userId, permissionId, scope])
}

model Media {
  id String @id @default(uuid())
  websiteId String
  storageKey  String   @unique
  publicUrl   String?
  mimeType    String
  sizeBytes   Int
  altText     String?
  uploadedById String
  createdAt   DateTime @default(now())
  website     Website  @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  uploadedBy  User     @relation("Uploader", fields: [uploadedById], references: [id])
  @@index([websiteId])
}

model NavigationItem {
  id String @id @default(uuid())
  websiteId String
  label       String
  href        String
  sortOrder   Int      @default(0)
  visible     Boolean  @default(true)
  website     Website  @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  @@index([websiteId, sortOrder])
}

model Session {
  id String @id @default(uuid())
  userId String
  tokenHash   String   @unique
  expiresAt   DateTime
  revokedAt   DateTime?
  createdAt   DateTime @default(now())
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, expiresAt])
}

model AuditLog {
  id String @id @default(uuid())
  actorId String?
  action     String
  entityType String
  entityId   String?
  details    Json     @default("{}")
  createdAt  DateTime @default(now())
  actor      User?    @relation("AuditActor", fields: [actorId], references: [id])
  @@index([createdAt])
  @@index([entityType, entityId])
}
```

### Important schema validation notes

- Run `npx prisma format` and `npx prisma validate` before generating SQL. The schema is a proposed design and must be checked against your actual Prisma 7 installation.
- D1's foreign keys are enforced; `LiveSection` uses a composite reference so its published version must belong to the same section.
- Enforce allowed `role`, `scope`, `status`, `state` values in API validation and, where appropriate, in reviewed SQLite CHECK constraints.
- Enforce exactly one permission scope target (website OR page OR section), and prevent duplicate grants using partial unique indexes.
- Immutable submitted versions should never be edited in place. Public pages read only `LiveSection` references.
- If site visibility, navigation, SEO or theme changes also need approval, model them as versioned changes; the simple settings tables shown above update immediately when the authorized admin changes them.

## 5. Create D1 tables using Prisma schema and Wrangler migrations

**Do not run PostgreSQL commands.** Use Prisma to generate SQLite DDL, then apply that SQL through Wrangler's D1 migration system.

```bash
npx prisma format
npx prisma validate
npx prisma generate
mkdir -p migrations
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > migrations/0001_initial.sql
```

If `--to-schema-datamodel` is not recognized, consult `npx prisma migrate diff --help`. **Inspect the generated SQL before applying it.** Do not run it on a live database containing tables you intend to preserve.

Append additional constraints to `migrations/0001_initial.sql` **before** applying it to an empty database:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_global_grant ON "UserPermission"("userId","permissionId","websiteId") WHERE scope='GLOBAL';
CREATE UNIQUE INDEX IF NOT EXISTS uq_page_grant ON "UserPermission"("userId","permissionId","pageId") WHERE scope='PAGE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_section_grant ON "UserPermission"("userId","permissionId","sectionId") WHERE scope='SECTION';
```

The exactly-one-scope CHECK should be added to the initial `CREATE TABLE "UserPermission"` statement (SQLite cannot simply `ALTER TABLE ... ADD CONSTRAINT` like PostgreSQL):

```sql
CONSTRAINT valid_permission_scope CHECK (
  (scope='GLOBAL' AND websiteId IS NOT NULL AND pageId IS NULL AND sectionId IS NULL) OR
  (scope='PAGE' AND websiteId IS NULL AND pageId IS NOT NULL AND sectionId IS NULL) OR
  (scope='SECTION' AND websiteId IS NULL AND pageId IS NULL AND sectionId IS NOT NULL)
)
```

Also add CHECK constraints for allowed roles and statuses in the initial table definitions.

```bash
npx wrangler d1 migrations apply aspirea-cms-db --local
npx wrangler d1 execute aspirea-cms-db --local --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
npx wrangler d1 migrations apply aspirea-cms-db --remote
```

## 6. Worker Prisma adapter (runtime)

```ts
import { PrismaClient } from '../generated/prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';

interface Env { DB: D1Database; MEDIA_BUCKET: R2Bucket }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB) });
    const total = await prisma.website.count();
    return Response.json({ ok: true, websites: total });
  },
};
```

Generated import paths depend on your Prisma output directory. Never expose an unprotected write/query endpoint. The database binding is server-side only.

## 7. Seed and bootstrap

Seed permission codes: `content.view`, `content.create`, `content.edit`, `content.delete`, `content.submit`, `content.publish`, `content.approve`, `media.upload`, `navigation.manage`, `pages.manage`, `users.manage`, `permissions.manage`, `website.maintenance`, `settings.manage`, `versions.rollback`, `audit.view`.

Create the first ADMIN account using a protected one-time bootstrap command or operator-only endpoint; store a securely hashed password and enable MFA. Never include a default password in source control.

## 8. Backend permission logic

1. Authenticate secure HttpOnly session cookie, validate CSRF on mutations, check expiry and active account.
2. `ADMIN` bypasses ordinary content-scope restrictions but still must pass input validation and be audited.
3. `SUB_ADMIN` and `EMPLOYEE` need explicit grants for the requested action and page/section. Deny by default.
4. Check page -> website ancestry to prevent cross-website access.
5. Direct publish requires an explicit `content.publish` grant on that section. It does not grant approval, rollback, employee management or maintenance rights.
6. Only ADMIN may assign/revoke permissions, change maintenance, approve submitted content, manage protected settings and rollback.
7. Keep permission changes effective on the next API request; never trust client-side role flags.

## 9. Approval and publishing on D1

```text
Employee edits -> New immutable DRAFT version -> Submit PENDING request
   -> ADMIN reviews exact version -> Reject OR Approve + Publish
   -> LiveSection points to approved version -> Public API serves it
```

Use `env.DB.batch([...])` for atomic sequences and guarded `UPDATE ... WHERE ... RETURNING` for conditional state changes. A batch alone does not automatically make a multi-step application decision race-free. Consider a Durable Object coordinator for stronger serialized multi-request orchestration.

## 10. CMS image upload to R2

1. Admin/employee selects a file in `/admin`.
2. Worker authenticates, checks `media.upload` scope, MIME/content/size limits, generates an unguessable object key.
3. Worker writes to `env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType } })` or signs a short-lived upload URL.
4. D1 stores `Media` metadata and R2 key. Section draft references media ID.
5. After approval or authorized direct publish, the public API returns the new media URL.
6. Do not delete older objects referenced by published or historical versions.

## 11. API route specification

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/login` | Public, rate-limited |
| POST | `/api/auth/logout` | Signed in |
| GET | `/api/public/pages/:slug` | Public, published only |
| GET | `/api/public/settings` | Public maintenance state |
| GET | `/api/admin/pages` | Authorized scopes |
| POST | `/api/admin/sections/:id/versions` | Scoped edit |
| POST | `/api/admin/versions/:id/submit` | Scoped submit |
| POST | `/api/admin/approvals/:id/approve` | ADMIN |
| POST | `/api/admin/approvals/:id/reject` | ADMIN |
| POST | `/api/admin/versions/:id/publish` | ADMIN or scoped publish |
| POST | `/api/admin/media` | Scoped media upload |
| POST | `/api/admin/users` | ADMIN |
| PUT | `/api/admin/users/:id/permissions` | ADMIN |
| PATCH | `/api/admin/website/:id/maintenance` | ADMIN |
| POST | `/api/admin/sections/:id/rollback` | ADMIN |
| GET | `/api/admin/audit` | ADMIN |

Validate payloads, use parameterized SQL/Prisma, secure cookies, CSRF, rate limits and audit logs. Public endpoints must never return drafts, passwords, session hashes, or private metadata.

## 12. Website maintenance / start-stop

Admin toggles `WebsiteSetting.maintenanceMode`. Keep Worker/API and admin routes available; return a maintenance response for public routes. If maintenance must apply to static HTML and search bots, enforce it at an edge routing layer. Invalidate public API cache after publish.

## 13. Existing Next.js static export migration

1. Inventory and back up every live route, content block, image, SEO metadata, navigation and interactive feature.
2. Import actual current content into D1 records.
3. Connect current React components to runtime public API data; preserve visual design and behavior.
4. Verify projects, pages, blog, chat, contact, navigation and mobile layout.
5. Static exports cannot automatically generate arbitrary new server-side routes. For user-created pages, use a runtime route strategy or a server-rendered deployment.
6. Plan SEO carefully; purely client-fetched content may not appear in initial HTML.

## 14. Official documentation

- Cloudflare D1 + Prisma: https://developers.cloudflare.com/d1/tutorials/d1-and-prisma-orm/
- Prisma 7 + D1 deployment: https://www.prisma.io/docs/guides/v7/deployment/cloudflare-d1
- Cloudflare D1 migration reference: https://developers.cloudflare.com/d1/reference/migrations/
- D1 transactions and SQL: https://developers.cloudflare.com/d1/sql-api/sql-statements/
- D1 Worker binding: https://developers.cloudflare.com/d1/worker-api/d1-database/
- Cloudflare R2 Worker binding: https://developers.cloudflare.com/r2/api/workers/workers-api-usage/
- Next.js static export: https://nextjs.org/docs/app/guides/static-exports