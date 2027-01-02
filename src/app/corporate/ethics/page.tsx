import type { Metadata } from 'next';
import { EthicsHero } from '@/components/sections/EthicsHero';
import { MdMessage } from '@/components/sections/MdMessage';
import { CodeOfConduct } from '@/components/sections/CodeOfConduct';
import { PolicyGrid } from '@/components/sections/PolicyGrid';
import { EthicsCallout } from '@/components/sections/EthicsCallout';

export const metadata: Metadata = { title: 'Ethics' };

export default function Ethics() {
  return (
    <>
      <EthicsHero />
      <MdMessage />
      <CodeOfConduct />
      <PolicyGrid />
      <EthicsCallout />
    </>
  );
}
