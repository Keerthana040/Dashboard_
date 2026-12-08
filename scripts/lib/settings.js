// scripts/lib/settings.js
// Reads settings.json (defaults, committed) and settings.local.json
// (your own values, git-ignored). Objects are merged key by key; lists and
// plain values in settings.local.json replace the default.
import fs from 'node:fs';
import path from 'node:path';
import { ConvertError } from './convert-error.js';

export const DEFAULT_SETTINGS = {
  dataFolder: 'data-raw',
  files: { bills: 'Bills.xlsx', dayBook: 'DayBook.xlsx', groupSummary: 'GrpSum.xlsx', salesRegister: 'sales-register.xlsx' },
  voucherTypes: { sales: ['Sales'], receipts: ['Receipt'] },
  testEntries: { billRefs: [], vouchers: [] },
  foreignCurrencyAccounts: [],
  tally: { host: 'localhost', port: 9000 }, // TallyPrime's XML server, for npm run verify
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function mergeSettings(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra ?? {})) {
    if (k.startsWith('_')) continue;
    out[k] = isObject(v) && isObject(base[k]) ? mergeSettings(base[k], v) : v;
  }
  return out;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new ConvertError(`${path.basename(file)} could not be read: ${err.message}`);
  }
}

const stringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.trim() !== '');

// Throws ConvertError with every problem found, so a typo cannot hide.
export function checkSettings(s) {
  const problems = [];
  if (typeof s.dataFolder !== 'string' || !s.dataFolder.trim()) problems.push('"dataFolder" must be a folder name');
  for (const k of Object.keys(DEFAULT_SETTINGS.files)) {
    if (typeof s.files?.[k] !== 'string' || !s.files[k].trim()) problems.push(`"files.${k}" must be a file name`);
  }
  for (const k of ['sales', 'receipts']) {
    if (!stringList(s.voucherTypes?.[k]) || !s.voucherTypes[k].length) problems.push(`"voucherTypes.${k}" must be a list of voucher type names, e.g. ["Sales"]`);
  }
  if (!stringList(s.testEntries?.billRefs ?? [])) problems.push('"testEntries.billRefs" must be a list of bill references');
  const rules = s.testEntries?.vouchers ?? [];
  if (!Array.isArray(rules) || !rules.every((r) => isObject(r) && typeof r.party === 'string')) {
    problems.push('"testEntries.vouchers" must be a list of { "party": "...", "narrationPattern": "regular expression" }');
  } else {
    for (const r of rules) {
      try { new RegExp(r.narrationPattern ?? ''); } catch { problems.push(`"testEntries.vouchers": bad narrationPattern ${JSON.stringify(r.narrationPattern)}`); }
    }
  }
  if (!stringList(s.foreignCurrencyAccounts ?? [])) problems.push('"foreignCurrencyAccounts" must be a list of ledger names');
  if (typeof s.tally?.host !== 'string' || !s.tally.host.trim()) problems.push('"tally.host" must be a host name, e.g. "localhost"');
  if (!Number.isInteger(s.tally?.port) || s.tally.port < 1 || s.tally.port > 65535) problems.push('"tally.port" must be a port number, e.g. 9000');
  if (problems.length) throw new ConvertError(`Settings problem:\n  - ${problems.join('\n  - ')}`);
  return s;
}

// root: the repository folder. Both files are optional.
export function loadSettings(root) {
  let s = DEFAULT_SETTINGS;
  const main = path.join(root, 'settings.json');
  const local = path.join(root, 'settings.local.json');
  if (fs.existsSync(main)) s = mergeSettings(s, readJson(main));
  if (fs.existsSync(local)) s = mergeSettings(s, readJson(local));
  return checkSettings(s);
}
