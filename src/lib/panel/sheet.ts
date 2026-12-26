import type { Workbook } from 'exceljs';

export type Column<T> = { name: string; width: number; format?: string; value: (item: T) => string | number | Date | null };
export const MONEY = '"$" #,##0';

/** An empty file. The library weighs more than any screen: it arrives when somebody asks for one. */
export async function newBook(): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs');
  return new ExcelJS.Workbook();
}

/** One row for each thing. The names stay on top, where Excel also filters. */
export function addSheet<T>(book: Workbook, name: string, columns: Column<T>[], items: T[]) {
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(({ width, format }) => ({ width, ...(format && { style: { numFmt: format } }) }));
  sheet.addRow(columns.map((column) => column.name)).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2A66' } };
  });
  for (const item of items) sheet.addRow(columns.map(({ value }) => value(item)));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}
