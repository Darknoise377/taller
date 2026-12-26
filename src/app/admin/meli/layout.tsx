import type { ReactNode } from 'react';
import AntTheme from '../ui/AntTheme';

/** The tables and windows of this module are made with Ant Design. */
export default function MeliLayout({ children }: { children: ReactNode }) {
  return <AntTheme>{children}</AntTheme>;
}
