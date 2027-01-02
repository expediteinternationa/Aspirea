import type { Metadata } from 'next';
import { SafetyPerformanceClient } from '@/components/pages/SafetyPerformanceClient';

export const metadata: Metadata = { title: 'Safety Performance' };

export default function Safety() {
  return <SafetyPerformanceClient />;
}
