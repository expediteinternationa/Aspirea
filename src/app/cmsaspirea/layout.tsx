import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Welcome to ASPIREA | CMS Portal',
  description: 'Welcome to the ASPIREA CMS Portal.',
  robots: { index: false, follow: false },
};

export default function CmsAspireaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
