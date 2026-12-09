// src/lib/summary.js
// The rows of the "Export summary" Excel sheet. Nothing is worked out here:
// every figure comes from the same functions the dashboard cards call
// (morningPicture, overdueOverview, callList, isStale in calc.js), so the
// sheet always matches the screen.
// An item is { label, value, kind }; kind is 'text' | 'money' | 'count'.
import { callList, isStale, morningPicture, overdueOverview, todayISO } from './calc.js';
import { formatDate } from './format.js';

const pad = (n) => String(n).padStart(2, '0');

// "9 Dec 2026, 14:05" (local time on this computer)
export function exportedOnText(now = new Date()) {
  return `${formatDate(todayISO(now))}, ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

// books: the loaded books.json. company: { id, name }. now: for tests.
export function summaryItems(books, company, now = new Date()) {
  const mp = morningPicture(books);
  const od = overdueOverview(books);
  const calls = callList(books);
  const items = [];

  if (isStale(books.asOfDate, todayISO(now))) {
    items.push({ label: `Figures are old, books updated till ${formatDate(books.asOfDate)}`, value: null, kind: 'text' });
  }
  items.push(
    { label: 'Company name', value: company.name, kind: 'text' },
    { label: 'Books updated till', value: formatDate(books.asOfDate), kind: 'text' },
    { label: 'Exported on', value: exportedOnText(now), kind: 'text' },
    { label: "Yesterday's sales", value: mp.sales.total, kind: 'money' },
    { label: 'Collected', value: mp.collected.total, kind: 'money' },
    { label: 'Cash', value: mp.cash, kind: 'money' },
    { label: 'Bank', value: mp.bankTotal, kind: 'money' },
    { label: 'Just crossed into overdue: bills', value: od.crossed.billCount, kind: 'count' },
    { label: 'Just crossed into overdue: amount', value: od.crossed.total, kind: 'money' },
  );
  for (const b of od.buckets) items.push({ label: `Overdue: ${b.label}`, value: b.total, kind: 'money' });

  items.push({ label: `Call today: top ${calls.length} parties (just crossed amount)`, value: null, kind: 'text' });
  if (!calls.length) items.push({ label: 'No bills just crossed into overdue', value: null, kind: 'text' });
  for (const c of calls) items.push({ label: c.party, value: c.crossedAmount, kind: 'money' });
  return items;
}

// "Summary-<company-id>-<as-of-date>.xlsx" with only letters, digits,
// spaces and . _ - in the name.
export function summaryFileName(companyId, asOfDate) {
  const clean = (s) => String(s ?? '').replace(/[^A-Za-z0-9 ._-]/g, '_').trim();
  return `Summary-${clean(companyId) || 'company'}-${clean(asOfDate) || 'books'}.xlsx`;
}
