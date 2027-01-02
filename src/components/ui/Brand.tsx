import Link from 'next/link';
import Image from 'next/image';

export function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <Link className={`brand inline-flex items-center${footer ? ' footer-brand' : ''}`} href="/" aria-label="Aspirea home">
      <Image className="brand-logo" src="/logos/aspirea-logo.png" alt="ASPIREA — Design · Build · Transform" width={330} height={61} unoptimized priority />
    </Link>
  );
}