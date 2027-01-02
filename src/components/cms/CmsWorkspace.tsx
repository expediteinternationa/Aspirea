'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, JSX } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { ApprovalRow, CmsUser, MediaRow, VersionRow, Workspace, WorkspaceSection } from '@/lib/cms-client';
import { normalizeSafetyDashboard } from '@/lib/safety-dashboard';
import { resolveCmsAsset } from '@/lib/cms-content';
import { SafetyDashboardEditor } from '@/components/cms/SafetyDashboardEditor';
import { SectionVisualPreview } from '@/components/cms/SectionVisualPreview';

type Props = {
  user: CmsUser;
  onLogout: () => void;
  embedded?: boolean;
  focusSection?: 'ALL' | 'PAGES' | 'MEDIA';
  initialSelection?: { pageId: string; sectionId: string } | null;
  onInitialSelectionConsumed?: () => void;
  onWorkspaceChange?: (ws: Workspace) => void;
  onChanged?: () => Promise<void> | void;
};

type FieldError = { message: string };

function isAdmin(user: CmsUser) {
  return user.role === 'ADMIN';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function copyToClipboard(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    void navigator.clipboard.writeText(text);
  }
}

const SECTION_TYPE_LABELS: Record<string, string> = {
  hero: 'Hero',
  story: 'Story / Feature',
  'md-message': "MD's Message",
  brochure: 'Brochure PDF',
  clients: 'Client Logos',
  awards: 'Awards',
  'leading-lagging': 'Two Dimensions (Prevention & Performance)',
  'safety-dashboard': 'Safety Dashboard',
  'safety-reports': 'Safety Reports (PDF)',
  'core-policies': 'Core Policies / Guidelines',
  'operational-guidelines': 'Operational Guidelines',
  'code-of-conduct': 'Code of Conduct (Video & Booklet)',
  helpline: 'Ethics Helpline',
  callout: 'Callout',
  text: 'Text Block',
  journey: 'Journey Timeline',
  values: 'Values',
  leaders: 'Leadership Team',
  mission: 'Mission',
  vision: 'Vision',
  activities: 'Activities Grid',
  projects: 'Projects List',
};

const KNOWN_SECTION_TYPES = new Set(Object.keys(SECTION_TYPE_LABELS));

function extractCardSummary(section: WorkspaceSection): { heading: string; body: string; image: string } {
  const obj = section.liveContent ?? section.latestContent;
  if (!obj || typeof obj !== 'object') return { heading: '', body: '', image: '' };
  const o = obj as Record<string, unknown>;
  if (Array.isArray(o.leadingMetrics) || Array.isArray(o.laggingMetrics)) {
    const leading = Array.isArray(o.leadingMetrics) ? o.leadingMetrics.length : 0;
    const lagging = Array.isArray(o.laggingMetrics) ? o.laggingMetrics.length : 0;
    return {
      heading: `${leading} leading · ${lagging} lagging indicators`,
      body: String(o.leadingHeading ?? '') + (o.laggingHeading ? ` & ${String(o.laggingHeading)}` : ''),
      image: '',
    };
  }
  const list =
    (Array.isArray(o.items) ? o.items : null) ??
    (Array.isArray(o.clients) ? o.clients : null) ??
    (Array.isArray(o.awards) ? o.awards : null) ??
    (Array.isArray(o.policies) ? o.policies : null);

  if (list) {
    const first = (list[0] as Record<string, unknown> | undefined) ?? {};
    const firstTitle = String(first.title ?? first.name ?? first.label ?? '');
    return {
      heading: firstTitle ? `${list.length} item${list.length === 1 ? '' : 's'} · ${firstTitle}` : `${list.length} item${list.length === 1 ? '' : 's'}`,
      body: String(first.body ?? first.org ?? first.role ?? first.description ?? ''),
      image: String(first.image ?? first.logoUrl ?? ''),
    };
  }

  return {
    heading: String(o.title ?? o.label ?? o.heading ?? o.eyebrow ?? '').replace(/<[^>]+>/g, ''),
    body: String(o.body ?? o.content ?? ''),
    image: String(o.image ?? o.logoUrl ?? ''),
  };
}

export function CmsWorkspace({
  user,
  onLogout,
  embedded = false,
  focusSection = 'ALL',
  initialSelection = null,
  onInitialSelectionConsumed,
  onWorkspaceChange,
  onChanged,
}: Props) {
  const admin = isAdmin(user);
  const openSeqRef = useRef(0);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [media, setMedia] = useState<MediaRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [selectedSection, setSelectedSection] = useState<WorkspaceSection | null>(null);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewContent, setPreviewContent] = useState<Record<string, unknown> | null>(null);
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newSecKey, setNewSecKey] = useState('');
  const [newSecType, setNewSecType] = useState('text');

  const [form, setForm] = useState<Record<string, unknown>>({});
  const [genericJson, setGenericJson] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, FieldError>>({});

  // Media library UX: copied indicator, search/filter, inline modify drawer, and section image picker modal
  const [copiedMediaId, setCopiedMediaId] = useState<string | null>(null);
  const [mediaSearch, setMediaSearch] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'ALL' | 'IMAGE' | 'PDF' | 'VIDEO' | 'MODIFIABLE'>('ALL');
  const [modifyingMediaId, setModifyingMediaId] = useState<string | null>(null);
  const [editMediaUrl, setEditMediaUrl] = useState('');
  const [editMediaAlt, setEditMediaAlt] = useState('');
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);
  const [mediaBusyId, setMediaBusyId] = useState<string | null>(null);
  const [imagePicker, setImagePicker] = useState<{ label: string; onSelect: (url: string) => void } | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');

  async function refresh() {
    setBusy(true);
    try {
      const [ws, m] = await Promise.all([cms.workspace(), cms.media()]);
      setWorkspace(ws);
      onWorkspaceChange?.(ws);
      setMedia(m.medias ?? []);
      if (admin && !embedded) {
        const list = await cms.approvals();
        setApprovals(list.approvals);
      }
      await onChanged?.();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Could not load the workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePage(e: FormEvent) {
    e.preventDefault();
    if (!newPageSlug.trim() || !newPageTitle.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.createPage(newPageSlug.trim().toLowerCase(), newPageTitle.trim());
      setNewPageSlug('');
      setNewPageTitle('');
      setNotice('Page created.');
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSection(e: FormEvent) {
    e.preventDefault();
    if (!activePageId || !newSecKey.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.createSection(activePageId, newSecKey.trim().toLowerCase(), newSecType);
      setNewSecKey('');
      setNotice('Section added.');
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const ws = await cms.workspace();
        if (!active) return;
        setWorkspace(ws);
        onWorkspaceChange?.(ws);
        const m = await cms.media();
        if (!active) return;
        setMedia(m.medias ?? []);
        if (admin && !embedded) {
          const list = await cms.approvals();
          if (active) setApprovals(list.approvals);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not load the workspace.');
      }
    })();
    return () => {
      active = false;
    };
  }, [admin, embedded, onWorkspaceChange]);

  useEffect(() => {
    if (!workspace || !initialSelection) return;
    const targetSec = (workspace.sections ?? []).find(
      (s) => s.id === initialSelection.sectionId && s.pageId === initialSelection.pageId,
    );
    if (!targetSec) return;
    let active = true;
    const seq = ++openSeqRef.current;
    (async () => {
      try {
        const res = await cms.versions(targetSec.id);
        if (!active || seq !== openSeqRef.current) return;
        setActivePageId(initialSelection.pageId);
        setSelectedSection(targetSec);
        setPreviewing(false);
        setPreviewContent(null);
        setNotice('');
        setError('');
        setFormErrors({});
        setVersions(res.versions);
        const latest = res.versions[0] ?? res.versions.find((v) => v.id === targetSec.liveVersionId);
        const rawContent = latest ? latest.content : {};
        const parsed = typeof rawContent === 'string' ? (JSON.parse(rawContent) as Record<string, unknown>) : (rawContent ?? {});
        setForm(parsed);
        setGenericJson(JSON.stringify(parsed, null, 2));
        onInitialSelectionConsumed?.();
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not open selected draft.');
      }
    })();
    return () => {
      active = false;
    };
  }, [workspace, initialSelection, onInitialSelectionConsumed]);

  const page = useMemo(() => {
    if (!workspace || !activePageId) return null;
    return workspace.pages.find((p) => p.id === activePageId) ?? null;
  }, [workspace, activePageId]);

  const sections = useMemo(() => {
    if (!workspace || !activePageId) return [];
    return (workspace.sections ?? [])
      .filter((s) => s.pageId === activePageId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [workspace, activePageId]);

  async function loadSectionVersions(section: WorkspaceSection, seq = openSeqRef.current) {
    try {
      const res = await cms.versions(section.id);
      if (seq !== openSeqRef.current) return;
      setVersions(res.versions);
      const latest = res.versions[0] ?? res.versions.find((v) => v.id === section.liveVersionId);
      const rawContent = latest ? latest.content : {};
      const parsed = typeof rawContent === 'string' ? (JSON.parse(rawContent) as Record<string, unknown>) : (rawContent ?? {});
      setForm(parsed);
      setGenericJson(JSON.stringify(parsed, null, 2));
    } catch (err) {
      if (seq === openSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Could not open the section.');
      }
    }
  }

  async function selectPage(pageId: string) {
    openSeqRef.current += 1;
    setActivePageId(pageId);
    setSelectedSection(null);
    setError('');
  }

  async function openSection(section: WorkspaceSection) {
    const seq = ++openSeqRef.current;
    const rawInitial = section.latestContent ?? section.liveContent ?? {};
    const initialContent = typeof rawInitial === 'string' ? (JSON.parse(rawInitial) as Record<string, unknown>) : (rawInitial ?? {});
    setSelectedSection(section);
    setVersions([]);
    setForm(initialContent);
    setGenericJson(JSON.stringify(initialContent, null, 2));
    setPreviewing(false);
    setPreviewContent(null);
    setNotice('');
    setError('');
    setFormErrors({});
    await loadSectionVersions(section, seq);
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSection || busy) return;
    setFormErrors({});
    setError('');
    setBusy(true);
    try {
      const payload = buildPayload(selectedSection.sectionType);
      const created = await cms.createVersion(selectedSection.id, payload);
      setPreviewing(false);
      setPreviewContent(null);
      setNotice(`Draft v${created.number} saved. Submit it for approval or publish when ready.`);
      await loadSectionVersions(selectedSection);
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function buildPayload(sectionType: string): Record<string, unknown> {
    const next: Record<string, unknown> = {};
    const errs: Record<string, FieldError> = {};

    const required = (key: string, val: unknown, msg?: string) => {
      if (val === undefined || val === null || val === '') {
        errs[key] = { message: msg ?? `${key} is required.` };
      } else {
        next[key] = val;
      }
    };

    const optional = (key: string, val: unknown) => {
      if (val !== undefined && val !== null && val !== '') next[key] = val;
    };

    switch (sectionType) {
      case 'hero': {
        const e = String(form.eyebrow ?? '').trim();
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const i = String(form.image ?? '').trim();
        required('eyebrow', e || undefined, 'Eyebrow is required.');
        required('title', t || undefined, 'Title is required.');
        optional('body', b || undefined);
        optional('image', i || undefined);
        break;
      }
      case 'story': {
        const e = String(form.eyebrow ?? '').trim();
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const i = String(form.image ?? '').trim();
        required('title', t || undefined, 'Title is required.');
        optional('eyebrow', e || undefined);
        optional('body', b || undefined);
        optional('image', i || undefined);
        break;
      }
      case 'md-message': {
        const e = String(form.eyebrow ?? '').trim();
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const q = String(form.quoteText ?? '').trim();
        const s = String(form.signature ?? '').trim();
        const r = String(form.role ?? '').trim();
        const i = String(form.image ?? '').trim();
        const v = String(form.video ?? '').trim();
        required('eyebrow', e || undefined, 'Eyebrow is required.');
        required('title', t || undefined, 'Title is required.');
        optional('body', b || undefined);
        optional('quoteText', q || undefined);
        optional('signature', s || undefined);
        optional('role', r || undefined);
        optional('image', i || undefined);
        optional('video', v || undefined);
        break;
      }
      case 'brochure': {
        const t = String(form.title ?? '').trim();
        const u = String(form.pdfUrl ?? '').trim();
        const f = String(form.filename ?? '').trim();
        required('title', t || undefined, 'Title is required.');
        required('pdfUrl', u || undefined, 'PDF URL is required.');
        optional('filename', f || undefined);
        break;
      }
      case 'clients': {
        next.clients = buildList((form.clients as Record<string, unknown>[]) ?? [], (item) => {
          const n = String(item.name ?? '').trim();
          const l = String(item.logoUrl ?? '').trim();
          const w = String(item.websiteUrl ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!n) itemErrs.name = { message: 'Name is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { name: n };
          if (l) out.logoUrl = l;
          if (w) out.websiteUrl = w;
          return out;
        });
        break;
      }
      case 'awards': {
        next.awards = buildList((form.awards as Record<string, unknown>[]) ?? [], (item) => {
          const t = String(item.title ?? '').trim();
          const i = String(item.image ?? '').trim();
          const o = String(item.org ?? '').trim();
          const y = String(item.year ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Title is required.' };
          if (!i) itemErrs.image = { message: 'Image URL is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t, image: i };
          if (o) out.org = o;
          if (y) out.year = y;
          return out;
        });
        break;
      }
      case 'leading-lagging': {
        optional('heading', String(form.heading ?? '').trim() || undefined);
        optional('subheading', String(form.subheading ?? '').trim() || undefined);
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const ic = String(item.icon ?? '').trim();
          const t = String(item.title ?? '').trim();
          const b = String(item.body ?? '').trim();
          const im = String(item.image ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Title is required.' };
          if (!b) itemErrs.body = { message: 'Body is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t, body: b };
          if (ic) out.icon = ic;
          if (im) out.image = im;
          return out;
        });
        break;
      }
      case 'safety-reports': {
        optional('heading', String(form.heading ?? '').trim() || undefined);
        optional('subheading', String(form.subheading ?? '').trim() || undefined);
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const t = String(item.title ?? '').trim();
          const b = String(item.body ?? '').trim();
          const im = String(item.image ?? '').trim();
          const p = String(item.pdfUrl ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Report title is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t };
          if (b) out.body = b;
          if (im) out.image = im;
          if (p) out.pdfUrl = p;
          return out;
        });
        break;
      }
      case 'values': {
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const ic = String(item.icon ?? '').trim();
          const t = String(item.title ?? '').trim();
          const b = String(item.body ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Title is required.' };
          if (!b) itemErrs.body = { message: 'Body is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t, body: b };
          if (ic) out.icon = ic;
          return out;
        });
        break;
      }
      case 'activities': {
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const ic = String(item.icon ?? '').trim();
          const t = String(item.title ?? '').trim();
          const i = String(item.image ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Title is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t };
          if (ic) out.icon = ic;
          if (i) out.image = i;
          return out;
        });
        break;
      }
      case 'projects': {
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const slug = String(item.slug ?? '').trim();
          const name = String(item.name ?? '').trim();
          const location = String(item.location ?? '').trim();
          const scope = String(item.scope ?? '').trim();
          const category = String(item.category ?? 'Residential').trim();
          const image = String(item.image ?? '').trim();
          const description = String(item.description ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!slug) itemErrs.slug = { message: 'Slug is required.' };
          if (!name) itemErrs.name = { message: 'Name is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          return { slug, name, location, scope, category, image, description };
        });
        break;
      }
      case 'operational-guidelines':
      case 'core-policies': {
        optional('eyebrow', String(form.eyebrow ?? '').trim() || undefined);
        optional('heading', String(form.heading ?? '').trim() || undefined);
        optional('subheading', String(form.subheading ?? '').trim() || undefined);
        next.policies = buildList((form.policies as Record<string, unknown>[]) ?? [], (item) => {
          const t = String(item.title ?? '').trim();
          const b = String(item.body ?? '').trim();
          const ic = String(item.icon ?? '').trim();
          const p = String(item.pdfUrl ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!t) itemErrs.title = { message: 'Title is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { title: t };
          if (b) out.body = b;
          if (ic) out.icon = ic;
          if (p) out.pdfUrl = p;
          return out;
        });
        break;
      }
      case 'journey': {
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const y = String(item.year ?? '').trim();
          const l = String(item.label ?? '').trim();
          const b = String(item.body ?? '').trim();
          const i = String(item.image ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!y) itemErrs.year = { message: 'Year is required.' };
          if (!l) itemErrs.label = { message: 'Label is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { year: y, label: l };
          if (b) out.body = b;
          if (i) out.image = i;
          return out;
        });
        break;
      }
      case 'leaders': {
        next.items = buildList((form.items as Record<string, unknown>[]) ?? [], (item) => {
          const n = String(item.name ?? '').trim();
          const r = String(item.role ?? '').trim();
          const b = String(item.bio ?? '').trim();
          const i = String(item.image ?? '').trim();
          const itemErrs: Record<string, FieldError> = {};
          if (!n) itemErrs.name = { message: 'Name is required.' };
          if (!r) itemErrs.role = { message: 'Role is required.' };
          if (Object.keys(itemErrs).length) throw new ValidationError(itemErrs);
          const out: Record<string, unknown> = { name: n, role: r };
          if (b) out.bio = b;
          if (i) out.image = i;
          if (item.linkedin) out.linkedin = true;
          return out;
        });
        break;
      }
      case 'mission':
      case 'vision': {
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const i = String(form.image ?? '').trim();
        required('title', t || undefined, 'Title is required.');
        optional('body', b || undefined);
        optional('image', i || undefined);
        break;
      }
      case 'callout': {
        const e = String(form.eyebrow ?? '').trim();
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const al = String(form.actionLabel ?? '').trim();
        const ah = String(form.actionHref ?? '').trim();
        const im = String(form.image ?? '').trim();
        required('eyebrow', e || undefined, 'Eyebrow is required.');
        required('title', t || undefined, 'Title is required.');
        optional('body', b || undefined);
        optional('actionLabel', al || undefined);
        optional('actionHref', ah || undefined);
        optional('image', im || undefined);
        break;
      }
      case 'helpline': {
        required('eyebrow', String(form.eyebrow ?? '').trim() || undefined, 'Eyebrow is required.');
        required('title', String(form.title ?? '').trim() || undefined, 'Title is required.');
        optional('body', String(form.body ?? '').trim() || undefined);
        optional('phoneLabel', String(form.phoneLabel ?? '').trim() || undefined);
        required('phone', String(form.phone ?? '').trim() || undefined, 'Helpline phone is required.');
        required('email', String(form.email ?? '').trim() || undefined, 'Helpline email is required.');
        optional('image', String(form.image ?? '').trim() || undefined);
        break;
      }
      case 'code-of-conduct': {
        const e = String(form.eyebrow ?? '').trim();
        const t = String(form.title ?? '').trim();
        const b = String(form.body ?? '').trim();
        const vt = String(form.videoTitle ?? '').trim();
        const vs = String(form.videoSubtitle ?? '').trim();
        const vp = String(form.videoPoster ?? '').trim();
        const vu = String(form.videoUrl ?? '').trim();
        const bt = String(form.bookletTitle ?? '').trim();
        const bb = String(form.bookletBody ?? '').trim();
        const p = String(form.pdfUrl ?? '').trim();
        const bl = String(form.buttonLabel ?? '').trim();
        required('eyebrow', e || undefined, 'Eyebrow is required.');
        required('title', t || undefined, 'Title is required.');
        optional('body', b || undefined);
        optional('videoTitle', vt || undefined);
        optional('videoSubtitle', vs || undefined);
        optional('videoPoster', vp || undefined);
        optional('videoUrl', vu || undefined);
        optional('bookletTitle', bt || undefined);
        optional('bookletBody', bb || undefined);
        optional('pdfUrl', p || undefined);
        optional('buttonLabel', bl || undefined);
        break;
      }
      case 'text': {
        Object.assign(next, form);
        break;
      }
      case 'safety-dashboard': {
        const normalized = normalizeSafetyDashboard(form);
        if (normalized.periods.length === 0) errs.periods = { message: 'At least one reporting period is required.' };
        normalized.leadingMetrics.forEach((m, idx) => {
          if (!m.title.trim()) errs[`leading.${idx}`] = { message: 'Title is required.' };
        });
        normalized.laggingMetrics.forEach((m, idx) => {
          if (!m.title.trim()) errs[`lagging.${idx}`] = { message: 'Title is required.' };
        });
        Object.assign(next, normalized);
        break;
      }
      default: {
        try {
          const parsed = JSON.parse(genericJson || '{}') as unknown;
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            errs.content = { message: 'Section content must be a JSON object.' };
          } else {
            Object.assign(next, parsed);
          }
        } catch {
          errs.content = { message: 'Section content must be valid JSON.' };
        }
      }
    }

    if (Object.keys(errs).length) {
      setFormErrors(errs);
      throw new Error('Please fix the form errors above.');
    }
    return next;
  }

  function buildList(items: Record<string, unknown>[], mapper: (item: Record<string, unknown>) => Record<string, unknown>) {
    const out: Record<string, unknown>[] = [];
    const errs: Record<string, FieldError> = {};
    items.forEach((item, idx) => {
      try {
        out.push(mapper(item));
      } catch (err) {
        if (err instanceof ValidationError) {
          Object.entries(err.errors).forEach(([k, v]) => {
            errs[`${idx}.${k}`] = v;
          });
        }
      }
    });
    if (Object.keys(errs).length) {
      setFormErrors(errs);
      throw new Error('Please fix the list item errors.');
    }
    return out;
  }

  async function submitLatest() {
    const latest = versions[0];
    if (!latest || busy) return;
    setError('');
    setBusy(true);
    try {
      await cms.submit(latest.id);
      setPreviewing(false);
      setPreviewContent(null);
      setNotice(`Version ${latest.number} submitted for admin approval.`);
      if (selectedSection) await loadSectionVersions(selectedSection);
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function publishLatest() {
    const latest = versions[0];
    if (!latest || busy) return;
    setError('');
    setBusy(true);
    try {
      await cms.publish(latest.id, 'Published from workspace');
      setPreviewing(false);
      setPreviewContent(null);
      setNotice(`Version ${latest.number} is now live on the website.`);
      if (selectedSection) await loadSectionVersions(selectedSection);
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function review(requestId: string, decision: 'approve' | 'reject') {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (decision === 'approve') await cms.approve(requestId);
      else await cms.reject(requestId);
      setNotice(decision === 'approve' ? 'Approved and published to the live website.' : 'Submission rejected.');
      await refresh();
      if (selectedSection) await loadSectionVersions(selectedSection);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleMediaUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const formEl = event.currentTarget;
    const formData = new FormData(formEl);
    const file = formData.get('file') as File | null;
    if (!file || file.size === 0) {
      setError('Choose a file first.');
      return;
    }
    setUploadBusy(true);
    try {
      const uploaded = await cms.uploadMedia(file, String(formData.get('altText') ?? file.name));
      formEl.reset();
      await refresh();
      if (uploaded.publicUrl) {
        if (selectedSection) {
          setSelectedMediaUrl(uploaded.publicUrl);
          setNotice(`Uploaded ${file.name} and applied its URL to the selected section.`);
        } else {
          setNotice(`Uploaded ${file.name}. Copy or click "Use" after opening a section.`);
        }
      } else {
        setNotice(`Uploaded ${file.name}.`);
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setUploadBusy(false);
    }
  }

  const setSelectedMediaUrl = (url: string) => {
    setForm((prev) => {
      const next = { ...prev };
      if (!selectedSection) return next;
      switch (selectedSection.sectionType) {
        case 'brochure':
        case 'code-of-conduct':
          next.pdfUrl = url;
          break;
        default:
          next.image = url;
          break;
      }
      return next;
    });
  };

  const sectionTypeLabel = (type: string) => SECTION_TYPE_LABELS[type] ?? type;

  const sectionPreview = useMemo(() => {
    const map = new Map<string, { heading: string; body: string; image: string }>();
    if (!workspace) return map;
    for (const s of workspace.sections) {
      map.set(s.id, extractCardSummary(s));
    }
    return map;
  }, [workspace]);

  const canEdit = selectedSection ? (selectedSection.canEdit || selectedSection.canCreate) : false;
  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'PENDING').length, [approvals]);

  const buildPreviewPayload = (): Record<string, unknown> => {
    if (selectedSection && !KNOWN_SECTION_TYPES.has(selectedSection.sectionType)) {
      try {
        const parsed = JSON.parse(genericJson || '{}') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return { ...form };
      }
    }
    return { ...form };
  };

  const togglePreview = () => {
    if (previewing) {
      setPreviewing(false);
      return;
    }
    setPreviewContent(buildPreviewPayload());
    setPreviewing(true);
  };

  const renderTextField = (label: string, getValue: () => string, setValue: (v: string) => void, rows = 3, placeholder?: string) => (
    <label className="cms-field" style={{ marginBottom: 8 }}>
      {label}
      {rows > 1 ? (
        <textarea rows={rows} value={getValue()} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      ) : (
        <input type="text" value={getValue()} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      )}
    </label>
  );

  const renderUrlField = (label: string, getValue: () => string, setValue: (v: string) => void, placeholder?: string) => (
    <label className="cms-field" style={{ marginBottom: 8 }}>
      {label}
      <input type="text" value={getValue()} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
    </label>
  );

  const renderImageField = (label: string, getValue: () => string, setValue: (v: string) => void) => {
    const value = getValue();
    const resolved = resolveCmsAsset(value);
    return (
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy)' }}>{label}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste URL (/images/..., https://...) or upload ->"
            className="cms-field-input"
            style={{ flex: 1, minWidth: 170, minHeight: 40, padding: '8px 10px', border: '1px solid #b9c7da', borderRadius: 6 }}
          />
          <label className="cms-button cms-button-outline" style={{ display: 'inline-flex', alignItems: 'center', marginBottom: 0 }}>
            {uploadBusy ? 'Uploading…' : 'Upload Image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml"
              disabled={uploadBusy}
              style={{ display: 'none' }}
              onChange={(e) => void uploadInlineFile(e.target.files?.[0], label, 'Image', setValue)}
            />
          </label>
          <button
            type="button"
            className="cms-button cms-button-outline"
            style={{ minHeight: 40, padding: '0 12px' }}
            onClick={() => {
              setPickerSearch('');
              setImagePicker({ label, onSelect: setValue });
            }}
          >
            Choose from Library
          </button>
        </div>
        {resolved && (
          <div style={{ marginTop: 8, border: '1px solid #dfe8f1', borderRadius: 6, overflow: 'hidden', maxWidth: 300, background: '#fff' }}>
            <Image src={resolved} alt={label} width={300} height={150} unoptimized style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }} />
          </div>
        )}
      </div>
    );
  };

  async function uploadInlineFile(file: File | undefined, label: string, kind: string, setValue: (v: string) => void) {
    if (!file) return;
    setUploadBusy(true);
    setError('');
    setNotice('');
    try {
      const up = await cms.uploadMedia(file, label || file.name);
      if (up.publicUrl) setValue(up.publicUrl);
      const m = await cms.media();
      setMedia(m.medias ?? []);
      setNotice(`${kind} uploaded to Cloudflare R2. Save draft and approve/publish to apply to live site.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setUploadBusy(false);
    }
  }

  const renderMediaUploadField = (
    label: string,
    accept: string,
    kindLabel: string,
    placeholder: string,
    getValue: () => string,
    setValue: (v: string) => void,
  ) => {
    const value = getValue();
    const resolved = resolveCmsAsset(value);
    return (
      <div style={{ marginBottom: 14 }}>
        <span style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--navy)', marginBottom: 6 }}>{label}</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="cms-field-input"
            style={{ flex: 1, minWidth: 180, minHeight: 40, padding: '8px 10px', border: '1px solid #b9c7da', borderRadius: 6 }}
          />
          <label className="cms-button cms-button-outline" style={{ display: 'inline-flex', alignItems: 'center', marginBottom: 0 }}>
            {uploadBusy ? 'Uploading…' : `Upload ${kindLabel}`}
            <input
              type="file"
              accept={accept}
              disabled={uploadBusy}
              style={{ display: 'none' }}
              onChange={(e) => void uploadInlineFile(e.target.files?.[0], label, kindLabel, setValue)}
            />
          </label>
        </div>
        {resolved && (
          <div style={{ marginTop: 6 }}>
            <a href={resolved} target="_blank" rel="noreferrer" style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue)' }}>
              Open current {kindLabel} ↗
            </a>
          </div>
        )}
      </div>
    );
  };

  const renderPdfUploadField = (label: string, getValue: () => string, setValue: (v: string) => void) =>
    renderMediaUploadField(label, 'application/pdf,.pdf', 'PDF', '/reports/...pdf or upload PDF ->', getValue, setValue);

  const renderListField = (
    label: string,
    name: string,
    itemFields: (item: Record<string, unknown>, index: number) => JSX.Element,
    addItem: () => void,
    removeItem: (index: number) => void,
  ) => {
    const items = (form[name] as Record<string, unknown>[]) ?? [];
    return (
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy)' }}>{label}</span>
          <button type="button" onClick={addItem} className="cms-button" style={{ fontSize: '10px', padding: '0 10px', minHeight: 28 }}>
            + Add item
          </button>
        </div>
        <div style={{ border: '1px solid #dfe8f1', borderRadius: 7, padding: 10, background: '#f7fafd' }}>
          {items.map((item, i) => (
            <div key={i} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '1px solid #e6edf4' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '10px', color: '#6a7790' }}>Item {i + 1}</span>
                <button type="button" onClick={() => removeItem(i)} className="cms-button cms-button-outline" style={{ fontSize: '10px', padding: '0 8px', minHeight: 26, color: '#8a1c1c' }}>
                  Remove
                </button>
              </div>
              {itemFields(item, i)}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const addListItem = (name: string, initial: Record<string, unknown>) => {
    setForm((prev) => {
      const items = [...((prev[name] as Record<string, unknown>[]) ?? [])];
      items.push(initial);
      return { ...prev, [name]: items };
    });
  };

  const removeListItem = (name: string, index: number) => {
    setForm((prev) => {
      const items = [...((prev[name] as Record<string, unknown>[]) ?? [])];
      items.splice(index, 1);
      return { ...prev, [name]: items };
    });
  };

  const updateListItem = (name: string, index: number, key: string, value: string) => {
    setForm((prev) => {
      const items = [...((prev[name] as Record<string, unknown>[]) ?? [])];
      items[index] = { ...items[index], [key]: value };
      return { ...prev, [name]: items };
    });
  };

  if (busy && !workspace) {
    return <section className={embedded ? '' : 'cms-shell'}><p className="cms-empty">Loading workspace…</p></section>;
  }

  const showMediaBlock = focusSection === 'ALL' || focusSection === 'MEDIA';
  const showPagesBlock = focusSection === 'ALL' || focusSection === 'PAGES';

  return (
    <section className={embedded ? '' : 'cms-shell'}>
      {!embedded && (
        <div className="cms-hero">
          <div>
            <p className="eyebrow">{admin ? 'Administrator' : 'Employee'} workspace</p>
            <h1>Website Content Management</h1>
            <p>Select a page, then edit its existing sections. Changes require admin approval or publish to go live.</p>
          </div>
          <button className="cms-button cms-button-outline" type="button" onClick={onLogout}>Sign out</button>
        </div>
      )}

      {notice && <div className="cms-notice" role="status">{notice}</div>}
      {error && <div className="cms-error" role="alert">{error}</div>}

      {/* ============ MEDIA LIBRARY ============ */}
      {showMediaBlock && (
      <div className="cms-card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: '16px', color: 'var(--navy)' }}>Media Library</h2>
            <p style={{ margin: 0, fontSize: '11px', color: '#414b60' }}>
              Upload brochures, policy PDFs, logos, trophy images, or videos to Cloudflare R2. Pre-publish uploads can be modified or replaced directly below.
            </p>
          </div>
          <span className="cms-tag">{media.length} file{media.length === 1 ? '' : 's'}</span>
        </div>
        <form onSubmit={handleMediaUpload} className="cms-grid" style={{ gap: 10 }}>
          <label className="cms-field">File
            <input name="file" type="file" required />
          </label>
          <label className="cms-field">Alt text
            <input name="altText" placeholder="Optional description" />
          </label>
          <button className="cms-button" type="submit" disabled={uploadBusy}>
            {uploadBusy ? 'Uploading…' : 'Upload'}
          </button>
        </form>

        {media.length > 0 && (() => {
          const q = mediaSearch.trim().toLowerCase();
          const filteredMedia = media.filter((m) => {
            if (mediaFilter === 'IMAGE' && !m.mimeType.startsWith('image/')) return false;
            if (mediaFilter === 'PDF' && m.mimeType !== 'application/pdf') return false;
            if (mediaFilter === 'VIDEO' && !m.mimeType.startsWith('video/')) return false;
            if (mediaFilter === 'MODIFIABLE' && m.isPublished) return false;
            if (!q) return true;
            return (
              m.storageKey.toLowerCase().includes(q) ||
              (m.altText ?? '').toLowerCase().includes(q) ||
              (m.publicUrl ?? '').toLowerCase().includes(q) ||
              m.mimeType.toLowerCase().includes(q)
            );
          });

          const handleCopyUrl = (row: MediaRow) => {
            if (!row.publicUrl) return;
            copyToClipboard(row.publicUrl);
            setCopiedMediaId(row.id);
            window.setTimeout(() => {
              setCopiedMediaId((prev) => (prev === row.id ? null : prev));
            }, 2200);
          };

          const openModify = (row: MediaRow) => {
            if (modifyingMediaId === row.id) {
              setModifyingMediaId(null);
              setConfirmDeleteMediaId(null);
              return;
            }
            setModifyingMediaId(row.id);
            setEditMediaAlt(row.altText ?? '');
            setEditMediaUrl(row.publicUrl ?? '');
            setConfirmDeleteMediaId(null);
          };

          const saveMediaModify = async (row: MediaRow, regenerateUrl = false) => {
            setMediaBusyId(row.id);
            setError('');
            setNotice('');
            try {
              const res = await cms.updateMedia(row.id, {
                altText: editMediaAlt,
                ...(row.isPublished
                  ? {}
                  : regenerateUrl
                    ? { regenerateUrl: true }
                    : { publicUrl: editMediaUrl }),
              });
              setEditMediaUrl(res.media.publicUrl ?? '');
              setNotice(regenerateUrl ? 'Generated canonical link updated.' : 'Media details updated.');
              await refresh();
            } catch (err) {
              setError(messageOf(err));
            } finally {
              setMediaBusyId(null);
            }
          };

          const replaceMediaFile = async (row: MediaRow, file?: File) => {
            if (!file) return;
            setMediaBusyId(row.id);
            setError('');
            setNotice('');
            try {
              const res = await cms.replaceMedia(row.id, file, editMediaAlt);
              setEditMediaUrl(res.publicUrl);
              setModifyingMediaId(null);
              setNotice(`Replaced ${row.storageKey} with ${file.name} and updated unpublished drafts.`);
              await refresh();
            } catch (err) {
              setError(messageOf(err));
            } finally {
              setMediaBusyId(null);
            }
          };

          const removeMediaFile = async (row: MediaRow) => {
            setMediaBusyId(row.id);
            setError('');
            setNotice('');
            try {
              await cms.deleteMedia(row.id);
              setModifyingMediaId(null);
              setConfirmDeleteMediaId(null);
              setNotice(`Deleted ${row.storageKey} from R2 storage.`);
              await refresh();
            } catch (err) {
              setError(messageOf(err));
            } finally {
              setMediaBusyId(null);
            }
          };

          return (
            <div style={{ marginTop: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <h4 style={{ margin: 0, color: 'var(--navy)', fontSize: '12px', fontWeight: 700 }}>
                  Uploaded files ({filteredMedia.length})
                </h4>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="search"
                    value={mediaSearch}
                    onChange={(e) => setMediaSearch(e.target.value)}
                    placeholder="Search files, alt text, or URL..."
                    style={{ minHeight: 32, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 11, minWidth: 190 }}
                  />
                  {(['ALL', 'IMAGE', 'PDF', 'VIDEO', 'MODIFIABLE'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setMediaFilter(f)}
                      className={mediaFilter === f ? 'cms-button' : 'cms-button cms-button-outline'}
                      style={{ minHeight: 30, padding: '0 10px', fontSize: '10px' }}
                    >
                      {f === 'ALL' ? 'All' : f === 'MODIFIABLE' ? 'Pre-Publish' : f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cms-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(265px, 1fr))', gap: 12 }}>
                {filteredMedia.map((m) => {
                  const isImage = m.mimeType.startsWith('image/');
                  const isVideo = m.mimeType.startsWith('video/');
                  const isPdf = m.mimeType === 'application/pdf';
                  const resolved = resolveCmsAsset(m.publicUrl);
                  const canModify = admin || currentUserCanModify(user, m);
                  const isModifying = modifyingMediaId === m.id;
                  const isCopied = copiedMediaId === m.id;
                  const isLive = Boolean(m.isPublished);

                  return (
                    <div
                      key={m.id}
                      style={{
                        border: isModifying ? '1.5px solid var(--blue)' : '1px solid #dbe5f0',
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: '#f7fafd',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      {/* Visual preview header */}
                      <div
                        style={{
                          position: 'relative',
                          height: 118,
                          background: m.mimeType === 'image/svg+xml' ? '#ffffff' : isVideo ? '#0b162d' : '#eaf1f9',
                          borderBottom: '1px solid #dfe8f1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {isImage && resolved ? (
                          <Image
                            src={resolved}
                            alt={m.altText || m.storageKey}
                            fill
                            unoptimized
                            style={{ objectFit: m.mimeType === 'image/svg+xml' ? 'contain' : 'cover', padding: m.mimeType === 'image/svg+xml' ? 12 : 0 }}
                          />
                        ) : isVideo && resolved ? (
                          <video src={resolved} preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ textAlign: 'center', padding: 12 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '4px 10px',
                                borderRadius: 6,
                                background: isPdf ? '#dc2626' : 'var(--navy)',
                                color: '#fff',
                                fontSize: '10px',
                                fontWeight: 800,
                                letterSpacing: '0.06em',
                              }}
                            >
                              {isPdf ? 'PDF DOCUMENT' : m.mimeType.toUpperCase()}
                            </span>
                            <p style={{ margin: '6px 0 0', fontSize: '10px', color: '#475569' }}>{formatBytes(m.sizeBytes)}</p>
                          </div>
                        )}
                        <span
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            padding: '2px 8px',
                            borderRadius: 99,
                            fontSize: '9px',
                            fontWeight: 800,
                            background: isLive ? '#dcfce7' : '#fef3c7',
                            color: isLive ? '#166534' : '#92400e',
                            border: isLive ? '1px solid #86efac' : '1px solid #fde68a',
                          }}
                        >
                          {isLive ? 'Published Live' : (m.draftCount ?? 0) > 0 ? 'In Draft · Modifiable' : 'Before Publish'}
                        </span>
                      </div>

                      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: '10px', color: '#64748b' }}>
                          <span>{m.mimeType} · {formatBytes(m.sizeBytes)}</span>
                          {m.uploaderName && <span>by {m.uploaderName}</span>}
                        </div>
                        <p style={{ margin: 0, fontSize: '10.5px', fontWeight: 700, wordBreak: 'break-all', color: 'var(--navy)' }}>
                          {m.storageKey}
                        </p>
                        {m.altText && (
                          <p style={{ margin: 0, fontSize: '10px', color: '#475569' }}>Alt: {m.altText}</p>
                        )}

                        {m.publicUrl && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              readOnly
                              value={m.publicUrl}
                              aria-label="Generated media URL"
                              style={{ flex: 1, minWidth: 90, fontSize: '10px', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', color: '#334155' }}
                            />
                            <button
                              type="button"
                              onClick={() => handleCopyUrl(m)}
                              className="cms-button"
                              style={{
                                padding: '0 10px',
                                fontSize: '10px',
                                minHeight: 30,
                                background: isCopied ? '#15803d' : undefined,
                                borderColor: isCopied ? '#15803d' : undefined,
                              }}
                              title="Copy URL"
                            >
                              {isCopied ? 'Copied ✓' : 'Copy'}
                            </button>
                            {resolved && (
                              <a
                                href={resolved}
                                target="_blank"
                                rel="noreferrer"
                                className="cms-button cms-button-outline"
                                style={{ padding: '0 8px', fontSize: '10px', minHeight: 30, display: 'inline-flex', alignItems: 'center' }}
                                title="Open file in new tab"
                              >
                                ↗
                              </a>
                            )}
                          </div>
                        )}

                        {/* Action bar */}
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 4 }}>
                          {!isLive && canModify && (
                            <button
                              type="button"
                              onClick={() => openModify(m)}
                              className={isModifying ? 'cms-button' : 'cms-button cms-button-outline'}
                              style={{ padding: '0 10px', fontSize: '10px', minHeight: 28 }}
                            >
                              {isModifying ? 'Close Modify' : 'Modify'}
                            </button>
                          )}
                          {isLive && (
                            <span style={{ fontSize: '10px', color: '#475569', alignSelf: 'center' }}>
                              Live on site (locked)
                            </span>
                          )}
                          {selectedSection && m.publicUrl && (
                            <button
                              type="button"
                              onClick={() => setSelectedMediaUrl(m.publicUrl ?? '')}
                              className="cms-button cms-button-outline"
                              style={{ padding: '0 10px', fontSize: '10px', minHeight: 28 }}
                              title="Apply URL to selected section"
                            >
                              Use in section
                            </button>
                          )}
                        </div>

                        {/* Inline Pre-Publish Modification Drawer */}
                        {isModifying && !isLive && (
                          <div style={{ marginTop: 6, padding: 10, borderRadius: 8, background: '#fff', border: '1px solid #cbd5e1', display: 'grid', gap: 8 }}>
                            <p style={{ margin: 0, fontSize: '10.5px', fontWeight: 800, color: 'var(--navy)' }}>
                              Modify Before Publishing
                            </p>

                            <div>
                              <span style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                                Replace mistaken file (swaps drafts automatically)
                              </span>
                              <label
                                className="cms-button cms-button-outline"
                                style={{ display: 'inline-flex', alignItems: 'center', fontSize: '10px', minHeight: 28, padding: '0 10px', marginBottom: 0 }}
                              >
                                {mediaBusyId === m.id ? 'Replacing…' : 'Choose Replacement File'}
                                <input
                                  type="file"
                                  disabled={mediaBusyId === m.id}
                                  style={{ display: 'none' }}
                                  onChange={(e) => void replaceMediaFile(m, e.target.files?.[0])}
                                />
                              </label>
                            </div>

                            <label style={{ display: 'grid', gap: 3, fontSize: '10px', fontWeight: 700, color: '#475569' }}>
                              Fix / Edit Generated URL
                              <input
                                type="text"
                                value={editMediaUrl}
                                onChange={(e) => setEditMediaUrl(e.target.value)}
                                style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 5, fontSize: '10.5px', fontWeight: 400 }}
                              />
                            </label>

                            <label style={{ display: 'grid', gap: 3, fontSize: '10px', fontWeight: 700, color: '#475569' }}>
                              Alt Text / Description
                              <input
                                type="text"
                                value={editMediaAlt}
                                onChange={(e) => setEditMediaAlt(e.target.value)}
                                style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 5, fontSize: '10.5px', fontWeight: 400 }}
                              />
                            </label>

                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                disabled={mediaBusyId === m.id}
                                onClick={() => void saveMediaModify(m, false)}
                                className="cms-button"
                                style={{ fontSize: '10px', minHeight: 28, padding: '0 10px' }}
                              >
                                Save Fix
                              </button>
                              <button
                                type="button"
                                disabled={mediaBusyId === m.id}
                                onClick={() => void saveMediaModify(m, true)}
                                className="cms-button cms-button-outline"
                                style={{ fontSize: '10px', minHeight: 28, padding: '0 10px' }}
                                title="Recompute URL from storage key and current domain"
                              >
                                Regenerate Link
                              </button>
                              {confirmDeleteMediaId === m.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={mediaBusyId === m.id}
                                    onClick={() => void removeMediaFile(m)}
                                    className="cms-button"
                                    style={{ fontSize: '10px', minHeight: 28, padding: '0 10px', background: '#b91c1c', borderColor: '#b91c1c' }}
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMediaId(null)}
                                    className="cms-button cms-button-outline"
                                    style={{ fontSize: '10px', minHeight: 28, padding: '0 8px' }}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={mediaBusyId === m.id}
                                  onClick={() => setConfirmDeleteMediaId(m.id)}
                                  className="cms-button cms-button-outline"
                                  style={{ fontSize: '10px', minHeight: 28, padding: '0 10px', color: '#991b1b', borderColor: '#fca5a5' }}
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
      )}

      {/* ============ PAGES ============ */}
      {showPagesBlock && (<>
      <div className="cms-card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--navy)' }}>Pages</h2>
          {admin && (
            <form onSubmit={handleCreatePage} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                value={newPageSlug}
                onChange={(e) => setNewPageSlug(e.target.value)}
                placeholder="slug (e.g. corporate/vision)"
                style={{ minHeight: 34, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
              />
              <input
                value={newPageTitle}
                onChange={(e) => setNewPageTitle(e.target.value)}
                placeholder="Page Title"
                style={{ minHeight: 34, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
              />
              <button type="submit" className="cms-button" style={{ minHeight: 34, padding: '0 12px', fontSize: 10 }} disabled={busy}>
                + Add Page
              </button>
            </form>
          )}
        </div>
        {!workspace && <p className="cms-empty">Loading…</p>}
        {workspace && workspace.pages.length === 0 && (
          <div className="cms-notice">No pages assigned yet. Ask an administrator to grant access.</div>
        )}
        <div className="cms-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {workspace?.pages.map((p) => {
            const secCount = (workspace.sections ?? []).filter((s) => s.pageId === p.id).length;
            const liveCount = (workspace.sections ?? []).filter((s) => s.pageId === p.id && s.liveVersionId).length;
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => selectPage(p.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void selectPage(p.id);
                  }
                }}
                style={{
                  border: activePageId === p.id ? '1px solid var(--blue)' : '1px solid #dfe8f1',
                  borderRadius: 8,
                  padding: 16,
                  cursor: 'pointer',
                  background: activePageId === p.id ? '#eaf3fd' : '#fff',
                  transition: 'border-color 0.2s, box-shadow 0.2s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                  <h3 style={{ margin: 0, fontSize: '15px', color: 'var(--navy)' }}>{p.title}</h3>
                  <span className="cms-tag">{activePageId === p.id ? 'Selected' : `${secCount} sections`}</span>
                </div>
                <p style={{ margin: '6px 0 10px', fontSize: '11px', color: '#414b60', wordBreak: 'break-all' }}>{p.slug}</p>
                <div style={{ display: 'flex', gap: 8, fontSize: '10px', color: '#6a7790' }}>
                  <span>{liveCount} / {secCount} published</span>
                  <span>{p.visible ? 'Visible' : 'Hidden'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ============ SECTIONS + EDITOR ============ */}
      {activePageId && page && (
        <div
          className="cms-workspace-editor-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: selectedSection ? 'minmax(0, 1fr) minmax(320px, 440px)' : '1fr',
            gap: 22,
            alignItems: 'start',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '20px', color: 'var(--navy)' }}>{page.title}</h2>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#414b60' }}>{page.slug} · {sections.length} section{sections.length === 1 ? '' : 's'}</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  className="cms-button cms-button-outline"
                  href={page.slug === 'home' || page.slug === '' ? '/' : `/${page.slug}/`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', fontSize: '11px', padding: '0 12px' }}
                >
                  Open live page ↗
                </a>
                <button
                  className="cms-button cms-button-outline"
                  type="button"
                  onClick={() => setActivePageId(null)}
                  style={{ fontSize: '11px', padding: '0 12px' }}
                >
                  Back to pages
                </button>
              </div>
            </div>

            {admin && (
              <form onSubmit={handleCreateSection} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #dfe8f1' }}>
                <input
                  value={newSecKey}
                  onChange={(e) => setNewSecKey(e.target.value)}
                  placeholder="Section key (e.g. hero-banner)"
                  style={{ flex: 1, minWidth: 160, minHeight: 34, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                />
                <select
                  value={newSecType}
                  onChange={(e) => setNewSecType(e.target.value)}
                  style={{ minHeight: 34, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                >
                  {Object.entries(SECTION_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <button type="submit" className="cms-button" style={{ minHeight: 34, padding: '0 12px', fontSize: 10 }} disabled={busy}>
                  + Add Section
                </button>
              </form>
            )}

            {sections.length === 0 && (
              <div className="cms-notice">This page has no editable sections yet.</div>
            )}

            <div className="cms-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
              {sections.map((section) => {
                const preview = sectionPreview.get(section.id);
                const isLive = Boolean(section.liveVersionId);
                const isSelected = selectedSection?.id === section.id;
                return (
                  <div
                    key={section.id}
                    onClick={() => openSection(section)}
                    style={{
                      border: isSelected ? '1px solid var(--blue)' : '1px solid #dfe8f1',
                      borderRadius: 8,
                      padding: 14,
                      cursor: 'pointer',
                      background: isSelected ? '#f4f9ff' : '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--blue)' }}>{section.sortOrder}.</span>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy)' }}>
                            {sectionTypeLabel(section.sectionType)} <span style={{ color: '#6a7790', fontWeight: 500 }}>({section.sectionKey})</span>
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '11px', color: '#414b60', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {preview?.heading || 'No content yet'}
                        </p>
                        {preview?.body && (
                          <p style={{ margin: '4px 0 0', fontSize: '10px', color: '#6a7790', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {preview.body}
                          </p>
                        )}
                      </div>
                      <span className="cms-tag">{isLive ? 'Live' : 'Draft'}</span>
                    </div>
                    {preview?.image && (
                      <div style={{ position: 'relative', width: 56, height: 56, borderRadius: 6, overflow: 'hidden', border: '1px solid #dfe8f1' }}>
                        <Image src={resolveCmsAsset(preview.image)} alt="Section preview" fill unoptimized style={{ objectFit: 'cover' }} />
                      </div>
                    )}
                    <div style={{ marginTop: 'auto' }}>
                      <button className="cms-button" type="button" style={{ width: '100%', fontSize: '11px' }} onClick={(e) => { e.stopPropagation(); openSection(section); }}>
                        Edit section
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ============ SECTION EDITOR ============ */}
          {selectedSection && (
            <div style={{ border: '1px solid #dfe8f1', borderRadius: 10, background: '#fff', display: 'flex', flexDirection: 'column', height: 'fit-content' }}>
              <div style={{ padding: 18, borderBottom: '1px solid #e6edf4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--blue)' }}>{selectedSection.sortOrder}.</span>
                    <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--navy)' }}>{sectionTypeLabel(selectedSection.sectionType)}</h2>
                  </div>
                  <p style={{ margin: 0, fontSize: '11px', color: '#414b60' }}>
                    Page: {page.title} · {selectedSection.sectionKey} · {selectedSection.liveVersionId ? 'Live' : 'Not published'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="cms-button cms-button-outline" type="button" onClick={() => setSelectedSection(null)} style={{ fontSize: '11px', padding: '0 12px' }}>Close</button>
                  <button className="cms-button" type="button" onClick={togglePreview} style={{ fontSize: '11px', padding: '0 12px' }}>
                    {previewing ? 'Back to edit' : 'Preview'}
                  </button>
                </div>
              </div>

              <div style={{ padding: 18, overflowY: 'auto', maxHeight: 760 }}>
                <p style={{ fontSize: '11px', color: '#414b60', marginBottom: 14 }}>
                  Edit the fields below. Saving creates a new draft version. Drafts go live after publishing or admin approval.
                </p>

                {previewing && previewContent && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <p style={{ margin: 0, fontSize: '11px', fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Preview</p>
                      <button className="cms-button cms-button-outline" type="button" onClick={() => setPreviewing(false)} style={{ fontSize: '11px', padding: '0 12px' }}>Close preview</button>
                    </div>
                    <div style={{ border: '1px solid #dfe8f1', borderRadius: 10, overflow: 'hidden', padding: 10, background: '#fff' }}>
                      <SectionVisualPreview
                        sectionType={selectedSection.sectionType}
                        proposedContent={previewContent}
                        existingContent={selectedSection.liveContent}
                        allowViewportToggle
                        allowBaselineToggle
                      />
                    </div>
                    <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                      <button className="cms-button" type="button" onClick={(e) => { e.preventDefault(); void saveDraft(e as unknown as FormEvent<HTMLFormElement>); }} disabled={!canEdit || busy} style={{ fontSize: '11px', padding: '0 12px' }}>{busy ? 'Saving…' : 'Save changes'}</button>
                    </div>
                  </div>
                )}

                {!previewing && (
                  <form onSubmit={saveDraft}>
                    {selectedSection.sectionType === 'hero' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }))}
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }))}
                        {renderTextField('Body', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 4)}
                        {renderImageField('Background image', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'story' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Heading', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 2)}
                        {renderTextField('Description', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 5)}
                        {renderImageField('Photo', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'md-message' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 1)}
                        {renderTextField('Message Body (use blank line between paragraphs)', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 5)}
                        {renderTextField('Right-Column Pull Quote', () => String(form.quoteText ?? ''), (v) => setForm({ ...form, quoteText: v }), 3)}
                        {renderTextField('Author / Signature', () => String(form.signature ?? ''), (v) => setForm({ ...form, signature: v }), 1)}
                        {renderTextField('Author Role / Title', () => String(form.role ?? ''), (v) => setForm({ ...form, role: v }), 1, 'Managing Director & Founder')}
                        {renderImageField('Portrait Photo', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                        {renderMediaUploadField('Optional MD Video (MP4 / WebM)', 'video/mp4,video/webm,.mp4,.webm', 'Video', '/videos/...mp4 or upload video ->', () => String(form.video ?? ''), (v) => setForm({ ...form, video: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'brochure' && (
                      <>
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 1)}
                        {renderPdfUploadField('Brochure PDF', () => String(form.pdfUrl ?? ''), (v) => setForm({ ...form, pdfUrl: v }))}
                        {renderTextField('Filename', () => String(form.filename ?? ''), (v) => setForm({ ...form, filename: v }), 1, 'brochure.pdf')}
                      </>
                    )}
                    {selectedSection.sectionType === 'clients' && renderListField(
                      'Client Logos (Displayed in Marquee / Client Grid)',
                      'clients',
                      (item, i) => (
                        <>
                          {renderTextField('Client Name', () => String(item.name ?? ''), (v) => updateListItem('clients', i, 'name', v), 1)}
                          {renderImageField('Logo Image (SVG / PNG URL)', () => String(item.logoUrl ?? ''), (v) => updateListItem('clients', i, 'logoUrl', v))}
                          {renderUrlField('Website URL', () => String(item.websiteUrl ?? ''), (v) => updateListItem('clients', i, 'websiteUrl', v), 'https://...')}
                        </>
                      ),
                      () => addListItem('clients', { name: '', logoUrl: '', websiteUrl: '' }),
                      (i) => removeListItem('clients', i),
                    )}
                    {selectedSection.sectionType === 'awards' && renderListField(
                      'Awards',
                      'awards',
                      (item, i) => (
                        <>
                          {renderTextField('Title', () => String(item.title ?? ''), (v) => updateListItem('awards', i, 'title', v), 2)}
                          {renderImageField('Trophy image', () => String(item.image ?? ''), (v) => updateListItem('awards', i, 'image', v))}
                          {renderTextField('Organisation', () => String(item.org ?? ''), (v) => updateListItem('awards', i, 'org', v), 1)}
                          {renderTextField('Year', () => String(item.year ?? ''), (v) => updateListItem('awards', i, 'year', v), 1, '2024')}
                        </>
                      ),
                      () => addListItem('awards', { title: '', image: '', org: '', year: '' }),
                      (i) => removeListItem('awards', i),
                    )}
                    {selectedSection.sectionType === 'leading-lagging' && (
                      <>
                        {renderTextField('Section Heading', () => String(form.heading ?? ''), (v) => setForm({ ...form, heading: v }), 1, 'Two Dimensions. One Safety Commitment.')}
                        {renderTextField('Section Subheading', () => String(form.subheading ?? ''), (v) => setForm({ ...form, subheading: v }), 2)}
                        {renderListField(
                          'Dimensions (Prevention & Performance)',
                          'items',
                          (item, i) => (
                            <>
                              {renderTextField('Title', () => String(item.title ?? ''), (v) => updateListItem('items', i, 'title', v), 1)}
                              {renderTextField('Icon (shield-check | bar-chart)', () => String(item.icon ?? ''), (v) => updateListItem('items', i, 'icon', v), 1, 'shield-check')}
                              {renderTextField('Body', () => String(item.body ?? ''), (v) => updateListItem('items', i, 'body', v), 3)}
                              {renderImageField('Photo', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                            </>
                          ),
                          () => addListItem('items', { icon: 'shield-check', title: '', body: '', image: '' }),
                          (i) => removeListItem('items', i),
                        )}
                      </>
                    )}
                    {selectedSection.sectionType === 'safety-reports' && (
                      <>
                        {renderTextField('Section Heading', () => String(form.heading ?? ''), (v) => setForm({ ...form, heading: v }), 1, '05. Download Our Safety Reports')}
                        {renderTextField('Section Subheading', () => String(form.subheading ?? ''), (v) => setForm({ ...form, subheading: v }), 2)}
                        {renderListField(
                          'Safety Reports (PDF)',
                          'items',
                          (item, i) => (
                            <>
                              {renderTextField('Report Title', () => String(item.title ?? ''), (v) => updateListItem('items', i, 'title', v), 1)}
                              {renderTextField('Description', () => String(item.body ?? ''), (v) => updateListItem('items', i, 'body', v), 2)}
                              {renderImageField('Cover Photo', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                              {renderPdfUploadField('Report PDF', () => String(item.pdfUrl ?? ''), (v) => updateListItem('items', i, 'pdfUrl', v))}
                            </>
                          ),
                          () => addListItem('items', { title: '', body: '', image: '/images/safety/report-annual.jpg', pdfUrl: '' }),
                          (i) => removeListItem('items', i),
                        )}
                      </>
                    )}
                    {selectedSection.sectionType === 'values' && renderListField(
                      'Items',
                      'items',
                      (item, i) => (
                        <>
                          {renderTextField('Title', () => String(item.title ?? ''), (v) => updateListItem('items', i, 'title', v), 1)}
                          {renderTextField('Icon', () => String(item.icon ?? ''), (v) => updateListItem('items', i, 'icon', v), 1, '◆')}
                          {renderTextField('Body', () => String(item.body ?? ''), (v) => updateListItem('items', i, 'body', v), 3)}
                        </>
                      ),
                      () => addListItem('items', { icon: '', title: '', body: '' }),
                      (i) => removeListItem('items', i),
                    )}
                    {selectedSection.sectionType === 'activities' && renderListField(
                      'Activities',
                      'items',
                      (item, i) => (
                        <>
                          {renderTextField('Title', () => String(item.title ?? ''), (v) => updateListItem('items', i, 'title', v), 2)}
                          {renderTextField('Icon', () => String(item.icon ?? ''), (v) => updateListItem('items', i, 'icon', v), 1, '♧')}
                          {renderImageField('Photo', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                        </>
                      ),
                      () => addListItem('items', { icon: '♧', title: '', image: '' }),
                      (i) => removeListItem('items', i),
                    )}
                    {selectedSection.sectionType === 'projects' && renderListField(
                      'Projects',
                      'items',
                      (item, i) => (
                        <>
                          {renderTextField('Slug', () => String(item.slug ?? ''), (v) => updateListItem('items', i, 'slug', v), 1)}
                          {renderTextField('Name', () => String(item.name ?? ''), (v) => updateListItem('items', i, 'name', v), 1)}
                          {renderTextField('Location', () => String(item.location ?? ''), (v) => updateListItem('items', i, 'location', v), 1)}
                          {renderTextField('Scope', () => String(item.scope ?? ''), (v) => updateListItem('items', i, 'scope', v), 1)}
                          {renderTextField('Category', () => String(item.category ?? 'Residential'), (v) => updateListItem('items', i, 'category', v), 1)}
                          {renderTextField('Description', () => String(item.description ?? ''), (v) => updateListItem('items', i, 'description', v), 3)}
                          {renderImageField('Photo', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                        </>
                      ),
                      () => addListItem('items', { slug: '', name: '', location: '', scope: '', category: 'Residential', image: '', description: '' }),
                      (i) => removeListItem('items', i),
                    )}
                    {(selectedSection.sectionType === 'core-policies' || selectedSection.sectionType === 'operational-guidelines') && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Heading', () => String(form.heading ?? ''), (v) => setForm({ ...form, heading: v }), 1)}
                        {renderTextField('Subheading', () => String(form.subheading ?? ''), (v) => setForm({ ...form, subheading: v }), 2)}
                        {renderListField(
                          'Policy / Guideline Cards (with Working Arrow Link)',
                          'policies',
                          (item, i) => (
                            <>
                              {renderTextField('Title', () => String(item.title ?? ''), (v) => updateListItem('policies', i, 'title', v), 2)}
                              {renderTextField('Description', () => String(item.body ?? ''), (v) => updateListItem('policies', i, 'body', v), 3)}
                              {renderTextField('Icon Key (posh | bribery | whistleblower | aml | gift)', () => String(item.icon ?? ''), (v) => updateListItem('policies', i, 'icon', v), 1, 'posh')}
                              {renderPdfUploadField('Policy Document (PDF)', () => String(item.pdfUrl ?? ''), (v) => updateListItem('policies', i, 'pdfUrl', v))}
                            </>
                          ),
                          () => addListItem('policies', { title: '', body: '', icon: 'posh', pdfUrl: '' }),
                          (i) => removeListItem('policies', i),
                        )}
                      </>
                    )}
                    {selectedSection.sectionType === 'journey' && renderListField(
                      'Journey Milestones',
                      'items',
                      (item, i) => (
                        <>
                          {renderTextField('Year', () => String(item.year ?? ''), (v) => updateListItem('items', i, 'year', v), 1, '2024')}
                          {renderTextField('Label', () => String(item.label ?? ''), (v) => updateListItem('items', i, 'label', v), 1)}
                          {renderTextField('Body', () => String(item.body ?? ''), (v) => updateListItem('items', i, 'body', v), 3)}
                          {renderImageField('Image', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                        </>
                      ),
                      () => addListItem('items', { year: '', label: '', body: '', image: '' }),
                      (i) => removeListItem('items', i),
                    )}
                    {selectedSection.sectionType === 'leaders' && renderListField(
                      'Leadership Team',
                      'items',
                      (item, i) => (
                        <>
                          {renderTextField('Name', () => String(item.name ?? ''), (v) => updateListItem('items', i, 'name', v), 1)}
                          {renderTextField('Role', () => String(item.role ?? ''), (v) => updateListItem('items', i, 'role', v), 1)}
                          {renderTextField('Bio', () => String(item.bio ?? ''), (v) => updateListItem('items', i, 'bio', v), 3)}
                          {renderImageField('Photo', () => String(item.image ?? ''), (v) => updateListItem('items', i, 'image', v))}
                        </>
                      ),
                      () => addListItem('items', { name: '', role: '', bio: '', image: '' }),
                      (i) => removeListItem('items', i),
                    )}
                    {(selectedSection.sectionType === 'mission' || selectedSection.sectionType === 'vision') && (
                      <>
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 1)}
                        {renderTextField('Body', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 4)}
                        {renderImageField('Background image', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'callout' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 2)}
                        {renderTextField('Body', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 4)}
                        {renderTextField('Button label', () => String(form.actionLabel ?? ''), (v) => setForm({ ...form, actionLabel: v }), 1, 'Start a conversation')}
                        {renderUrlField('Button link', () => String(form.actionHref ?? ''), (v) => setForm({ ...form, actionHref: v }), '/contact')}
                        {renderImageField('Side Image (Optional)', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'helpline' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Title', () => String(form.title ?? ''), (v) => setForm({ ...form, title: v }), 1)}
                        {renderTextField('Description', () => String(form.body ?? ''), (v) => setForm({ ...form, body: v }), 3)}
                        {renderTextField('Phone Label', () => String(form.phoneLabel ?? ''), (v) => setForm({ ...form, phoneLabel: v }), 1, 'Ethics Helpline')}
                        {renderTextField('Phone Number', () => String(form.phone ?? ''), (v) => setForm({ ...form, phone: v }), 1)}
                        {renderTextField('Email Address', () => String(form.email ?? ''), (v) => setForm({ ...form, email: v }), 1)}
                        {renderImageField('Banner Image', () => String(form.image ?? ''), (v) => setForm({ ...form, image: v }))}
                      </>
                    )}
                    {selectedSection.sectionType === 'code-of-conduct' && (
                      <>
                        {renderTextField('Eyebrow', () => String(form.eyebrow ?? ''), (v) => setForm({ ...form, eyebrow: v }), 1)}
                        {renderTextField('Video Title', () => String(form.videoTitle ?? form.title ?? ''), (v) => setForm({ ...form, title: v, videoTitle: v }), 1)}
                        {renderTextField('Video Subtitle', () => String(form.videoSubtitle ?? ''), (v) => setForm({ ...form, videoSubtitle: v }), 1)}
                        {renderImageField('Video Cover Poster Photo', () => String(form.videoPoster ?? ''), (v) => setForm({ ...form, videoPoster: v }))}
                        {renderMediaUploadField('Code of Conduct Video (MP4 / WebM)', 'video/mp4,video/webm,.mp4,.webm', 'Video', '/videos/code-of-conduct.mp4 or upload video ->', () => String(form.videoUrl ?? ''), (v) => setForm({ ...form, videoUrl: v }))}
                        {renderTextField('Booklet Title', () => String(form.bookletTitle ?? ''), (v) => setForm({ ...form, bookletTitle: v }), 1)}
                        {renderTextField('Booklet Description', () => String(form.bookletBody ?? form.body ?? ''), (v) => setForm({ ...form, body: v, bookletBody: v }), 3)}
                        {renderPdfUploadField('Booklet Document (PDF)', () => String(form.pdfUrl ?? ''), (v) => setForm({ ...form, pdfUrl: v }))}
                        {renderTextField('Button label', () => String(form.buttonLabel ?? ''), (v) => setForm({ ...form, buttonLabel: v }), 1, 'Download Booklet (PDF)')}
                      </>
                    )}
                    {selectedSection.sectionType === 'text' && (
                      <>{renderTextField('Content', () => String(form.content ?? ''), (v) => setForm({ ...form, content: v }), 6)}</>
                    )}
                    {selectedSection.sectionType === 'safety-dashboard' && (
                      <SafetyDashboardEditor
                        key={`${selectedSection.id}-${versions[0]?.id ?? 'empty'}`}
                        value={form}
                        onChange={(next) => setForm(next as unknown as Record<string, unknown>)}
                      />
                    )}
                    {!KNOWN_SECTION_TYPES.has(selectedSection.sectionType) && (
                      <label className="cms-field" style={{ marginBottom: 8 }}>
                        Section content (JSON)
                        <textarea rows={10} value={genericJson} onChange={(e) => setGenericJson(e.target.value)} />
                      </label>
                    )}

                    {Object.entries(formErrors).map(([key, err]) => (
                      <div key={key} className="cms-error" role="alert" style={{ fontSize: '11px', marginTop: 6 }}>
                        {key}: {err.message}
                      </div>
                    ))}

                    <div className="cms-actions" style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button className="cms-button" type="submit" disabled={!canEdit || busy}>
                        {busy ? 'Saving…' : 'Save draft'}
                      </button>
                      {!admin && selectedSection.canSubmit && versions[0]?.state === 'DRAFT' && (
                        <button className="cms-button cms-button-outline" type="button" onClick={submitLatest} disabled={busy}>
                          Submit for approval
                        </button>
                      )}
                      {(admin || selectedSection.canPublish) && versions[0] && versions[0].state !== 'PUBLISHED' && versions[0].state !== 'REJECTED' && (
                        <button className="cms-button cms-button-outline" type="button" onClick={publishLatest} disabled={busy}>
                          Publish now
                        </button>
                      )}
                    </div>
                  </form>
                )}

                <div style={{ marginTop: 20 }}>
                  <h3 style={{ margin: '0 0 8px', color: 'var(--navy)', fontSize: '12px', fontWeight: 700 }}>Version history</h3>
                  <ul className="cms-list">
                    {versions.map((v) => (
                      <li key={v.id}><span>v{v.number} <span className="cms-tag">{v.state} · {v.authorName}</span></span></li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      </>)}
      {/* ============ ADMIN ONLY: APPROVAL QUEUE ============ */}
      {!embedded && admin && (
        <div className="cms-card" style={{ marginTop: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--navy)' }}>Approval Queue</h2>
            <span className="cms-tag">{pendingApprovals} pending</span>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '11px', color: '#414b60' }}>Review submitted drafts. Approving publishes the exact version.</p>
          {approvals.length === 0 && <div className="cms-notice">No approval requests yet.</div>}
          <ul className="cms-list">
            {approvals.map((a) => (
              <li key={a.id}>
                <span>
                  {a.pageTitle} · {a.sectionKey} · v{a.number}
                  <span className="cms-tag">by {a.submitterName} · {a.status}</span>
                </span>
                {a.status === 'PENDING' && (
                  <span className="cms-actions">
                    <button className="cms-button" type="button" onClick={() => review(a.id, 'approve')}>Approve</button>
                    <button className="cms-button cms-button-outline" type="button" onClick={() => review(a.id, 'reject')}>Reject</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* ============ IMAGE PICKER MODAL ============ */}
      {imagePicker && (() => {
        const pq = pickerSearch.trim().toLowerCase();
        const pickerItems = media.filter((m) => {
          if (!m.mimeType.startsWith('image/') || !m.publicUrl) return false;
          if (!pq) return true;
          return (
            m.storageKey.toLowerCase().includes(pq) ||
            (m.altText ?? '').toLowerCase().includes(pq) ||
            m.publicUrl.toLowerCase().includes(pq)
          );
        });
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Choose image for ${imagePicker.label}`}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 60,
              background: 'rgba(11, 20, 59, 0.55)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
            onClick={() => setImagePicker(null)}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 780,
                maxHeight: '85vh',
                background: '#fff',
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxShadow: '0 24px 60px rgba(11, 20, 59, 0.28)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, color: 'var(--navy)' }}>Choose Image from Media Library</h3>
                  <p style={{ margin: '2px 0 0', fontSize: 11, color: '#64748b' }}>Target field: {imagePicker.label}</p>
                </div>
                <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }} onClick={() => setImagePicker(null)}>
                  Close
                </button>
              </div>
              <input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search uploaded images by name or alt text..."
                style={{ padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 7, fontSize: 12 }}
              />
              <div style={{ overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, paddingRight: 4 }}>
                {pickerItems.length === 0 && (
                  <p style={{ gridColumn: '1 / -1', margin: '12px 0', fontSize: 12, color: '#64748b' }}>
                    No uploaded images found yet. Upload directly using the &quot;Upload Image&quot; button next to the field.
                  </p>
                )}
                {pickerItems.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      imagePicker.onSelect(m.publicUrl ?? '');
                      setImagePicker(null);
                      setNotice(`Selected ${m.altText || m.storageKey} for ${imagePicker.label}.`);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: 8,
                      borderRadius: 8,
                      border: '1px solid #dbe5f0',
                      background: '#f8fafc',
                      cursor: 'pointer',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <div style={{ position: 'relative', width: '100%', height: 90, borderRadius: 6, overflow: 'hidden', background: '#fff' }}>
                      <Image
                        src={resolveCmsAsset(m.publicUrl)}
                        alt={m.altText || m.storageKey}
                        fill
                        unoptimized
                        style={{ objectFit: m.mimeType === 'image/svg+xml' ? 'contain' : 'cover' }}
                      />
                    </div>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--navy)', wordBreak: 'break-word' }}>
                      {m.altText || m.storageKey.replace('uploads/', '')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}

function currentUserCanModify(user: CmsUser, media: MediaRow): boolean {
  return user.role === 'ADMIN' || user.role === 'SUB_ADMIN' || media.uploadedById === user.id;
}

class ValidationError extends Error {
  constructor(public errors: Record<string, FieldError>) {
    super('Validation error');
    this.name = 'ValidationError';
  }
}

function messageOf(err: unknown) {
  if (err instanceof CmsError) return err.status === 403 ? 'You do not have permission for that action.' : err.message;
  return err instanceof Error ? err.message : 'Something went wrong.';
}
