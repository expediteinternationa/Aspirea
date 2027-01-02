export interface Env {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  /** Dedicated R2 bucket for application log NDJSON files (falls back to MEDIA_BUCKET/logs if unset). */
  LOGS_BUCKET?: R2Bucket;
  /** Public origin of the R2 bucket (custom domain), e.g. https://media.example.com */
  MEDIA_PUBLIC_BASE?: string;
  /** Comma-separated list of allowed origins for CORS. */
  ALLOWED_ORIGINS?: string;
  /** Salt used to hash session tokens. Set via `wrangler secret put`. */
  SESSION_SECRET?: string;
  /** Environment label attached to R2 application logs (e.g. production, staging, local). */
  LOG_ENVIRONMENT?: string;
  /** Retention window in days for R2 log objects (default 30). */
  LOG_RETENTION_DAYS?: string;
  /** Bearer token for external R2 log export/query access via /api/observability/*. */
  OBSERVABILITY_TOKEN?: string;
  /** Key material for AES-256-GCM encryption of SMTP/OAuth secrets in D1. */
  EMAIL_ENCRYPTION_KEY?: string;
  /** Optional Cloudflare Worker secret overrides for Gmail SMTP / OAuth 2.0. */
  GMAIL_APP_PASSWORD?: string;
  GMAIL_OAUTH_CLIENT_ID?: string;
  GMAIL_OAUTH_CLIENT_SECRET?: string;
  GMAIL_OAUTH_REFRESH_TOKEN?: string;
  /** Isolated local test relay URL injected only during Playwright E2E runs. */
  EMAIL_TEST_RELAY_URL?: string;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type AppLogRecord = {
  timestamp: string;
  tsNs: string;
  level: LogLevel;
  service: 'aspirea-worker' | 'aspirea-web';
  environment: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  requestId: string;
  event: string;
  message: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  clientIp?: string;
  country?: string;
  colo?: string;
  userAgent?: string;
  userId?: string;
  userRole?: string;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
  attributes?: Record<string, unknown>;
};

export const ROLES = ['ADMIN', 'SUB_ADMIN', 'EMPLOYEE'] as const;
export const ACCOUNT_STATUSES = [
  'PENDING_APPROVAL',
  'ACTIVE',
  'DISABLED',
  'SUSPENDED',
  'DEACTIVATED',
  'REJECTED',
] as const;
export const SCOPES = ['GLOBAL', 'PAGE', 'SECTION'] as const;
export const CONTENT_STATES = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PUBLISHED'] as const;
export const BLOG_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const;

export type Role = (typeof ROLES)[number];
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export type Scope = (typeof SCOPES)[number];
export type BlogStatus = (typeof BLOG_STATUSES)[number];

export type SessionUser = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  department: string | null;
  role: Role;
  isGenericAdmin: boolean;
  disableIdleTimeout: boolean;
  disablePasswordExpiry: boolean;
  requestedRole?: Role | null;
  accountStatus: AccountStatus;
  active: boolean;
  emailVerified: boolean;
};

export type AuthContext = {
  user: SessionUser;
  sessionId: string;
  csrfTokenHash: string | null;
};

export type AssignmentRecord = {
  id: string;
  userId: string;
  scope: Scope;
  websiteId: string | null;
  pageId: string | null;
  sectionId: string | null;
  assignedById: string;
  canView: number;
  canCreate: number;
  canEdit: number;
  canDelete: number;
  canSubmit: number;
  canApprove: number;
  canPublish: number;
  createdAt: string;
  updatedAt: string;
};
