'use client';

import React from 'react';
import {
  AppstoreOutlined,
  TagsOutlined,
  DollarCircleOutlined,
  LineChartOutlined,
  SettingOutlined,
  FormOutlined,
  CustomerServiceOutlined,
  NotificationOutlined,
  FundOutlined,
  ToolOutlined,
} from '@ant-design/icons';

export type MeliTabId = 'control' | 'products' | 'fixes' | 'combos' | 'sales' | 'net' | 'config' | 'sheets' | 'service' | 'campaigns' | 'plan';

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
  { id: 'control', label: 'Control', icon: <LineChartOutlined /> },
  { id:'plan', label:'Plan', icon:<FundOutlined /> },
  { id: 'products', label: 'Productos', icon: <AppstoreOutlined /> },
  { id: 'fixes', label: 'Corregir', icon: <ToolOutlined /> },
  { id: 'combos', label: 'Combos', icon: <TagsOutlined /> },
  { id: 'sales', label: 'Ventas', icon: <DollarCircleOutlined /> },
  { id: 'net', label: 'Reporte', icon: <LineChartOutlined /> },
  { id: 'sheets', label: 'Fichas', icon: <FormOutlined /> },
  { id: 'service', label: 'Atención', icon: <CustomerServiceOutlined /> },
  { id: 'campaigns', label: 'Campañas', icon: <NotificationOutlined /> },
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
        {(tab.id === 'products' ? outOfSyncCount : tab.id === 'fixes' ? categoryIssuesCount : 0) > 0 &&
          <i aria-label={'Hay pendientes en ' + tab.label} title={'Hay pendientes en ' + tab.label} />}
      </button>)}
    </nav>
  );
}
