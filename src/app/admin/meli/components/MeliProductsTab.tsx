'use client';

import React from 'react';
import {
  Button,
  Card,
  Dropdown,
  Select,
  Typography,
  Input,
  Alert,
} from 'antd';
import {
  ApiOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
  MoreOutlined,
  SyncOutlined,
  AimOutlined,
} from '@ant-design/icons';
import MeliTable from './MeliTable';
import { SyncErrors, type SyncFailure } from './syncFeedback';
import type { ColumnsType } from 'antd/es/table';
import type { MeliSyncFilter } from '@/lib/meli/listingStatus';
import type {
  MeliStatus,
  ListingRow,
  ListingsSummary,
} from '../types';

const { Paragraph } = Typography;

const FILTER_OPTIONS: { value: MeliSyncFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'synced', label: 'Sincronizados' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'out_of_sync', label: 'Con cambios' },
  { value: 'issues', label: 'Con alertas' },
  { value: 'category_issue', label: 'Revisar categoría' },
];

interface MeliProductsTabProps {
  status: MeliStatus | null;
  handleRefreshLiveStatus: () => Promise<void>;
  refreshingStatus: boolean;
  summary: ListingsSummary | null;
  outOfSyncCount: number;
  filteredListings: ListingRow[];
  syncFilter: MeliSyncFilter;
  setSyncFilter: (value: MeliSyncFilter) => void;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  columns: ColumnsType<ListingRow>;
  syncingAll: boolean;
  syncingPending: boolean;
  runBulkSync: (onlyPending: boolean) => Promise<void>;
  syncErrors: SyncFailure[];
  clearSyncErrors: () => void;
  openSheet: (key: string) => void;
  onListingClick: (productId: string) => void;
}

export default function MeliProductsTab({
  status,
  handleRefreshLiveStatus,
  refreshingStatus,
  summary,
  outOfSyncCount,
  filteredListings,
  syncFilter,
  setSyncFilter,
  searchTerm,
  setSearchTerm,
  columns,
  syncingAll,
  syncingPending,
  runBulkSync,
  syncErrors,
  clearSyncErrors,
  openSheet,
  onListingClick,
}: MeliProductsTabProps) {
  const counts = summary && [summary.total, summary.synced, summary.pending, summary.outOfSync, summary.issues, summary.categoryIssues ?? 0];
  const icons = [<ApiOutlined key="all" />, <CheckCircleOutlined key="synced" />, <SyncOutlined key="pending" />,
    <ReloadOutlined key="changes" />, <CloseCircleOutlined key="issues" />, <AimOutlined key="category" />];
  const categoryIssuesCount = summary?.categoryIssues ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {counts && <div className="meli-filters" role="group" aria-label="Filtrar productos por estado">
        {FILTER_OPTIONS.map((option, i) => <button key={option.value} type="button" aria-pressed={syncFilter === option.value}
          onClick={() => setSyncFilter(option.value)}><span>{icons[i]}{option.label}</span><strong>{counts[i]}</strong></button>)}
      </div>}

      {/* Category Issue Banner if any */}
      {categoryIssuesCount > 0 && syncFilter !== 'category_issue' && (
        <Alert
          type="warning"
          showIcon
          message={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-amber-900">
                Hay {categoryIssuesCount} producto(s) en secciones de Mercado Libre que requieren corrección
              </span>
              <Button
                size="small"
                type="primary"
                className="bg-amber-600 hover:bg-amber-700 text-xs font-semibold"
                onClick={() => setSyncFilter('category_issue')}
              >
                Ver productos a corregir
              </Button>
            </div>
          }
          description="Algunos repuestos de moto quedaron clasificados en carros, maquinaria o en una categoría ajena. Puedes reasignarlos rápidamente haciendo clic en su etiqueta de categoría."
          className="border-amber-300"
        />
      )}

      <SyncErrors errors={syncErrors} clear={clearSyncErrors} openSheet={openSheet} />

      {/* ── Catálogo de productos ── */}
      <Card
        className="shadow-sm border-slate-200"
        title={<span className="text-lg font-bold text-slate-800">Catálogo de productos</span>}
        extra={
          <>
          <div className="meli-actions-mobile">
            <Button type="primary" icon={<SyncOutlined />} loading={syncingPending}
              disabled={!status?.connected || syncingAll} onClick={() => runBulkSync(true)}>Sincronizar pendientes</Button>
            <Dropdown trigger={['click']} menu={{ items: [
              { key: 'refresh', label: 'Consultar estados en MeLi', icon: <ReloadOutlined />, disabled: !status?.connected || refreshingStatus },
              { key: 'sync', label: 'Sincronizar todos', icon: <SyncOutlined />, disabled: !status?.connected || syncingAll || syncingPending },
            ], onClick: ({ key }) => { if (key === 'refresh') void handleRefreshLiveStatus(); else void runBulkSync(false); } }}>
              <Button aria-label="Más acciones del catálogo" loading={refreshingStatus || syncingAll} icon={<MoreOutlined />} />
            </Dropdown>
          </div>
          <div className="meli-actions-desktop flex flex-wrap gap-2 justify-end">
            <Button
              icon={<ReloadOutlined spin={refreshingStatus} />}
              loading={refreshingStatus}
              disabled={!status?.connected}
              onClick={handleRefreshLiveStatus}

            >
              Consultar MeLi
            </Button>
            <Button
              icon={<SyncOutlined spin={syncingPending} />}
              loading={syncingPending}
              disabled={!status?.connected || syncingAll}
              onClick={() => runBulkSync(true)}
            >
              Sincronizar pendientes
            </Button>
            <Button
              type="primary"
              icon={<SyncOutlined spin={syncingAll} />}
              loading={syncingAll}
              disabled={!status?.connected || syncingPending}
              onClick={() => runBulkSync(false)}
              className="bg-blue-600 hover:bg-blue-700 font-semibold"
            >
              Sincronizar todos
            </Button>
          </div>
          </>
        }
      >
        {!status?.connected && (
          <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-lg border border-red-100 flex items-center gap-2 text-sm">
            <ApiOutlined />
            <span>
              Debes conectar tu cuenta en la pestaña <strong>Configuración MeLi</strong> para sincronizar.
            </span>
          </div>
        )}

        {outOfSyncCount > 0 && (
          <Paragraph type="warning" className="!mb-3 text-sm">
            Hay {outOfSyncCount} producto(s) con cambios en la tienda que aún no se reflejan en MeLi.
          </Paragraph>
        )}

        <div className="flex flex-col md:flex-row gap-3 mb-4 items-start md:items-center justify-between">
          {counts ? <span className="meli-result-count" aria-live="polite">{filteredListings.length} productos</span> :
            <Select aria-label="Estado de sincronización" value={syncFilter} options={FILTER_OPTIONS} onChange={setSyncFilter} />}
          <Input.Search
            value={searchTerm}
            aria-label="Buscar productos"
            placeholder="Buscar por nombre, ID MeLi o categoría..."
            allowClear
            onSearch={setSearchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full md:max-w-xs"
          />
        </div>

        <MeliTable
          primaryFields={['meliPrice', 'syncState', 'actions']}
          dataSource={filteredListings}
          columns={columns}
          rowKey="productId"
          locale={{ emptyText: searchTerm || syncFilter !== 'all' ? 'No hay productos que coincidan con estos filtros.' : 'El catálogo aún no tiene productos.' }}
          size="small"
          pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} productos` }}
          scroll={{ x: 1050 }}
          onRow={(record) => ({
            onClick: () => onListingClick(record.productId),
            style: { cursor: 'pointer' },
          })}
        />
      </Card>
    </div>
  );
}
