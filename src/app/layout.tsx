import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import { Header } from '@/components/layout/Header';
import { RouteAwareFooter } from '@/components/layout/RouteAwareFooter';
import { ConsultationDialog } from '@/components/forms/ConsultationDialog';
import { MaintenanceGate } from '@/components/layout/MaintenanceGate';
import { AppTelemetry } from '@/components/telemetry/AppTelemetry';

const manrope = Manrope({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-manrope',
});

export const metadata: Metadata = {
  title: { default: 'ASPIREA — Design · Build · Transform', template: '%s | ASPIREA' },
  description: 'Aspirea brings design, interiors, construction and EPC together to create spaces that inspire and structures that endure.',
  icons: { icon: '/logos/aspirea-logo.png' },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={manrope.variable}>
      <body className="font-sans antialiased">
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <AppTelemetry />
        <div className="min-h-screen bg-white">
          <Header />
          <main id="main-content" tabIndex={-1}><MaintenanceGate>{children}</MaintenanceGate></main>
          <RouteAwareFooter />
          <ConsultationDialog />
        </div>
      </body>
    </html>
  );
}
