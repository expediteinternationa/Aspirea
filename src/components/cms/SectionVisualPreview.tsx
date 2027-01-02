'use client';

import Image from 'next/image';
import { useState } from 'react';
import { resolveCmsAsset } from '@/lib/cms-content';
import { normalizeSafetyDashboard } from '@/lib/safety-dashboard';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';
import { SafetyDashboardView } from '@/components/sections/SafetyDashboardView';
import type { ContentDiffField } from '@/lib/cms-client';

export function renderSectionVisualMarkup(type: string, data: Record<string, unknown>) {
  const list = (
    (Array.isArray(data.items) ? data.items : null) ??
    (Array.isArray(data.clients) ? data.clients : null) ??
    (Array.isArray(data.awards) ? data.awards : null) ??
    (Array.isArray(data.policies) ? data.policies : null) ??
    []
  ) as Record<string, unknown>[];

  switch (type) {
    case 'hero':
      return (
        <div style={{ borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
          {Boolean(data.image) && (
            <div style={{ position: 'relative', height: 180 }}>
              <Image src={resolveCmsAsset(String(data.image))} alt={String(data.title ?? 'Hero')} fill unoptimized style={{ objectFit: 'cover' }} />
            </div>
          )}
          <div style={{ padding: 16 }}>
            {Boolean(data.eyebrow) && (
              <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase' }}>
                {String(data.eyebrow)}
              </p>
            )}
            <h3 style={{ margin: '0 0 6px', fontSize: 22, color: 'var(--navy)' }} dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
            {Boolean(data.body) && <p style={{ margin: 0, fontSize: 13, color: '#414b60' }}>{String(data.body)}</p>}
          </div>
        </div>
      );
    case 'story':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          {Boolean(data.eyebrow) && (
            <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase' }}>
              {String(data.eyebrow)}
            </p>
          )}
          <h3 style={{ margin: '0 0 8px', fontSize: 20, color: 'var(--navy)' }} dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
          {Boolean(data.body) && <p style={{ margin: '0 0 12px', fontSize: 13, color: '#414b60', whiteSpace: 'pre-line' }}>{String(data.body)}</p>}
          {Boolean(data.image) && (
            <div style={{ position: 'relative', height: 170, borderRadius: 8, overflow: 'hidden' }}>
              <Image src={resolveCmsAsset(String(data.image))} alt={String(data.title ?? 'Story')} fill unoptimized style={{ objectFit: 'cover' }} />
            </div>
          )}
        </div>
      );
    case 'md-message':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          <p style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase' }}>
            {String(data.eyebrow ?? '')}
          </p>
          <h3 style={{ margin: '0 0 10px', fontSize: 20, color: 'var(--navy)' }} dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {Boolean(data.image) && (
              <Image
                src={resolveCmsAsset(String(data.image))}
                alt="MD"
                width={120}
                height={120}
                unoptimized
                style={{ width: 120, height: 120, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
              />
            )}
            <div style={{ flex: 1, minWidth: 200 }}>
              <p style={{ margin: '0 0 8px', fontSize: 13, color: '#414b60' }}>{String(data.body ?? '')}</p>
              {Boolean(data.quoteText) && (
                <blockquote style={{ margin: '0 0 8px', fontStyle: 'italic', color: 'var(--navy)', fontSize: 13, fontWeight: 600 }}>
                  {String(data.quoteText)}
                </blockquote>
              )}
              {Boolean(data.signature) && <b style={{ display: 'block', fontSize: 12, color: 'var(--navy)' }}>{String(data.signature)}</b>}
              {Boolean(data.role) && <span style={{ fontSize: 11, color: '#64748b' }}>{String(data.role)}</span>}
            </div>
          </div>
          {Boolean(data.video) && <video controls preload="metadata" style={{ width: '100%', marginTop: 10, borderRadius: 6 }} src={resolveCmsAsset(String(data.video))} />}
        </div>
      );
    case 'leading-lagging':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          {Boolean(data.heading) && <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--navy)' }}>02. {String(data.heading)}</h3>}
          {Boolean(data.subheading) && <p style={{ margin: '0 0 12px', fontSize: 11, color: '#414b60' }}>{String(data.subheading)}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {list.map((item, i) => {
              const imgSrc = resolveCmsAsset(String(item.image ?? ''));
              return (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: '1px solid #dbe6f2', borderRadius: 8, overflow: 'hidden', background: '#f3f8fe', minHeight: 110 }}>
                  <div style={{ background: imgSrc ? `url("${imgSrc}") center / cover no-repeat` : '#cbd5e1' }} />
                  <div style={{ padding: 10, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <b style={{ fontSize: 13, color: 'var(--navy)', marginBottom: 4 }}>{String(item.title ?? '')}</b>
                    <p style={{ margin: 0, fontSize: 11, color: '#414b60' }}>{String(item.body ?? '')}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    case 'safety-reports':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          {Boolean(data.heading) && <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--navy)' }}>{String(data.heading)}</h3>}
          {Boolean(data.subheading) && <p style={{ margin: '0 0 12px', fontSize: 11, color: '#414b60' }}>{String(data.subheading)}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
            {list.map((item, i) => {
              const imgSrc = resolveCmsAsset(String(item.image ?? ''));
              const pdfHref = resolveCmsAsset(String(item.pdfUrl ?? ''));
              return (
                <div key={i} style={{ border: '1px solid #e6edf4', borderRadius: 7, padding: 12, background: '#f7fafd' }}>
                  {imgSrc && (
                    <div style={{ position: 'relative', width: '100%', height: 90, marginBottom: 8, borderRadius: 5, overflow: 'hidden' }}>
                      <Image src={imgSrc} alt={String(item.title ?? 'Report')} fill unoptimized style={{ objectFit: 'cover' }} />
                    </div>
                  )}
                  <b style={{ display: 'block', fontSize: 12, color: 'var(--navy)', marginBottom: 4 }}>{String(item.title ?? '')}</b>
                  <p style={{ margin: '0 0 6px', fontSize: 11, color: '#414b60' }}>{String(item.body ?? '')}</p>
                  <span style={{ fontSize: 11, fontWeight: 700, color: pdfHref ? 'var(--blue)' : '#64748b' }}>
                    {pdfHref ? 'Download PDF ↓' : 'No PDF attached'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    case 'journey':
    case 'values':
    case 'leaders':
    case 'sectors':
    case 'clients':
    case 'awards':
    case 'core-policies':
    case 'operational-guidelines':
    case 'activities':
    case 'projects':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
            {list.map((item, i) => {
              const imgSrc = String(item.image ?? item.logoUrl ?? '');
              const heading = String(item.title ?? item.name ?? item.label ?? '');
              const subtitle = String(item.body ?? item.description ?? item.org ?? item.year ?? item.role ?? '');
              const docUrl = String(item.pdfUrl ?? '');
              return (
                <div key={i} style={{ border: '1px solid #e6edf4', borderRadius: 7, padding: 12, background: '#f7fafd' }}>
                  {imgSrc && (
                    <div style={{ position: 'relative', width: '100%', height: 96, marginBottom: 8, borderRadius: 5, overflow: 'hidden', background: '#fff' }}>
                      <Image src={resolveCmsAsset(imgSrc)} alt={heading || 'Preview'} fill unoptimized style={{ objectFit: item.logoUrl ? 'contain' : 'cover', padding: item.logoUrl ? 8 : 0 }} />
                    </div>
                  )}
                  <b style={{ display: 'block', fontSize: 12, color: 'var(--navy)', marginBottom: 4 }}>{heading}</b>
                  <p style={{ margin: 0, fontSize: 11, color: '#414b60' }}>{subtitle}</p>
                  {docUrl && (
                    <span style={{ display: 'inline-block', marginTop: 6, fontSize: 10, fontWeight: 700, color: '#0c52a3' }}>
                      PDF attached ↗
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    case 'mission':
    case 'vision':
      return (
        <div style={{ overflow: 'hidden', background: '#fff' }}>
          {Boolean(data.image) && (
            <div style={{ position: 'relative', height: 140 }}>
              <Image src={resolveCmsAsset(String(data.image))} alt={String(data.title ?? '')} fill unoptimized style={{ objectFit: 'cover' }} />
            </div>
          )}
          <div style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--navy)' }}>{String(data.title ?? '')}</h3>
            <p style={{ margin: 0, fontSize: 13, color: '#414b60' }}>{String(data.body ?? '')}</p>
          </div>
        </div>
      );
    case 'code-of-conduct':
      return (
        <div style={{ padding: 16, background: '#eef5fc', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div style={{ borderRadius: 8, overflow: 'hidden', background: '#0b2240', color: '#fff', padding: 14 }}>
            <p style={{ margin: '0 0 4px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#9cc4f4' }}>
              Video Showcase
            </p>
            <b style={{ display: 'block', fontSize: 15, marginBottom: 4 }}>{String(data.videoTitle ?? data.title ?? 'Code of Conduct Video')}</b>
            {Boolean(data.videoSubtitle) && <p style={{ margin: '0 0 8px', fontSize: 12, color: '#dbe8f9' }}>{String(data.videoSubtitle)}</p>}
            {Boolean(data.videoUrl) && (
              <span style={{ display: 'inline-block', fontSize: 11, color: '#7dd3fc', wordBreak: 'break-all' }}>
                ▶ {String(data.videoUrl)}
              </span>
            )}
          </div>
          <div style={{ borderRadius: 8, background: '#fff', border: '1px solid #d7e3f1', padding: 14 }}>
            <p style={{ margin: '0 0 4px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0c52a3' }}>
              {String(data.eyebrow ?? 'CODE OF CONDUCT')}
            </p>
            <b style={{ display: 'block', fontSize: 15, color: 'var(--navy)', marginBottom: 4 }}>
              {String(data.bookletTitle ?? data.title ?? 'Aspirea Code of Conduct Booklet')}
            </b>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: '#414b60' }}>{String(data.bookletBody ?? data.body ?? '')}</p>
            {Boolean(data.pdfUrl) && (
              <span style={{ display: 'inline-block', padding: '5px 10px', borderRadius: 5, background: '#0c52a3', color: '#fff', fontSize: 11, fontWeight: 700 }}>
                {String(data.buttonLabel ?? 'Download Booklet (PDF)')} ↓
              </span>
            )}
          </div>
        </div>
      );
    case 'helpline':
      return (
        <div style={{ padding: 16, background: 'linear-gradient(135deg, #0b3f7a, #1e63b0)', color: '#fff', borderRadius: 8 }}>
          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {String(data.eyebrow ?? 'ETHICS HELPLINE')}
          </p>
          <h3 style={{ margin: '0 0 6px', fontSize: 19 }}>{String(data.title ?? 'Report a Concern')}</h3>
          {Boolean(data.body ?? data.description) && (
            <p style={{ margin: '0 0 10px', fontSize: 12, opacity: 0.92 }}>{String(data.body ?? data.description)}</p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, fontWeight: 700 }}>
            {Boolean(data.phone) && <span>☎ {String(data.phone)}</span>}
            {Boolean(data.email) && <span>✉ {String(data.email)}</span>}
          </div>
        </div>
      );
    case 'callout':
      return (
        <div style={{ padding: 16, background: 'linear-gradient(135deg, #0b3f7a, #1e63b0)', color: '#fff' }}>
          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {String(data.eyebrow ?? '')}
          </p>
          <h3 style={{ margin: '0 0 8px', fontSize: 20 }} dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
          {Boolean(data.body) && <p style={{ margin: '0 0 10px', fontSize: 13 }}>{String(data.body)}</p>}
          {Boolean(data.pdfUrl) && <span style={{ fontWeight: 700, fontSize: 12 }}>{String(data.buttonLabel ?? 'Download')} ↗</span>}
          {!data.pdfUrl && Boolean(data.actionHref) && <span style={{ fontWeight: 700, fontSize: 12 }}>{String(data.actionLabel ?? 'Contact us')} ↗</span>}
        </div>
      );
    case 'brochure':
      return (
        <div style={{ padding: 16, background: '#f2f7fc' }}>
          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, color: 'var(--blue)' }}>Company brochure</p>
          <h3 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--navy)' }}>{String(data.title ?? '')}</h3>
          {data.pdfUrl ? (
            <span style={{ color: 'var(--blue)', fontWeight: 700, fontSize: 12 }}>Download brochure ↗</span>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: '#6a7790' }}>No brochure uploaded yet.</p>
          )}
        </div>
      );
    case 'text':
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          <p style={{ margin: 0, fontSize: 14, color: '#414b60', whiteSpace: 'pre-wrap' }}>{String(data.content ?? '')}</p>
        </div>
      );
    case 'safety-dashboard':
      return (
        <div style={{ padding: 14, background: '#fff' }}>
          <SafetyDashboardView data={normalizeSafetyDashboard(data)} compact />
        </div>
      );
    default:
      return (
        <div style={{ padding: 16, background: '#fff' }}>
          {Object.entries(data).map(([key, val]) => (
            <div key={key} style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 11, color: 'var(--navy)', textTransform: 'uppercase' }}>{key}: </strong>
              <span style={{ fontSize: 12, color: '#414b60', wordBreak: 'break-word' }}>
                {typeof val === 'string' ? val : JSON.stringify(val)}
              </span>
            </div>
          ))}
        </div>
      );
  }
}

export function SectionVisualPreview({
  sectionType,
  proposedContent,
  existingContent,
  allowViewportToggle = true,
  allowBaselineToggle = false,
}: {
  sectionType: string;
  proposedContent: Record<string, unknown>;
  existingContent?: Record<string, unknown> | null;
  allowViewportToggle?: boolean;
  allowBaselineToggle?: boolean;
}) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [which, setWhich] = useState<'proposed' | 'existing'>('proposed');

  const activeData = which === 'existing' && existingContent ? existingContent : proposedContent;

  return (
    <div>
      {(allowViewportToggle || (allowBaselineToggle && existingContent)) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {allowBaselineToggle && existingContent ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={which === 'proposed' ? 'cms-button' : 'cms-button cms-button-outline'}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                onClick={() => setWhich('proposed')}
              >
                Proposed Revision
              </button>
              <button
                type="button"
                className={which === 'existing' ? 'cms-button' : 'cms-button cms-button-outline'}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                onClick={() => setWhich('existing')}
              >
                Current Live Content
              </button>
            </div>
          ) : (
            <span />
          )}

          {allowViewportToggle && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={viewport === 'desktop' ? 'cms-button' : 'cms-button cms-button-outline'}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                onClick={() => setViewport('desktop')}
              >
                Desktop View
              </button>
              <button
                type="button"
                className={viewport === 'mobile' ? 'cms-button' : 'cms-button cms-button-outline'}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                onClick={() => setViewport('mobile')}
              >
                Mobile View (390px)
              </button>
            </div>
          )}
        </div>
      )}

      <div
        style={{
          border: '1px solid #d7e3f1',
          borderRadius: 10,
          overflow: 'hidden',
          background: '#f8fafc',
          display: 'flex',
          justifyContent: 'center',
          padding: viewport === 'mobile' ? 12 : 0,
        }}
      >
        <div
          style={{
            width: viewport === 'mobile' ? 390 : '100%',
            maxWidth: '100%',
            border: viewport === 'mobile' ? '1px solid #cbd5e1' : 'none',
            borderRadius: viewport === 'mobile' ? 12 : 0,
            overflow: 'hidden',
            background: '#fff',
          }}
        >
          {renderSectionVisualMarkup(sectionType, activeData)}
        </div>
      </div>
    </div>
  );
}

export function ChangedFieldsDiff({ changedFields }: { changedFields: ContentDiffField[] }) {
  if (!changedFields || changedFields.length === 0) {
    return <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>No field differences detected compared to current live content.</p>;
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {changedFields.map((cf) => {
        const prevStr = cf.previousValue === null || cf.previousValue === undefined ? '' : typeof cf.previousValue === 'string' ? cf.previousValue : JSON.stringify(cf.previousValue, null, 2);
        const nextStr = cf.newValue === null || cf.newValue === undefined ? '' : typeof cf.newValue === 'string' ? cf.newValue : JSON.stringify(cf.newValue, null, 2);
        const isImg = cf.kind === 'image';
        return (
          <div key={cf.field} style={{ border: '1px solid #dbe4ef', borderRadius: 8, padding: 12, background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 12, color: 'var(--navy)' }}>Field: {cf.field}</strong>
              <span className="cms-tag">{isImg ? 'Image' : cf.kind === 'text' ? 'Text' : 'Field'}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <div style={{ padding: 10, borderRadius: 6, background: '#fef2f2', border: '1px solid #fecaca' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#991b1b', textTransform: 'uppercase', marginBottom: 4 }}>
                  {isImg ? 'Existing Image Preview' : 'Previous Text'}
                </div>
                {isImg && prevStr ? (
                  <div>
                    <Image src={resolveCmsAsset(prevStr)} alt="Previous preview" width={220} height={110} unoptimized style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 4, marginBottom: 4 }} />
                    <div style={{ fontSize: 10, color: '#7f1d1d', wordBreak: 'break-all' }}>{prevStr}</div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#7f1d1d', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{prevStr || '— (Empty)'}</div>
                )}
              </div>

              <div style={{ padding: 10, borderRadius: 6, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#065f46', textTransform: 'uppercase', marginBottom: 4 }}>
                  {isImg ? 'New Image Preview' : 'Updated Text'}
                </div>
                {isImg && nextStr ? (
                  <div>
                    <Image src={resolveCmsAsset(nextStr)} alt="New preview" width={220} height={110} unoptimized style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 4, marginBottom: 4 }} />
                    <div style={{ fontSize: 10, color: '#064e3b', wordBreak: 'break-all' }}>{nextStr}</div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#064e3b', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{nextStr || '— (Removed)'}</div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
