'use client';

import { useEffect, useState } from 'react';
import { createId, getAllPosts, getComments, getExternalFeedUrl, saveComments, subscribeCms } from '@/lib/cms';
import type { BlogComment, BlogPost } from '@/lib/cms';
import { rssToJsonUrl } from '@/lib/blogFeed';
import type { ExternalPost } from '@/lib/blogFeed';
import { useCmsSettings } from '@/lib/cms-content';
import { sanitizeHref } from '@/lib/sanitize';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { BlogPostCard } from '@/components/sections/BlogPostCard';

type FeedItem = { title?: string; link?: string; pubDate?: string; description?: string };

type PublicCmsBlog = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  featuredImageUrl: string | null;
  authorName: string | null;
  publishedAt: string | null;
  createdAt: string;
};

const cmsApiBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');

function resolveCmsMedia(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/api/') && cmsApiBase) return `${cmsApiBase}${url}`;
  return url;
}

type NewsBoardProps = {
  externalPosts: ExternalPost[];
  feedUrl: string;
};

export function NewsBoard({ externalPosts, feedUrl }: NewsBoardProps) {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [cmsPosts, setCmsPosts] = useState<BlogPost[]>([]);
  const [comments, setComments] = useState<BlogComment[]>([]);
  const [feedPosts, setFeedPosts] = useState<ExternalPost[]>(externalPosts);
  const [storedFeedUrl, setStoredFeedUrl] = useState('');
  const [feedState, setFeedState] = useState<'idle' | 'loading' | 'error' | 'done'>(externalPosts.length > 0 ? 'done' : 'idle');
  const settings = useCmsSettings();
  const activeFeedUrl = settings?.blogFeedUrl?.trim() || storedFeedUrl;

  useEffect(() => {
    function refresh() {
      setPosts(getAllPosts());
      setComments(getComments());
      setStoredFeedUrl(getExternalFeedUrl());
    }
    refresh();
    return subscribeCms(refresh);
  }, []);

  useEffect(() => {
    if (!cmsApiBase) return;
    let cancelled = false;
    fetch(`${cmsApiBase}/api/public/blogs`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('HTTP error'))))
      .then((data: { posts?: PublicCmsBlog[] }) => {
        if (cancelled || !Array.isArray(data.posts)) return;
        setCmsPosts(
          data.posts.map((p) => ({
            id: `cms-blog-${p.id}`,
            title: p.title,
            date: (p.publishedAt ?? p.createdAt).slice(0, 10),
            excerpt: p.excerpt,
            content: p.content,
            image: resolveCmsMedia(p.featuredImageUrl),
            author: p.authorName ?? 'ASPIREA Editorial',
            custom: true,
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeFeedUrl || activeFeedUrl === feedUrl) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setFeedState('loading');
    });
    fetch(rssToJsonUrl(activeFeedUrl))
      .then((response) => response.json())
      .then((data: { status?: string; items?: FeedItem[] }) => {
        if (cancelled) return;
        if (data.status !== 'ok' || !Array.isArray(data.items)) {
          setFeedState('error');
          return;
        }
        setFeedPosts(data.items.map((item, index) => ({
          id: `feed-live-${index}-${item.link ?? item.title ?? index}`,
          title: item.title ?? '',
          link: sanitizeHref(item.link, ''),
          date: item.pubDate ? item.pubDate.slice(0, 10) : '',
          excerpt: (item.description ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220),
        })).filter((post) => post.title && post.link));
        setFeedState('done');
      })
      .catch(() => {
        if (!cancelled) setFeedState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [activeFeedUrl, feedUrl]);

  function addComment(postId: string, name: string, message: string) {
    const next = [{ id: createId('cmt'), postId, name, message, date: new Date().toISOString().slice(0, 10) }, ...getComments()];
    saveComments(next);
    setComments(next);
  }

  return (
    <>
      <section className="page-section">
        <SectionHeading
          eyebrow="From the blog"
          title="Latest from Aspirea’s blog."
          body="Posts published on the company’s external blog are pulled in automatically for visitors."
        />
        {feedPosts.length > 0 ? (
          <div className="info-grid">
            {feedPosts.map((post) => (
              <article className="info-card" key={post.id}>
                <span className="eyebrow">{post.date || 'External blog'}</span>
                <h3>{post.title}</h3>
                {post.excerpt && <p>{post.excerpt}</p>}
                <a className="text-link" href={sanitizeHref(post.link, '#')} target="_blank" rel="noreferrer">Read on the source site <span aria-hidden="true">↗</span></a>
              </article>
            ))}
          </div>
        ) : (
          <div className="notice">
            {feedState === 'loading' && 'Loading posts from the configured blog feed…'}
            {feedState === 'error' && 'The external blog feed could not be loaded right now. Set BLOG_FEED_URL at build time so posts are embedded directly in the site.'}
            {feedState === 'idle' && (
              <>
                No external blog feed is connected yet. Configure an RSS/Atom feed URL in CMS System Settings or set the <b>BLOG_FEED_URL</b> environment variable at build time (for example <b>https://example.com/feed</b>).
              </>
            )}
          </div>
        )}
      </section>

      <section className="tint-band">
        <div className="page-section">
          <SectionHeading
            eyebrow="News room · Blog"
            title="Stories from Aspirea."
            body="Read, join the discussion below each post, and share it on Facebook."
          />
          <div className="post-list">
            {[...cmsPosts, ...posts].map((post) => (
              <BlogPostCard
                key={post.id}
                post={post}
                comments={comments.filter((comment) => comment.postId === post.id)}
                onComment={addComment}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
