import { compactAndPruneR2Logs, type R2CompactionSummary } from './logging';
import { audit, notify } from './security';
import type { Env } from './types';

export type CleanupSummary = {
  revokedSessions: number;
  deletedDisabledSessions: number;
  deletedExpiredSessions: number;
  deletedResetTokens: number;
  deletedVerifyTokens: number;
  deletedRateLimits: number;
  publishedScheduledBlogs: number;
  r2LogCompaction: R2CompactionSummary;
};

/**
 * Idempotent scheduled maintenance:
 * 1. Revokes & cleans expired authentication records for disabled accounts past disabledUntil
 *    WITHOUT deleting business data (User, BlogPost, ContentVersion, AuditLog, permissions)
 *    and WITHOUT reactivating disabled accounts.
 * 2. Publishes approved blog posts whose scheduledAt timestamp has passed.
 */
export async function runScheduledTasks(env: Env, actorId: string | null = null): Promise<CleanupSummary> {
  const now = new Date().toISOString();

  // Revoke any lingering sessions for accounts disabled past disabledUntil
  const revokeRes = await env.DB.prepare(
    `UPDATE Session
     SET revokedAt = COALESCE(revokedAt, ?)
     WHERE revokedAt IS NULL
       AND userId IN (
         SELECT id FROM User
         WHERE (accountStatus = 'DISABLED' OR active = 0)
           AND disabledUntil IS NOT NULL
           AND disabledUntil <= ?
       )`,
  )
    .bind(now, now)
    .run();

  // Delete session tokens for disabled users whose 5-day disable cleanup deadline has elapsed
  const delDisabledSessions = await env.DB.prepare(
    `DELETE FROM Session
     WHERE userId IN (
       SELECT id FROM User
       WHERE accountStatus = 'DISABLED'
         AND disabledUntil IS NOT NULL
         AND disabledUntil <= ?
     )`,
  )
    .bind(now)
    .run();

  // Delete expired/revoked sessions, reset tokens, verification tokens, and rate limits
  const delExpiredSessions = await env.DB.prepare(`DELETE FROM Session WHERE expiresAt <= ?`)
    .bind(now)
    .run();

  const delReset = await env.DB.prepare(
    `DELETE FROM PasswordResetToken
     WHERE expiresAt <= ? OR usedAt IS NOT NULL
        OR userId IN (
          SELECT id FROM User WHERE accountStatus = 'DISABLED' AND disabledUntil IS NOT NULL AND disabledUntil <= ?
        )`,
  )
    .bind(now, now)
    .run();

  const delVerify = await env.DB.prepare(
    `DELETE FROM EmailVerificationToken
     WHERE expiresAt <= ? OR usedAt IS NOT NULL
        OR userId IN (
          SELECT id FROM User WHERE accountStatus = 'DISABLED' AND disabledUntil IS NOT NULL AND disabledUntil <= ?
        )`,
  )
    .bind(now, now)
    .run();

  const delRates = await env.DB.prepare(`DELETE FROM RateLimit WHERE resetAt <= ?`).bind(now).run();
  await env.DB.prepare(`DELETE FROM EnquiryEmailOtp WHERE expiresAt <= ? OR consumedAt IS NOT NULL`).bind(now).run();

  // Publish due scheduled blog posts that are already APPROVED
  const dueBlogs = await env.DB.prepare(
    `SELECT id, title, authorId, currentVersionId FROM BlogPost
     WHERE status = 'APPROVED' AND scheduledAt IS NOT NULL AND scheduledAt <= ?`,
  )
    .bind(now)
    .all<{ id: string; title: string; authorId: string; currentVersionId: string | null }>();

  let publishedScheduledBlogs = 0;
  for (const post of dueBlogs.results ?? []) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE BlogPost
         SET status = 'PUBLISHED', publishedAt = COALESCE(publishedAt, ?), liveVersionId = COALESCE(currentVersionId, liveVersionId), updatedAt = ?
         WHERE id = ? AND status = 'APPROVED'`,
      ).bind(now, now, post.id),
      ...(post.currentVersionId
        ? [env.DB.prepare(`UPDATE BlogVersion SET status = 'PUBLISHED' WHERE id = ?`).bind(post.currentVersionId)]
        : []),
    ]);
    await notify(
      env,
      post.authorId,
      'BLOG_PUBLISHED',
      'Scheduled blog published',
      `Your scheduled blog post "${post.title}" is now live.`,
      post.id,
      'BlogPost',
    );
    await audit(env, actorId, 'blog.scheduled_publish', 'BlogPost', post.id, { title: post.title });
    publishedScheduledBlogs += 1;
  }

  const retentionDays = Math.max(1, Number(env.LOG_RETENTION_DAYS ?? '30') || 30);
  const r2LogCompaction = await compactAndPruneR2Logs(env, retentionDays).catch(() => ({
    compactedBatches: 0,
    compactedObjects: 0,
    deletedExpiredObjects: 0,
  }));

  const summary: CleanupSummary = {
    revokedSessions: revokeRes.meta?.changes ?? 0,
    deletedDisabledSessions: delDisabledSessions.meta?.changes ?? 0,
    deletedExpiredSessions: delExpiredSessions.meta?.changes ?? 0,
    deletedResetTokens: delReset.meta?.changes ?? 0,
    deletedVerifyTokens: delVerify.meta?.changes ?? 0,
    deletedRateLimits: delRates.meta?.changes ?? 0,
    publishedScheduledBlogs,
    r2LogCompaction,
  };

  const totalCleaned =
    summary.revokedSessions +
    summary.deletedDisabledSessions +
    summary.deletedExpiredSessions +
    summary.deletedResetTokens +
    summary.deletedVerifyTokens +
    summary.deletedRateLimits +
    r2LogCompaction.compactedObjects +
    r2LogCompaction.deletedExpiredObjects;

  if (totalCleaned > 0 || actorId) {
    await audit(env, actorId, 'system.auth_cleanup', 'Session', null, summary);
  }

  return summary;
}
