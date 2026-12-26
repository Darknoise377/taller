import type { Metadata } from 'next';
import AccountMenu from './AccountMenu';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function CuentaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <div className="mx-auto min-h-[60vh] max-w-5xl px-4 py-6 sm:px-6 md:py-10">
        <AccountMenu />
        {children}
      </div>
    </div>
  );
}
