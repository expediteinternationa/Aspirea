import type { Metadata } from 'next';
import { AwardsClient } from '@/components/pages/AwardsClient';

export const metadata: Metadata = { title: 'Clients, Awards & Recognition' };

export default function Awards() {
  return <AwardsClient />;
}
