import { runScheduledTasks } from './cron';
import { formatTraceparent, RequestLogger, writeLogBatchToR2, toNanoseconds, newSpanId } from './logging';
import {
  handleCompactLogs,
  handleIngestClientLogs,
  handleListLogObjects,
  handleQueryAppLogs,
  handleQueryLogs,
  authorizeObservabilityRequest,
} from './routes/logs';
import {
  handleChangeExpiredPassword,
  handleForgotPassword,
  handleLogin,
  handleLogout,
  handleMe,
  handleRegister,
  handleResetPassword,
  handleSessionHeartbeat,
  handleUpdateProfile,
  handleVerifyEmail,
} from './routes/auth';
import {
  handleArchiveBlog,
  handleBlogVersions,
  handleCreateBlog,
  handleCreateBlogCategory,
  handleListBlogMeta,
  handleListBlogs,
  handlePublishBlog,
  handleReviewBlog,
  handleSubmitBlog,
  handleUpdateBlog,
} from './routes/blogs';
import {
  handleApprovalPreview,
  handleAudit,
  handleCreatePage,
  handleCreateSection,
  handleCreateVersion,
  handleDeleteDraft,
  handleDeleteMedia,
  handleGetSettings,
  handleListApprovals,
  handleListDrafts,
  handleListMedia,
  handleListNavigation,
  handleListNotifications,
  handleListPages,
  handleListVersions,
  handleMaintenance,
  handleMarkAllNotificationsRead,
  handleMarkNotificationRead,
  handleMediaUpload,
  handleMyActivity,
  handleOverrideReview,
  handlePublish,
  handleReplaceMedia,
  handleReview,
  handleRollback,
  handleSaveNavigation,
  handleSubmitVersion,
  handleUpdateMedia,
  handleUpdateSettings,
  handleWorkspace,
} from './routes/content';
import {
  handleDownloadEnquiryAttachment,
  handleExportEnquiries,
  handleGetEmailSettings,
  handleGetEnquiryDetail,
  handleListEmailDeliveryLogs,
  handleListEnquiries,
  handleRetryEnquiryEmail,
  handleSendEnquiryEmailOtp,
  handleSendTestEmail,
  handleSubmitPublicEnquiry,
  handleTestSmtpConnection,
  handleUpdateEmailSettings,
  handleUpdateEmailTemplate,
  handleUpdateEnquiry,
  handleVerifyEnquiryEmailOtp,
} from './routes/enquiries';
import {
  handlePublicBlogDetail,
  handlePublicBlogs,
  handlePublicNavigation,
  handlePublicPage,
  handlePublicSettings,
  handleServeMedia,
} from './routes/public';
import {
  handleApproveRegistration,
  handleApproveUser,
  handleChangeUserRole,
  handleCreateUser,
  handleDisableUser,
  handleEnableUser,
  handleGetUserPermissions,
  handleListAssignments,
  handleListRegistrations,
  handleListUsers,
  handleListUsersPermissionsOverview,
  handleRejectRegistration,
  handleRejectUser,
  handleRevokeAllUserPermissions,
  handleSetAssignments,
  handleSetUserPermissions,
  handleUpdateUserLifecycleStatus,
} from './routes/users';
import { isMainAdmin } from './permissions';
import { corsHeaders, currentAuthWithStatus, error, json, readJson, verifyCsrf } from './security';
import { ROLES, type Env, type Role } from './types';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });

    const logger = new RequestLogger(request, env);

    const finalize = (res: Response, opts: { skipR2OnSuccess?: boolean; syncFlush?: boolean } = {}) => {
      const headers = new Headers(res.headers);
      Object.entries(corsHeaders(request, env)).forEach(([k, v]) => {
        if (v) headers.set(k, v);
      });
      headers.set('x-content-type-options', 'nosniff');
      headers.set('referrer-policy', 'strict-origin-when-cross-origin');
      if (!path.startsWith('/api/public/media/')) {
        headers.set('x-frame-options', 'DENY');
      }
      headers.set('x-trace-id', logger.trace.traceId);
      headers.set('x-request-id', logger.trace.requestId);
      headers.set('traceparent', formatTraceparent(logger.trace.traceId, logger.trace.spanId));
      const finalRes = new Response(res.body, { status: res.status, headers });

      const shouldPersist = !(opts.skipR2OnSuccess && res.status < 400);
      if (shouldPersist && !opts.syncFlush) {
        ctx.waitUntil(logger.flush(env, res.status));
      }
      return finalRes;
    };

    try {
      // --- public endpoints ---
      if (method === 'POST' && path === '/api/public/logs') {
        const res = await handleIngestClientLogs(request, env, logger);
        const out = finalize(res, { syncFlush: true });
        await logger.flush(env, out.status);
        return out;
      }
      if (method === 'GET' && path === '/api/public/settings') return finalize(await handlePublicSettings(env));
      if (method === 'POST' && path === '/api/public/enquiries/send-email-otp') {
        return finalize(await handleSendEnquiryEmailOtp(request, env));
      }
      if (method === 'POST' && path === '/api/public/enquiries/verify-email-otp') {
        return finalize(await handleVerifyEnquiryEmailOtp(request, env));
      }
      if (method === 'POST' && path === '/api/public/enquiries') return finalize(await handleSubmitPublicEnquiry(request, env));
      if (method === 'GET' && path === '/api/public/navigation') return finalize(await handlePublicNavigation(env));
      if (method === 'GET' && path === '/api/public/blogs') return finalize(await handlePublicBlogs(env));
      if (method === 'GET' && path.startsWith('/api/public/blogs/')) {
        const slug = decodeURIComponent(path.slice('/api/public/blogs/'.length));
        return finalize(await handlePublicBlogDetail(env, slug));
      }
      if (method === 'GET' && path.startsWith('/api/public/media/')) return finalize(await handleServeMedia(request, env), { skipR2OnSuccess: true });
      if (method === 'GET' && path.startsWith('/api/public/pages/')) {
        const slug = decodeURIComponent(path.slice('/api/public/pages/'.length));
        return finalize(await handlePublicPage(env, slug));
      }

      // --- External R2 log read endpoints (Bearer OBSERVABILITY_TOKEN or Main Admin session) ---
      if (path.startsWith('/api/observability/')) {
        if (!(await authorizeObservabilityRequest(request, env))) {
          logger.warn('observability.unauthorized', 'Rejected unauthorized observability request.');
          return finalize(error(401, 'Observability authorization required.'));
        }
        if (method === 'GET' && path === '/api/observability/logs') {
          return finalize(await handleQueryLogs(request, env), { skipR2OnSuccess: true });
        }
        if (method === 'GET' && path === '/api/observability/r2-objects') {
          return finalize(await handleListLogObjects(request, env), { skipR2OnSuccess: true });
        }
        return finalize(error(404, 'Not found.'));
      }

      // --- auth endpoints ---
      if (method === 'POST' && path === '/api/auth/register') return finalize(await handleRegister(request, env));
      if (method === 'POST' && path === '/api/auth/verify-email') return finalize(await handleVerifyEmail(request, env));
      if (method === 'POST' && path === '/api/auth/login') return finalize(await handleLogin(request, env));
      if (method === 'POST' && path === '/api/auth/logout') return finalize(await handleLogout(request, env));
      if (method === 'POST' && path === '/api/auth/forgot-password') return finalize(await handleForgotPassword(request, env));
      if (method === 'POST' && path === '/api/auth/reset-password') return finalize(await handleResetPassword(request, env));
      if (method === 'POST' && path === '/api/auth/change-expired-password') {
        return finalize(await handleChangeExpiredPassword(request, env));
      }

      // --- authenticated CMS endpoints ---
      if (path.startsWith('/api/admin/')) {
        const authState = await currentAuthWithStatus(request, env);
        if (!authState.auth) {
          if (authState.idleExpired) {
            return finalize(
              error(401, `Your session timed out after ${authState.idleMinutes} minutes of inactivity. Please sign in again.`, {
                code: 'SESSION_IDLE_EXPIRED',
                sessionIdleTimeoutMinutes: authState.idleMinutes,
              }),
            );
          }
          return finalize(error(401, 'Unauthorized.'));
        }
        const auth = authState.auth;
        const { user } = auth;
        logger.setUser(user);

        if (method === 'GET' && path === '/api/admin/me') return finalize(await handleMe(env, auth));

        // Enforce CSRF on all mutating /api/admin/ routes
        if (method !== 'GET' && method !== 'HEAD') {
          if (!(await verifyCsrf(request, auth))) {
            logger.warn('auth.csrf_rejected', 'Invalid or missing CSRF token.');
            return finalize(error(403, 'Invalid or missing CSRF token. Refresh and try again.'));
          }
        }

        if (method === 'POST' && path === '/api/admin/session/heartbeat') {
          return finalize(await handleSessionHeartbeat(env, auth));
        }

        // Application Logs (Cloudflare R2 + D1 structured query)
        if (path === '/api/admin/app-logs' && method === 'GET') {
          return finalize(await handleQueryAppLogs(request, env, user), { skipR2OnSuccess: true });
        }
        if (path === '/api/admin/logs' && method === 'GET') {
          if (!isMainAdmin(user)) return finalize(error(403, 'Main Admin only.'));
          return finalize(await handleQueryLogs(request, env), { skipR2OnSuccess: true });
        }
        if (path === '/api/admin/logs/objects' && method === 'GET') {
          if (!isMainAdmin(user)) return finalize(error(403, 'Main Admin only.'));
          return finalize(await handleListLogObjects(request, env), { skipR2OnSuccess: true });
        }
        if (path === '/api/admin/logs/compact' && method === 'POST') {
          return finalize(await handleCompactLogs(env, user));
        }

        // Profile
        if (method === 'PATCH' && path === '/api/admin/profile') return finalize(await handleUpdateProfile(request, env, auth));

        // Workspace & pages/sections
        if (method === 'GET' && path === '/api/admin/workspace') return finalize(await handleWorkspace(env, user));
        if (method === 'GET' && path === '/api/admin/pages') return finalize(await handleListPages(env, user));
        if (method === 'POST' && path === '/api/admin/pages') return finalize(await handleCreatePage(request, env, user));
        if (method === 'POST' && /^\/api\/admin\/pages\/[^/]+\/sections$/.test(path)) {
          return finalize(await handleCreateSection(request, env, user, path.split('/')[4]));
        }

        // Versions & approvals
        if (method === 'GET' && /^\/api\/admin\/sections\/[^/]+\/versions$/.test(path)) {
          return finalize(await handleListVersions(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/sections\/[^/]+\/versions$/.test(path)) {
          return finalize(await handleCreateVersion(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/versions\/[^/]+\/submit$/.test(path)) {
          return finalize(await handleSubmitVersion(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/versions\/[^/]+\/publish$/.test(path)) {
          const body = await readJson<{ reason?: string }>(request);
          return finalize(await handlePublish(env, user, path.split('/')[4], body?.reason));
        }
        if (method === 'POST' && /^\/api\/admin\/sections\/[^/]+\/rollback$/.test(path)) {
          const body = await readJson<{ versionId?: string }>(request);
          return finalize(await handleRollback(env, user, path.split('/')[4], body?.versionId));
        }
        if (method === 'GET' && path === '/api/admin/approvals') return finalize(await handleListApprovals(env, user));
        if (method === 'GET' && /^\/api\/admin\/approvals\/[^/]+\/preview$/.test(path)) {
          return finalize(await handleApprovalPreview(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/approvals\/[^/]+\/approve$/.test(path)) {
          const body = await readJson<{ comment?: string }>(request);
          return finalize(await handleReview(env, user, path.split('/')[4], 'APPROVED', body?.comment));
        }
        if (method === 'POST' && /^\/api\/admin\/approvals\/[^/]+\/reject$/.test(path)) {
          const body = await readJson<{ comment?: string }>(request);
          return finalize(await handleReview(env, user, path.split('/')[4], 'REJECTED', body?.comment));
        }
        if (method === 'POST' && /^\/api\/admin\/approvals\/[^/]+\/override$/.test(path)) {
          const body = await readJson<{ decision?: 'APPROVED' | 'REJECTED'; comment?: string }>(request);
          if (body?.decision !== 'APPROVED' && body?.decision !== 'REJECTED') {
            return finalize(error(400, 'decision must be APPROVED or REJECTED.'));
          }
          return finalize(await handleOverrideReview(env, user, path.split('/')[4], body.decision, body.comment));
        }

        // Website Page-Section Drafts (exclusively non-blog section drafts)
        if (method === 'GET' && path === '/api/admin/drafts') return finalize(await handleListDrafts(request, env, user));
        if (method === 'DELETE' && /^\/api\/admin\/drafts\/[^/]+$/.test(path)) {
          return finalize(await handleDeleteDraft(env, user, path.split('/')[4]));
        }

        // Registration Approval Queue
        if (method === 'GET' && path === '/api/admin/registrations') {
          return finalize(await handleListRegistrations(request, env, user));
        }
        if (method === 'POST' && /^\/api\/admin\/registrations\/[^/]+\/approve$/.test(path)) {
          return finalize(await handleApproveRegistration(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/registrations\/[^/]+\/reject$/.test(path)) {
          return finalize(await handleRejectRegistration(request, env, user, path.split('/')[4]));
        }

        // Users, roles, lifecycle status, assignments & granular permissions
        if (method === 'GET' && path === '/api/admin/users') return finalize(await handleListUsers(env, user));
        if (method === 'POST' && path === '/api/admin/users') return finalize(await handleCreateUser(request, env, user));
        if (method === 'GET' && path === '/api/admin/users/permissions-overview') {
          return finalize(await handleListUsersPermissionsOverview(env, user));
        }
        if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/approve$/.test(path)) {
          return finalize(await handleApproveUser(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/reject$/.test(path)) {
          return finalize(await handleRejectUser(request, env, user, path.split('/')[4]));
        }
        if (method === 'PATCH' && /^\/api\/admin\/users\/[^/]+\/role$/.test(path)) {
          const body = await readJson<{ role?: string }>(request);
          const nextRole = (body?.role ?? '').trim().toUpperCase() as Role;
          if (!ROLES.includes(nextRole)) return finalize(error(400, 'Invalid role.'));
          return finalize(await handleChangeUserRole(request, env, user, path.split('/')[4], nextRole));
        }
        if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/disable$/.test(path)) {
          return finalize(await handleDisableUser(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/enable$/.test(path)) {
          return finalize(await handleEnableUser(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/status$/.test(path)) {
          return finalize(await handleUpdateUserLifecycleStatus(request, env, user, path.split('/')[4]));
        }
        if (method === 'GET' && path === '/api/admin/assignments') {
          return finalize(await handleListAssignments(env, user, url.searchParams.get('userId')));
        }
        if (method === 'PUT' && /^\/api\/admin\/users\/[^/]+\/assignments$/.test(path)) {
          return finalize(await handleSetAssignments(request, env, user, path.split('/')[4]));
        }
        if (method === 'GET' && /^\/api\/admin\/users\/[^/]+\/permissions$/.test(path)) {
          return finalize(await handleGetUserPermissions(env, user, path.split('/')[4]));
        }
        if (method === 'PUT' && /^\/api\/admin\/users\/[^/]+\/permissions$/.test(path)) {
          return finalize(await handleSetUserPermissions(request, env, user, path.split('/')[4]));
        }
        if (method === 'DELETE' && /^\/api\/admin\/users\/[^/]+\/permissions$/.test(path)) {
          return finalize(await handleRevokeAllUserPermissions(env, user, path.split('/')[4]));
        }

        // Blog management
        if (method === 'GET' && path === '/api/admin/blog-categories') return finalize(await handleListBlogMeta(env));
        if (method === 'POST' && path === '/api/admin/blog-categories') return finalize(await handleCreateBlogCategory(request, env, user));
        if (method === 'GET' && path === '/api/admin/blogs') return finalize(await handleListBlogs(env, user));
        if (method === 'POST' && path === '/api/admin/blogs') return finalize(await handleCreateBlog(request, env, user));
        if (method === 'PUT' && /^\/api\/admin\/blogs\/[^/]+$/.test(path)) {
          return finalize(await handleUpdateBlog(request, env, user, path.split('/')[4]));
        }
        if (method === 'GET' && /^\/api\/admin\/blogs\/[^/]+\/versions$/.test(path)) {
          return finalize(await handleBlogVersions(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/submit$/.test(path)) {
          return finalize(await handleSubmitBlog(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/approve$/.test(path)) {
          return finalize(await handleReviewBlog(request, env, user, path.split('/')[4], 'APPROVED', false));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/reject$/.test(path)) {
          return finalize(await handleReviewBlog(request, env, user, path.split('/')[4], 'REJECTED', false));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/override$/.test(path)) {
          const cloned = request.clone();
          const body = await readJson<{ decision?: 'APPROVED' | 'REJECTED' }>(cloned);
          if (body?.decision !== 'APPROVED' && body?.decision !== 'REJECTED') {
            return finalize(error(400, 'decision must be APPROVED or REJECTED.'));
          }
          return finalize(await handleReviewBlog(request, env, user, path.split('/')[4], body.decision, true));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/publish$/.test(path)) {
          return finalize(await handlePublishBlog(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/blogs\/[^/]+\/archive$/.test(path)) {
          return finalize(await handleArchiveBlog(env, user, path.split('/')[4]));
        }

        // Media, navigation, settings, notifications, audit & system cleanup
        if (method === 'POST' && path === '/api/admin/media') return finalize(await handleMediaUpload(request, env, user));
        if (method === 'GET' && path === '/api/admin/media') return finalize(await handleListMedia(request, env, user));
        if (method === 'PATCH' && /^\/api\/admin\/media\/[^/]+$/.test(path)) {
          return finalize(await handleUpdateMedia(request, env, user, path.split('/')[4]));
        }
        if (method === 'PUT' && /^\/api\/admin\/media\/[^/]+$/.test(path)) {
          return finalize(await handleReplaceMedia(request, env, user, path.split('/')[4]));
        }
        if (method === 'DELETE' && /^\/api\/admin\/media\/[^/]+$/.test(path)) {
          return finalize(await handleDeleteMedia(env, user, path.split('/')[4]));
        }
        if (method === 'GET' && path === '/api/admin/navigation') return finalize(await handleListNavigation(env, user));
        if (method === 'PUT' && path === '/api/admin/navigation') return finalize(await handleSaveNavigation(request, env, user));
        if (method === 'GET' && path === '/api/admin/settings') return finalize(await handleGetSettings(env, user));
        if (method === 'PATCH' && path === '/api/admin/settings') return finalize(await handleUpdateSettings(request, env, user));

        // Gmail Email Configuration, Templates & Delivery Logs
        if (method === 'GET' && path === '/api/admin/email-settings') return finalize(await handleGetEmailSettings(env, user));
        if (method === 'PUT' && path === '/api/admin/email-settings') return finalize(await handleUpdateEmailSettings(request, env, user));
        if (method === 'PUT' && /^\/api\/admin\/email-templates\/[^/]+$/.test(path)) {
          return finalize(await handleUpdateEmailTemplate(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && path === '/api/admin/email-settings/test-connection') {
          return finalize(await handleTestSmtpConnection(request, env, user));
        }
        if (method === 'POST' && path === '/api/admin/email-settings/test-email') {
          return finalize(await handleSendTestEmail(request, env, user));
        }
        if (method === 'GET' && path === '/api/admin/email-logs') return finalize(await handleListEmailDeliveryLogs(request, env, user));

        // Enquiries Management
        if (method === 'GET' && path === '/api/admin/enquiries') return finalize(await handleListEnquiries(request, env, user));
        if (method === 'GET' && path === '/api/admin/enquiries/export') return finalize(await handleExportEnquiries(request, env, user));
        if (method === 'GET' && /^\/api\/admin\/enquiries\/[^/]+\/attachment$/.test(path)) {
          return finalize(await handleDownloadEnquiryAttachment(env, user, path.split('/')[4]));
        }
        if (method === 'GET' && /^\/api\/admin\/enquiries\/[^/]+$/.test(path)) {
          return finalize(await handleGetEnquiryDetail(env, user, path.split('/')[4]));
        }
        if (method === 'PATCH' && /^\/api\/admin\/enquiries\/[^/]+$/.test(path)) {
          return finalize(await handleUpdateEnquiry(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && /^\/api\/admin\/enquiries\/[^/]+\/retry-email$/.test(path)) {
          return finalize(await handleRetryEnquiryEmail(request, env, user, path.split('/')[4]));
        }
        if (method === 'PATCH' && /^\/api\/admin\/website\/[^/]+\/maintenance$/.test(path)) {
          return finalize(await handleMaintenance(request, env, user, path.split('/')[4]));
        }
        if (method === 'POST' && path === '/api/admin/system/run-cleanup') {
          if (!isMainAdmin(user)) return finalize(error(403, 'Main Admin only.'));
          return finalize(json({ ok: true, summary: await runScheduledTasks(env, user.id) }));
        }
        if (method === 'GET' && path === '/api/admin/audit') return finalize(await handleAudit(request, env, user));
        if (method === 'GET' && path === '/api/admin/my-activity') return finalize(await handleMyActivity(request, env, user));
        if (method === 'GET' && path === '/api/admin/notifications') return finalize(await handleListNotifications(env, user));
        if (method === 'POST' && /^\/api\/admin\/notifications\/[^/]+\/read$/.test(path)) {
          return finalize(await handleMarkNotificationRead(env, user, path.split('/')[4]));
        }
        if (method === 'POST' && path === '/api/admin/notifications/read-all') {
          return finalize(await handleMarkAllNotificationsRead(env, user));
        }

        return finalize(error(404, 'Not found.'));
      }

      return finalize(error(404, 'Not found.'));
    } catch (err) {
      logger.error('http.unhandled_error', 'Unhandled Worker exception', err);
      console.error(err);
      return finalize(error(500, 'Internal error.'));
    }
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const started = Date.now();
        const traceId = newSpanId() + newSpanId();
        const ts = new Date().toISOString();
        try {
          const summary = await runScheduledTasks(env, null);
          await writeLogBatchToR2(env, [
            {
              timestamp: ts,
              tsNs: toNanoseconds(ts),
              level: 'info',
              service: 'aspirea-worker',
              environment: env.LOG_ENVIRONMENT?.trim() || 'production',
              traceId,
              spanId: newSpanId(),
              requestId: crypto.randomUUID(),
              event: 'cron.scheduled_tasks',
              message: 'Hourly scheduled maintenance completed',
              durationMs: Date.now() - started,
              attributes: summary,
            },
          ], traceId);
        } catch (err) {
          await writeLogBatchToR2(env, [
            {
              timestamp: ts,
              tsNs: toNanoseconds(ts),
              level: 'error',
              service: 'aspirea-worker',
              environment: env.LOG_ENVIRONMENT?.trim() || 'production',
              traceId,
              spanId: newSpanId(),
              requestId: crypto.randomUUID(),
              event: 'cron.scheduled_tasks_error',
              message: 'Hourly scheduled maintenance failed',
              durationMs: Date.now() - started,
              error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : { name: 'Error', message: String(err) },
            },
          ], traceId);
          throw err;
        }
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
