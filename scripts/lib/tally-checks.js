// scripts/lib/tally-checks.js
// Compares the dashboard's figures (books.json run through the same
// functions the screen uses) with figures fetched live from Tally.
// Each check: { label, status: 'PASS' | 'WARNING' | 'INFO', detail }.
// INFO lines are shown for reference and never fail the run.
import { morningPicture, sumMoney, voucherTypesOf } from '../../src/lib/calc.js';

export const TOLERANCE = 1; // rupees, for rounding

const paise = (n) => Math.round((n ?? 0) * 100);
const money = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const diffOf = (a, b) => (paise(a) - paise(b)) / 100;

export function compareMoney(label, dashboard, tally, extra = '') {
  const diff = diffOf(dashboard, tally);
  const ok = Math.abs(paise(diff)) <= TOLERANCE * 100;
  const note = !ok ? '' : diff === 0 ? '' : ` (within the ₹${TOLERANCE} rounding allowance)`;
  return {
    label,
    status: ok ? 'PASS' : 'WARNING',
    detail: `dashboard ${money(dashboard)}, Tally ${money(tally)}, difference ${money(diff)}${note}${extra}`,
  };
}

// tally = { balancesDate, vouchersDate, cash, banks, bills, debtors, vouchers }
//   cash / banks / debtors: { rows: [{ name, amount }], total }
//   bills: { count, total }; vouchers: [{ type, amount, optional }]
export function tallyChecks(books, tally) {
  const checks = [];
  const mp = morningPicture(books);

  // 1. Cash-in-Hand.
  checks.push(compareMoney(`Cash-in-Hand on ${tally.balancesDate}`, mp.cash, tally.cash.total));

  // 2. Each bank, matched by ledger name, then the total.
  const dashBanks = new Map(mp.banks.map((b) => [b.name, b.amount]));
  const tallyBanks = new Map(tally.banks.rows.map((r) => [r.name, r.amount]));
  for (const name of new Set([...dashBanks.keys(), ...tallyBanks.keys()])) {
    const label = `Bank: ${name}`;
    if (!tallyBanks.has(name)) checks.push({ label, status: 'WARNING', detail: `on the dashboard (${money(dashBanks.get(name))}) but not under "Bank Accounts" in Tally` });
    else if (!dashBanks.has(name)) checks.push({ label, status: 'WARNING', detail: `under "Bank Accounts" in Tally (${money(tallyBanks.get(name))}) but not on the dashboard` });
    else checks.push(compareMoney(label, dashBanks.get(name), tallyBanks.get(name)));
  }
  checks.push(compareMoney(`Bank Accounts total on ${tally.balancesDate}`, mp.bankTotal, tally.banks.total));

  // 3. Receivables. The dashboard's "total pending" is the sum of the bills in
  // the Bills Receivable export, so that is what must match.
  const pending = sumMoney(books.bills, (b) => b.pending);
  const counts = books.bills.length === tally.bills.count
    ? `; ${tally.bills.count} bills on both`
    : `; ${books.bills.length} bills on the dashboard, ${tally.bills.count} in Tally`;
  const billsCheck = compareMoney(`Total receivables (Bills Receivable) on ${tally.balancesDate}`, pending, tally.bills.total, counts);
  if (billsCheck.status === 'PASS' && books.bills.length !== tally.bills.count) {
    billsCheck.status = 'WARNING';
    billsCheck.detail += ' (the totals agree but the bill counts do not)';
  }
  checks.push(billsCheck);

  // Sundry Debtors' closing balance is a different figure (advances,
  // on-account receipts and parties without bill-wise details), so it is
  // shown for reference only.
  if (tally.debtors) {
    checks.push({
      label: `Sundry Debtors closing balance on ${tally.balancesDate} (for reference)`,
      status: 'INFO',
      detail: `Tally ${money(tally.debtors.total)}; the dashboard's total pending ${money(pending)} comes from Bills Receivable; difference ${money(diffOf(tally.debtors.total, pending))}. `
        + 'These can differ because of advances, on-account receipts and parties without bill-wise details. Not counted as a failure.',
    });
  }

  // 4. Sales and receipts on the as-of date, by the voucher types in settings.
  const types = voucherTypesOf(books);
  const real = tally.vouchers.filter((v) => !v.optional);
  for (const [key, word, dash] of [['sales', 'Sales', mp.sales], ['receipts', 'Receipt', mp.collected]]) {
    const mine = real.filter((v) => types[key].includes(v.type));
    const total = sumMoney(mine, (v) => v.amount);
    const c = compareMoney(`${word} vouchers on ${tally.vouchersDate} (${types[key].join(', ')})`, dash.total, total,
      dash.count === mine.length ? `; ${mine.length} vouchers on both` : `; ${dash.count} vouchers on the dashboard, ${mine.length} in Tally`);
    if (c.status === 'PASS' && dash.count !== mine.length) {
      c.status = 'WARNING';
      c.detail += ' (the totals agree but the voucher counts do not)';
    }
    checks.push(c);
  }
  return checks;
}
