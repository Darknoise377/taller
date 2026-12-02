'use client';

import React from 'react';
import {
  AppstoreOutlined,
  TagsOutlined,
  DollarCircleOutlined,
  LineChartOutlined,
  SettingOutlined,
} from '@ant-design/icons';

export type MeliTabId = 'products' | 'combos' | 'sales' | 'net' | 'config';

export interface MeliTabItem {
  id: MeliTabId;
  label: string;
  icon?: React.ReactNode;
}

interface MeliTabBarProps {
  activeTab: MeliTabId;
  onChange: (tabId: MeliTabId) => void;
  className?: string;
  categoryIssuesCount?: number;
  outOfSyncCount?: number;
}

const MELI_TABS: MeliTabItem[] = [
  { id: 'products', label: 'Productos', icon: <AppstoreOutlined /> },
  { id: 'combos', label: 'Combos', icon: <TagsOutlined /> },
  { id: 'sales', label: 'Ventas', icon: <DollarCircleOutlined /> },
  { id: 'net', label: 'Reporte', icon: <LineChartOutlined /> },
  { id: 'config', label: 'Ajustes', icon: <SettingOutlined /> },
];

export const MELI_TAB_ITEMS = MELI_TABS;

export default function MeliTabBar({
  activeTab,
  onChange,
  className,
  categoryIssuesCount = 0,
  outOfSyncCount = 0,
}: MeliTabBarProps) {
  return (
    <nav className={['meli-tabs', className].filter(Boolean).join(' ')} role="tablist" aria-label="Mercado Libre">
      {MELI_TABS.map((tab, index) => <button key={tab.id} id={'meli-tab-' + tab.id} type="button" role="tab"
        aria-selected={activeTab === tab.id} aria-controls={'meli-panel-' + tab.id} tabIndex={activeTab === tab.id ? 0 : -1}
        onClick={() => onChange(tab.id)} onKeyDown={event => {
          const positions: Record<string, number> = { ArrowRight: (index + 1) % MELI_TABS.length, ArrowLeft: (index + MELI_TABS.length - 1) % MELI_TABS.length,
            Home: 0, End: MELI_TABS.length - 1 };
          const next = positions[event.key];
          if (next == null) return;
          event.preventDefault();
          onChange(MELI_TABS[next].id);
          document.getElementById('meli-tab-' + MELI_TABS[next].id)?.focus();
        }}>
        {tab.icon}<span>{tab.label}</span>
        {tab.id === 'products' && (categoryIssuesCount > 0 || outOfSyncCount > 0) &&
          <i aria-label="Productos por revisar" title="Productos por revisar" />}
      </button>)}
    </nav>
  );
}
