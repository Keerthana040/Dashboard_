// scripts/lib/sanity.js
// Checks the converted books against Tally's own totals INSIDE the exports
// (total lines, group totals, the Sales Register). No typed-in numbers and
// no Tally key: everything is compared with something else in the same files.
// Each check: { label, status: 'PASS' | 'WARNING' | 'SKIP', detail }.
import { billsByParty, overdueOverview, sumMoney, voucherTypesOf } from '../../src/lib/calc.js';

const paise = (n) => Math.round((n ?? 0) * 100);
const money = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const same = (a, b) => paise(a) === paise(b);
const diffText = (a, b) => `${money(a)} vs ${money(b)} (difference ${money(Math.abs(Math.round((a - b) * 100) / 100))})`;

function compare(label, got, want, wantName) {
  if (want === null || want === undefined) return { label, status: 'WARNING', detail: `${wantName} not found in the export, so this cannot be checked.` };
  return same(got, want)
    ? { label, status: 'PASS', detail: `${money(got)} = ${wantName}` }
    : { label, status: 'WARNING', detail: `${diffText(got, want)} against ${wantName}` };
}

// "2025-04-30" -> "April" (Tally's Sales Register uses English month names).
const monthName = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });

export function sanityChecks(books) {
  const checks = [];
  const { bills, balances } = books;
  const total = books.billsTotalRowFromTally;

  // 1. Bills add up to Tally's total line.
  checks.push(compare('Bills: pending adds up to Tally\'s total line', sumMoney(bills, (b) => b.pending), total?.pending, 'the total line'));
  checks.push(compare('Bills: opening adds up to Tally\'s total line', sumMoney(bills, (b) => b.opening), total?.opening, 'the total line'));

  // 2. Banks add up to the Bank Accounts group total; cash ledgers to Cash-in-Hand.
  checks.push(compare('Banks add up to the "Bank Accounts" group total', sumMoney(balances.banks, (b) => b.amount), balances.groupTotals?.['Bank Accounts'], 'the group total'));
  checks.push(compare('Cash ledgers add up to the "Cash-in-Hand" group total', sumMoney(balances.cashAccounts ?? [], (b) => b.amount), balances.groupTotals?.['Cash-in-Hand'], 'the group total'));

  // 3. Each party's bills add up to its total (party list vs a separate count).
  const groups = billsByParty(bills);
  const bad = groups.filter((g) => {
    const own = bills.filter((b) => b.party === g.party);
    return own.length !== g.bills.length || own.reduce((a, b) => a + paise(b.pending), 0) !== paise(g.total);
  });
  const partySum = groups.reduce((a, g) => a + paise(g.total), 0);
  checks.push(bad.length === 0 && partySum === paise(sumMoney(bills, (b) => b.pending))
    ? { label: 'Each party\'s bills add up to its total', status: 'PASS', detail: `${groups.length} parties; party totals add up to total pending` }
    : { label: 'Each party\'s bills add up to its total', status: 'WARNING', detail: `${bad.length} parties do not add up${bad.length ? `: ${bad.slice(0, 5).map((g) => g.party).join(', ')}` : ''}` });

  // 4. Overdue groups + not yet due + just crossed = total pending.
  const od = overdueOverview(books);
  const parts = `overdue groups ${money(od.bucketsTotal)} + not yet due ${money(od.notYetDue.total)} + just crossed ${money(od.crossed.total)}`;
  checks.push(same(od.allTotal, od.totalPending) && od.unplacedBills.length === 0
    ? { label: 'Overdue groups + not yet due + just crossed = total pending', status: 'PASS', detail: `${parts} = ${money(od.totalPending)} (${od.billCount} bills)` }
    : { label: 'Overdue groups + not yet due + just crossed = total pending', status: 'WARNING',
      detail: `${parts} = ${money(od.allTotal)}, but total pending is ${money(od.totalPending)}; ${od.unplacedBills.length} bills are already due but Tally gave no days overdue for them` });

  // 5. Day Book sales for the as-of month = the Sales Register month.
  const label = 'Day Book sales for the as-of month = Sales Register month';
  const month = monthName(books.asOfDate);
  const monthStart = `${books.asOfDate.slice(0, 8)}01`;
  const row = books.salesRegister?.months?.find((m) => m.month === month);
  if (!row) {
    checks.push({ label, status: 'SKIP', detail: `no "${month}" row in the Sales Register` });
  } else if (books.dayBookPeriod?.start && books.dayBookPeriod.start > monthStart) {
    checks.push({ label, status: 'SKIP', detail: `the Day Book starts on ${books.dayBookPeriod.start}, after the start of ${month}, so it does not hold the whole month` });
  } else {
    const types = voucherTypesOf(books).sales;
    const inMonth = books.vouchers.filter((v) => types.includes(v.type) && v.date >= monthStart && v.date <= books.asOfDate);
    const got = sumMoney(inMonth, (v) => v.amount ?? 0);
    checks.push(same(got, row.amount)
      ? { label, status: 'PASS', detail: `${money(got)} = Sales Register ${month}` }
      : { label, status: 'WARNING', detail: `${diffText(got, row.amount)} against Sales Register ${month} (types counted as sales: ${types.join(', ')})` });
  }
  return checks;
}
