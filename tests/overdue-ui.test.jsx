// @vitest-environment jsdom
// tests/overdue-ui.test.jsx — the Overdue section and the Call today panel,
// on a tiny made-up books.json (never the private books).
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App.jsx';

const AS_OF = '2031-03-15';
const bill = (party, ref, pending, overdueDays) => ({
  date: overdueDays === 0 ? AS_OF : '2031-01-10', dueDate: overdueDays === 0 ? AS_OF : '2031-01-10',
  ref, party, opening: pending, pending, overdueDays, isTestEntry: false,
});
const BOOKS = {
  companyId: 'kaveri-agro-traders', companyName: 'Kaveri Agro Traders', source: 'test fixture',
  asOfDate: AS_OF, readAt: '2031-03-16T06:00:00.000Z',
  bills: [
    bill('Asha Traders', 'A-1', 1000, 0), bill('Asha Traders', 'A-2', 400, 120),
    bill('Bala Stores', 'B-1', 250, 0), bill('Bala Stores', 'B-2', 80, 12),
    bill('Chetan Agency', 'C-1', 600, 45),
  ],
  vouchers: [],
  balances: { cash: 0, cashAccounts: [], banks: [], groupTotals: {} },
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => structuredClone(BOOKS) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const overdue = () => screen.getByRole('region', { name: /Overdue/ });
const card = (label) => within(overdue()).getByRole('region', { name: label });

test('just-crossed line, three cards with dots that also have words', async () => {
  const user = userEvent.setup();
  render(<App />);
  const line = await screen.findByRole('button', { name: /Just crossed today/ });
  expect(line.textContent).toContain('₹1,250.00');
  expect(line.textContent).toContain('2 bills · 2 parties');
  const tips = screen.getAllByRole('tooltip').map((t) => t.textContent);
  expect(tips[0]).toMatch(/0 days overdue/);
  // No claim about due dates and bill dates (it is not true for every company).
  expect(tips.join(' ')).not.toMatch(/bill date/);

  expect(card('1-30 days late').querySelector('.big').textContent).toBe('₹80.00');
  expect(within(card('31-90 days late')).getByText('1 bill · 1 party')).toBeTruthy();
  expect(within(card('Over 90 days late')).getByRole('img', { name: 'Late 120 days' })).toBeTruthy();

  // The just-crossed parties appear only after clicking the line.
  expect(line.getAttribute('aria-expanded')).toBe('false');
  await user.click(line);
  expect(line.getAttribute('aria-expanded')).toBe('true');
  expect(within(overdue()).getAllByRole('img', { name: 'Late 0 days (just crossed)' })).toHaveLength(2);
});

test('clicking a party in an Overdue card opens its bills in the Parties panel', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('button', { name: /Just crossed today/ });
  await user.click(within(card('31-90 days late')).getByRole('button', { name: /Chetan Agency/ }));
  const panel = document.querySelector('.party-detail');
  expect(within(panel).getByRole('heading', { name: 'Chetan Agency' })).toBeTruthy();
  expect(within(panel).getByText('C-1')).toBeTruthy();
});

test('Call today: biggest just-crossed first, Add note opens the form with that party, count goes up', async () => {
  const user = userEvent.setup();
  render(<App />);
  const panel = await screen.findByRole('region', { name: /Suggested call today/ });
  const rows = within(panel).getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['Asha Traders', 'Bala Stores']);
  expect(within(rows[0]).getByText('₹400.00')).toBeTruthy(); // total overdue (1+ days)
  expect(within(rows[0]).getByText('0 notes')).toBeTruthy();
  expect(within(panel).getByText('Promised pay date?')).toBeTruthy();

  await user.click(within(panel).getByRole('button', { name: 'Add note for Asha Traders' }));
  expect(within(panel).getByLabelText('Party for new note').value).toBe('Asha Traders');
  await user.type(within(panel).getByLabelText('Note text'), 'Will pay on 5 Nov');
  await user.selectOptions(within(panel).getByLabelText('Tag for call note'), 'call later');
  await user.click(within(panel).getByRole('button', { name: 'Save note' }));

  expect(within(panel).getByText('1 note')).toBeTruthy();
  const notes = screen.getByRole('region', { name: /^Notes/ });
  const saved = within(notes).getAllByRole('article');
  expect(saved).toHaveLength(1);
  expect(saved[0].textContent).toContain('Asha Traders');
  expect(saved[0].textContent).toContain('Will pay on 5 Nov');
  expect(saved[0].textContent).toContain('call later');
});

test('the tag menu offers all six tags with icons, and a multi-word tag gets its own colour class', async () => {
  const user = userEvent.setup();
  render(<App />);
  const panel = await screen.findByRole('region', { name: /Suggested call today/ });
  await user.click(within(panel).getByRole('button', { name: 'Add note for Asha Traders' }));
  const options = [...within(panel).getByLabelText('Tag for call note').options].map((o) => o.textContent);
  expect(options).toEqual(['no tag', '⚠️ disputed', '📞 call later', '🤝 promise to pay', '💰 partial payment', '🧾 credit note pending', '🔺 escalated']);

  await user.type(within(panel).getByLabelText('Note text'), 'Waiting for CN on A-1');
  await user.selectOptions(within(panel).getByLabelText('Tag for call note'), 'credit note pending');
  await user.click(within(panel).getByRole('button', { name: 'Save note' }));
  const badge = within(screen.getByRole('region', { name: /^Notes/ })).getByText(/credit note pending/);
  expect(badge.closest('.tag').className).toBe('tag tag-credit-note-pending');
});
