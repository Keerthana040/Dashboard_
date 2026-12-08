// tests/notes.test.js — run with: npm test (Vitest)
// Exercises the same code the Export / Import buttons use
// (src/lib/notes.js and src/lib/notes-xlsx.js), with a real .xlsx made
// and read by SheetJS, and an in-memory stand-in for localStorage.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  COLUMNS, addNote, applyImport, countNotes, deleteNote, formatStamp, listNotes, loadCompanyNotes, loadPartyNotes,
  TAGS, normaliseParty, notesKey, parseImportRows, planImport, savePartyNotes, syncKey, updateNote,
} from '../src/lib/notes.js';
import { notesWorkbookBytes, readNotesFile } from '../src/lib/notes-xlsx.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

const CO = { id: 'kaveri-agro-traders', name: 'Kaveri Agro Traders' };
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString(); // local time
const HINDI_PARTY = 'Sita Agro Kendra सीता कृषि केंद्र';

function seed(storage) {
  savePartyNotes(CO.id, 'Metro Fresh Mart', [
    { id: 'n1', tag: 'disputed', text: 'Says bill MF-0007 was paid twice', created: at(2031, 11, 2, 9, 5), edited: at(2031, 11, 3, 10, 0) },
    { id: 'n2', tag: '', text: 'Second note, same party', created: at(2031, 11, 4, 8, 0), edited: at(2031, 11, 4, 8, 0) },
  ], storage);
  savePartyNotes(CO.id, HINDI_PARTY, [
    { id: 'n3', tag: 'call later', text: 'सोमवार को फ़ोन करें — will pay by Friday', created: at(2031, 11, 5, 17, 45), edited: at(2031, 11, 6, 18, 30) },
  ], storage);
}

// Export -> real .xlsx bytes -> read back -> rows, exactly as the browser does.
function exportRows(storage, companyName = CO.name, companyId = CO.id) {
  const bytes = notesWorkbookBytes(companyName, loadCompanyNotes(companyId, storage));
  return readNotesFile(new Uint8Array(bytes));
}

// Build an .xlsx from hand-written rows (as if someone edited the file).
function fileFromRows(rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([COLUMNS, ...rows]), 'Notes');
  return readNotesFile(new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })));
}

const snapshot = (storage) => JSON.stringify([...storage.map.entries()].filter(([k]) => !k.startsWith('nela:notes-sync:')).sort());

test('export then import: round trip keeps every note, Hindi intact, dates as text', () => {
  const here = new MemoryStorage();
  seed(here);
  const rows = exportRows(here);

  // The file itself: header, one row per note, dates as plain "YYYY-MM-DD HH:mm" text.
  assert.deepEqual(rows[0], COLUMNS);
  assert.equal(rows.length, 1 + 3);
  const hindiRow = rows.find((r) => r[0] === 'n3');
  assert.deepEqual(hindiRow, ['n3', 'Kaveri Agro Traders', HINDI_PARTY, 'call later', 'सोमवार को फ़ोन करें — will pay by Friday', '2031-11-05 17:45', '2031-11-06 18:30']);
  for (const r of rows.slice(1)) {
    assert.equal(typeof r[5], 'string');
    assert.match(r[6], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  }

  // Importing it back into the same browser changes nothing.
  const parsed = parseImportRows(rows, CO.name);
  const same = planImport(parsed, loadCompanyNotes(CO.id, here), null);
  assert.equal(same.added.length + same.updated.length + same.skippedOlder.length + same.rejected.length, 0);
  assert.equal(same.unchanged.length, 3);

  // Importing it into an empty browser (another computer) recreates the notes.
  const there = new MemoryStorage();
  const plan = planImport(parsed, loadCompanyNotes(CO.id, there), null);
  assert.equal(plan.added.length, 3);
  applyImport(CO.id, plan, there);
  const strip = (list) => list.map(({ id, party, tag, text, created, edited }) => ({ id, party, tag, text, created: formatStamp(created), edited: formatStamp(edited) }));
  assert.deepEqual(strip(loadCompanyNotes(CO.id, there)), strip(loadCompanyNotes(CO.id, here)));
  assert.equal(loadPartyNotes(CO.id, HINDI_PARTY, there)[0].text, 'सोमवार को फ़ोन करें — will pay by Friday');
});

test('refuses a file from another company, and saves nothing', () => {
  const coBrowser = new MemoryStorage();
  seed(coBrowser);
  const rows = exportRows(coBrowser); // company column = "Kaveri Agro Traders"

  const target = new MemoryStorage();
  savePartyNotes('test-traders', 'Some Party', [{ id: 't1', tag: '', text: 'keep me', created: at(2031, 12, 1, 9, 0), edited: at(2031, 12, 1, 9, 0) }], target);
  const before = snapshot(target);

  const parsed = parseImportRows(rows, 'Test Traders');
  assert.ok(parsed.error, 'expected the file to be refused');
  assert.match(parsed.error, /"Kaveri Agro Traders"/);
  assert.match(parsed.error, /"Test Traders"/);
  assert.match(parsed.error, /Nothing was imported/);
  assert.equal(parsed.rows, undefined);
  assert.equal(snapshot(target), before);

  // One stray row from another company is enough to refuse the whole file.
  const mixed = fileFromRows([
    ['', 'Kaveri Agro Traders', 'P1', '', 'ok', '', ''],
    ['', 'Test Traders', 'P2', '', 'wrong company', '', ''],
  ]);
  assert.ok(parseImportRows(mixed, 'Kaveri Agro Traders').error);
});

test('merge: newer file copy updates, older is skipped, no id becomes a new note', () => {
  const here = new MemoryStorage();
  seed(here); // n1 edited 2031-11-03 10:00 here, n3 edited 2031-11-06 18:30 here
  const rows = fileFromRows([
    ['n1', 'Kaveri Agro Traders', 'Metro Fresh Mart', 'call later', 'Agreed: will pay on 10th', '2031-11-02 09:05', '2031-11-03 10:01'], // 1 minute newer
    ['n3', 'Kaveri Agro Traders', HINDI_PARTY, '', 'old text from the file', '2031-11-05 17:45', '2031-11-06 18:29'], // 1 minute older
    ['', 'Kaveri Agro Traders', 'Ravi Seeds Depot', 'Disputed', 'Brand new from the file', '', ''],
  ]);
  const parsed = parseImportRows(rows, CO.name);
  assert.deepEqual(parsed.rejected, []);
  const plan = planImport(parsed, loadCompanyNotes(CO.id, here), at(2031, 11, 1, 0, 0));
  assert.deepEqual(plan.updated.map((u) => u.note.id), ['n1']);
  assert.deepEqual(plan.skippedOlder.map((s) => s.id), ['n3']);
  assert.equal(plan.added.length, 1);
  assert.ok(plan.added[0].note.id && !['n1', 'n2', 'n3'].includes(plan.added[0].note.id), 'new note gets a new id');
  assert.equal(plan.added[0].note.tag, 'disputed'); // "Disputed" accepted, stored in lower case
  // Both n1 and n3 were edited here and in the file since the last sync -> conflicts.
  assert.deepEqual(plan.conflicts.map((c) => [c.id, c.keeps]), [['n1', 'file'], ['n3', 'ours']]);

  applyImport(CO.id, plan, here);
  const n1 = loadPartyNotes(CO.id, 'Metro Fresh Mart', here).find((n) => n.id === 'n1');
  assert.equal(n1.text, 'Agreed: will pay on 10th');
  assert.equal(n1.tag, 'call later');
  assert.equal(formatStamp(n1.edited), '2031-11-03 10:01');
  assert.equal(formatStamp(n1.created), '2031-11-02 09:05');
  assert.equal(loadPartyNotes(CO.id, HINDI_PARTY, here)[0].text, 'सोमवार को फ़ोन करें — will pay by Friday');
  assert.equal(loadPartyNotes(CO.id, 'Ravi Seeds Depot', here)[0].text, 'Brand new from the file');
  assert.ok(here.getItem(syncKey(CO.id)), 'import records the sync time');
});

test('conflict only when edited on both sides since the last export/import', () => {
  const here = new MemoryStorage();
  seed(here); // n1 edited here 2031-11-03 10:00
  const rows = fileFromRows([['n1', 'Kaveri Agro Traders', 'Metro Fresh Mart', 'disputed', 'changed only in the file', '2031-11-02 09:05', '2031-11-08 12:00']]);
  const parsed = parseImportRows(rows, CO.name);
  // Last sync after our edit: only the file changed it -> plain update, no conflict.
  const plan = planImport(parsed, loadCompanyNotes(CO.id, here), at(2031, 11, 5, 0, 0));
  assert.equal(plan.updated.length, 1);
  assert.equal(plan.conflicts.length, 0);
});

test('rejects a bad tag with its row number and reason; good rows still import', () => {
  const here = new MemoryStorage();
  const rows = fileFromRows([
    ['', 'Kaveri Agro Traders', 'Metro Fresh Mart', 'disputed', 'fine', '', ''], // row 2
    ['', 'Kaveri Agro Traders', 'Metro Fresh Mart', 'urgent', 'bad tag', '', ''], // row 3
    ['', 'Kaveri Agro Traders', '', '', 'no party', '', ''], // row 4
    ['x9', 'Kaveri Agro Traders', 'P', '', 'bad date', '', '07/12/2031'], // row 5
  ]);
  const parsed = parseImportRows(rows, CO.name);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rejected.length, 3);
  assert.equal(parsed.rejected[0].row, 3);
  assert.match(parsed.rejected[0].reason, /tag "urgent" is not allowed/);
  assert.equal(parsed.rejected[1].row, 4);
  assert.match(parsed.rejected[1].reason, /party is empty/);
  assert.equal(parsed.rejected[2].row, 5);
  assert.match(parsed.rejected[2].reason, /last edited "07\/12\/2031" is not a date/);

  const plan = planImport(parsed, loadCompanyNotes(CO.id, here), null);
  assert.equal(plan.rejected.length, 3);
  applyImport(CO.id, plan, here);
  assert.equal(countNotes(CO.id, here), 1); // only the good row
});

test('never deletes notes that are missing from the file', () => {
  const here = new MemoryStorage();
  seed(here); // n1, n2, n3
  const rows = fileFromRows([['n2', 'Kaveri Agro Traders', 'Metro Fresh Mart', '', 'Second note, edited elsewhere', '2031-11-04 08:00', '2031-11-09 08:00']]);
  const plan = planImport(parseImportRows(rows, CO.name), loadCompanyNotes(CO.id, here), null);
  applyImport(CO.id, plan, here);
  const ids = loadCompanyNotes(CO.id, here).map((n) => n.id).sort();
  assert.deepEqual(ids, ['n1', 'n2', 'n3']);
  assert.equal(loadCompanyNotes(CO.id, here).find((n) => n.id === 'n2').text, 'Second note, edited elsewhere');
});

test('old plain-text notes are kept (converted once, same id afterwards)', () => {
  const s = new MemoryStorage();
  s.setItem(notesKey(CO.id, 'Delta Farm Store'), 'पुराना नोट: called on Monday');
  const first = loadPartyNotes(CO.id, 'Delta Farm Store', s);
  assert.equal(first.length, 1);
  assert.equal(first[0].text, 'पुराना नोट: called on Monday');
  assert.equal(loadPartyNotes(CO.id, 'Delta Farm Store', s)[0].id, first[0].id);
  // Other companies' notes are not mixed in.
  s.setItem(notesKey('test-traders', 'X'), 'other company');
  assert.equal(countNotes(CO.id, s), 1);
});

test('add, edit and delete go through one module; list is newest first', () => {
  const s = new MemoryStorage();
  const a = addNote(CO.id, { party: HINDI_PARTY, tag: 'call later', text: 'first' }, s, new Date(2031, 11, 1, 9, 0));
  const b = addNote(CO.id, { party: 'Metro Fresh Mart', text: 'second' }, s, new Date(2031, 11, 1, 10, 0));
  // Same key and shape as before: one JSON list per company + party.
  assert.deepEqual(JSON.parse(s.getItem(notesKey(CO.id, HINDI_PARTY))), [{ id: a.id, tag: 'call later', text: 'first', created: a.created, edited: a.edited }]);
  assert.deepEqual(listNotes(CO.id, s).map((n) => n.text), ['second', 'first']);

  updateNote(CO.id, a.id, { text: 'first, edited', tag: 'disputed' }, s, new Date(2031, 11, 1, 11, 0));
  assert.deepEqual(listNotes(CO.id, s).map((n) => [n.text, n.tag]), [['first, edited', 'disputed'], ['second', '']]);

  deleteNote(CO.id, b.id, s);
  assert.deepEqual(listNotes(CO.id, s).map((n) => n.id), [a.id]);
  assert.equal(s.getItem(notesKey(CO.id, 'Metro Fresh Mart')), null);

  assert.throws(() => addNote(CO.id, { party: 'P', text: '   ' }, s), /needs some text/);
  assert.throws(() => addNote(CO.id, { party: 'P', text: 'x', tag: 'urgent' }, s), /not allowed/);
});

test('party names are matched in one form: extra spaces and Unicode forms', () => {
  const decomposed = 'Sita  Agro Kendra सीता कृषि केंद्र '.normalize('NFD');
  assert.equal(normaliseParty(decomposed), HINDI_PARTY);
  const s = new MemoryStorage();
  addNote(CO.id, { party: decomposed, text: 'x' }, s);
  assert.equal(loadPartyNotes(CO.id, HINDI_PARTY, s).length, 1);
  // Import cleans the party the same way.
  const parsed = parseImportRows(fileFromRows([['', 'Kaveri Agro Traders', `  ${decomposed}`, '', 'from file', '', '']]), CO.name);
  assert.equal(parsed.rows[0].party, HINDI_PARTY);
});

test('all six tags: saved by the app, and accepted on import in any capitals', () => {
  assert.deepEqual(TAGS, ['disputed', 'call later', 'promise to pay', 'partial payment', 'credit note pending', 'escalated']);
  const s = new MemoryStorage();
  for (const tag of TAGS) addNote(CO.id, { party: 'P', tag, text: `note ${tag}` }, s);
  assert.deepEqual(loadPartyNotes(CO.id, 'P', s).map((n) => n.tag), TAGS);

  const parsed = parseImportRows(fileFromRows([
    ['', 'Kaveri Agro Traders', 'P', 'Promise To Pay', 'pays on 10th', '', ''],
    ['', 'Kaveri Agro Traders', 'P', 'PARTIAL  payment', 'paid half', '', ''],
    ['', 'Kaveri Agro Traders', 'P', 'Credit Note Pending', 'waiting for CN', '', ''],
    ['', 'Kaveri Agro Traders', 'P', 'Escalated', 'owner to call', '', ''],
    ['', 'Kaveri Agro Traders', 'P', 'urgent', 'not a tag', '', ''],
  ]), CO.name);
  assert.deepEqual(parsed.rows.map((r) => r.tag), ['promise to pay', 'partial payment', 'credit note pending', 'escalated']);
  assert.equal(parsed.rejected.length, 1);
  assert.match(parsed.rejected[0].reason, /"promise to pay", "partial payment", "credit note pending", "escalated" or leave it empty/);
});
