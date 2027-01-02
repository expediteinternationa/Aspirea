'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { BlogComment, BlogPost } from '@/lib/cms';
import { logClientEvent } from '@/lib/logger';
import { sanitizeHref } from '@/lib/sanitize';

type BlogPostCardProps = {
  post: BlogPost;
  comments: BlogComment[];
  onComment: (postId: string, name: string, message: string) => void;
};

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRe = /(\*\*[^*]+\*\*|_[^_]+_|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(tokenRe);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (linkMatch) {
      const safe = sanitizeHref(linkMatch[2], '');
      if (safe) {
        return (
          <a key={idx} href={safe} target="_blank" rel="noreferrer" className="text-link">
            {linkMatch[1]}
          </a>
        );
      }
      return linkMatch[1];
    }
    return part;
  });
}

function renderMarkdownBlock(block: string, idx: number) {
  const trimmed = block.trim();
  if (trimmed.startsWith('## ')) {
    return <h4 key={idx} style={{ margin: '12px 0 6px', fontSize: 17, color: 'var(--navy)' }}>{renderInlineMarkdown(trimmed.slice(3))}</h4>;
  }
  if (trimmed.startsWith('> ')) {
    return <blockquote key={idx} style={{ margin: '10px 0', paddingLeft: 12, borderLeft: '3px solid var(--blue)', color: '#414b60' }}>{renderInlineMarkdown(trimmed.slice(2))}</blockquote>;
  }
  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0 && lines.every((l) => l.startsWith('- ') || l.startsWith('* '))) {
    return (
      <ul key={idx} style={{ margin: '8px 0', paddingLeft: 20 }}>
        {lines.map((l, i) => <li key={i}>{renderInlineMarkdown(l.slice(2))}</li>)}
      </ul>
    );
  }
  return <p key={idx}>{renderInlineMarkdown(trimmed)}</p>;
}

export function BlogPostCard({ post, comments, onComment }: BlogPostCardProps) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [replyError, setReplyError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [discussionOpen, setDiscussionOpen] = useState(false);
  const paragraphs = post.content.split(/\n\s*\n/).filter(Boolean);
  const hasMoreContent = paragraphs.length > 1 || post.content.length > 240;
  const shareHref = typeof window === 'undefined'
    ? 'https://www.facebook.com/sharer/sharer.php'
    : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${window.location.origin}/news-room#${post.id}`)}`;

  function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !message.trim()) {
      setReplyError('Add your name and a short message to join the discussion.');
      return;
    }
    onComment(post.id, name.trim(), message.trim());
    logClientEvent('blog.comment_posted', `Posted comment on ${post.title}`, {
      attributes: { postId: post.id },
    });
    setName('');
    setMessage('');
    setReplyError('');
  }

  return (
    <article className="post-card" id={post.id}>
      {post.image && (
        <div className="post-cover" style={{ backgroundImage: `url("${post.image}")` }} role="img" aria-label={`${post.title} cover`} />
      )}
      <div className="post-body">
        <p className="post-meta">
          {post.custom ? 'Published here' : 'Aspirea blog'}
          {post.date && <> · {post.date}</>}
          {post.author && <> · {post.author}</>}
        </p>
        <h3>{post.title}</h3>
        <div className={`post-article-copy${expanded ? ' is-expanded' : ''}`}>
          {(expanded || !hasMoreContent ? paragraphs : paragraphs.slice(0, 1)).map((paragraph, idx) =>
            renderMarkdownBlock(paragraph, idx),
          )}
        </div>
        <div className="post-actions">
          {hasMoreContent && (
            <button
              className="button button-outline button-small"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? 'Show less ↑' : 'Read full article ↓'}
            </button>
          )}
          <button
            className="button button-outline button-small"
            type="button"
            aria-expanded={discussionOpen}
            aria-controls={`${post.id}-discussion`}
            onClick={() => setDiscussionOpen((prev) => !prev)}
          >
            {discussionOpen ? `Hide discussion (${comments.length})` : `Discussion (${comments.length})`}
          </button>
          <a className="button button-outline button-small" href={shareHref} target="_blank" rel="noreferrer">Share on Facebook <span aria-hidden="true">↗</span></a>
        </div>
        {discussionOpen && (
          <div className="discussion" id={`${post.id}-discussion`}>
            <h4>Discussion ({comments.length})</h4>
            {comments.length > 0 && (
              <ul className="comment-list">
                {comments.map((comment) => (
                  <li key={comment.id}>
                    <b>{comment.name}</b>
                    <span>{comment.date}</span>
                    <p>{comment.message}</p>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={submitComment} noValidate>
              <input name="name" aria-label="Your name" aria-invalid={Boolean(replyError && !name.trim()) || undefined} placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} />
              <textarea name="message" aria-label="Your comment" aria-invalid={Boolean(replyError && !message.trim()) || undefined} rows={3} placeholder="Share a thought or question..." value={message} onChange={(event) => setMessage(event.target.value)} />
              {replyError && <p className="otp-status" role="alert">{replyError}</p>}
              <button className="button button-primary button-small" type="submit">Post comment <span aria-hidden="true">↗</span></button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
