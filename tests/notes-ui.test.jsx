// @vitest-environment jsdom
// tests/notes-ui.test.jsx — the whole <App />, rendered with React Testing
// Library in a simulated browser (jsdom), driven like a user would.
// books.json is replaced by a tiny made-up fixture, so these tests never
// need (or touch) the private books.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App.jsx';

const HINDI = 'Sita Agro Kendra सीता कृषि केंद्र';
const METRO = 'Metro Fresh Mart';
const bill = (party, ref, pending) => ({ date: '2031-02-01', ref, party, opening: pending, pending, dueDate: '2031-02-01', overdueDays: 31, isTestEntry: false });
const BOOKS = {
  companyId: 'kaveri-agro-traders',
  companyName: 'Kaveri Agro Traders',
  source: 'test fixture',
  asOfDate: '2031-03-15',
  readAt: '2031-03-16T06:00:00.000Z',
  bills: [bill(HINDI, 'B-1', 1000), bill(HINDI, 'B-2', 500), bill(METRO, 'B-3', 250)],
  vouchers: [],
  balances: { cash: 0, cashAccounts: [], banks: [], groupTotals: {} },
};

let clock;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => structuredClone(BOOKS) })));
  // Only Date is faked, so each note gets a known, distinct time.
  clock = new Date(2031, 11, 7, 9, 0);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const tick = (minutes = 1) => { clock = new Date(clock.getTime() + minutes * 60000); vi.setSystemTime(clock); };

const notesSection = () => screen.getByRole('region', { name: /Notes/ });
const cards = () => within(notesSection()).queryAllByRole('article');
const partyPanel = () => document.querySelector('.party-detail');

// A party's button in the Parties list. The name now starts with the dot's
// words ("Late 31 days"), and the Overdue cards list the same parties, so
// look only inside the Parties list and match the party anywhere in the name.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function partyButton(party) {
  const list = await waitFor(() => { const el = document.querySelector('.party-list'); if (!el) throw new Error('no party list yet'); return el; });
  return within(list).findByRole('button', { name: new RegExp(escapeRe(party)) });
}

async function openParty(user, party) {
  await user.click(await partyButton(party));
}
async function addNoteViaUI(user, party, text, tag = '') {
  await openParty(user, party);
  await user.type(screen.getByPlaceholderText(/Called on Monday/), text);
  if (tag) await user.selectOptions(screen.getByLabelText('Tag for new note'), tag);
  await user.click(screen.getByRole('button', { name: 'Add note' }));
}

test('adding a note makes a card appear at once (no refresh), newest first, also in the party panel', async () => {
  const user = userEvent.setup();
  render(<App />);
  await partyButton(METRO); // the party list has loaded
  expect(cards()).toHaveLength(0);

  await addNoteViaUI(user, HINDI, 'सोमवार को फ़ोन करें', 'call later');
  expect(cards()).toHaveLength(1);
  const card = cards()[0];
  expect(within(card).getByText(HINDI)).toBeTruthy();
  expect(within(card).getByText('सोमवार को फ़ोन करें')).toBeTruthy();
  expect(within(card).getByText(/call later/)).toBeTruthy();
  expect(within(card).getByText('created 2031-12-07 09:00 · last edited 2031-12-07 09:00')).toBeTruthy();
  // The selected party's panel shows it too.
  expect(within(partyPanel()).getByText('सोमवार को फ़ोन करें')).toBeTruthy();

  tick();
  await addNoteViaUI(user, METRO, 'Disputes bill B-3', 'disputed');
  expect(cards().map((c) => within(c).getByText(/^(Disputes|सोमवार)/).textContent)).toEqual(['Disputes bill B-3', 'सोमवार को फ़ोन करें']);
  // The METRO panel shows only METRO's note.
  expect(within(partyPanel()).queryByText('सोमवार को फ़ोन करें')).toBeNull();
  expect(within(partyPanel()).getByText('Disputes bill B-3')).toBeTruthy();
});

test('a note persists after a simulated reload', async () => {
  const user = userEvent.setup();
  const first = render(<App />);
  await addNoteViaUI(user, HINDI, 'Will pay by Friday');
  first.unmount(); // the page goes away; only localStorage remains

  render(<App />);
  await waitFor(() => expect(cards()).toHaveLength(1));
  expect(within(cards()[0]).getByText('Will pay by Friday')).toBeTruthy();
  expect(within(cards()[0]).getByText(HINDI)).toBeTruthy();
});

test('editing and deleting update the cards', async () => {
  const user = userEvent.setup();
  render(<App />);
  await addNoteViaUI(user, HINDI, 'Old text');

  tick(5);
  await user.click(within(cards()[0]).getByRole('button', { name: 'Edit' }));
  const box = within(cards()[0]).getByLabelText('Edit note text');
  await user.clear(box);
  await user.type(box, 'New text');
  await user.selectOptions(within(cards()[0]).getByLabelText('Edit tag'), 'disputed');
  await user.click(within(cards()[0]).getByRole('button', { name: 'Save' }));

  expect(cards()).toHaveLength(1);
  expect(within(cards()[0]).getByText('New text')).toBeTruthy();
  expect(within(cards()[0]).getByText(/disputed/)).toBeTruthy();
  expect(within(cards()[0]).getByText('created 2031-12-07 09:00 · last edited 2031-12-07 09:05')).toBeTruthy();
  expect(screen.queryByText('Old text')).toBeNull();
  expect(within(partyPanel()).getByText('New text')).toBeTruthy(); // panel updated too

  await user.click(within(cards()[0]).getByRole('button', { name: 'Delete' }));
  await user.click(within(cards()[0]).getByRole('button', { name: 'Yes, delete' }));
  expect(cards()).toHaveLength(0);
  expect(screen.queryByText('New text')).toBeNull();
  expect(Object.keys(localStorage).filter((k) => k.startsWith('nela:notes:'))).toEqual([]);
});

test('a note added in the loaded company does not appear in Test Traders (demo)', async () => {
  const user = userEvent.setup();
  render(<App />);
  await addNoteViaUI(user, HINDI, 'Only for Kaveri');
  expect(cards()).toHaveLength(1);

  await user.selectOptions(screen.getByLabelText(/Company/), 'test-traders');
  await screen.findByText(/No books loaded for this company/);
  expect(cards()).toHaveLength(0);
  expect(screen.queryByText('Only for Kaveri')).toBeNull();
  expect(screen.getByText('No notes for Test Traders yet. Add one from a party\'s bills panel.')).toBeTruthy();
  expect(screen.getByText('Notes saved for Test Traders: 0')).toBeTruthy();

  await user.selectOptions(screen.getByLabelText(/Company/), 'kaveri-agro-traders');
  await waitFor(() => expect(cards()).toHaveLength(1));
  expect(within(cards()[0]).getByText('Only for Kaveri')).toBeTruthy();
});

test('export then import round-trips, and the imported notes appear as cards', async () => {
  const user = userEvent.setup();
  let exported = null;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { exported = blob; return 'blob:test'; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  const first = render(<App />);
  await addNoteViaUI(user, HINDI, 'सोमवार को फ़ोन करें', 'call later');
  tick();
  await addNoteViaUI(user, METRO, 'Disputes bill B-3', 'disputed');
  const before = cards().map((c) => c.textContent);

  await user.click(screen.getByRole('button', { name: 'Export notes' }));
  await waitFor(() => expect(exported).not.toBeNull());
  expect(screen.getByText(/Exported 2 notes to Kaveri Agro Traders-notes\.xlsx/)).toBeTruthy();

  // A different computer: empty storage, fresh page.
  first.unmount();
  localStorage.clear();
  render(<App />);
  await screen.findByText(/No notes for Kaveri Agro Traders yet/);

  const file = new File([await exported.arrayBuffer()], 'Kaveri Agro Traders-notes.xlsx', { type: exported.type });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });
  const preview = await screen.findByRole('dialog', { name: 'Import preview' });
  expect(preview.textContent).toContain('New: 2');
  expect(preview.textContent).toContain('Rejected: 0');
  expect(cards()).toHaveLength(0); // nothing saved before confirming

  await user.click(within(preview).getByRole('button', { name: /Apply import/ }));
  await waitFor(() => expect(cards()).toHaveLength(2));
  expect(cards().map((c) => c.textContent)).toEqual(before);
  expect(screen.getByText(/Imported into Kaveri Agro Traders: 2 new, 0 updated/)).toBeTruthy();

  // And the party panel shows the imported note for its party.
  await openParty(user, HINDI);
  expect(within(partyPanel()).getByText('सोमवार को फ़ोन करें')).toBeTruthy();
});
