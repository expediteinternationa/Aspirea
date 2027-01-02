export type SlideImage = { id: string; name: string; src: string };

export type BlogPost = {
  id: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
  image?: string;
  author?: string;
  custom?: boolean;
};

export type BlogComment = { id: string; postId: string; name: string; message: string; date: string };

export type Enquiry = {
  id: string;
  createdAt: string;
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  service: string;
  message: string;
};

export type Application = {
  id: string;
  createdAt: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  note: string;
  resumeName?: string;
};

export type JobOpening = { id: string; title: string; meta: string; summary: string };

export const CONSULTATION_EVENT = 'aspirea:open-consultation';
const CMS_EVENT = 'aspirea:cms-change';

const STORAGE_KEYS = {
  slides: 'aspirea.slides',
  posts: 'aspirea.posts',
  comments: 'aspirea.comments',
  enquiries: 'aspirea.enquiries',
  applications: 'aspirea.applications',
  feedUrl: 'aspirea.feedUrl',
} as const;

export const defaultSlides: SlideImage[] = [
  { id: 'slide-home', name: 'Home hero', src: '/images/home-hero.jpg' },
  { id: 'slide-interior', name: 'Interior feature', src: '/images/interior-feature.jpg' },
  { id: 'slide-construction', name: 'Construction feature', src: '/images/construction-feature.jpg' },
];

export const defaultPosts: BlogPost[] = [
  {
    id: 'post-everyday',
    title: 'Designing for better everyday experiences',
    date: '2026-02-12',
    excerpt: 'How small spatial decisions shape the way people live, work and move through a building.',
    content: 'Good design is felt every day: in the light that reaches a workstation, the width of a doorway, or the place a family gathers. We look at the routine moments first and let them shape the plan.\n\nThis demonstration article shows the structure used for ASPIREA blog posts. Official article content and publication dates will be added after verification.',
    image: '/images/stock/interior-living.jpg',
    author: 'Aspirea Editorial',
  },
  {
    id: 'post-integrated',
    title: 'The case for integrated project delivery',
    date: '2026-01-20',
    excerpt: 'Design, engineering and construction under one accountable team reduces friction and protects timelines.',
    content: 'When concept, drawings and site execution live in one workflow, decisions stay connected. Changes are caught earlier, budgets stay honest, and the client deals with one team.\n\nThis demonstration article shows the structure used for ASPIREA blog posts. Official article content and publication dates will be added after verification.',
    image: '/images/epc/industrial-facility.webp',
    author: 'Aspirea Editorial',
  },
  {
    id: 'post-footprint',
    title: 'Building with a lighter footprint',
    date: '2025-12-08',
    excerpt: 'Practical ways sustainability is designed into materials, systems and site practices.',
    content: 'Sustainability starts with small choices that add up: waste segregation on site, water reuse, daylight study and materials that last. It is a discipline, not a finish.\n\nThis demonstration article shows the structure used for ASPIREA blog posts. Official article content and publication dates will be added after verification.',
    image: '/images/sustainability/green-building.webp',
    author: 'Aspirea Editorial',
  },
];

export const jobOpenings: JobOpening[] = [
  { id: 'job-interior', title: 'Senior Interior Designer', meta: 'Kolkata · Full-time', summary: 'Own concept-to-execution interior projects for residential and workplace clients.' },
  { id: 'job-site-engineer', title: 'Site Engineer (Civil)', meta: 'Kolkata · Full-time', summary: 'Coordinate site execution, quality checks and contractor schedules.' },
  { id: 'job-project-manager', title: 'Project Manager, EPC', meta: 'Kolkata · Full-time', summary: 'Lead multi-disciplinary EPC delivery from planning through handover.' },
];

export const createId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function readStore<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(CMS_EVENT));
  } catch {
    // Storage may be full or blocked — the UI still reflects the in-memory change.
  }
}

export function subscribeCms(handler: () => void) {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CMS_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CMS_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export const getSlides = () => readStore<SlideImage[]>(STORAGE_KEYS.slides, defaultSlides);
export const saveSlides = (slides: SlideImage[]) => writeStore(STORAGE_KEYS.slides, slides);

export const getCustomPosts = () => readStore<BlogPost[]>(STORAGE_KEYS.posts, []);
export const saveCustomPosts = (posts: BlogPost[]) => writeStore(STORAGE_KEYS.posts, posts);
export const getAllPosts = () => [...getCustomPosts(), ...defaultPosts];

export const getComments = () => readStore<BlogComment[]>(STORAGE_KEYS.comments, []);
export const saveComments = (comments: BlogComment[]) => writeStore(STORAGE_KEYS.comments, comments);

export const getEnquiries = () => readStore<Enquiry[]>(STORAGE_KEYS.enquiries, []);
export const saveEnquiries = (enquiries: Enquiry[]) => writeStore(STORAGE_KEYS.enquiries, enquiries);

export const getApplications = () => readStore<Application[]>(STORAGE_KEYS.applications, []);
export const saveApplications = (applications: Application[]) => writeStore(STORAGE_KEYS.applications, applications);

export function openConsultation() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONSULTATION_EVENT));
}

export const getExternalFeedUrl = () => readStore<string>(STORAGE_KEYS.feedUrl, '');
export const saveExternalFeedUrl = (url: string) => writeStore(STORAGE_KEYS.feedUrl, url);
