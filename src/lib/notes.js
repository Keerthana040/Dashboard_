// src/lib/notes.js
// Party notes: storage in localStorage (per company, as before), and the
// rules for exporting / importing them through an Excel file.
// Plain JavaScript, no React and no Excel library, so it can be tested
// with `npm test` (the Excel part is in notes-xlsx.js).
//
// Storage (unchanged keys): localStorage["nela:notes:<companyId>:<party>"]
// now holds a JSON list of that party's notes:
//   [{ id, tag, text, created, edited }]   (created / edited are ISO times)
// Older versions stored one plain-text note there; it is converted to a
// one-item list the first time it is read, and nothing is lost.

import { legacyCompanyId } from './company.js';

// The note tags, in the order they appear in the tag menu.
export const TAGS = ['disputed', 'call later', 'promise to pay', 'partial payment', 'credit note pending', 'escalated'];
export const COLUMNS = ['id', 'company', 'party', 'tag', 'note', 'created', 'last edited'];

const prefix = (companyId) => `nela:notes:${companyId}:`;
export function notesKey(companyId, party) {
  return `${prefix(companyId)}${party}`;
}
// When this company's notes were last exported or imported (see conflicts).
export const syncKey = (companyId) => `nela:notes-sync:${companyId}`;

const defaultStorage = () => globalThis.localStorage;

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- storage ----------

function isNoteList(v) {
  return Array.isArray(v) && v.every((n) => n && typeof n === 'object' && typeof n.id === 'string' && typeof n.text === 'string');
}

// The notes of one party, oldest first.
export function loadPartyNotes(companyId, party, storage = defaultStorage()) {
  const key = notesKey(companyId, party);
  const raw = storage.getItem(key);
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw);
    if (isNoteList(parsed)) return parsed;
  } catch { /* not JSON: an old plain-text note */ }
  if (!raw.trim()) return [];
  // Old format: one plain-text note. Convert once and save, so its id stays put.
  const now = new Date().toISOString();
  const migrated = [{ id: newId(), tag: '', text: raw, created: now, edited: now }];
  storage.setItem(key, JSON.stringify(migrated));
  return migrated;
}

export function savePartyNotes(companyId, party, notes, storage = defaultStorage()) {
  const key = notesKey(companyId, party);
  if (notes.length) storage.setItem(key, JSON.stringify(notes));
  else storage.removeItem(key);
}

// Every note of one company, each with its party: [{ id, party, tag, text, created, edited }].
export function loadCompanyNotes(companyId, storage = defaultStorage()) {
  const p = prefix(companyId);
  const parties = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(p)) parties.push(k.slice(p.length));
  }
  return parties.sort().flatMap((party) => loadPartyNotes(companyId, party, storage).map((n) => ({ ...n, party })));
}

export function countNotes(companyId, storage = defaultStorage()) {
  return loadCompanyNotes(companyId, storage).length;
}

// ---------- the ONE way the app changes notes (UI and import alike) ----------

// Party names are compared and stored in one form: Unicode NFC (Hindi typed
// on another computer can arrive in a different but equal-looking form),
// runs of spaces made single, ends trimmed.
export function normaliseParty(party) {
  return String(party ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

const byNewest = (a, b) => ((b.edited ?? '').localeCompare(a.edited ?? '') || (b.created ?? '').localeCompare(a.created ?? '') || a.id.localeCompare(b.id));

// Every note of the company, newest (last edited) first.
export function listNotes(companyId, storage = defaultStorage()) {
  return loadCompanyNotes(companyId, storage).sort(byNewest);
}

function checkFields({ text, tag }) {
  if (!String(text ?? '').trim()) throw new Error('A note needs some text.');
  if (tag && !TAGS.includes(tag)) throw new Error(`Tag "${tag}" is not allowed.`);
}

// Add a note for a party. Returns the saved note (with its party).
export function addNote(companyId, { party, tag = '', text }, storage = defaultStorage(), now = new Date()) {
  const name = normaliseParty(party);
  if (!name) throw new Error('A note needs a party.');
  checkFields({ text, tag });
  const stamp = now.toISOString();
  const note = { id: newId(), tag: tag || '', text, created: stamp, edited: stamp };
  savePartyNotes(companyId, name, [...loadPartyNotes(companyId, name, storage), note], storage);
  return { ...note, party: name };
}

function findNote(companyId, id, storage) {
  const found = loadCompanyNotes(companyId, storage).find((n) => n.id === id);
  if (!found) throw new Error(`Note ${id} not found in ${companyId}.`);
  return found;
}

// Change a note's text and/or tag. Returns the saved note.
export function updateNote(companyId, id, { text, tag }, storage = defaultStorage(), now = new Date()) {
  const { party } = findNote(companyId, id, storage);
  const list = loadPartyNotes(companyId, party, storage);
  const i = list.findIndex((n) => n.id === id);
  const next = { ...list[i], text: text ?? list[i].text, tag: tag ?? list[i].tag ?? '', edited: now.toISOString() };
  checkFields(next);
  list[i] = next;
  savePartyNotes(companyId, party, list, storage);
  return { ...next, party };
}

// Delete one note (only ever done by the user; import never deletes).
export function deleteNote(companyId, id, storage = defaultStorage()) {
  const { party } = findNote(companyId, id, storage);
  savePartyNotes(companyId, party, loadPartyNotes(companyId, party, storage).filter((n) => n.id !== id), storage);
}

export function lastSync(companyId, storage = defaultStorage()) {
  return storage.getItem(syncKey(companyId));
}

// ---------- the date text used in the file: "YYYY-MM-DD HH:mm", local time ----------

const pad = (n) => String(n).padStart(2, '0');
export function formatStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Text "YYYY-MM-DD HH:mm" (local time) -> Date. Also accepts an Excel date
// number, because Excel turns typed dates into numbers when a file is edited.
// Returns null for anything else.
export function parseStamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const days = Math.floor(value);
    const minutes = Math.round((value - days) * 1440);
    const base = new Date(Date.UTC(1899, 11, 30) + days * 86400000); // Excel day 0
    return new Date(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 0, minutes);
  }
  const m = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  // Reject impossible dates such as 2031-02-31 (JavaScript would roll them over).
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d || date.getHours() !== h || date.getMinutes() !== mi) return null;
  return date;
}

// Times are compared to the minute, because that is all the file keeps.
const minuteOf = (date) => Math.floor(date.getTime() / 60000);

// ---------- export ----------

// Rows for the sheet: the header, then one row per note.
export function notesToRows(companyName, notes) {
  return [
    COLUMNS,
    ...notes.map((n) => [n.id, companyName, n.party, n.tag || '', n.text, formatStamp(n.created), formatStamp(n.edited)]),
  ];
}

export function exportFileName(companyName) {
  return `${companyName.replace(/[\\/:*?"<>|]/g, '_').trim()}-notes.xlsx`;
}

// ---------- import: read and validate the rows ----------

const cellText = (v) => (v === null || v === undefined ? '' : String(v).trim());
const normaliseTag = (t) => cellText(t).toLowerCase().replace(/\s+/g, ' ');

// rows: the sheet as an array of rows (row 1 = header).
// Returns { error } when the whole file is refused, else { rows, rejected }.
// Row numbers are Excel's (the header is row 1).
export function parseImportRows(sheetRows, currentCompanyName) {
  if (!sheetRows.length) return { error: 'The file is empty.' };
  const header = sheetRows[0].map((h) => cellText(h).toLowerCase());
  const col = {};
  const missing = [];
  for (const name of COLUMNS) {
    const i = header.indexOf(name);
    if (i === -1) missing.push(name);
    col[name] = i;
  }
  if (missing.length) {
    return { error: `This is not a notes file: column ${missing.map((m) => `"${m}"`).join(', ')} missing in row 1. Expected columns: ${COLUMNS.join(', ')}.` };
  }

  const body = sheetRows.slice(1)
    .map((cells, i) => ({ rowNum: i + 2, cells }))
    .filter(({ cells }) => cells.some((c) => cellText(c) !== ''));
  if (!body.length) return { error: 'The file has no notes in it.' };

  // COMPANY CHECK (whole file): one wrong company refuses everything.
  const want = currentCompanyName.trim();
  const others = [...new Set(body.map(({ cells }) => cellText(cells[col.company])).filter((c) => c && c !== want))];
  if (others.length) {
    return {
      error: `This file has notes for ${others.map((c) => `"${c}"`).join(', ')}, but the selected company is "${want}". Nothing was imported. Notes are never imported into another company; switch to that company first.`,
    };
  }

  const rows = [];
  const rejected = [];
  const seenIds = new Map();
  for (const { rowNum, cells } of body) {
    const id = cellText(cells[col.id]);
    const party = normaliseParty(cells[col.party]);
    const tag = normaliseTag(cells[col.tag]);
    const text = String(cells[col.note] ?? '').trim();
    const createdRaw = cells[col.created];
    const editedRaw = cells[col['last edited']];
    const created = cellText(createdRaw) === '' ? null : parseStamp(createdRaw);
    const edited = cellText(editedRaw) === '' ? null : parseStamp(editedRaw);

    const reasons = [];
    if (!cellText(cells[col.company])) reasons.push('company is empty');
    if (!party) reasons.push('party is empty');
    if (!text) reasons.push('note is empty');
    if (tag && !TAGS.includes(tag)) reasons.push(`tag "${cellText(cells[col.tag])}" is not allowed (use ${TAGS.map((t) => `"${t}"`).join(', ')} or leave it empty)`);
    if (cellText(createdRaw) !== '' && !created) reasons.push(`created "${cellText(createdRaw)}" is not a date like 2031-03-15 09:30`);
    if (cellText(editedRaw) !== '' && !edited) reasons.push(`last edited "${cellText(editedRaw)}" is not a date like 2031-03-15 09:30`);
    if (id && cellText(editedRaw) === '') reasons.push('last edited is empty (needed to decide which copy is newer)');
    if (id && seenIds.has(id)) reasons.push(`id appears twice (also in row ${seenIds.get(id)})`);
    if (id && !seenIds.has(id)) seenIds.set(id, rowNum);

    if (reasons.length) rejected.push({ row: rowNum, reason: reasons.join('; ') });
    else rows.push({ rowNum, id, party, tag, text, created, edited });
  }
  return { rows, rejected };
}

// ---------- import: decide what happens to each row (nothing is saved here) ----------

// existing: loadCompanyNotes(...). lastSync: ISO time of the last export or
// import of this company, or null.
// A CONFLICT is a note that differs between the file and here and was
// edited on both sides since the last export/import (with no export or import yet,
// every differing note counts). The newer copy still wins; the list is a warning.
export function planImport(parsed, existing, lastSync = null, now = new Date()) {
  const byId = new Map(existing.map((n) => [n.id, n]));
  const since = lastSync ? minuteOf(new Date(lastSync)) : null;
  const plan = { added: [], updated: [], skippedOlder: [], unchanged: [], rejected: parsed.rejected, conflicts: [] };

  for (const r of parsed.rows) {
    const ours = r.id ? byId.get(r.id) : null;
    if (!ours) {
      const created = (r.created ?? r.edited ?? now).toISOString();
      plan.added.push({ row: r.rowNum, note: { id: r.id || newId(), party: r.party, tag: r.tag, text: r.text, created, edited: (r.edited ?? r.created ?? now).toISOString() } });
      continue;
    }
    const same = ours.text === r.text && (ours.tag || '') === r.tag && ours.party === r.party;
    if (same) { plan.unchanged.push({ row: r.rowNum, id: r.id }); continue; }

    const fileMin = minuteOf(r.edited);
    const ourMin = minuteOf(new Date(ours.edited));
    const fileNewer = fileMin > ourMin;
    const bothEdited = since === null || (fileMin > since && ourMin > since);
    if (bothEdited) {
      plan.conflicts.push({
        row: r.rowNum, id: r.id, party: r.party,
        ours: { text: ours.text, tag: ours.tag || '', edited: formatStamp(ours.edited) },
        file: { text: r.text, tag: r.tag, edited: formatStamp(r.edited) },
        keeps: fileNewer ? 'file' : 'ours',
      });
    }
    if (fileNewer) {
      plan.updated.push({ row: r.rowNum, before: ours, note: { ...ours, party: r.party, tag: r.tag, text: r.text, edited: r.edited.toISOString() } });
    } else {
      plan.skippedOlder.push({ row: r.rowNum, id: r.id });
    }
  }
  return plan;
}

// Save a plan. Only adds and updates; never deletes a note.
export function applyImport(companyId, plan, storage = defaultStorage(), now = new Date()) {
  const byParty = new Map();
  const partyList = (party) => {
    if (!byParty.has(party)) byParty.set(party, loadPartyNotes(companyId, party, storage));
    return byParty.get(party);
  };
  for (const { before, note } of plan.updated) {
    const { party, ...stored } = note;
    const oldList = partyList(before.party);
    const i = oldList.findIndex((n) => n.id === note.id);
    if (before.party === party) {
      oldList[i] = stored;
    } else {
      // The file moved the note to another party.
      oldList.splice(i, 1);
      partyList(party).push(stored);
    }
  }
  for (const { note } of plan.added) {
    const { party, ...stored } = note;
    partyList(party).push(stored);
  }
  for (const [party, list] of byParty) savePartyNotes(companyId, party, list, storage);
  storage.setItem(syncKey(companyId), now.toISOString());
}

export function markExported(companyId, storage = defaultStorage(), now = new Date()) {
  storage.setItem(syncKey(companyId), now.toISOString());
}

// ---------- notes saved by older versions under one fixed company id ----------
// Older versions stored every company's notes under one fixed id (set
// locally as VITE_LEGACY_COMPANY_ID, see company.js; not set -> nothing). When
// the company derived from the export has another id, the app offers ONCE
// to move those notes to it; nothing moves without the user's click,
// because only the user knows which company they were written for.

export const legacyMovedKey = 'nela:legacy-notes-moved';

// How many old notes could be moved to this company (0 = nothing to offer).
export function legacyNotesToOffer(companyId, storage = defaultStorage(), oldId = legacyCompanyId()) {
  if (!oldId || !companyId || companyId === oldId) return 0;
  if (storage.getItem(legacyMovedKey)) return 0;
  return loadCompanyNotes(oldId, storage).length;
}

// Move every old note to companyId, keeping ids, texts and times; a note
// whose id is already there is not copied twice. Records that it was done.
export function moveLegacyNotes(companyId, storage = defaultStorage(), oldId = legacyCompanyId()) {
  if (!oldId || !companyId || companyId === oldId) return 0;
  const old = loadCompanyNotes(oldId, storage);
  const byParty = new Map();
  for (const { party, ...note } of old) {
    if (!byParty.has(party)) byParty.set(party, []);
    byParty.get(party).push(note);
  }
  let moved = 0;
  for (const [party, notes] of byParty) {
    const here = loadPartyNotes(companyId, party, storage);
    const ids = new Set(here.map((n) => n.id));
    const add = notes.filter((n) => !ids.has(n.id));
    moved += add.length;
    savePartyNotes(companyId, party, [...here, ...add], storage);
    savePartyNotes(oldId, party, [], storage);
  }
  const sync = storage.getItem(syncKey(oldId));
  if (sync && !storage.getItem(syncKey(companyId))) storage.setItem(syncKey(companyId), sync);
  storage.removeItem(syncKey(oldId));
  storage.setItem(legacyMovedKey, `${companyId} ${new Date().toISOString()}`);
  return moved;
}
