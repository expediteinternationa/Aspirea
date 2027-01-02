import type { Metadata } from 'next';
import { AboutUsClient } from '@/components/pages/AboutUsClient';

export const metadata: Metadata = { title: 'About Us' };

export default function About() {
  return <AboutUsClient />;
}
