// src/lib/format.js
// Indian number format: ₹12,34,567.89 (lakh / crore grouping).
const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount) {
  if (amount === null || amount === undefined) return '—';
  return inr.format(amount);
}

// Same grouping, but no ₹ sign (for accounts listed in
// foreignCurrencyAccounts in settings, whose currency the export does not give).
const plain = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatPlain(amount) {
  return plain.format(amount);
}

// "2031-03-15" -> "15 Mar 2031". UTC so the time zone cannot shift the day.
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function formatDate(iso) {
  if (!iso) return '—';
  return dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}
