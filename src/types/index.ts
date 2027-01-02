export type Category = 'Residential' | 'Corporate' | 'Commercial' | 'Industrial' | 'Institutional';

export type Project = {
  slug: string;
  name: string;
  location: string;
  scope: string;
  category: Category;
  image: string;
  description: string;
  status?: string;
  sqft?: string;
};

export type Service = {
  slug: string;
  title: string;
  short: string;
  icon: string;
  image: string;
};

export type EthicsHero = {
  eyebrow: string;
  title: string;
  body: string;
  image: string;
};

export type MdMessage = {
  eyebrow: string;
  title: string;
  body: string;
  quoteText?: string;
  signature: string;
  role?: string;
  image: string;
  video?: string | null;
};

export type EthicsPolicy = {
  title: string;
  body: string;
  icon: string;
  pdfUrl: string | null;
};

export type CodeOfConduct = {
  eyebrow: string;
  title: string;
  body: string;
  videoTitle?: string;
  videoSubtitle?: string;
  videoPoster?: string | null;
  videoUrl?: string | null;
  bookletTitle?: string;
  bookletBody?: string;
  pdfUrl: string | null;
  buttonLabel: string;
};

export type EthicsHelpline = {
  eyebrow: string;
  title: string;
  body: string;
  phoneLabel?: string;
  phone: string;
  email: string;
  image?: string;
};

export type EthicsCallout = {
  eyebrow: string;
  title: string;
  body: string;
  actionLabel: string;
  actionHref: string;
  image?: string;
};

export type BrochureItem = {
  title: string;
  pdfUrl: string;
  filename: string;
};

export type ClientItem = {
  name: string;
  logoUrl: string;
  websiteUrl: string | null;
};

export type AwardItem = {
  image: string;
  title: string;
  org: string;
  year: string;
};

export type LeadingLaggingItem = {
  icon: string;
  title: string;
  body: string;
  image?: string;
};

export type SafetyReportItem = {
  title: string;
  body: string;
  image: string;
  pdfUrl: string | null;
};
