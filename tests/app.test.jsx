// @vitest-environment jsdom
// tests/app.test.jsx — the app shell on a tiny MADE-UP books.json: missing
// data message, company menu from the file, not-yet-due line, cash ledgers,
// voucher types from settings, and the one-time move of old notes.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App, { MISSING_BOOKS } from '../src/App.jsx';
import { addNote, loadCompanyNotes } from '../src/lib/notes.js';

const AS_OF = '2031-03-15';
const OLD = 'old-fixed-company'; // made-up VITE_LEGACY_COMPANY_ID
const bill = (party, ref, pending, dueDate, overdueDays) => ({ date: '2031-01-01', ref, party, opening: pending, pending, dueDate, overdueDays, isTestEntry: false });
const BOOKS = {
  companyId: 'kaveri-agro-traders',
  companyName: 'Kaveri Agro Traders',
  asOfDate: AS_OF,
  readAt: '2031-03-16T06:00:00.000Z',
  voucherTypes: { sales: ['Tax Invoice'], receipts: ['Receipt'] },
  bills: [
    bill('Patel Agro', 'P-1', 300, '2031-01-20', 54),
    bill('Ramesh & Sons', 'R-1', 120, AS_OF, 0),
    bill('Sunrise Farms', 'S-1', 75.5, '2031-04-01', null),
  ],
  vouchers: [
    { date: AS_OF, type: 'Tax Invoice', party: 'Patel Agro', amount: 1180, isTestEntry: false },
    { date: AS_OF, type: 'Sales', party: 'Ramesh & Sons', amount: 9, isTestEntry: false },
  ],
  balances: {
    cash: 8450, cashAccounts: [{ name: 'Main Cash', amount: 8000 }, { name: 'Petty Cash', amount: 450 }],
    banks: [{ name: 'Canara Bank', amount: 1000 }], groupTotals: {},
  },
};

const respond = (books) => vi.fn(async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(books) }));
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', respond(BOOKS)); vi.stubEnv('VITE_LEGACY_COMPANY_ID', OLD); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test('missing books.json (Vite sends the HTML page): a plain message, not a JSON error', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true, status: 200, headers: { get: () => 'text/html' }, json: async () => JSON.parse('<!DOCTYPE html>'),
  })));
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toBe(MISSING_BOOKS);
  expect(MISSING_BOOKS).toBe('No converted books found. Run npm run convert.');
  expect(document.body.textContent).not.toMatch(/JSON|Unexpected token/);
  expect(screen.getByLabelText(/Company/).textContent).toContain('No books loaded');
});

test('missing books.json as a 404: the same message', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, headers: { get: () => 'text/plain' } })));
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toBe(MISSING_BOOKS);
});

test('the company menu shows the loaded file\'s company and the demo company', async () => {
  render(<App />);
  await screen.findByText(/Morning picture/);
  const menu = screen.getByLabelText(/Company/);
  expect([...menu.options].map((o) => [o.value, o.textContent])).toEqual([
    ['kaveri-agro-traders', 'Kaveri Agro Traders'],
    ['test-traders', 'Test Traders (demo)'],
  ]);
});

test('an older books.json without companyId: the id is derived from the name', async () => {
  const { companyId, ...old } = BOOKS;
  vi.stubGlobal('fetch', respond(old));
  render(<App />);
  await screen.findByText(/Morning picture/);
  expect(screen.getByLabelText(/Company/).options[0].value).toBe('kaveri-agro-traders');
});

test('not yet due has its own line, and the adds-up line reaches total pending', async () => {
  render(<App />);
  const line = await screen.findByRole('button', { name: /Not yet due/ });
  expect(line.textContent).toContain('₹75.50');
  expect(line.textContent).toContain('1 bill · 1 party');
  const sum = document.querySelector('.adds-up').textContent;
  expect(sum).toContain('= ₹495.50 (3 bills), the total pending.');
  expect(document.body.textContent).not.toMatch(/fit no group/);
  // The party's bill table says so too.
  await userEvent.setup().click(within(document.querySelector('.party-list')).getByRole('button', { name: /Sunrise Farms/ }));
  expect(within(document.querySelector('.party-detail')).getByText('not yet due')).toBeTruthy();
});

test('Cash is the Cash-in-Hand total with its ledgers; Sales counts the voucher types from settings', async () => {
  render(<App />);
  await screen.findByText(/Morning picture/);
  const cash = screen.getByRole('heading', { name: 'Cash' }).closest('section');
  expect(cash.querySelector('.big').textContent).toBe('₹8,450.00');
  expect(within(cash).getByRole('table', { name: 'Cash ledgers' }).textContent).toMatch(/Main Cash₹8,000.00Petty Cash₹450.00/);
  const sales = screen.getByRole('heading', { name: "Yesterday's sales" }).closest('section');
  expect(sales.querySelector('.big').textContent).toBe('₹1,180.00');
  expect(sales.textContent).toContain('1 Tax Invoice vouchers');
});

test('notes saved under the old fixed id are offered once and moved on click', async () => {
  addNote(OLD, { party: 'Patel Agro', text: 'written with the old version' });
  const user = userEvent.setup();
  render(<App />);
  const banner = await screen.findByText(/saved by an older version/);
  expect(banner.textContent).toContain('1 note was saved');
  await user.click(screen.getByRole('button', { name: 'Move 1 note to Kaveri Agro Traders' }));
  await waitFor(() => expect(screen.queryByText(/saved by an older version/)).toBeNull());
  const notes = screen.getByRole('region', { name: /^Notes/ });
  expect(within(notes).getByText('written with the old version')).toBeTruthy();
  expect(loadCompanyNotes(OLD)).toEqual([]);
});

test('no offer when the loaded company already has the old id, or for the demo company', async () => {
  addNote(OLD, { party: 'Patel Agro', text: 'old' });
  vi.stubGlobal('fetch', respond({ ...BOOKS, companyId: OLD }));
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText(/Morning picture/);
  expect(screen.queryByText(/saved by an older version/)).toBeNull();
  expect(within(screen.getByRole('region', { name: /^Notes/ })).getByText('old')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText(/Company/), 'test-traders');
  await screen.findByText(/No books loaded for this company/);
  expect(screen.queryByText(/saved by an older version/)).toBeNull();
});
