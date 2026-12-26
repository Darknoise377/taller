'use client';

import '@ant-design/v5-patch-for-react-19';
import { useEffect, type ReactNode } from 'react';
import { ConfigProvider, theme } from 'antd';
import es from 'antd/locale/es_ES';
import { useTheme } from 'next-themes';

const LIGHT = { colorPrimary: '#0a2a66', colorLink: '#1d4f9c', colorBgLayout: '#f3f6fb', colorBorderSecondary: '#dde4ef', colorTextBase: '#0f1a30', colorTextPlaceholder: '#55617a' };
const DARK = { colorPrimary: '#3a6fbd', colorLink: '#8fb6ea', colorBgLayout: '#070d1a', colorBgBase: '#0b1428', colorBgContainer: '#0e1830', colorBgElevated: '#14203c', colorBorderSecondary: '#223050', colorTextBase: '#edf2fb', colorTextPlaceholder: '#a3b2cb' };

/** The screens made with Ant Design, with the colours, the letter and the language of the panel. */
export default function AntTheme({ children }: { children: ReactNode }) {
  const dark = useTheme().resolvedTheme === 'dark';
  const look = {
    locale: es,
    theme: { algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { ...(dark ? DARK : LIGHT), fontFamily: 'inherit', borderRadius: 10, borderRadiusLG: 16, controlHeight: 38 } },
  };
  // The notices that a screen opens outside of its own tree.
  useEffect(() => { ConfigProvider.config({ holderRender: (notice) => <ConfigProvider {...look}>{notice}</ConfigProvider> }); });
  // What opens from inside a sheet goes in it: over the page, the sheet would cover it.
  return <ConfigProvider {...look} getPopupContainer={(node) => node?.closest('dialog') ?? document.body}>{children}</ConfigProvider>;
}
