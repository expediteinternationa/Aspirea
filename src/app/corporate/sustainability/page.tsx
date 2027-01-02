import type { Metadata } from 'next';
import { SustainabilityClient } from '@/components/pages/SustainabilityClient';

export const metadata: Metadata = { title: 'Sustainability' };

export default function Sustainability() {
  return <SustainabilityClient />;
}
