// tests/company.test.js — company id from the export's company name, and the
// one-time move of notes saved under the old fixed id. Made-up names only.
import { afterEach, expect, test, vi } from 'vitest';
import { companyIdFromName, legacyCompanyId } from '../src/lib/company.js';
import { addNote, lastSync, legacyMovedKey, legacyNotesToOffer, loadCompanyNotes, markExported, moveLegacyNotes, savePartyNotes } from '../src/lib/notes.js';

const OLD = 'old-fixed-company'; // made-up VITE_LEGACY_COMPANY_ID
afterEach(() => vi.unstubAllEnvs());

class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

test('company id is derived from the name', () => {
  expect(companyIdFromName('Kaveri Agro Traders')).toBe('kaveri-agro-traders');
  expect(companyIdFromName('  M/s. Shree & Co. (2031) ')).toBe('m-s-shree-co-2031');
  const hindi = companyIdFromName('सीता कृषि केंद्र');
  expect(hindi).toMatch(/^company-[0-9a-f]{8}$/);
  expect(companyIdFromName('सीता कृषि केंद्र')).toBe(hindi); // stable
  expect(companyIdFromName('गंगा कृषि भंडार')).not.toBe(hindi);
  expect(companyIdFromName('')).toBe('company');
});

test('old notes are offered once, moved with ids and times kept, never duplicated', () => {
  const s = new MemoryStorage();
  const t = new Date(2031, 2, 1, 9, 0);
  addNote(OLD, { party: 'Patel Agro', text: 'old one', tag: 'call later' }, s, t);
  const two = addNote(OLD, { party: 'Sunrise Farms', text: 'old two' }, s, t);
  markExported(OLD, s, t);
  // Already copied once by hand: must not appear twice.
  savePartyNotes('kaveri-agro-traders', 'Sunrise Farms', [{ id: two.id, tag: '', text: 'old two', created: two.created, edited: two.edited }], s);

  expect(legacyNotesToOffer(OLD, s, OLD)).toBe(0); // same id: nothing to move
  expect(legacyNotesToOffer('kaveri-agro-traders', s, OLD)).toBe(2);

  expect(moveLegacyNotes('kaveri-agro-traders', s, OLD)).toBe(1);
  const moved = loadCompanyNotes('kaveri-agro-traders', s);
  expect(moved.map((n) => [n.party, n.text, n.tag])).toEqual([['Patel Agro', 'old one', 'call later'], ['Sunrise Farms', 'old two', '']]);
  expect(moved[0].created).toBe(t.toISOString());
  expect(loadCompanyNotes(OLD, s)).toEqual([]);
  expect(lastSync('kaveri-agro-traders', s)).toBe(t.toISOString());
  expect(s.getItem(legacyMovedKey)).toMatch(/^kaveri-agro-traders /);
  // One time only: not offered again, not even to another company.
  addNote(OLD, { party: 'X', text: 'later' }, s);
  expect(legacyNotesToOffer('other-company', s, OLD)).toBe(0);
});

test('the old fixed id comes from VITE_LEGACY_COMPANY_ID (.env.local); not set -> nothing is offered', () => {
  vi.stubEnv('VITE_LEGACY_COMPANY_ID', '');
  expect(legacyCompanyId()).toBeNull();
  const s = new MemoryStorage();
  addNote(OLD, { party: 'Patel Agro', text: 'old one' }, s);
  expect(legacyNotesToOffer('kaveri-agro-traders', s)).toBe(0);
  expect(moveLegacyNotes('kaveri-agro-traders', s)).toBe(0);
  expect(loadCompanyNotes(OLD, s)).toHaveLength(1); // untouched

  vi.stubEnv('VITE_LEGACY_COMPANY_ID', `  ${OLD} `);
  expect(legacyCompanyId()).toBe(OLD);
  expect(legacyNotesToOffer('kaveri-agro-traders', s)).toBe(1);
});
