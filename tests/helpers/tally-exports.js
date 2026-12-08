// tests/helpers/tally-exports.js
// Writes a small, MADE-UP set of the four Tally exports (same layout as
// TallyPrime's Excel export) into a folder, for the converter tests.
// Every name, date and amount here is invented.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';

export const CO = 'Kaveri Agro Traders';
export const PERIOD = '1-Mar-31 to 15-Mar-31';
export const AS_OF = '2031-03-15';

export const serial = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);

export function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tally-test-'));
}

function save(dir, file, sheet, rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  fs.writeFileSync(path.join(dir, file), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

// Bills with credit days; one due on the as-of date, one not yet due.
export const BILLS = [
  // date, ref, party, opening, pending, due, overdue by days (text, as Tally)
  ['2030-11-05', 'KAT-001', 'Sunrise Farms', 50000, 42000.5, '2030-11-15', '120'],
  ['2031-01-10', 'KAT-002', 'Patel Agro', 30000, 30000, '2031-01-29', '45'],
  ['2031-02-20', 'KAT-003', 'Green Valley Co-op', 18000.25, 18000.25, '2031-03-05', '10'],
  ['2031-02-28', 'KAT-004', 'Ramesh & Sons', 25000, 12500, '2031-03-15', '0'],
  ['2031-03-01', 'KAT-005', 'Sita Agro Kendra सीता कृषि केंद्र', 9999.99, 9999.99, '2031-03-15', '0'],
  ['2031-03-10', 'KAT-006', 'Sunrise Farms', 7000, 7000, '2031-03-25', ''],
];

// [date, first-line ledger, type, number, amount, other ledger, narration]
export const VOUCHERS = [
  ['2031-03-01', 'Patel Agro', 'Sales', 'S-1', 11800, 'Sales GST 18%', 'Invoice S-1'],
  ['2031-03-14', 'Ramesh & Sons', 'Sales', 'S-2', 5900, 'Sales GST 18%', null],
  ['2031-03-15', 'Sunrise Farms', 'Sales', 'S-3', 23600, 'Sales GST 18%', 'Invoice S-3'],
  ['2031-03-15', 'Test Party', 'Sales', 'S-4', 1, 'Sales GST 18%', 'trial 1'],
  ['2031-03-15', 'Canara Bank', 'Receipt', 'R-1', 12500, 'Ramesh & Sons', 'NEFT'],
  ['2031-03-15', 'Electricity', 'Payment', 'P-1', 3200, 'Main Cash', null],
];

// opts lets one test change one thing: company / period per file, headings,
// voucher types, a missing Debit row, files left out.
export function writeExports(dir, opts = {}) {
  const co = (f) => opts.company?.[f] ?? CO;
  const period = (f) => opts.period?.[f] ?? PERIOD;
  const skip = new Set(opts.omit ?? []);
  const bills = opts.bills ?? BILLS;
  const vouchers = opts.vouchers ?? VOUCHERS;

  if (!skip.has('Bills.xlsx')) {
    const rows = [
      [co('bills')], ['Bills Receivable'], [period('bills')], ['Pending Bills'],
      ['Date', 'Ref. No.', "Party's Name", 'Opening', 'Pending', 'Due on', 'Overdue'],
      ['', '', '', 'Amount', 'Amount', '', 'by days'],
      ...bills.map(([d, r, p, o, pe, du, od]) => [serial(d), r, p, o, pe, serial(du), od]),
    ];
    const sum = (i) => Math.round(bills.reduce((a, b) => a + b[i] * 100, 0)) / 100;
    rows.push([null, '', '', sum(3), opts.billsTotalPending ?? sum(4), '', '']);
    save(dir, 'Bills.xlsx', 'Bills Receivable', rows);
  }

  if (!skip.has('DayBook.xlsx')) {
    const head = opts.dayBookHeadings ?? ['Date', 'Particulars', '', '', '', '', 'Vch Type', 'Vch No.', 'Debit Amount', 'Credit Amount'];
    const rows = [[co('dayBook')], ['Day Book'], [period('dayBook')], head, ['', '', '', '', '', '', '', '', 'Inwards Qty', 'Outwards Qty']];
    for (const [date, party, type, no, amount, other, narr] of vouchers) {
      rows.push([serial(date), party, '', '', '', '', type, no, amount, null]);
      rows.push(['', other, '', '', '', '', '', '', null, amount]);
      if (narr) rows.push([null, narr, null, null, null, null, null, null, null, null]);
    }
    save(dir, 'DayBook.xlsx', 'Day Book', rows);
  }

  if (!skip.has('GrpSum.xlsx')) {
    const rows = [
      [co('groupSummary')], ['Bank Accounts'], ['Group Summary'], [period('groupSummary')], ['', 'Bank Accounts'], ['', co('groupSummary')],
      ['Particulars', period('groupSummary')], ['', 'Closing Balance'],
      ...(opts.noDebitRow ? [] : [['', 'Debit', 'Credit']]),
      ['Cash-in-Hand', 8450], ['Main Cash', 8000], ['Petty Cash', 450],
      ['Bank Accounts', 215000], ['Canara Bank', 300000], ['Dollar Account', 40000], ['Axis Bank OD', null, 125000],
      ['Grand Total', 223450],
    ];
    save(dir, 'GrpSum.xlsx', 'Bank Accounts', rows);
  }

  if (!skip.has('sales-register.xlsx')) {
    const march = opts.registerMarch ?? 41301;
    save(dir, 'sales-register.xlsx', 'Sales Register', [
      [co('salesRegister')], ['Sales Register'], ['Monthly Summary'], [period('salesRegister')], ['', 'Sales'], ['', co('salesRegister')],
      ['Particulars', period('salesRegister')], ['', 'Transactions', null, 'Closing'], ['', 'Debit', 'Credit', 'Balance'],
      ['March', null, march, march], ['Grand Total', null, march, march],
    ]);
  }
  return dir;
}
