import type { Project, Service } from '@/types';
import { pageImages } from '@/data/pageImages';

export type NavItem = { label: string; href: string };
export type NavGroup = { label: string; items: NavItem[] };

export const services: Service[] = [
  { slug: 'architecture-planning', title: 'Architecture & Planning', short: 'Concepts, drawings, and spatial strategies that set projects up for success.', icon: '⌂', image: pageImages.architecturePlanning },
  { slug: 'interior-design', title: 'Interior Design', short: 'Human-centred interiors that balance comfort, identity, and performance.', icon: '▧', image: pageImages.interiorDesign },
  { slug: 'construction', title: 'Construction', short: 'Disciplined delivery for residential, commercial, and industrial spaces.', icon: '⚒', image: pageImages.construction },
  { slug: 'epc-solutions', title: 'EPC Solutions', short: 'Integrated engineering, procurement, and construction from one accountable team.', icon: '▥', image: pageImages.epcSolutions },
  { slug: 'corporate-interiors', title: 'Corporate Interiors', short: 'Workplaces that help teams connect, focus, and do their best work.', icon: '▤', image: pageImages.corporateInteriors },
  { slug: 'home-construction', title: 'Home Construction', short: 'Thoughtful homes shaped around the way your family lives.', icon: '⌂', image: pageImages.homeConstruction },
  { slug: 'renovation-remodelling', title: 'Renovation & Remodelling', short: 'Transform existing spaces with clarity, craft, and careful execution.', icon: '⟳', image: pageImages.renovation },
  { slug: 'landscaping-external-works', title: 'Landscaping & External Works', short: 'Complete the experience with resilient, welcoming outdoor environments.', icon: '♧', image: pageImages.landscaping },
];

export const navGroups: NavGroup[] = [
  {
    label: 'Corporate',
    items: [
      { label: 'About Us', href: '/corporate/about-us' },
      { label: 'Ethics', href: '/corporate/ethics' },
      { label: 'Sustainability', href: '/corporate/sustainability' },
      { label: 'Safety', href: '/corporate/safety-performance' },
      { label: 'Clients, Awards & Recognition', href: '/corporate/awards' },
      { label: 'CSR Activities', href: '/corporate/csr' },
    ],
  },
  {
    label: 'Products & Services',
    items: [
      { label: 'All Services', href: '/services' },
      { label: 'Architecture & Planning', href: '/services/architecture-planning' },
      { label: 'Interior Design', href: '/services/interior-design' },
      { label: 'Construction', href: '/services/construction' },
      { label: 'EPC Solutions', href: '/services/epc-solutions' },
      { label: 'Interior Cost Calculator', href: '/interior-cost-calculator' },
    ],
  },
];

export const projects: Project[] = [
  { slug: 'private-residence', name: 'Private Residence', location: 'Kolkata', scope: 'Design & Build', category: 'Residential', image: pageImages.projectResidence, description: 'A calm contemporary home where architecture and landscape meet.' },
  { slug: 'metalsa-india', name: 'Metalsa India', location: 'Jamshedpur', scope: 'Workplace interiors', category: 'Corporate', image: pageImages.projectWorkplace, description: 'A considered workplace interior for a high-performance organization.' },
  { slug: 'manufacturing-facility', name: 'Manufacturing Facility', location: 'Angul', scope: 'Construction & EPC', category: 'Industrial', image: pageImages.projectManufacturing, description: 'A robust, efficient facility planned for operational clarity and safety.' },
  { slug: 'hotel-banquet', name: 'Hotel & Banquet', location: 'Ranchi', scope: 'Interiors', category: 'Commercial', image: pageImages.projectHospitality, description: 'Guest-first hospitality interiors with a strong sense of arrival.' },
  { slug: 'bd-model-school', name: 'BD Model School', location: 'Suri', scope: 'Campus construction', category: 'Institutional', image: pageImages.projectLearning, description: 'A bright, welcoming environment designed for a growing community.' },
  { slug: 'tata-steel-plant', name: 'Tata Steel Plant', location: 'Jamshedpur', scope: 'Industrial EPC', category: 'Industrial', image: pageImages.projectIndustrial, description: 'Purpose-built facilities designed around people, process, and long-term resilience.' },
];

export const projectDetails = (project: Project) => `${project.location} · ${project.scope}`;

/**
 * Company blog hosted on another website (RSS / Atom feed URL).
 * Set BLOG_FEED_URL at build time (e.g. BLOG_FEED_URL=https://example.com/feed)
 * or configure it from Admin → Blog posts. Posts are pulled in at build time
 * and listed in the News Room under "From the blog".
 */
export const externalBlogFeedUrl = process.env.BLOG_FEED_URL ?? '';
