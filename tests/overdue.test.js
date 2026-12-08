// tests/overdue.test.js — the Overdue buckets, dots and call list
// (src/lib/calc.js), on small made-up bills. No private books needed.
import { expect, test } from 'vitest';
import { callList, lateLevel, lateText, overdueOverview, rankParties } from '../src/lib/calc.js';
import { LATE_LIMITS, OVERDUE_BUCKETS } from '../src/lib/overdue-rules.js';

const AS_OF = '2031-03-15';
// overdueDays 0 means due on the as-of date (just crossed), as in the books.
const bill = (party, pending, overdueDays, ref = `${party}-${overdueDays}-${pending}`) => ({
  date: overdueDays === 0 ? AS_OF : '2031-01-10',
  dueDate: overdueDays === 0 ? AS_OF : '2031-01-10',
  ref, party, opening: pending, pending, overdueDays, isTestEntry: false,
});

const BILLS = [
  bill('Alpha', 100.10, 0), bill('Alpha', 50, 1), bill('Alpha', 0.2, 200),
  bill('Beta', 300, 0), bill('Beta', 0.1, 30),
  bill('Gamma', 200.05, 31), bill('Gamma', 10, 90),
  bill('Delta', 75, 91),
  bill('Echo', 1, 0),
];
const books = { asOfDate: AS_OF, bills: BILLS };

test('thresholds come from one constants file and the buckets do not overlap', () => {
  expect(LATE_LIMITS).toEqual({ yellowMax: 30, orangeMax: 90 });
  expect(OVERDUE_BUCKETS.map((b) => [b.minDays, b.maxDays])).toEqual([[1, 30], [31, 90], [91, Infinity]]);
});

test('bills land in the right bucket at the edges (1, 30, 31, 90, 91)', () => {
  const o = overdueOverview(books);
  const days = (i) => o.buckets[i].bills.map((b) => b.overdueDays).sort((a, b) => a - b);
  expect(days(0)).toEqual([1, 30]);
  expect(days(1)).toEqual([31, 90]);
  expect(days(2)).toEqual([91, 200]);
});

test('bucket totals, counts, and buckets + just crossed = everything (to the paisa)', () => {
  const o = overdueOverview(books);
  expect(o.buckets.map((b) => [b.total, b.billCount, b.partyCount])).toEqual([
    [50.1, 2, 2], // Alpha 50 + Beta 0.10
    [210.05, 2, 1], // Gamma 200.05 + 10
    [75.2, 2, 2], // Delta 75 + Alpha 0.20
  ]);
  expect(o.crossed).toMatchObject({ total: 401.1, billCount: 3, partyCount: 3 });
  expect(o.bucketsTotal).toBe(335.35);
  expect(o.bucketsBillCount).toBe(6);
  expect(o.allTotal).toBe(736.45);
  expect(o.allBillCount).toBe(BILLS.length);
  expect(o.unplacedBills).toEqual([]);
});

test('top 5: biggest amount first, ties by party name, only 5 shown, all kept for "show all"', () => {
  const many = [
    bill('Fox', 500, 45), bill('Ant', 100, 45), bill('Cat', 300, 45), bill('Bee', 300, 45),
    bill('Dog', 200, 45), bill('Eel', 50, 45), bill('Fox', 1, 60), bill('Gnu', 300, 45),
  ];
  const b = overdueOverview({ asOfDate: AS_OF, bills: many }).buckets[1];
  expect(b.parties.map((p) => p.party)).toEqual(['Fox', 'Bee', 'Cat', 'Gnu', 'Dog', 'Ant', 'Eel']);
  expect(b.top.map((p) => p.party)).toEqual(['Fox', 'Bee', 'Cat', 'Gnu', 'Dog']);
  expect(b.top[0]).toMatchObject({ total: 501, billCount: 2, oldestDays: 60 });
  // The order does not depend on the order of the rows.
  const reversed = overdueOverview({ asOfDate: AS_OF, bills: [...many].reverse() }).buckets[1];
  expect(reversed.top.map((p) => p.party)).toEqual(b.top.map((p) => p.party));
});

test('dot colour and words: yellow up to 30 (0 included), orange 31-90, red over 90', () => {
  expect([0, 1, 30, 31, 90, 91, 200].map(lateLevel)).toEqual(['yellow', 'yellow', 'yellow', 'orange', 'orange', 'red', 'red']);
  expect(lateLevel(null)).toBeNull();
  expect(lateText(200)).toBe('Late 200 days');
  expect(lateText(1)).toBe('Late 1 day');
  expect(lateText(0)).toBe('Late 0 days (just crossed)');
});

test('rankParties: oldest overdue bill decides the dot of a row', () => {
  const rows = rankParties([bill('Alpha', 1, 3), bill('Alpha', 1, 120), bill('Beta', 5, 0)]);
  expect(rows.map((r) => [r.party, r.oldestDays])).toEqual([['Beta', 0], ['Alpha', 120]]);
});

test('call list: top parties by just-crossed amount, with their total overdue and oldest bill', () => {
  const list = callList(books);
  expect(list.map((r) => r.party)).toEqual(['Beta', 'Alpha', 'Echo']);
  expect(list[0]).toEqual({ party: 'Beta', crossedAmount: 300, crossedBills: 1, totalOverdue: 0.1, overdueBills: 1, oldestDays: 30 });
  expect(list[1]).toEqual({ party: 'Alpha', crossedAmount: 100.1, crossedBills: 1, totalOverdue: 50.2, overdueBills: 2, oldestDays: 200 });
  expect(list[2]).toMatchObject({ party: 'Echo', totalOverdue: 0, oldestDays: 0 });
  expect(callList(books, 2)).toHaveLength(2);
});

test('call list keeps only 5 even when more parties just crossed', () => {
  const crossed = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'].map((p, i) => bill(p, 10 * (i + 1), 0));
  expect(callList({ asOfDate: AS_OF, bills: crossed }).map((r) => r.party)).toEqual(['P7', 'P6', 'P5', 'P4', 'P3']);
});

test('not yet due: due date after the as-of date, out of the buckets, and everything adds up', () => {
  const later = (party, pending, days) => ({ date: '2031-03-01', dueDate: '2031-04-10', ref: `${party}-nyd`, party, opening: pending, pending, overdueDays: days, isTestEntry: false });
  const all = [...BILLS, later('Alpha', 40, null), later('Zeta', 9.99, -26)];
  const o = overdueOverview({ asOfDate: AS_OF, bills: all });
  expect(o.notYetDue).toMatchObject({ total: 49.99, billCount: 2, partyCount: 2 });
  expect(o.buckets.flatMap((b) => b.bills).some((b) => b.dueDate === '2031-04-10')).toBe(false);
  expect(o.allTotal).toBe(o.totalPending);
  expect(o.allBillCount).toBe(all.length);
  expect(o.unplacedBills).toEqual([]);
  expect(lateText(-26)).toBe('Not yet due');
});

test('a bill already due but without days overdue is the only thing left unplaced', () => {
  const odd = { ...bill('Omega', 5, 10), overdueDays: null };
  const o = overdueOverview({ asOfDate: AS_OF, bills: [...BILLS, odd] });
  expect(o.unplacedBills).toEqual([odd]);
  expect(o.totalPending - o.allTotal).toBe(5);
});
