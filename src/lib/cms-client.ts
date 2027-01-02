/**
 * Typed client for the ASPIREA Enterprise CMS Worker API.
 * Uses HttpOnly session cookies plus session-bound X-CSRF-Token on mutations.
 */
import { buildTraceHeaders, logClientError } from '@/lib/logger';

export type Role = 'ADMIN' | 'SUB_ADMIN' | 'EMPLOYEE';
export type AccountStatus = 'PENDING_APPROVAL' | 'ACTIVE' | 'DISABLED' | 'SUSPENDED' | 'DEACTIVATED' | 'REJECTED';
export type BlogStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type Scope = 'GLOBAL' | 'PAGE' | 'SECTION';

export type EffectivePermissions = {
  modules: string[];
  blogPermissions: string[];
  emailEnquiryPermissions?: string[];
  canApproveRegistrations: boolean;
  canApproveAdminRegistrations: boolean;
  canApproveSubAdminRegistrations: boolean;
  canApproveEmployeeRegistrations: boolean;
  canManagePermissions: boolean;
  canManageUsers: boolean;
  canAccessEmailSettings?: boolean;
  hasExplicitModuleGrants?: boolean;
};

export type CmsUser = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  department: string | null;
  role: Role;
  isGenericAdmin?: boolean;
  disableIdleTimeout?: boolean;
  disablePasswordExpiry?: boolean;
  requestedRole?: Role | null;
  accountStatus: AccountStatus;
  active: boolean;
  emailVerified: boolean;
};

export type WorkspaceSection = {
  id: string;
  pageId: string;
  sectionKey: string;
  sectionType: string;
  sortOrder: number;
  visible: number;
  latestNumber: number | null;
  liveVersionId: string | null;
  liveContent: Record<string, unknown> | null;
  latestContent: Record<string, unknown> | null;
  canView: boolean;
  canEdit: boolean;
  canCreate: boolean;
  canDelete: boolean;
  canSubmit: boolean;
  canApprove: boolean;
  canPublish: boolean;
};

export type WorkspacePage = { id: string; slug: string; title: string; visible: number };

export type Workspace = {
  pages: WorkspacePage[];
  sections: WorkspaceSection[];
  canManageUsers: boolean;
  canApprove: boolean;
};

export type VersionRow = {
  id: string;
  number: number;
  state: string;
  content: Record<string, unknown>;
  createdAt: string;
  authorName: string;
};

export type ApprovalRow = {
  id: string;
  status: string;
  comment: string | null;
  createdAt: string;
  reviewedAt: string | null;
  overrideById: string | null;
  overrideAction: string | null;
  overrideAt: string | null;
  versionId: string;
  number: number;
  sectionId: string;
  sectionKey: string;
  sectionType?: string;
  pageId: string;
  pageTitle: string;
  submitterId: string;
  submitterName: string;
  submitterRole: Role;
  reviewerName: string | null;
};

export type ApprovalPreviewField = {
  field: string;
  label: string;
  kind: 'text' | 'image';
  previousValue: string | null;
  newValue: string | null;
};

export type ContentDiffField = ApprovalPreviewField;

export type ApprovalPreviewResponse = {
  approval: ApprovalRow & {
    versionNumber: number;
    versionState: string;
    liveNumber: number | null;
    sectionType: string;
    pageSlug: string;
  };
  modificationType: string;
  contentType: string;
  existingContent: Record<string, unknown>;
  proposedContent: Record<string, unknown>;
  changedFields: ApprovalPreviewField[];
};

export type MediaRow = {
  id: string;
  storageKey: string;
  publicUrl: string | null;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  uploadedById?: string;
  uploaderName?: string;
  isPublished?: boolean;
  liveCount?: number;
  draftCount?: number;
  createdAt: string;
};

export type ManagedUser = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  department: string | null;
  role: Role;
  isGenericAdmin?: boolean;
  disableIdleTimeout?: number | boolean;
  disablePasswordExpiry?: number | boolean;
  requestedRole?: Role | null;
  accountStatus: AccountStatus;
  active: number;
  emailVerified: number;
  approvedAt: string | null;
  disabledById: string | null;
  disabledAt: string | null;
  disabledUntil: string | null;
  disableReason: string | null;
  createdAt: string;
};

export type DisableHistoryRow = {
  id: string;
  userId: string;
  disabledById: string;
  disabledByName: string;
  disabledAt: string;
  disabledUntil: string;
  reason: string | null;
  status: string;
  reactivatedById: string | null;
  reactivatedAt: string | null;
};

export type PageAssignmentRow = {
  id?: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userRole?: Role;
  scope: Scope;
  websiteId?: string | null;
  pageId?: string | null;
  pageTitle?: string | null;
  pageSlug?: string | null;
  sectionId?: string | null;
  sectionKey?: string | null;
  sectionType?: string | null;
  canView: boolean | number;
  canCreate: boolean | number;
  canEdit: boolean | number;
  canDelete: boolean | number;
  canSubmit: boolean | number;
  canApprove: boolean | number;
  canPublish: boolean | number;
};

export type BlogCategory = { id: string; name: string; slug: string; description: string | null };
export type BlogTag = { id: string; name: string; slug: string };

export type BlogPostRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  featuredImageUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  status: BlogStatus;
  authorId: string;
  authorName: string;
  authorRole: Role;
  reviewerName: string | null;
  reviewComment: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type BlogVersionRow = {
  id: string;
  number: number;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  status: BlogStatus;
  authorName: string;
  reviewComment: string | null;
  createdAt: string;
};

export type NotificationRow = {
  id: string;
  type: string;
  title: string;
  message: string;
  referenceId: string | null;
  referenceType: string | null;
  isRead: number;
  createdAt: string;
};

export type AuditRow = {
  id: string;
  actorId: string | null;
  actorName?: string | null;
  actorRole?: Role | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  createdAt: string;
};

export type NavigationRow = {
  id?: string;
  label: string;
  href: string;
  sortOrder: number;
  visible: boolean | number;
};

export type SystemSettings = {
  websiteId: string;
  maintenanceMode: number;
  maintenanceMessage: string;
  approvalRequired: number;
  blogFeedUrl: string | null;
  defaultDisableDays: number | null;
  sessionIdleTimeoutMinutes?: number | null;
  passwordExpiryDays?: number | null;
  updatedAt: string;
};

export type RegistrationApprovalRow = {
  id: string;
  userId: string;
  userName: string;
  username: string | null;
  userEmail: string;
  phone: string | null;
  department: string | null;
  requestedRole: Role;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  accountStatus: AccountStatus;
  reviewedById: string | null;
  reviewerRole: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  remarks: string | null;
  createdAt: string;
};

export type RegistrationRow = RegistrationApprovalRow;

export type PageSectionDraftRow = {
  id: string;
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  sectionId: string;
  sectionKey: string;
  sectionType: string;
  number: number;
  liveNumber: number | null;
  contentType: string;
  modificationType: string;
  summary: string;
  status: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  existingContent: Record<string, unknown>;
  draftContent: Record<string, unknown>;
  changedFields: ApprovalPreviewField[];
  canSubmit: boolean;
  canDelete: boolean;
};

export type SectionDraftRow = PageSectionDraftRow;

export type MyActivityPageSummary = {
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  totalActivities: number;
};

export type ActivityPageSummary = MyActivityPageSummary;

export type MyActivityItem = {
  id: string;
  userId: string;
  pageId: string | null;
  sectionId: string | null;
  actionType: string;
  contentType: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  status: string;
  details: string | null;
  createdAt: string;
  pageTitle: string;
  pageSlug: string | null;
  sectionKey: string | null;
  sectionType: string | null;
  actorName: string;
};

export type ActivityLogRow = MyActivityItem;

export type UserPermissionOverviewRow = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  role: Role;
  isGenericAdmin: boolean;
  accountStatus: AccountStatus;
  createdAt: string;
  assignmentCount: number;
  modules: string[];
  blogPermissions: string[];
  emailEnquiryPermissions?: string[];
};

export type EmailSettingView = {
  id: string;
  websiteId: string;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  encryption: 'STARTTLS' | 'TLS';
  authMode: 'OAUTH2' | 'APP_PASSWORD';
  senderEmail: string;
  senderDisplayName: string;
  receiverEmail: string;
  additionalReceiverEmails: string[];
  ccEmail: string;
  bccEmail: string;
  replyToEmail: string;
  subjectTemplate: string;
  notificationsEnabled: boolean;
  customerAutoReplyEnabled: boolean;
  emailOtpEnabled: boolean;
  oauthClientId: string;
  hasAppPassword: boolean;
  hasOAuthCredentials: boolean;
  usingWorkerSecrets: boolean;
  credentialsUpdatedAt: string | null;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  lastTestMessage: string | null;
  updatedAt: string;
};

export type EmailTemplateRow = {
  id: string;
  websiteId: string;
  templateKey: 'ADMIN_ENQUIRY_NOTIFICATION' | 'CUSTOMER_AUTO_REPLY';
  name: string;
  subjectTemplate: string;
  bodyTextTemplate: string;
  bodyHtmlTemplate: string;
  enabled: boolean;
  updatedAt: string;
};

export type EmailDeliveryLogRow = {
  id: string;
  enquiryId: string | null;
  enquiryRef?: string | null;
  kind: 'ADMIN_NOTIFICATION' | 'CUSTOMER_AUTO_REPLY' | 'TEST_EMAIL' | 'SMTP_CHECK';
  provider: string;
  authMode: string;
  senderEmail: string;
  recipientEmails: string;
  ccEmails: string;
  bccEmails: string;
  replyToEmail: string | null;
  subject: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  smtpResponse: string | null;
  errorMessage: string | null;
  triggeredByName?: string | null;
  createdAt: string;
};

export type EnquiryRow = {
  id: string;
  referenceCode: string;
  source: string;
  pageUrl: string | null;
  fullName: string;
  email: string;
  phone: string;
  mobileNumber?: string;
  countryCode?: string;
  emailVerified?: boolean;
  createdAtEpoch?: number | null;
  company: string | null;
  service: string;
  message: string;
  metadataJson: string;
  status: 'NEW' | 'IN_PROGRESS' | 'CONTACTED' | 'RESOLVED' | 'CLOSED';
  notificationStatus: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED' | 'PARTIAL';
  customerAutoReplyStatus: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  lastDeliveryError: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  assignedToEmail: string | null;
  assignedByName: string | null;
  assignedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EnquiryAccess = {
  canView: boolean;
  assignedOnly: boolean;
  canManage: boolean;
  canAssign: boolean;
  canRetryEmail: boolean;
  canExport: boolean;
};

export class CmsError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const configuredBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');
const base = configuredBase;
let activeBase = configuredBase;
let csrfToken = '';
let cachedPermissions: EffectivePermissions | null = null;
let cachedSessionPolicy: { sessionIdleTimeoutMinutes: number; passwordExpiryDays: number } = {
  sessionIdleTimeoutMinutes: 10,
  passwordExpiryDays: 90,
};
let meInFlight: Promise<unknown> | null = null;
let activeMutationCount = 0;
let mutationWaiters: Array<() => void> = [];
let idleExpiredListener: ((message: string, minutes?: number) => void) | null = null;

export function setIdleExpiredHandler(fn: ((message: string, minutes?: number) => void) | null) {
  idleExpiredListener = fn;
}

export function setCachedSessionPolicy(policy: { sessionIdleTimeoutMinutes?: number; passwordExpiryDays?: number }) {
  cachedSessionPolicy = {
    sessionIdleTimeoutMinutes:
      typeof policy.sessionIdleTimeoutMinutes === 'number' && policy.sessionIdleTimeoutMinutes >= 1
        ? policy.sessionIdleTimeoutMinutes
        : cachedSessionPolicy.sessionIdleTimeoutMinutes,
    passwordExpiryDays:
      typeof policy.passwordExpiryDays === 'number' && policy.passwordExpiryDays >= 1
        ? policy.passwordExpiryDays
        : cachedSessionPolicy.passwordExpiryDays,
  };
}

function getLoopbackAlternate(origin: string): string | null {
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost') {
      parsed.hostname = '127.0.0.1';
      return parsed.toString().replace(/\/$/, '');
    }
    if (parsed.hostname === '127.0.0.1') {
      parsed.hostname = 'localhost';
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    return null;
  }
  return null;
}

export function getCachedSessionPolicy() {
  return cachedSessionPolicy;
}

async function fetchWithTimeoutAndFallback(path: string, options: RequestInit): Promise<Response> {
  const tryFetch = async (origin: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      return await fetch(`${origin}${path}`, { ...options, signal: options.signal ?? controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await tryFetch(activeBase);
  } catch (err) {
    const alt = getLoopbackAlternate(activeBase);
    if (alt && !(err instanceof Error && err.name === 'AbortError')) {
      const res = await tryFetch(alt);
      activeBase = alt;
      return res;
    }
    throw err;
  }
}

function notifyMutationWaiters() {
  if (activeMutationCount === 0 && mutationWaiters.length > 0) {
    const waiters = mutationWaiters;
    mutationWaiters = [];
    waiters.forEach((resolve) => resolve());
  }
}

export function getCachedPermissions(): EffectivePermissions | null {
  return cachedPermissions;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!base) throw new CmsError(0, 'CMS is not configured. Set NEXT_PUBLIC_CMS_API.');
  const method = (init.method ?? 'GET').toUpperCase();
  const isMutation = method !== 'GET' && method !== 'HEAD';
  const needsCsrf = isMutation && (path.startsWith('/api/admin/') || path === '/api/auth/logout');
  if (needsCsrf && meInFlight) {
    await meInFlight.catch(() => undefined);
  }
  if (needsCsrf) activeMutationCount += 1;

  try {
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    if (needsCsrf && csrfToken) {
      headers.set('x-csrf-token', csrfToken);
    }
    const traceHeaders = buildTraceHeaders();
    Object.entries(traceHeaders).forEach(([k, v]) => {
      if (!headers.has(k)) headers.set(k, v);
    });
    const res = await fetchWithTimeoutAndFallback(path, { ...init, headers, credentials: 'include' });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 401 && data.code === 'SESSION_IDLE_EXPIRED' && idleExpiredListener) {
        const mins =
          typeof data.sessionIdleTimeoutMinutes === 'number' ? data.sessionIdleTimeoutMinutes : cachedSessionPolicy.sessionIdleTimeoutMinutes;
        csrfToken = '';
        cachedPermissions = null;
        idleExpiredListener(data.error ?? `Session timed out after ${mins} minutes of inactivity.`, mins);
      }
      if (res.status >= 500) {
        logClientError('client.api_error', data.error ?? `HTTP ${res.status}`, { path, method, status: res.status });
      }
      throw new CmsError(res.status, data.error ?? `Request failed (${res.status}).`, data);
    }
    return data as T;
  } finally {
    if (needsCsrf) {
      activeMutationCount = Math.max(0, activeMutationCount - 1);
      notifyMutationWaiters();
    }
  }
}

export const cms = {
  // Auth
  register: (body: {
    name: string;
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
    requestedRole: Role;
    phone?: string;
    department?: string;
  }) =>
    request<{ ok: boolean; registrationId?: string; requestedRole?: Role; accountStatus: AccountStatus; message: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  verifyEmail: (token: string) =>
    request<{ ok: boolean; message: string }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  login: async (email: string, password: string, rememberMe = false) => {
    const res = await request<{
      user: CmsUser;
      permissions?: EffectivePermissions;
      csrfToken?: string;
      sessionIdleTimeoutMinutes?: number;
      passwordExpiryDays?: number;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
    });
    if (res.csrfToken) csrfToken = res.csrfToken;
    if (res.permissions) cachedPermissions = res.permissions;
    cachedSessionPolicy = {
      sessionIdleTimeoutMinutes: res.sessionIdleTimeoutMinutes ?? 10,
      passwordExpiryDays: res.passwordExpiryDays ?? 90,
    };
    return res;
  },
  logout: async () => {
    try {
      return await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' });
    } finally {
      csrfToken = '';
      cachedPermissions = null;
    }
  },
  forgotPassword: (email: string, portal: 'admin' | 'cmsaspirea' = 'cmsaspirea') =>
    request<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email, portal }),
    }),
  resetPassword: (body: { token: string; password: string; confirmPassword: string }) =>
    request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  changeExpiredPassword: (body: {
    email: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/auth/change-expired-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  heartbeat: () =>
    request<{ ok: boolean; sessionIdleTimeoutMinutes: number; passwordExpiryDays: number }>('/api/admin/session/heartbeat', {
      method: 'POST',
      body: '{}',
    }),
  me: async () => {
    if (meInFlight) {
      return (await meInFlight) as {
        user: CmsUser;
        permissions?: EffectivePermissions;
        csrfToken?: string;
        sessionIdleTimeoutMinutes?: number;
        passwordExpiryDays?: number;
      };
    }
    const task = (async () => {
      if (activeMutationCount > 0) {
        await new Promise<void>((resolve) => {
          mutationWaiters.push(resolve);
        });
      }
      const res = await request<{
        user: CmsUser;
        permissions?: EffectivePermissions;
        csrfToken?: string;
        sessionIdleTimeoutMinutes?: number;
        passwordExpiryDays?: number;
      }>('/api/admin/me');
      if (res.csrfToken) csrfToken = res.csrfToken;
      if (res.permissions) cachedPermissions = res.permissions;
      cachedSessionPolicy = {
        sessionIdleTimeoutMinutes: res.sessionIdleTimeoutMinutes ?? 10,
        passwordExpiryDays: res.passwordExpiryDays ?? 90,
      };
      return res;
    })();
    meInFlight = task;
    try {
      return await task;
    } finally {
      if (meInFlight === task) meInFlight = null;
    }
  },
  updateProfile: (body: { name?: string; phone?: string; department?: string; currentPassword?: string; newPassword?: string }) =>
    request<{ ok: boolean }>('/api/admin/profile', { method: 'PATCH', body: JSON.stringify(body) }),

  // Workspace & Pages
  workspace: () => request<Workspace>('/api/admin/workspace'),
  pages: () => request<{ pages: WorkspacePage[] }>('/api/admin/pages'),
  createPage: (slug: string, title: string) =>
    request<{ id: string; slug: string }>('/api/admin/pages', { method: 'POST', body: JSON.stringify({ slug, title }) }),
  createSection: (pageId: string, sectionKey: string, sectionType: string) =>
    request<{ id: string }>(`/api/admin/pages/${pageId}/sections`, { method: 'POST', body: JSON.stringify({ sectionKey, sectionType }) }),
  versions: (sectionId: string) => request<{ versions: VersionRow[] }>(`/api/admin/sections/${sectionId}/versions`),
  createVersion: (sectionId: string, content: Record<string, unknown>) =>
    request<{ id: string; number: number; state: string }>(`/api/admin/sections/${sectionId}/versions`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  submit: (versionId: string) =>
    request<{ requestId: string; status: string }>(`/api/admin/versions/${versionId}/submit`, { method: 'POST', body: '{}' }),
  publish: (versionId: string, reason?: string) =>
    request<{ ok: boolean; status: string }>(`/api/admin/versions/${versionId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  rollback: (sectionId: string, versionId?: string) =>
    request<{ ok: boolean; versionId: string }>(`/api/admin/sections/${sectionId}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ versionId }),
    }),

  // Approvals & Drafts
  approvals: () => request<{ approvals: ApprovalRow[] }>('/api/admin/approvals'),
  approvalPreview: (requestId: string) => request<ApprovalPreviewResponse>(`/api/admin/approvals/${requestId}/preview`),
  approve: (requestId: string, comment?: string) =>
    request<{ ok: boolean }>(`/api/admin/approvals/${requestId}/approve`, { method: 'POST', body: JSON.stringify({ comment }) }),
  reject: (requestId: string, comment?: string) =>
    request<{ ok: boolean }>(`/api/admin/approvals/${requestId}/reject`, { method: 'POST', body: JSON.stringify({ comment }) }),
  overrideApproval: (requestId: string, decision: 'APPROVED' | 'REJECTED', comment?: string) =>
    request<{ ok: boolean; status: string; overridden: boolean }>(`/api/admin/approvals/${requestId}/override`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }),
  drafts: (params: { pageId?: string; sectionId?: string; status?: string; date?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.pageId) qs.set('pageId', params.pageId);
    if (params.sectionId) qs.set('sectionId', params.sectionId);
    if (params.status) qs.set('status', params.status);
    if (params.date) qs.set('date', params.date);
    if (params.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ drafts: PageSectionDraftRow[] }>(`/api/admin/drafts${suffix}`);
  },
  deleteDraft: (versionId: string) =>
    request<{ ok: boolean }>(`/api/admin/drafts/${versionId}`, { method: 'DELETE', body: '{}' }),

  // Registrations & Users, Roles, Lifecycle Status & Permissions
  registrations: (params: { status?: string; role?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.role) qs.set('role', params.role);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ registrations: RegistrationApprovalRow[] }>(`/api/admin/registrations${suffix}`);
  },
  approveRegistration: (idOrUserId: string, remarks?: string) =>
    request<{ ok: boolean; registrationId: string; role: Role; accountStatus: AccountStatus }>(
      `/api/admin/registrations/${idOrUserId}/approve`,
      { method: 'POST', body: JSON.stringify({ remarks }) },
    ),
  rejectRegistration: (idOrUserId: string, rejectionReason?: string, remarks?: string) =>
    request<{ ok: boolean; registrationId: string; accountStatus: AccountStatus }>(
      `/api/admin/registrations/${idOrUserId}/reject`,
      { method: 'POST', body: JSON.stringify({ rejectionReason: rejectionReason ?? 'Rejected by approver.', remarks }) },
    ),
  users: () => request<{ users: ManagedUser[]; disableHistory: DisableHistoryRow[] }>('/api/admin/users'),
  createUser: (body: {
    name: string;
    username?: string;
    email: string;
    password: string;
    role: 'EMPLOYEE' | 'SUB_ADMIN';
    phone?: string;
    department?: string;
  }) =>
    request<{ id: string; role: Role; accountStatus: AccountStatus }>('/api/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  approveUser: (userId: string, role?: Role) =>
    request<{ ok: boolean; role: Role; accountStatus: AccountStatus }>(`/api/admin/users/${userId}/approve`, {
      method: 'POST',
      body: JSON.stringify(role ? { role } : {}),
    }),
  rejectUser: (userId: string, reason?: string) =>
    request<{ ok: boolean; accountStatus: AccountStatus }>(`/api/admin/users/${userId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  changeUserRole: (userId: string, role: Role) =>
    request<{ ok: boolean; role: Role }>(`/api/admin/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  disableUser: (userId: string, reason?: string) =>
    request<{ ok: boolean; accountStatus: AccountStatus; disabledUntil: string; disableDays: number }>(`/api/admin/users/${userId}/disable`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  setUserStatus: (userId: string, status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'DISABLED', reason?: string) =>
    request<{ ok: boolean; accountStatus: AccountStatus }>(`/api/admin/users/${userId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    }),
  enableUser: (userId: string) =>
    request<{ ok: boolean; accountStatus: AccountStatus }>(`/api/admin/users/${userId}/enable`, { method: 'POST', body: '{}' }),
  usersPermissionsOverview: () => request<{ users: UserPermissionOverviewRow[] }>('/api/admin/users/permissions-overview'),
  getUserPermissions: (userId: string) =>
    request<{
      user: UserPermissionOverviewRow;
      modules: string[];
      blogPermissions: string[];
      emailEnquiryPermissions?: string[];
      assignments: PageAssignmentRow[];
      history: Array<{ id: string; code: string; scope: string; grantedById: string; createdAt: string; revokedAt: string | null; revokedById: string | null }>;
    }>(`/api/admin/users/${userId}/permissions`),
  setUserPermissions: (
    userId: string,
    body: {
      modules?: string[];
      blogPermissions?: string[];
      emailEnquiryPermissions?: string[];
      assignments?: PageAssignmentRow[];
    },
  ) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  revokeAllUserPermissions: (userId: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}/permissions`, { method: 'DELETE', body: '{}' }),
  assignments: (userId?: string) =>
    request<{ assignments: PageAssignmentRow[] }>(`/api/admin/assignments${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`),
  setAssignments: (userId: string, assignments: PageAssignmentRow[]) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}/assignments`, {
      method: 'PUT',
      body: JSON.stringify({ assignments }),
    }),

  // Blogs
  blogMeta: () => request<{ categories: BlogCategory[]; tags: BlogTag[] }>('/api/admin/blog-categories'),
  createBlogCategory: (name: string, description?: string) =>
    request<BlogCategory>('/api/admin/blog-categories', { method: 'POST', body: JSON.stringify({ name, description }) }),
  blogs: () =>
    request<{
      posts: BlogPostRow[];
      canCreate: boolean;
      canEdit: boolean;
      canSaveDraft: boolean;
      canSubmit: boolean;
      canDirectPublish: boolean;
      canApproveBlogs: boolean;
      canDelete: boolean;
      canManageCategories: boolean;
      canManageMedia: boolean;
    }>('/api/admin/blogs'),
  blogVersions: (blogId: string) => request<{ versions: BlogVersionRow[] }>(`/api/admin/blogs/${blogId}/versions`),
  createBlog: (body: {
    title: string;
    slug?: string;
    excerpt?: string;
    content: string;
    featuredImageUrl?: string | null;
    categoryId?: string | null;
    tags?: string[];
    seoTitle?: string | null;
    seoDescription?: string | null;
    scheduledAt?: string | null;
  }) => request<{ id: string; slug: string; status: BlogStatus }>('/api/admin/blogs', { method: 'POST', body: JSON.stringify(body) }),
  updateBlog: (
    blogId: string,
    body: {
      title: string;
      slug?: string;
      excerpt?: string;
      content: string;
      featuredImageUrl?: string | null;
      categoryId?: string | null;
      tags?: string[];
      seoTitle?: string | null;
      seoDescription?: string | null;
      scheduledAt?: string | null;
    },
  ) => request<{ id: string; number: number; status: BlogStatus }>(`/api/admin/blogs/${blogId}`, { method: 'PUT', body: JSON.stringify(body) }),
  submitBlog: (blogId: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/submit`, { method: 'POST', body: '{}' }),
  approveBlog: (blogId: string, comment?: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/approve`, { method: 'POST', body: JSON.stringify({ comment }) }),
  rejectBlog: (blogId: string, comment?: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/reject`, { method: 'POST', body: JSON.stringify({ comment }) }),
  overrideBlog: (blogId: string, decision: 'APPROVED' | 'REJECTED', comment?: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/override`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }),
  publishBlog: (blogId: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/publish`, { method: 'POST', body: '{}' }),
  archiveBlog: (blogId: string) =>
    request<{ ok: boolean; status: BlogStatus }>(`/api/admin/blogs/${blogId}/archive`, { method: 'POST', body: '{}' }),

  // Media, Navigation, Settings, Notifications, Audit
  uploadMedia: (file: File, altText?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (altText !== undefined) form.append('altText', altText);
    return request<{ id: string; key: string; publicUrl: string | null }>('/api/admin/media', { method: 'POST', body: form });
  },
  media: () => request<{ medias: MediaRow[] }>('/api/admin/media'),
  updateMedia: (mediaId: string, body: { altText?: string; publicUrl?: string; regenerateUrl?: boolean }) =>
    request<{ ok: boolean; media: MediaRow }>(`/api/admin/media/${mediaId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  replaceMedia: (mediaId: string, file: File, altText?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (altText !== undefined) form.append('altText', altText);
    return request<{ id: string; key: string; publicUrl: string; mimeType: string; sizeBytes: number; altText: string }>(
      `/api/admin/media/${mediaId}`,
      { method: 'PUT', body: form },
    );
  },
  deleteMedia: (mediaId: string) =>
    request<{ ok: boolean }>(`/api/admin/media/${mediaId}`, { method: 'DELETE', body: '{}' }),
  navigation: () => request<{ items: NavigationRow[] }>('/api/admin/navigation'),
  saveNavigation: (items: NavigationRow[]) =>
    request<{ ok: boolean }>('/api/admin/navigation', { method: 'PUT', body: JSON.stringify({ items }) }),
  settings: () => request<{ settings: SystemSettings }>('/api/admin/settings'),
  updateSettings: (
    body: Partial<{
      maintenanceMode: boolean;
      maintenanceMessage: string;
      approvalRequired: boolean;
      blogFeedUrl: string;
      defaultDisableDays: number;
      sessionIdleTimeoutMinutes: number;
      passwordExpiryDays: number;
    }>,
  ) =>
    request<{ ok: boolean }>('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  runCleanup: () => request<{ ok: boolean; summary: Record<string, number> }>('/api/admin/system/run-cleanup', { method: 'POST', body: '{}' }),
  audit: (params: { q?: string; entityType?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.entityType) qs.set('entityType', params.entityType);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      logs: AuditRow[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
      entitySummary?: Array<{ entityType: string; count: number }>;
    }>(`/api/admin/audit${suffix}`);
  },
  myActivity: (params: {
    pageId?: string;
    sectionId?: string;
    actionType?: string;
    status?: string;
    from?: string;
    to?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.pageId) qs.set('pageId', params.pageId);
    if (params.sectionId) qs.set('sectionId', params.sectionId);
    if (params.actionType) qs.set('actionType', params.actionType);
    if (params.status) qs.set('status', params.status);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      pageSummary: MyActivityPageSummary[];
      items: MyActivityItem[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>(`/api/admin/my-activity${suffix}`);
  },
  notifications: () => request<{ notifications: NotificationRow[] }>('/api/admin/notifications'),
  markNotificationRead: (id: string) => request<{ ok: boolean }>(`/api/admin/notifications/${id}/read`, { method: 'POST', body: '{}' }),
  markAllNotificationsRead: () => request<{ ok: boolean }>('/api/admin/notifications/read-all', { method: 'POST', body: '{}' }),

  // Gmail Configuration, Templates, Delivery Logs & Enquiries
  emailSettings: () => request<{ settings: EmailSettingView; templates: EmailTemplateRow[] }>('/api/admin/email-settings'),
  updateEmailSettings: (body: {
    smtpHost?: string;
    smtpPort?: number;
    encryption?: 'STARTTLS' | 'TLS';
    authMode?: 'OAUTH2' | 'APP_PASSWORD';
    senderEmail?: string;
    senderDisplayName?: string;
    receiverEmail?: string;
    additionalReceiverEmails?: string[] | string;
    ccEmail?: string;
    bccEmail?: string;
    replyToEmail?: string;
    subjectTemplate?: string;
    notificationsEnabled?: boolean;
    customerAutoReplyEnabled?: boolean;
    emailOtpEnabled?: boolean;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
    appPassword?: string;
    clearAppPassword?: boolean;
    clearOAuthCredentials?: boolean;
  }) =>
    request<{ ok: boolean; settings: EmailSettingView; templates: EmailTemplateRow[] }>('/api/admin/email-settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  updateEmailTemplate: (
    key: 'ADMIN_ENQUIRY_NOTIFICATION' | 'CUSTOMER_AUTO_REPLY',
    body: { subjectTemplate: string; bodyTextTemplate: string; bodyHtmlTemplate: string; enabled: boolean },
  ) => request<{ ok: boolean }>(`/api/admin/email-templates/${key}`, { method: 'PUT', body: JSON.stringify(body) }),
  testSmtpConnection: (override?: Record<string, unknown>) =>
    request<{ ok: boolean; message: string }>('/api/admin/email-settings/test-connection', {
      method: 'POST',
      body: JSON.stringify(override ?? {}),
    }),
  sendTestEmail: (body?: { recipientEmail?: string } & Record<string, unknown>) =>
    request<{ ok: boolean; recipient?: string; message: string }>('/api/admin/email-settings/test-email', {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  emailLogs: (params: { status?: string; kind?: string; q?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.kind) qs.set('kind', params.kind);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      logs: EmailDeliveryLogRow[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>(`/api/admin/email-logs${suffix}`);
  },
  enquiries: (
    params: {
      status?: string;
      notificationStatus?: string;
      source?: string;
      assignedToId?: string;
      dateFrom?: string;
      dateTo?: string;
      q?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.notificationStatus) qs.set('notificationStatus', params.notificationStatus);
    if (params.source) qs.set('source', params.source);
    if (params.assignedToId) qs.set('assignedToId', params.assignedToId);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      enquiries: EnquiryRow[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
      summary: { total: number; newCount: number; inProgressCount: number; failedNotifications: number; sentAutoReplies: number };
      access: EnquiryAccess;
      assignableStaff: Array<{ id: string; name: string; email: string; role: Role }>;
    }>(`/api/admin/enquiries${suffix}`);
  },
  exportEnquiries: (
    params: { status?: string; notificationStatus?: string; source?: string; assignedToId?: string; dateFrom?: string; dateTo?: string; q?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.notificationStatus) qs.set('notificationStatus', params.notificationStatus);
    if (params.source) qs.set('source', params.source);
    if (params.assignedToId) qs.set('assignedToId', params.assignedToId);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ enquiries: Array<Record<string, unknown>> }>(`/api/admin/enquiries/export${suffix}`);
  },
  enquiryDetail: (id: string) =>
    request<{ enquiry: EnquiryRow; deliveryLogs: EmailDeliveryLogRow[] }>(`/api/admin/enquiries/${id}`),
  downloadEnquiryAttachment: async (id: string, filename = 'resume.pdf') => {
    if (!base) throw new CmsError(0, 'CMS is not configured. Set NEXT_PUBLIC_CMS_API.');
    const res = await fetchWithTimeoutAndFallback(`/api/admin/enquiries/${id}/attachment`, { credentials: 'include' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new CmsError(res.status, data.error ?? `Download failed (${res.status}).`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  updateEnquiry: (id: string, body: { status?: EnquiryRow['status']; notes?: string; assignedToId?: string | null }) =>
    request<{ ok: boolean }>(`/api/admin/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  retryEnquiryEmail: (id: string, target: 'ADMIN' | 'CUSTOMER' | 'BOTH' = 'ADMIN') =>
    request<{ ok: boolean; notificationStatus: string; customerAutoReplyStatus: string; message: string }>(
      `/api/admin/enquiries/${id}/retry-email`,
      { method: 'POST', body: JSON.stringify({ target }) },
    ),
};

export function hasConfiguredCmsApi(): boolean {
  return Boolean(base);
}

export async function fetchPublicEmailOtpRequired(): Promise<boolean> {
  if (!base) return true;
  try {
    const res = await fetchWithTimeoutAndFallback('/api/public/settings', {});
    if (!res.ok) return true;
    const data = (await res.json()) as { emailOtpRequired?: boolean };
    return data.emailOtpRequired !== false;
  } catch {
    return true;
  }
}

export async function sendEnquiryEmailOtp(email: string) {
  return request<{
    ok: boolean;
    otpRequired: boolean;
    challengeId?: string;
    email?: string;
    delivery?: 'EMAIL' | 'LOCAL_DEMO';
    demoOtp?: string;
    message: string;
  }>('/api/public/enquiries/send-email-otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifyEnquiryEmailOtp(body: { challengeId: string; email: string; otp: string }) {
  return request<{
    ok: boolean;
    email: string;
    verificationToken: string;
    message: string;
  }>('/api/public/enquiries/verify-email-otp', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function submitPublicEnquiry(
  body: {
    fullName: string;
    email: string;
    phone: string;
    mobileNumber?: string;
    countryCode?: string;
    company?: string;
    service: string;
    message: string;
    source: 'CONTACT_US' | 'CONSULTATION_MODAL' | 'COST_CALCULATOR' | 'CAREERS' | 'GENERAL';
    pageUrl?: string;
    consent?: boolean;
    emailVerificationToken?: string;
    metadata?: Record<string, unknown>;
  },
  attachment?: File | null,
) {
  let requestBody: BodyInit;
  if (attachment) {
    const form = new FormData();
    form.append('payload', JSON.stringify(body));
    form.append('attachment', attachment, attachment.name);
    requestBody = form;
  } else {
    requestBody = JSON.stringify(body);
  }
  return request<{
    ok: boolean;
    id: string;
    referenceCode: string;
    notificationStatus: 'SENT' | 'FAILED' | 'SKIPPED';
    customerAutoReplyStatus: 'SENT' | 'FAILED' | 'SKIPPED';
    message: string;
  }>('/api/public/enquiries', {
    method: 'POST',
    body: requestBody,
  });
}
