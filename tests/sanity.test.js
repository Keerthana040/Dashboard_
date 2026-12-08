// tests/sanity.test.js — the "Sanity checks" block printed by npm run convert
// (scripts/lib/sanity.js), on small MADE-UP books. No typed-in numbers.
import { expect, test } from 'vitest';
import { sanityChecks } from '../scripts/lib/sanity.js';

const AS_OF = '2031-03-15';
const bill = (party, pending, dueDate, overdueDays) => ({ party, pending, opening: pending, dueDate, overdueDays, ref: `${party}-${pending}` });

function books(change = {}) {
  const base = {
    asOfDate: AS_OF,
    dayBookPeriod: { start: '2031-03-01', end: AS_OF },
    voucherTypes: { sales: ['Sales'], receipts: ['Receipt'] },
    bills: [
      bill('Asha', 100.1, '2031-01-01', 73), bill('Asha', 50, AS_OF, 0),
      bill('Bala', 20.2, '2031-03-01', 14), bill('Bala', 9.7, '2031-04-01', null), // not yet due
    ],
    billsTotalRowFromTally: { pending: 180, opening: 180 },
    balances: {
      cash: 500, cashAccounts: [{ name: 'Main Cash', amount: 450 }, { name: 'Petty Cash', amount: 50 }],
      banks: [{ name: 'Bank A', amount: 1000.5 }, { name: 'Bank B OD', amount: -200.25 }],
      groupTotals: { 'Cash-in-Hand': 500, 'Bank Accounts': 800.25 },
    },
    vouchers: [
      { type: 'Sales', date: '2031-03-02', amount: 70 }, { type: 'Sales', date: AS_OF, amount: 30.5 },
      { type: 'Receipt', date: AS_OF, amount: 999 }, { type: 'Sales', date: '2031-02-27', amount: 5 },
    ],
    salesRegister: { months: [{ month: 'February', amount: 5 }, { month: 'March', amount: 100.5 }], grandTotal: 105.5 },
  };
  return { ...base, ...change };
}
const status = (b) => Object.fromEntries(sanityChecks(b).map((c) => [c.label, c.status]));
const detail = (b, start) => sanityChecks(b).find((c) => c.label.startsWith(start)).detail;

test('consistent books: every check passes', () => {
  expect(Object.values(status(books()))).toEqual(['PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS']);
  expect(detail(books(), 'Overdue groups')).toContain('not yet due 9.70');
});

test('bills not adding up to Tally\'s total line -> WARNING with the difference', () => {
  const b = books({ billsTotalRowFromTally: { pending: 181, opening: 180 } });
  expect(status(b)["Bills: pending adds up to Tally's total line"]).toBe('WARNING');
  expect(detail(b, 'Bills: pending')).toContain('difference 1.00');
  expect(status(books({ billsTotalRowFromTally: null }))["Bills: pending adds up to Tally's total line"]).toBe('WARNING');
});

test('banks or cash ledgers not adding up to their group total -> WARNING', () => {
  const b = books();
  b.balances = { ...b.balances, groupTotals: { 'Cash-in-Hand': 499, 'Bank Accounts': 800 } };
  const s = status(b);
  expect(s['Banks add up to the "Bank Accounts" group total']).toBe('WARNING');
  expect(s['Cash ledgers add up to the "Cash-in-Hand" group total']).toBe('WARNING');
});

test('a due bill with no days overdue from Tally -> the "everything adds up" check warns', () => {
  const b = books();
  b.bills = [...b.bills, bill('Chetan', 1, '2031-02-01', null)];
  b.billsTotalRowFromTally = { pending: 181, opening: 181 };
  expect(status(b)['Overdue groups + not yet due + just crossed = total pending']).toBe('WARNING');
  expect(detail(b, 'Overdue groups')).toContain('1 bills are already due but Tally gave no days overdue');
});

test('Sales Register month: mismatch WARNING, missing month SKIP, partial Day Book SKIP', () => {
  const lab = 'Day Book sales for the as-of month = Sales Register month';
  expect(status(books({ salesRegister: { months: [{ month: 'March', amount: 100 }] } }))[lab]).toBe('WARNING');
  expect(status(books({ salesRegister: { months: [{ month: 'February', amount: 5 }] } }))[lab]).toBe('SKIP');
  expect(status(books({ dayBookPeriod: { start: '2031-03-10', end: AS_OF } }))[lab]).toBe('SKIP');
  // Only the voucher types counted as sales.
  const custom = books({ voucherTypes: { sales: ['Tax Invoice'], receipts: ['Receipt'] } });
  expect(status(custom)[lab]).toBe('WARNING');
});
