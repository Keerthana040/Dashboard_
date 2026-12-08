// tests/convert.test.js — the converter (scripts/lib/convert-lib.js) on a
// small MADE-UP export set written by tests/helpers/tally-exports.js.
// No private books are read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { convertExports } from '../scripts/lib/convert-lib.js';
import { ConvertError } from '../scripts/lib/convert-error.js';
import { DEFAULT_SETTINGS, checkSettings, loadSettings, mergeSettings } from '../scripts/lib/settings.js';
import { sanityChecks } from '../scripts/lib/sanity.js';
import { DEFAULT_VOUCHER_TYPES, morningPicture, overdueOverview } from '../src/lib/calc.js';
import { AS_OF, CO, VOUCHERS, tempDir, writeExports } from './helpers/tally-exports.js';

const dirs = [];
const fresh = (opts) => { const d = tempDir(); dirs.push(d); return writeExports(d, opts); };
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });

const settings = (extra = {}) => checkSettings(mergeSettings(DEFAULT_SETTINGS, extra));
const run = (dataDir, extra) => convertExports({ dataDir, settings: settings(extra), now: new Date('2031-03-16T06:00:00Z') });
const failsWith = (fn, re) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  expect(err).toBeInstanceOf(ConvertError);
  expect(err.message).toMatch(re);
  return err.message;
};

describe('a good export set', () => {
  test('company, dates, voucher types, cash and banks come from the files', () => {
    const { books, warnings, voucherTypesFound, garbled } = run(fresh(), {
      testEntries: { billRefs: ['KAT-002'], vouchers: [{ party: 'Test Party', narrationPattern: '^trial \\d+$' }] },
      foreignCurrencyAccounts: ['Dollar Account'],
    });
    expect(books.companyName).toBe(CO);
    expect(books.companyId).toBe('kaveri-agro-traders');
    expect(books.asOfDate).toBe(AS_OF);
    expect(books.periodEnd).toBe(AS_OF);
    expect(books.dayBookPeriod).toEqual({ start: '2031-03-01', end: AS_OF });
    expect(warnings).toEqual([]);
    expect(garbled).toEqual([]);
    expect(voucherTypesFound).toEqual([['Sales', 4], ['Payment', 1], ['Receipt', 1]]);
    expect(books.voucherTypes).toEqual({ sales: ['Sales'], receipts: ['Receipt'] });
    // Cash = Cash-in-Hand group total, with its ledgers listed (none is called "Cash").
    expect(books.balances.cash).toBe(8450);
    expect(books.balances.cashAccounts).toEqual([{ name: 'Main Cash', amount: 8000 }, { name: 'Petty Cash', amount: 450 }]);
    expect(books.balances.banks.map((b) => [b.name, b.amount])).toEqual([['Canara Bank', 300000], ['Dollar Account', 40000], ['Axis Bank OD', -125000]]);
    expect(books.balances.banks.find((b) => b.name === 'Dollar Account').note).toMatch(/Foreign-currency/);
    // Test entries from settings are labelled, never removed.
    expect(books.bills.filter((b) => b.isTestEntry).map((b) => b.ref)).toEqual(['KAT-002']);
    expect(books.vouchers.filter((v) => v.isTestEntry).map((v) => v.number)).toEqual(['S-4']);
    // Not yet due: blank days overdue is kept as null.
    expect(books.bills.find((b) => b.ref === 'KAT-006')).toMatchObject({ dueDate: '2031-03-25', overdueDays: null });
  });

  test('the dashboard figures and every sanity check work on it', () => {
    const { books } = run(fresh());
    const mp = morningPicture(books);
    expect(mp.sales).toMatchObject({ total: 23601, count: 2 });
    expect(mp.collected).toMatchObject({ total: 12500, count: 1 });
    expect(mp.cash).toBe(8450);
    const od = overdueOverview(books);
    expect(od.notYetDue).toMatchObject({ total: 7000, billCount: 1, partyCount: 1 });
    expect(od.allTotal).toBe(od.totalPending);
    expect(sanityChecks(books).map((c) => [c.label, c.status])).toEqual([
      ["Bills: pending adds up to Tally's total line", 'PASS'],
      ["Bills: opening adds up to Tally's total line", 'PASS'],
      ['Banks add up to the "Bank Accounts" group total', 'PASS'],
      ['Cash ledgers add up to the "Cash-in-Hand" group total', 'PASS'],
      ["Each party's bills add up to its total", 'PASS'],
      ['Overdue groups + not yet due + just crossed = total pending', 'PASS'],
      ['Day Book sales for the as-of month = Sales Register month', 'PASS'],
    ]);
  });
});

describe('loud failures', () => {
  test('missing data folder', () => {
    failsWith(() => run(path.join(tempDir(), 'no-such-folder')), /Data folder not found: .*no-such-folder[\s\S]*Bills\.xlsx, DayBook\.xlsx, GrpSum\.xlsx, sales-register\.xlsx/);
  });

  test('missing files are all named at once', () => {
    const msg = failsWith(() => run(fresh({ omit: ['DayBook.xlsx', 'GrpSum.xlsx'] })), /Missing in /);
    const first = msg.split('\n')[0];
    expect(first).toMatch(/: DayBook\.xlsx, GrpSum\.xlsx$/);
    expect(first).not.toContain('Bills.xlsx');
  });

  test('a renamed Day Book "Debit Amount" heading stops the converter (no silent empty amounts)', () => {
    const head = ['Date', 'Particulars', '', '', '', '', 'Vch Type', 'Vch No.', 'Debit Amt', 'Credit Amount'];
    failsWith(() => run(fresh({ dayBookHeadings: head })), /DayBook\.xlsx: column "Debit Amount" missing \(headings found: .*"Debit Amt"/);
  });

  test('a missing "Credit Amount" heading too', () => {
    const head = ['Date', 'Particulars', '', '', '', '', 'Vch Type', 'Vch No.', 'Debit Amount', ''];
    failsWith(() => run(fresh({ dayBookHeadings: head })), /column "Credit Amount" missing/);
  });

  test('a Group Summary without the Debit / Credit row', () => {
    failsWith(() => run(fresh({ noDebitRow: true })), /GrpSum\.xlsx: no "Debit" \/ "Credit" row/);
  });

  test('exports from different companies', () => {
    const msg = failsWith(() => run(fresh({ company: { groupSummary: 'Other Company Ltd' } })), /do not have the same company name/);
    expect(msg).toContain('GrpSum.xlsx: Other Company Ltd');
    expect(msg).toContain(`Bills.xlsx: ${CO}`);
  });

  test('exports for different period ends', () => {
    const msg = failsWith(() => run(fresh({ period: { salesRegister: '1-Mar-31 to 31-Mar-31' } })), /do not have the same period end date/);
    expect(msg).toContain('sales-register.xlsx: 2031-03-31');
  });

  test('bad settings are refused with every problem listed', () => {
    const msg = failsWith(() => checkSettings(mergeSettings(DEFAULT_SETTINGS, { voucherTypes: { sales: [] }, files: { bills: '' } })), /^Settings problem:/);
    expect(msg).toContain('"voucherTypes.sales" must be a list');
    expect(msg).toContain('"files.bills" must be a file name');
  });
});

describe('voucher types from settings', () => {
  const custom = VOUCHERS.map((v) => (v[2] === 'Sales' ? [v[0], v[1], 'Tax Invoice', ...v.slice(3)] : v));

  test('default settings: no voucher matches -> warning naming the types found, but no failure', () => {
    const { books, warnings } = run(fresh({ vouchers: custom }));
    expect(warnings.join('\n')).toMatch(/No Day Book voucher has a type counted as sales \(Sales\)\. Types found: Tax Invoice \(4\)/);
    expect(morningPicture(books).sales.total).toBe(0);
  });

  test('settings name the custom type: counted, no warning', () => {
    const { books, warnings } = run(fresh({ vouchers: custom }), { voucherTypes: { sales: ['Tax Invoice'] } });
    expect(warnings).toEqual([]);
    expect(books.voucherTypes).toEqual({ sales: ['Tax Invoice'], receipts: ['Receipt'] });
    expect(morningPicture(books).sales).toMatchObject({ total: 23601, count: 2 });
  });

  test('receipts exist but none on the as-of date -> "total 0" warning', () => {
    const moved = VOUCHERS.map((v) => (v[2] === 'Receipt' ? ['2031-03-14', ...v.slice(1)] : v));
    const { warnings } = run(fresh({ vouchers: moved }));
    expect(warnings.join('\n')).toMatch(/Receipts on 2031-03-15 total 0/);
  });

  test('settings.json in the repo holds the same defaults as the code', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const committed = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
    expect(committed.voucherTypes).toEqual(DEFAULT_VOUCHER_TYPES);
    expect(mergeSettings(DEFAULT_SETTINGS, committed)).toEqual(DEFAULT_SETTINGS);
    expect(() => loadSettings(path.join(root, 'no-such-root'))).not.toThrow();
  });
});
