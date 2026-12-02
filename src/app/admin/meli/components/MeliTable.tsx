'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Table, type TableProps } from 'antd';
import type { ColumnType } from 'antd/es/table';

interface Props<T extends object> extends TableProps<T> {
  primaryFields: string[];
}

// Keep the same actions, formatters and pagination in both layouts.
export default function MeliTable<T extends object>({ columns = [], primaryFields, ...props }: Props<T>) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (!wrapper.current) return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 700));
    observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, []);

  const fields = columns.filter((c): c is ColumnType<T> => !('children' in c));
  function field(column: ColumnType<T>, row: T, index: number) {
    const value = row[column.dataIndex as keyof T];
    const content = column.render ? column.render(value, row, index) : value;
    return <div className="meli-field" key={column.key}>
      <dt>{String(column.title)}</dt><dd>{content as ReactNode}</dd>
    </div>;
  }
  const cards: ColumnType<T>[] = [{
    key: 'record',
    render: (_, row, index) => {
      const [first, ...rest] = fields;
      const main = rest.filter(c => primaryFields.includes(String(c.key)));
      const more = rest.filter(c => !primaryFields.includes(String(c.key)));
      return <article className="meli-record">
        <dl className="meli-record-title">{field(first, row, index)}</dl>
        <dl className="meli-record-fields">{main.map(c => field(c, row, index))}</dl>
        {more.length > 0 && <details onClick={e => e.stopPropagation()}>
          <summary>Más información</summary>
          <dl className="meli-record-fields">{more.map(c => field(c, row, index))}</dl>
        </details>}
      </article>;
    },
  }];
  return <div ref={wrapper} className={compact ? 'meli-table meli-cards' : 'meli-table'}>
    <Table<T> {...props} columns={compact ? cards : columns} showHeader={!compact}
      scroll={compact ? undefined : props.scroll} sticky={compact ? false : props.sticky} />
  </div>;
}
