// scripts/lib/convert-lib.js
// Reads the four TallyPrime Excel exports and returns the books object that
// scripts/convert.js writes to public/data/books.json. It only copies and
// cleans what is in the exports; it never invents an amount, date or party.
//
// Anything the user must fix (missing folder or file, wrong sheet, missing
// column, exports from different companies or periods) throws ConvertError
// with a plain message. Things worth a look but not fatal are returned as
// warnings.
import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import { ConvertError } from './convert-error.js';
import { companyIdFromName } from '../../src/lib/company.js';

// ---------- small helpers ----------

// Excel stores dates as "days since 30-Dec-1899". 25569 is 1-Jan-1970.
// UTC, so the time zone of the computer cannot shift the day.
export function excelDateToISO(serial) {
  if (typeof serial !== 'number') return null;
  const ms = Math.round((serial - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}

// Non-English text (e.g. Hindi) can arrive as UTF-8 bytes read back as
// Latin-1, so each byte became its own character ("à¤¸à¥..."). Undo it by
// turning the characters back into bytes and reading them as UTF-8, only
// when every character fits in one byte and the result is valid UTF-8.
export function repairText(value) {
  if (typeof value !== 'string') return value;
  if (!/[\u0080-ÿ]/.test(value)) return value; // plain ASCII: nothing to fix
  if (/[^\u0000-ÿ]/.test(value)) return value; // already real Unicode
  const fixed = Buffer.from(value, 'latin1').toString('utf8');
  if (fixed.includes('�')) return value; // would not decode cleanly: leave it
  return fixed;
}

// Looks garbled if it still has the typical mojibake lead characters.
export const GARBLED = /[ÂÃà][\u0080-¿]/;

const cleanString = (value) => (value === null || value === undefined ? '' : repairText(String(value)).trim());

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE_RE = /(\d{1,2})-([A-Za-z]{3})-(\d{4}|\d{2})/;
const PERIOD_RE = new RegExp(`^${DATE_RE.source}(?:\\s+to\\s+${DATE_RE.source})?$`);

// Tally's "1-Oct-26" or "1-Oct-2026" -> "2026-10-01" (null if not a date).
export function tallyDateToISO(text) {
  const m = DATE_RE.exec(String(text ?? '').trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month === -1) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}

// "1-Oct-26 to 1-Nov-26" (or a single date) -> { text, start, end }.
export function parsePeriod(text) {
  const t = String(text ?? '').trim();
  if (!PERIOD_RE.test(t)) return null;
  const parts = t.split(/\s+to\s+/);
  const start = tallyDateToISO(parts[0]);
  const end = tallyDateToISO(parts[parts.length - 1]);
  return start && end ? { text: t, start, end } : null;
}

// ---------- reading one sheet ----------

function readSheet(dataDir, file, sheetName) {
  let wb;
  try {
    wb = XLSX.read(fs.readFileSync(path.join(dataDir, file)), { type: 'buffer' });
  } catch (err) {
    throw new ConvertError(`${file} could not be read as an Excel file (${err.message}).`);
  }
  const sheet = wb.Sheets[sheetName];
  if (!sheet) throw new ConvertError(`${file}: sheet "${sheetName}" not found (the file has: ${wb.SheetNames.join(', ')}). Export the "${sheetName}" report from Tally.`);
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });
}

// The first row whose cells include all the given labels.
function findHeaderRow(rows, labels, file) {
  const idx = rows.findIndex((row) => labels.every((label) => row.some((cell) => typeof cell === 'string' && cell.trim() === label)));
  if (idx === -1) throw new ConvertError(`${file}: no heading row with ${labels.map((l) => `"${l}"`).join(', ')}. The export layout is not the one this tool reads.`);
  return idx;
}

// Column index by heading text, or a clear error naming what was found.
function columns(headerRow, names, file) {
  const header = headerRow.map((c) => cleanString(c));
  const out = {};
  for (const [key, name] of Object.entries(names)) {
    const i = header.indexOf(name);
    if (i === -1) throw new ConvertError(`${file}: column "${name}" missing (headings found: ${header.filter(Boolean).map((h) => `"${h}"`).join(', ')}).`);
    out[key] = i;
  }
  return out;
}

// Company name (cell A1) and the period line above the headings.
function companyAndPeriod(rows, headerIdx, file) {
  const companyName = cleanString(rows[0]?.[0]);
  if (!companyName) throw new ConvertError(`${file}: company name not found in cell A1.`);
  let period = null;
  for (let i = 0; i < headerIdx && !period; i++) period = parsePeriod(cleanString(rows[i]?.[0]));
  if (!period) throw new ConvertError(`${file}: period line (like "1-Apr-25 to 30-Apr-25") not found above the column headings.`);
  return { companyName, period };
}

// The "Debit" / "Credit" row just under the "Particulars" heading.
function debitCreditRow(rows, from, file) {
  for (let i = from; i < Math.min(rows.length, from + 6); i++) {
    const r = rows[i] ?? [];
    if (r.includes('Debit') && r.includes('Credit')) return { row: i, dCol: r.indexOf('Debit'), cCol: r.indexOf('Credit') };
  }
  throw new ConvertError(`${file}: no "Debit" / "Credit" row under the "Particulars" heading. Export it with the balances split into Debit and Credit columns.`);
}

// ---------- 1. Bills Receivable ----------
function readBills(dataDir, file, settings) {
  const rows = readSheet(dataDir, file, 'Bills Receivable');
  const h = findHeaderRow(rows, ['Date', 'Ref. No.', "Party's Name"], file);
  const C = columns(rows[h], {
    date: 'Date', ref: 'Ref. No.', party: "Party's Name", opening: 'Opening', pending: 'Pending', due: 'Due on', overdue: 'Overdue',
  }, file);
  const testRefs = new Set(settings.testEntries.billRefs);

  // Tally puts a second heading line ("Amount", "by days") under the first.
  let start = h + 1;
  if (typeof rows[start]?.[C.date] !== 'number') start += 1;

  const bills = [];
  let totalRow = null;
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => c === null || c === '')) continue;
    if (typeof r[C.date] !== 'number') {
      // Blank date = Tally's total line.
      totalRow = { opening: toNumberOrNull(r[C.opening]), pending: toNumberOrNull(r[C.pending]) };
      break;
    }
    const ref = cleanString(r[C.ref]);
    bills.push({
      date: excelDateToISO(r[C.date]),
      ref,
      party: cleanString(r[C.party]),
      opening: toNumberOrNull(r[C.opening]),
      pending: toNumberOrNull(r[C.pending]),
      dueDate: excelDateToISO(r[C.due]),
      // "Overdue by days" as Tally gave it (text such as "45"); blank when
      // not yet due. Turned into a number, never recalculated.
      overdueDays: toNumberOrNull(r[C.overdue]),
      isTestEntry: testRefs.has(ref),
    });
  }
  return { bills, totalRow, ...companyAndPeriod(rows, h, file) };
}

// ---------- 2. Day Book ----------
function readDayBook(dataDir, file, settings) {
  const rows = readSheet(dataDir, file, 'Day Book');
  const h = findHeaderRow(rows, ['Date', 'Particulars', 'Vch Type', 'Vch No.'], file);
  const C = columns(rows[h], {
    date: 'Date', particulars: 'Particulars', type: 'Vch Type', number: 'Vch No.', debit: 'Debit Amount', credit: 'Credit Amount',
  }, file);

  const vouchers = [];
  let current = null;
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i];
    const first = r[C.date];
    if (typeof first === 'number') {
      // A date in the Date column starts a new voucher.
      const debit = toNumberOrNull(r[C.debit]);
      const credit = toNumberOrNull(r[C.credit]);
      current = {
        date: excelDateToISO(first),
        type: cleanString(r[C.type]),
        number: cleanString(r[C.number]),
        // Particulars of the first line, exactly as Tally printed it
        // (for Sales the customer; for Receipts the bank or cash ledger).
        party: cleanString(r[C.particulars]),
        // The amount Tally shows on the voucher's first line.
        amount: debit ?? credit,
        side: debit !== null ? 'Dr' : 'Cr',
        otherLedgers: [],
        narration: '',
        isTestEntry: false,
      };
      vouchers.push(current);
    } else if (current && first === '') {
      // Blank date ("") = another ledger line of the same voucher.
      const name = cleanString(r[C.particulars]);
      if (name) current.otherLedgers.push(name);
    } else if (current && first === null) {
      // Empty cell: a bill allocation line, or a narration (one text cell).
      const filled = r.filter((c) => c !== null && c !== '');
      if (filled.length === 1 && typeof filled[0] === 'string') {
        const text = cleanString(filled[0]);
        current.narration = current.narration ? `${current.narration} ${text}` : text;
      }
    }
  }

  // Test vouchers named in settings (party + narration pattern): labelled, never removed.
  const rules = settings.testEntries.vouchers.map((r) => ({ party: r.party, re: new RegExp(r.narrationPattern ?? '') }));
  for (const v of vouchers) {
    if (rules.some((r) => v.party === r.party && r.re.test(v.narration))) v.isTestEntry = true;
  }
  return { vouchers, ...companyAndPeriod(rows, h, file) };
}

// ---------- 3. Group Summary (Cash-in-Hand and Bank Accounts) ----------
const GROUPS = ['Cash-in-Hand', 'Bank Accounts', 'Grand Total'];

function readBalances(dataDir, file, settings, warnings) {
  const rows = readSheet(dataDir, file, 'Bank Accounts');
  const h = findHeaderRow(rows, ['Particulars'], file);
  const { row: sub, dCol, cCol } = debitCreditRow(rows, h, file);

  const groupTotals = {};
  const cashAccounts = [];
  const banks = [];
  let group = null;
  for (let i = sub + 1; i < rows.length; i++) {
    const name = cleanString(rows[i][0]);
    if (!name) continue;
    const debit = toNumberOrNull(rows[i][dCol]);
    const credit = toNumberOrNull(rows[i][cCol]);
    // Debit balance positive, credit balance negative (an overdraft).
    const amount = (debit ?? 0) - (credit ?? 0);
    if (GROUPS.includes(name)) {
      groupTotals[name] = amount;
      group = name;
      continue;
    }
    const entry = { name, amount };
    if (group === 'Cash-in-Hand') cashAccounts.push(entry);
    else if (group === 'Bank Accounts') banks.push(entry);
  }
  const foreign = new Set(settings.foreignCurrencyAccounts);
  for (const b of banks) {
    if (foreign.has(b.name)) b.note = 'Foreign-currency account. The export gives one plain number; the currency was not given in the export.';
  }
  if (!('Cash-in-Hand' in groupTotals)) warnings.push(`${file}: no "Cash-in-Hand" group line, so the Cash card is empty.`);
  if (!('Bank Accounts' in groupTotals)) warnings.push(`${file}: no "Bank Accounts" group line, so no banks are shown.`);
  // Cash = Tally's Cash-in-Hand group total, whatever the cash ledgers are called.
  const cash = 'Cash-in-Hand' in groupTotals ? groupTotals['Cash-in-Hand'] : null;
  return { balances: { cash, cashAccounts, banks, groupTotals }, ...companyAndPeriod(rows, h, file) };
}

// ---------- 4. Sales Register (monthly) ----------
function readSalesRegister(dataDir, file) {
  const rows = readSheet(dataDir, file, 'Sales Register');
  const h = findHeaderRow(rows, ['Particulars'], file);
  const { row: sub, dCol, cCol } = debitCreditRow(rows, h, file);
  const months = [];
  let grandTotal = null;
  for (let i = sub + 1; i < rows.length; i++) {
    const name = cleanString(rows[i][0]);
    if (!name) continue;
    const net = (toNumberOrNull(rows[i][cCol]) ?? 0) - (toNumberOrNull(rows[i][dCol]) ?? 0); // sales are credits
    if (name === 'Grand Total') grandTotal = net;
    else months.push({ month: name, amount: net });
  }
  return { salesRegister: { months, grandTotal }, ...companyAndPeriod(rows, h, file) };
}

// ---------- checks across files ----------

function checkSame(label, byFile) {
  const values = Object.values(byFile);
  if (values.every((v) => v === values[0])) return;
  const list = Object.entries(byFile).map(([f, v]) => `    ${f}: ${v}`).join('\n');
  throw new ConvertError(`The four exports do not have the same ${label}:\n${list}\nExport all four from the same company, for the same period.`);
}

const sumPaise = (list, pick) => list.reduce((a, x) => a + Math.round((pick(x) ?? 0) * 100), 0);

// ---------- main ----------

// dataDir: folder with the exports. settings: from loadSettings().
// Returns { books, warnings, voucherTypesFound, garbled }.
export function convertExports({ dataDir, settings, now = new Date() }) {
  if (!fs.existsSync(dataDir) || !fs.statSync(dataDir).isDirectory()) {
    throw new ConvertError(`Data folder not found: ${dataDir}\nCreate it and put the four Tally exports in it (${Object.values(settings.files).join(', ')}), or set "dataFolder" in settings.local.json.`);
  }
  const F = settings.files;
  const missing = Object.values(F).filter((f) => !fs.existsSync(path.join(dataDir, f)));
  if (missing.length) {
    throw new ConvertError(`Missing in ${dataDir}: ${missing.join(', ')}\nThe four Tally exports needed are: ${Object.values(F).join(', ')} (file names can be changed under "files" in settings.local.json).`);
  }

  const warnings = [];
  const billsPart = readBills(dataDir, F.bills, settings);
  const dayBook = readDayBook(dataDir, F.dayBook, settings);
  const balancesPart = readBalances(dataDir, F.groupSummary, settings, warnings);
  const register = readSalesRegister(dataDir, F.salesRegister);

  const parts = { [F.bills]: billsPart, [F.dayBook]: dayBook, [F.groupSummary]: balancesPart, [F.salesRegister]: register };
  checkSame('company name', Object.fromEntries(Object.entries(parts).map(([f, p]) => [f, p.companyName])));
  checkSame('period end date', Object.fromEntries(Object.entries(parts).map(([f, p]) => [f, p.period.end])));

  if (!dayBook.vouchers.length) throw new ConvertError(`${F.dayBook}: no vouchers found under the headings.`);
  // "As of" = the last voucher date in the Day Book.
  const asOfDate = dayBook.vouchers.map((v) => v.date).sort().at(-1);
  const periodEnd = billsPart.period.end;
  if (asOfDate !== periodEnd) {
    warnings.push(`The last Day Book voucher is on ${asOfDate}, but the exports run to ${periodEnd}. "Yesterday" figures are for ${asOfDate}; Tally's days overdue are as of ${periodEnd}.`);
  }

  // Voucher types found, and whether the configured ones match anything.
  const found = new Map();
  for (const v of dayBook.vouchers) found.set(v.type, (found.get(v.type) ?? 0) + 1);
  const voucherTypesFound = [...found.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const typeList = voucherTypesFound.map(([t, n]) => `${t} (${n})`).join(', ');
  for (const [key, label] of [['sales', 'sales'], ['receipts', 'receipts']]) {
    const types = settings.voucherTypes[key];
    const all = dayBook.vouchers.filter((v) => types.includes(v.type));
    const onDay = all.filter((v) => v.date === asOfDate);
    if (!all.length) {
      warnings.push(`No Day Book voucher has a type counted as ${label} (${types.join(', ')}). Types found: ${typeList}. If yours differ, set "voucherTypes.${key}" in settings.local.json.`);
    } else if (sumPaise(onDay, (v) => v.amount) === 0) {
      warnings.push(`${label[0].toUpperCase()}${label.slice(1)} on ${asOfDate} total 0 (${onDay.length} matching vouchers that day; types counted: ${types.join(', ')}).`);
    }
  }
  if (dayBook.vouchers.some((v) => v.amount === null)) {
    warnings.push(`${dayBook.vouchers.filter((v) => v.amount === null).length} Day Book vouchers have no amount on their first line.`);
  }

  const companyName = billsPart.companyName;
  const books = {
    companyId: companyIdFromName(companyName),
    companyName,
    source: 'Exported from TallyPrime to Excel, then converted by scripts/convert.js. Not read live.',
    period: billsPart.period.text,
    periodEnd,
    dayBookPeriod: { start: dayBook.period.start, end: dayBook.period.end },
    asOfDate,
    readAt: now.toISOString(),
    voucherTypes: { sales: [...settings.voucherTypes.sales], receipts: [...settings.voucherTypes.receipts] },
    bills: billsPart.bills,
    billsTotalRowFromTally: billsPart.totalRow,
    vouchers: dayBook.vouchers,
    balances: balancesPart.balances,
    salesRegister: register.salesRegister,
  };

  // Nothing should still look garbled after the repair.
  const garbled = [];
  JSON.stringify(books, (key, value) => {
    if (typeof value === 'string' && GARBLED.test(value)) garbled.push(value);
    return value;
  });

  return { books, warnings, voucherTypesFound, garbled };
}
