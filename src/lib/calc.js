// src/lib/calc.js
// Every figure on screen is calculated here, in plain JavaScript, from
// books.json. No React, no AI: the same functions are used by
// scripts/verify.js, so verify checks the exact maths the app shows.

import { LATE_LIMITS, OVERDUE_BUCKETS, TOP_PARTIES, CALL_LIST_SIZE } from './overdue-rules.js';

// Money is added in whole paise (integers) so decimals cannot drift
// (in JavaScript 0.1 + 0.2 is 0.30000000000000004).
export function sumMoney(list, pick = (x) => x) {
  const paise = list.reduce((acc, item) => acc + Math.round(pick(item) * 100), 0);
  return paise / 100;
}

// Voucher type names counted as sales and as receipts, when books.json does
// not say (it does when made by scripts/convert.js, from the settings).
export const DEFAULT_VOUCHER_TYPES = { sales: ['Sales'], receipts: ['Receipt'] };

export function voucherTypesOf(books) {
  return {
    sales: books.voucherTypes?.sales ?? DEFAULT_VOUCHER_TYPES.sales,
    receipts: books.voucherTypes?.receipts ?? DEFAULT_VOUCHER_TYPES.receipts,
  };
}

// All vouchers of the given type(s) on one date ("YYYY-MM-DD").
// types: one name or a list of names.
export function vouchersOn(vouchers, types, date) {
  const list = Array.isArray(types) ? types : [types];
  return vouchers.filter((v) => list.includes(v.type) && v.date === date);
}

// Total and count for the given voucher type(s) on one date, plus the test entries.
export function dayTotal(vouchers, types, date) {
  const list = vouchersOn(vouchers, types, date);
  const tests = list.filter((v) => v.isTestEntry);
  return {
    total: sumMoney(list, (v) => v.amount),
    count: list.length,
    testCount: tests.length,
    testTotal: sumMoney(tests, (v) => v.amount),
  };
}

// Group bills by party: [{ party, total, bills }], biggest pending first.
export function billsByParty(bills) {
  const map = new Map();
  for (const bill of bills) {
    if (!map.has(bill.party)) map.set(bill.party, []);
    map.get(bill.party).push(bill);
  }
  return [...map.entries()]
    .map(([party, list]) => ({ party, bills: list, total: sumMoney(list, (b) => b.pending) }))
    .sort((a, b) => b.total - a.total);
}

// "Just crossed into overdue": bills whose due date is the as-of date.
// Tally shows them as 0 days overdue on that day; they are overdue the
// next morning. Grouped by party.
export function justCrossedOverdue(bills, date) {
  const due = bills.filter((b) => b.dueDate === date);
  return {
    total: sumMoney(due, (b) => b.pending),
    billCount: due.length,
    parties: billsByParty(due),
  };
}

// Whole days from date a to date b (both "YYYY-MM-DD"), ignoring time zones.
export function daysBetween(a, b) {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

// Today's date on this computer as "YYYY-MM-DD" (local calendar day).
export function todayISO(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Are the books too old to trust? More than 1 day behind today. The age banner
// on screen and the Excel summary both use this, so they always agree.
export const STALE_AFTER_DAYS = 1;
export function isStale(asOfDate, today = todayISO()) {
  return daysBetween(asOfDate, today) > STALE_AFTER_DAYS;
}

// ---------- The figures each screen section shows ----------
// The components call these, and so does scripts/crosscheck.js, so the
// cross-check tests the exact numbers on screen.

// Everything on the "Morning picture" cards.
export function morningPicture(books) {
  const day = books.asOfDate; // "yesterday" = last voucher date in the books
  const { banks, cash, cashAccounts = [] } = books.balances;
  const types = voucherTypesOf(books);
  return {
    day,
    voucherTypes: types,
    sales: dayTotal(books.vouchers, types.sales, day),
    collected: dayTotal(books.vouchers, types.receipts, day),
    crossed: justCrossedOverdue(books.bills, day),
    cash, // Tally's Cash-in-Hand group total
    cashAccounts, // the ledgers in that group
    banks,
    bankTotal: sumMoney(banks, (b) => b.amount),
  };
}

// Everything in the "Parties and bills" header line and party list.
export function partyOverview(bills) {
  const groups = billsByParty(bills);
  return {
    groups,
    partyCount: groups.length,
    billCount: bills.length,
    grandTotal: sumMoney(groups, (g) => g.total),
  };
}

// ---------- Overdue: buckets, traffic-light dots, call list ----------
// Thresholds come from src/lib/overdue-rules.js. "Days late" is always the
// overdueDays figure as Tally gave it; nothing is recalculated from dates.

// Dot colour for a number of days late: yellow up to 30 (0 = just crossed
// counts as yellow), orange 31-90, red over 90. null when unknown.
export function lateLevel(days) {
  if (days === null || days === undefined || days < 0) return null;
  if (days <= LATE_LIMITS.yellowMax) return 'yellow';
  if (days <= LATE_LIMITS.orangeMax) return 'orange';
  return 'red';
}

// The words that go with a dot, so colour is never the only signal.
export function lateText(days) {
  if (days === null || days === undefined) return 'Days late not given';
  if (days < 0) return 'Not yet due';
  if (days === 0) return 'Late 0 days (just crossed)';
  return `Late ${days} ${days === 1 ? 'day' : 'days'}`;
}

// Group bills by party, biggest amount first; equal amounts by party name
// (A-Z), so the order never depends on the order of rows in the file.
// Each row: { party, bills, total, billCount, oldestDays }, where
// oldestDays = the most days late of the bills in that row.
export function rankParties(bills) {
  const map = new Map();
  for (const bill of bills) {
    if (!map.has(bill.party)) map.set(bill.party, []);
    map.get(bill.party).push(bill);
  }
  return [...map.entries()]
    .map(([party, list]) => ({
      party,
      bills: list,
      total: sumMoney(list, (b) => b.pending),
      billCount: list.length,
      oldestDays: list.reduce((max, b) => (b.overdueDays ?? -1) > max ? b.overdueDays : max, -1),
    }))
    .map((row) => ({ ...row, oldestDays: row.oldestDays < 0 ? null : row.oldestDays }))
    .sort((a, b) => Math.round(b.total * 100) - Math.round(a.total * 100) || (a.party < b.party ? -1 : a.party > b.party ? 1 : 0));
}

// Not yet due: the due date is after the as-of date (taken from the
// dates in the data, not from Tally's days column).
export const isNotYetDue = (bill, asOfDate) => Boolean(bill.dueDate) && bill.dueDate > asOfDate;

// The three Overdue cards, the "just crossed" line and the "not yet due"
// line. Every bill is in exactly one of them, or in unplacedBills (only
// when Tally gave no days overdue for a bill that is already due).
export function overdueOverview(books) {
  const { bills, asOfDate } = books;
  const crossedBills = bills.filter((b) => b.dueDate === asOfDate);
  const crossedParties = rankParties(crossedBills);
  const notDueBills = bills.filter((b) => isNotYetDue(b, asOfDate));
  const notDueParties = rankParties(notDueBills);
  const elsewhere = new Set([...crossedBills, ...notDueBills]);
  const buckets = OVERDUE_BUCKETS.map((bucket) => {
    const list = bills.filter((b) => !elsewhere.has(b) && b.overdueDays !== null && b.overdueDays !== undefined && b.overdueDays >= bucket.minDays && b.overdueDays <= bucket.maxDays);
    const parties = rankParties(list);
    return {
      ...bucket,
      bills: list,
      total: sumMoney(list, (b) => b.pending),
      billCount: list.length,
      partyCount: parties.length,
      parties,
      top: parties.slice(0, TOP_PARTIES),
    };
  });
  const bucketBills = buckets.flatMap((b) => b.bills);
  const placedList = [...bucketBills, ...notDueBills, ...crossedBills];
  const placed = new Set(placedList);
  return {
    day: asOfDate,
    crossed: {
      total: sumMoney(crossedBills, (b) => b.pending),
      billCount: crossedBills.length,
      partyCount: crossedParties.length,
      parties: crossedParties,
    },
    notYetDue: {
      total: sumMoney(notDueBills, (b) => b.pending),
      billCount: notDueBills.length,
      partyCount: notDueParties.length,
      parties: notDueParties,
    },
    buckets,
    bucketsTotal: sumMoney(bucketBills, (b) => b.pending),
    bucketsBillCount: bucketBills.length,
    // Overdue groups + not yet due + just crossed.
    allTotal: sumMoney(placedList, (b) => b.pending),
    allBillCount: placedList.length,
    // Every bill, to compare with: total pending.
    totalPending: sumMoney(bills, (b) => b.pending),
    billCount: bills.length,
    unplacedBills: bills.filter((b) => !placed.has(b)),
  };
}

// "Call today": the parties with the most money that just crossed into
// overdue, biggest first (same order as rankParties). For each:
//   crossedAmount  - their bills due on the as-of date
//   totalOverdue   - all their bills already 1+ days late (as Tally gave)
//   oldestDays     - their most days late over ALL their bills (for the dot)
export function callList(books, size = CALL_LIST_SIZE) {
  const { bills, asOfDate } = books;
  return rankParties(bills.filter((b) => b.dueDate === asOfDate))
    .slice(0, size)
    .map((row) => {
      const all = bills.filter((b) => b.party === row.party);
      const late = all.filter((b) => b.overdueDays !== null && b.overdueDays >= 1);
      return {
        party: row.party,
        crossedAmount: row.total,
        crossedBills: row.billCount,
        totalOverdue: sumMoney(late, (b) => b.pending),
        overdueBills: late.length,
        oldestDays: all.some((b) => b.overdueDays !== null && b.overdueDays !== undefined) ? Math.max(...all.map((b) => b.overdueDays ?? -1)) : null,
      };
    });
}

// Most days late per party over all its bills (for the dots in the party list).
export function oldestDaysByParty(bills) {
  const map = new Map();
  for (const b of bills) {
    if (b.overdueDays === null || b.overdueDays === undefined) continue;
    map.set(b.party, Math.max(map.get(b.party) ?? -1, b.overdueDays));
  }
  return map;
}
