// @vitest-environment jsdom
// tests/summary.test.jsx — the "Export summary" Excel sheet. The sheet is
// compared with what the REAL dashboard cards show for the same MADE-UP books.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as XLSX from 'xlsx';
import App from '../src/App.jsx';
import CallToday from '../src/components/CallToday.jsx';
import MorningPicture from '../src/components/MorningPicture.jsx';
import Overdue from '../src/components/Overdue.jsx';
import { isStale } from '../src/lib/calc.js';
import { summaryFileName, summaryItems } from '../src/lib/summary.js';
import { inrNumberFormat, summaryWorkbookBytes } from '../src/lib/summary-xlsx.js';

const AS_OF = '2031-03-15';
const bill = (party, ref, pending, dueDate, overdueDays) => ({ date: '2031-01-01', ref, party, opening: pending, pending, dueDate, overdueDays, isTestEntry: false });
const BOOKS = {
  companyId: 'kaveri-agro-traders',
  companyName: 'Kaveri Agro Traders',
  asOfDate: AS_OF,
  readAt: '2031-03-16T06:00:00.000Z',
  voucherTypes: { sales: ['Sales'], receipts: ['Receipt'] },
  bills: [
    bill('Patel Agro', 'P-1', 300, '2031-01-20', 54), // 31-90
    bill('Green Valley Co-op', 'G-1', 20.25, '2031-03-05', 10), // 1-30
    bill('Old Debtor Ltd', 'O-1', 123456789.5, '2030-11-15', 120), // over 90 (crore)
    bill('Ramesh & Sons', 'R-1', 1234567.5, AS_OF, 0), // just crossed (lakh)
    bill('Sita Agro Kendra सीता कृषि केंद्र', 'S-1', 250000, AS_OF, 0), // just crossed
    bill('Sunrise Farms', 'U-1', 75.5, '2031-04-01', null), // not yet due
  ],
  vouchers: [
    { date: AS_OF, type: 'Sales', party: 'Patel Agro', amount: 23600, isTestEntry: false },
    { date: AS_OF, type: 'Sales', party: 'Ramesh & Sons', amount: 1.5, isTestEntry: false },
    { date: AS_OF, type: 'Receipt', party: 'Canara Bank', amount: 12500, isTestEntry: false },
    { date: '2031-03-14', type: 'Sales', party: 'Patel Agro', amount: 999, isTestEntry: false },
  ],
  balances: {
    cash: 8450, cashAccounts: [{ name: 'Main Cash', amount: 8000 }, { name: 'Petty Cash', amount: 450 }],
    banks: [{ name: 'Canara Bank', amount: 300000 }, { name: 'Axis Bank OD', amount: -125000 }], groupTotals: {},
  },
};
const COMPANY = { id: BOOKS.companyId, name: BOOKS.companyName };
const NOW = new Date(2031, 2, 16, 9, 5); // "today" = the day after the as-of date

afterEach(cleanup);

// Sheet -> { rows: [[A, B]...], cell(rowIndex) }
function readSheet(bytes) {
  const wb = XLSX.read(bytes, { type: 'array', cellNF: true, cellStyles: true });
  expect(wb.SheetNames).toEqual(['Summary']);
  const sheet = wb.Sheets.Summary;
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  return { rows, sheet, valueOf: (label) => rows.find((r) => r[0] === label)?.[1], cellOf: (label) => sheet[XLSX.utils.encode_cell({ r: rows.findIndex((r) => r[0] === label), c: 1 })] };
}
const number = (text) => Number(text.replace(/[₹,\s]/g, ''));

test('every money figure in the sheet equals the value the dashboard card shows', () => {
  const sheet = readSheet(summaryWorkbookBytes(summaryItems(BOOKS, COMPANY, NOW)));

  // The real cards, rendered from the same books.
  const { container: morning } = render(<MorningPicture books={BOOKS} />);
  const card = (title) => within(morning).getByRole('heading', { name: title }).closest('section');
  expect(sheet.valueOf("Yesterday's sales")).toBe(number(card("Yesterday's sales").querySelector('.big').textContent));
  expect(sheet.valueOf('Collected')).toBe(number(card('Collected').querySelector('.big').textContent));
  expect(sheet.valueOf('Cash')).toBe(number(card('Cash').querySelector('.big').textContent));
  expect(sheet.valueOf('Bank')).toBe(number(card('Bank').querySelector('tr.total .num').textContent));
  // And they are the figures we expect from the made-up books (so the test cannot pass on two zeros).
  expect(sheet.valueOf("Yesterday's sales")).toBe(23601.5);
  expect(sheet.valueOf('Collected')).toBe(12500);
  expect(sheet.valueOf('Cash')).toBe(8450);
  expect(sheet.valueOf('Bank')).toBe(175000);
  cleanup();

  // Overdue: the "just crossed" line and the three cards.
  render(<Overdue books={BOOKS} onOpenParty={() => {}} />);
  const line = screen.getByRole('button', { name: /Just crossed today/ }).textContent;
  const [, crossedAmount, crossedBills] = line.match(/Just crossed today: (₹[\d,.]+) · (\d+) bills?/);
  expect(sheet.valueOf('Just crossed into overdue: amount')).toBe(number(crossedAmount));
  expect(sheet.valueOf('Just crossed into overdue: bills')).toBe(Number(crossedBills));
  expect(sheet.valueOf('Just crossed into overdue: amount')).toBe(1484567.5);
  for (const label of ['1-30 days late', '31-90 days late', 'Over 90 days late']) {
    const shown = screen.getByRole('region', { name: label }).querySelector('.big').textContent;
    expect(sheet.valueOf(`Overdue: ${label}`)).toBe(number(shown));
  }
  expect(sheet.valueOf('Overdue: Over 90 days late')).toBe(123456789.5);
  cleanup();

  // Call today: the same parties, in the same order, with the same amounts.
  render(<CallToday books={BOOKS} notes={{ notes: [], add: () => {} }} onOpenParty={() => {}} />);
  const shown = [...document.querySelectorAll('.call-table tbody tr')].map((tr) => [tr.cells[0].textContent, number(tr.cells[1].textContent)]);
  expect(shown).toEqual([['Ramesh & Sons', 1234567.5], ['Sita Agro Kendra सीता कृषि केंद्र', 250000]]);
  const start = sheet.rows.findIndex((r) => r[0].startsWith('Call today'));
  expect(sheet.rows[start][0]).toBe('Call today: top 2 parties (just crossed amount)');
  expect(sheet.rows.slice(start + 1)).toEqual(shown);
});

test('the other rows: company, books date, exported on; fresh books have no "old" line', () => {
  const { rows } = readSheet(summaryWorkbookBytes(summaryItems(BOOKS, COMPANY, NOW)));
  expect(rows.slice(0, 3)).toEqual([['Company name', 'Kaveri Agro Traders'], ['Books updated till', '15 Mar 2031'], ['Exported on', '16 Mar 2031, 09:05']]);
  expect(rows.some((r) => String(r[0]).startsWith('Figures are old'))).toBe(false);
});

test('amounts are real numbers with an Indian Excel number format, not text', () => {
  const sheet = readSheet(summaryWorkbookBytes(summaryItems(BOOKS, COMPANY, NOW)));
  const crore = sheet.cellOf('Overdue: Over 90 days late');
  expect(crore.t).toBe('n');
  expect(typeof crore.v).toBe('number');
  expect(XLSX.SSF.format(crore.z, crore.v)).toBe('₹12,34,56,789.50');
  const lakh = sheet.cellOf('Just crossed into overdue: amount');
  expect(XLSX.SSF.format(lakh.z, lakh.v)).toBe('₹14,84,567.50');
  expect(XLSX.SSF.format(sheet.cellOf('Bank').z, 175000)).toBe('₹1,75,000.00');
  expect(XLSX.SSF.format(sheet.cellOf('Cash').z, 8450)).toBe('₹8,450.00');
  expect(sheet.cellOf('Just crossed into overdue: bills')).toMatchObject({ t: 'n', v: 2 });
  // Each size gets its own format, including a negative amount (an overdraft).
  expect(XLSX.SSF.format(inrNumberFormat(1234567), 1234567)).toBe('₹12,34,567.00');
  expect(XLSX.SSF.format(inrNumberFormat(99999), 99999)).toBe('₹99,999.00');
  expect(XLSX.SSF.format(inrNumberFormat(-125000), -125000)).toBe('-₹1,25,000.00');
  expect(XLSX.SSF.format(inrNumberFormat(0), 0)).toBe('₹0.00');
});

test('old books: the "Figures are old" line is the first row; it follows the on-screen rule', () => {
  const old = new Date(2031, 2, 20, 9, 0); // 5 days after the as-of date
  const { rows } = readSheet(summaryWorkbookBytes(summaryItems(BOOKS, COMPANY, old)));
  expect(rows[0][0]).toBe('Figures are old, books updated till 15 Mar 2031');
  expect(rows[1][0]).toBe('Company name');
  // The banner's rule: more than 1 day old is old; 1 day (normal "yesterday") is not.
  expect(isStale(AS_OF, '2031-03-16')).toBe(false);
  expect(isStale(AS_OF, '2031-03-17')).toBe(true);
  expect(summaryItems(BOOKS, COMPANY, new Date(2031, 2, 17, 9, 0))[0].label).toMatch(/^Figures are old/);
  expect(summaryItems(BOOKS, COMPANY, new Date(2031, 2, 16, 9, 0))[0].label).toBe('Company name');
});

test('no bills just crossed: a plain line instead of an empty list', () => {
  const books = { ...BOOKS, bills: BOOKS.bills.filter((b) => b.dueDate !== AS_OF) };
  const { rows } = readSheet(summaryWorkbookBytes(summaryItems(books, COMPANY, NOW)));
  expect(rows.at(-1)).toEqual(['No bills just crossed into overdue', null]);
  expect(rows.find((r) => r[0] === 'Just crossed into overdue: amount')[1]).toBe(0);
});

test('file name: Summary-<company-id>-<as-of-date>.xlsx, only letters, digits, space . _ -', () => {
  expect(summaryFileName('kaveri-agro-traders', AS_OF)).toBe('Summary-kaveri-agro-traders-2031-03-15.xlsx');
  expect(summaryFileName('a/b\\c:d*e?"f<g>h|i', AS_OF)).toBe('Summary-a_b_c_d_e__f_g_h_i-2031-03-15.xlsx');
  expect(summaryFileName('company-ab12cd34 x', AS_OF)).toMatch(/^[A-Za-z0-9 ._-]+$/);
  expect(summaryFileName('', AS_OF)).toBe('Summary-company-2031-03-15.xlsx');
});

// ---------- the button on the page ----------
const respond = (books) => vi.fn(async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(books) }));
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', respond(BOOKS)); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('Export summary sits next to the notes buttons, downloads the named file, and writes no file itself', async () => {
  let blob = null;
  let name = null;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { blob = b; return 'blob:summary'; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { name = this.download; });
  const user = userEvent.setup();
  render(<App />);
  const button = await screen.findByRole('button', { name: 'Export summary' });
  const exportNotes = screen.getByRole('button', { name: 'Export notes' });
  expect(button.parentElement).toBe(exportNotes.parentElement); // same row, same style (no extra class)
  expect(button.className).toBe(exportNotes.className);

  await user.click(button);
  await waitFor(() => expect(name).toBe('Summary-kaveri-agro-traders-2031-03-15.xlsx'));
  expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const { valueOf } = readSheet(new Uint8Array(await blob.arrayBuffer()));
  expect(valueOf('Company name')).toBe('Kaveri Agro Traders');
  expect(valueOf('Cash')).toBe(8450);
  expect(await screen.findByText(/Saved Summary-kaveri-agro-traders-2031-03-15.xlsx to your browser's Downloads folder/)).toBeTruthy();
});

test('the demo company has no books, so no Export summary button', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('button', { name: 'Export summary' });
  await user.selectOptions(screen.getByLabelText(/Company/), 'test-traders');
  expect(screen.queryByRole('button', { name: 'Export summary' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Export notes' })).toBeTruthy(); // notes buttons unchanged
});
