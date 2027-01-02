import Image from 'next/image';
import Link from 'next/link';
import { Brand } from '@/components/ui/Brand';

const exploreLinks = [
  { label: 'Home', href: '/' },
  { label: 'Corporate', href: '/corporate/about-us' },
  { label: 'Products & Services', href: '/services' },
  { label: 'Projects', href: '/projects' },
];

const companyLinks = [
  { label: 'News Room', href: '/news-room' },
  { label: 'Careers', href: '/careers' },
  { label: 'Vendor Partner', href: '/vendor-partner' },
  { label: 'Contact Us', href: '/contact' },
];

export function Footer() {
  return (
    <footer className="site-footer" id="contact">
      <div className="footer-main">
        <Brand footer />
        <p className="footer-intro">Integrated interior design, architecture, construction and EPC solutions.</p>
        <div className="footer-links">
          <strong>Explore</strong>
          {exploreLinks.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
        </div>
        <div className="footer-links">
          <strong>Company</strong>
          {companyLinks.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
        </div>
        <div className="footer-social">
          <div className="social-links">
            <a href="https://in.linkedin.com/company/aspireaindia" target="_blank" rel="noreferrer" aria-label="Aspirea on LinkedIn">in</a>
            <span role="img" aria-label="Instagram profile coming soon" title="Instagram profile coming soon">◎</span>
            <span role="img" aria-label="YouTube channel coming soon" title="YouTube channel coming soon">▶</span>
          </div>
          <p>© {new Date().getFullYear()} Aspirea — a brand of<br />Interno Formulator Private Limited</p>
        </div>
      </div>
      <div className="footer-credit">
        <span className="footer-credit-label">Developed by</span>
        <a
          className="footer-credit-link"
          href="https://www.expediteintl.in"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            className="footer-credit-logo"
            src="/logos/expedite-international-india-logo.png"
            alt="Expedite International India"
            width={320}
            height={57}
            unoptimized
          />
        </a>
      </div>
    </footer>
  );
}
