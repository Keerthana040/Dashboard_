// src/lib/notes-xlsx.js
// Turns notes into an .xlsx workbook and back, with SheetJS ("xlsx").
// Runs in the browser (and in tests); nothing is sent to any server.
// The Excel file is only a transfer format: notes live in localStorage.
import * as XLSX from 'xlsx';
import { notesToRows } from './notes.js';

// Build the workbook for one company's notes. Every cell is text, so dates
// stay exactly "YYYY-MM-DD HH:mm" and Hindi is stored as Unicode.
export function buildNotesWorkbook(companyName, notes) {
  const rows = notesToRows(companyName, notes);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  // Force every non-empty cell to text (an id like "123" must stay text).
  for (const addr of Object.keys(sheet)) {
    if (addr[0] === '!') continue;
    const cell = sheet[addr];
    cell.t = 's';
    cell.v = String(cell.v);
  }
  sheet['!cols'] = [{ wch: 38 }, { wch: 18 }, { wch: 34 }, { wch: 11 }, { wch: 60 }, { wch: 17 }, { wch: 17 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Notes');
  return wb;
}

// Bytes of the .xlsx file (Uint8Array-like ArrayBuffer).
export function notesWorkbookBytes(companyName, notes) {
  return XLSX.write(buildNotesWorkbook(companyName, notes), { bookType: 'xlsx', type: 'array' });
}

// Read the first sheet of an .xlsx file into rows of cell values.
export function readNotesFile(bytes) {
  const wb = XLSX.read(bytes, { type: 'array' });
  const first = wb.SheetNames[0];
  if (!first) return [];
  return XLSX.utils.sheet_to_json(wb.Sheets[first], { header: 1, raw: true, defval: '', blankrows: true });
}
