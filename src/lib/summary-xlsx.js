// src/lib/summary-xlsx.js
// Turns the summary items into an .xlsx workbook with one sheet, "Summary",
// using the same Excel library as the notes export (SheetJS "xlsx").
// Runs in the browser (and in tests); nothing is sent anywhere.
// Amounts are real NUMBER cells; the ₹ and the lakh / crore commas come
// from the cell's Excel number format, so the cells stay numbers.
import * as XLSX from 'xlsx';

// Excel number formats with Indian grouping (12,34,567.00). A format cannot
// change its grouping with the size of the number, so the format is picked by
// the size of THIS number (a minus sign, if any, is put in front by Excel).
const INR_FORMATS = [
  [1e7, '"₹"##\\,##\\,##\\,##0.00'], // crore and above: ₹12,34,56,789.50
  [1e5, '"₹"##\\,##\\,##0.00'], // lakh:           ₹12,34,567.00
  [0, '"₹"#,##0.00'], // below a lakh:    ₹99,999.00
];
export function inrNumberFormat(amount) {
  const size = Math.abs(amount);
  return INR_FORMATS.find(([min]) => size >= min)[1];
}

export function buildSummaryWorkbook(items) {
  const sheet = XLSX.utils.aoa_to_sheet(items.map((i) => [i.label, i.value]));
  items.forEach((item, row) => {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: 1 })];
    if (!cell || item.value === null) return;
    if (item.kind === 'money') {
      cell.t = 'n';
      cell.v = Math.round(item.value * 100) / 100;
      cell.z = inrNumberFormat(cell.v);
    } else if (item.kind === 'count') {
      cell.t = 'n';
      cell.z = '0';
    } else {
      cell.t = 's';
      cell.v = String(item.value);
    }
  });
  sheet['!cols'] = [{ wch: 56 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Summary');
  return wb;
}

// Bytes of the .xlsx file.
export function summaryWorkbookBytes(items) {
  return XLSX.write(buildSummaryWorkbook(items), { bookType: 'xlsx', type: 'array', cellStyles: true });
}
