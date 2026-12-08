// scripts/lib/tally-client.js
// Talks to TallyPrime's XML server (HTTP POST, XML in, XML out). Knows
// nothing about the dashboard: it only asks Tally for figures and returns
// plain numbers, so a later convert can read from Tally instead of Excel.
//
// What was learned by trying it against TallyPrime (see README):
// - A plain Collection's ClosingBalance IGNORES SVFROMDATE/SVTODATE (it gives
//   the same figure for any date). The "Group Summary" and "Bills Receivable"
//   REPORTS do follow SVTODATE, so balances and bills use those reports.
// - A Voucher Collection ignores the dates too; it needs a FILTER on $Date.
//   "$Date = ##SVFromDate" matched nothing; "$Date = $$Date:"YYYYMMDD"" works.
// - Amounts come as plain numbers with Tally's sign: DEBIT IS NEGATIVE.
//   Every function here returns debit-positive amounts (like the dashboard).
// - A company that is not open gives STATUS 0 and a LINEERROR.
// No new dependencies: Node's own fetch and a small XML reader for these
// flat responses.

export class TallyError extends Error {}

export const DEFAULT_TALLY = { host: 'localhost', port: 9000 };
const TIMEOUT_MS = 120000;

export const tallyUrl = ({ host, port } = DEFAULT_TALLY) => `http://${host}:${port}`;

// ---------- small XML helpers ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decodeXml(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
export const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// First <TAG ...>text</TAG> inside a piece of XML (decoded, trimmed), or null.
export function tagText(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`));
  return m ? decodeXml(m[1]).trim() : null;
}

// Removes nested <X.LIST>...</X.LIST> blocks so a voucher's own fields are
// not confused with the same tags inside its ledger lines.
function withoutLists(xml) {
  let prev;
  let out = xml;
  do {
    prev = out;
    out = out.replace(/<([A-Z0-9_]+\.LIST)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g, '').replace(/<[A-Z0-9_]+\.LIST(?:\s[^>]*)?\/>/g, '');
  } while (out !== prev);
  return out;
}

// "1,234.50", "-1234.5", "1,234.50 Dr", "(1,234.50)", "₹ 1,234.50 Cr", "−12"
// -> a number in TALLY's sign (debit negative). Dr / Cr, when present, decide
// the sign. Empty -> 0. Anything else -> TallyError (never a silent 0).
export function parseTallyAmount(text) {
  let s = decodeXml(text).replace(/[\s ₹,]/g, '').replace(/^Rs\.?/i, '').replace(/[−‒–]/g, '-');
  if (s === '') return 0;
  let side = null;
  const suffix = s.match(/(Dr|Cr)\.?$/i);
  if (suffix) { side = suffix[1].toLowerCase(); s = s.slice(0, suffix.index); }
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1); }
  if (!/^\d+(\.\d+)?$/.test(s)) throw new TallyError(`Tally sent an amount that could not be read: ${JSON.stringify(text)}`);
  const n = Number(s);
  if (side === 'dr') return -n;
  if (side === 'cr') return n;
  return negative ? -n : n;
}
const debitPositive = (text) => -parseTallyAmount(text) || 0; // || 0 turns -0 into 0

// "2031-03-15" -> "20310315" (the form Tally accepts in SVFROMDATE etc.).
export function tallyDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso ?? '')) throw new TallyError(`Not a date: ${JSON.stringify(iso)}`);
  return iso.replace(/-/g, '');
}

// ---------- requests ----------

function envelope({ type, id, company, from, to, extraVars = '', tdl = '' }) {
  const vars = [
    '<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>',
    company ? `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>` : '',
    from ? `<SVFROMDATE>${tallyDate(from)}</SVFROMDATE>` : '',
    to ? `<SVTODATE>${tallyDate(to)}</SVTODATE>` : '',
    extraVars,
  ].join('');
  return `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>${type}</TYPE><ID>${escapeXml(id)}</ID></HEADER>`
    + `<BODY><DESC><STATICVARIABLES>${vars}</STATICVARIABLES>${tdl ? `<TDL><TDLMESSAGE>${tdl}</TDLMESSAGE></TDL>` : ''}</DESC></BODY></ENVELOPE>`;
}

function decodeBody(buf, contentType = '') {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (/utf-?16/i.test(contentType)) return buf.toString('utf16le');
  return buf.toString('utf8').replace(/^﻿/, '');
}

// Sends one request; returns the response text. Every failure becomes a
// TallyError with a plain message.
export async function tallyRequest(xml, { host, port, timeoutMs = TIMEOUT_MS } = DEFAULT_TALLY) {
  const url = tallyUrl({ host, port });
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/xml;charset=utf-8' }, body: xml, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const code = err?.cause?.code ?? err?.code ?? err?.name;
    if (code === 'TimeoutError' || code === 'AbortError') throw new TallyError(`Tally at ${url} did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
    throw new TallyError(`Could not reach Tally at ${url} (${code ?? err.message}).\nIs TallyPrime running, with a company open and its XML server (HTTP port ${port}) turned on?\nA different host or port can be set under "tally" in settings.local.json.`);
  }
  const text = decodeBody(Buffer.from(await res.arrayBuffer()), res.headers.get('content-type') ?? '');
  if (!res.ok) throw new TallyError(`Tally at ${url} answered HTTP ${res.status}: ${text.slice(0, 200)}`);
  const lineError = tagText(text, 'LINEERROR');
  if (lineError) throw new TallyError(`Tally refused the request: ${lineError}`);
  if (!text.includes('<ENVELOPE')) throw new TallyError(`Tally at ${url} did not send XML. The first characters were: ${JSON.stringify(text.slice(0, 120))}`);
  return text;
}

// ---------- parsers (exported for tests; they take the response text) ----------

export function parseCompanies(xml) {
  return [...xml.matchAll(/<COMPANY\s+NAME="([^"]*)"/g)].map((m) => decodeXml(m[1]));
}

// Group Summary report: pairs of DSPACCNAME (the line's name) and DSPACCINFO
// (Debit / Credit closing amounts). Lines are the group's ledgers and
// sub-groups, so they add up to the group total.
export function parseGroupSummary(xml) {
  const rows = [];
  const re = /<DSPACCNAME>([\s\S]*?)<\/DSPACCNAME>\s*<DSPACCINFO>([\s\S]*?)<\/DSPACCINFO>/g;
  for (const [, name, info] of xml.matchAll(re)) {
    const amount = debitPositive(tagText(info, 'DSPCLDRAMTA')) + debitPositive(tagText(info, 'DSPCLCRAMTA'));
    rows.push({ name: tagText(name, 'DSPDISPNAME') ?? '', amount: Math.round(amount * 100) / 100 });
  }
  const total = Math.round(rows.reduce((a, r) => a + Math.round(r.amount * 100), 0)) / 100;
  return { rows, total };
}

// Bills Receivable report: one BILLFIXED (date, ref, party) followed by
// BILLCL (pending, debit negative), BILLDUE and BILLOVERDUE per bill.
export function parseBillsReceivable(xml) {
  const bills = [];
  const re = /<BILLFIXED>([\s\S]*?)<\/BILLFIXED>\s*<BILLCL>([^<]*)<\/BILLCL>/g;
  for (const [, fixed, cl] of xml.matchAll(re)) {
    bills.push({ ref: tagText(fixed, 'BILLREF'), party: tagText(fixed, 'BILLPARTY'), pending: debitPositive(cl) });
  }
  const loose = (xml.match(/<BILLCL>/g) ?? []).length;
  if (loose !== bills.length) throw new TallyError(`Bills Receivable: read ${bills.length} bills but the response has ${loose} pending amounts. The report layout is not what this script expects.`);
  const total = Math.round(bills.reduce((a, b) => a + Math.round(b.pending * 100), 0)) / 100;
  return { bills, count: bills.length, total };
}

// Voucher collection: one <VOUCHER> per voucher. The voucher's own AMOUNT is
// its first ledger line (debit negative); the dashboard keeps that amount
// without a sign, so it is returned as a positive number.
export function parseVouchers(xml) {
  return [...xml.matchAll(/<VOUCHER\s[^>]*>([\s\S]*?)<\/VOUCHER>/g)].map(([, body]) => {
    const own = withoutLists(body);
    const date = tagText(own, 'DATE');
    return {
      date: date && /^\d{8}$/.test(date) ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}` : date,
      type: tagText(own, 'VOUCHERTYPENAME'),
      number: tagText(own, 'VOUCHERNUMBER'),
      amount: Math.abs(parseTallyAmount(tagText(own, 'AMOUNT'))),
      cancelled: tagText(own, 'ISCANCELLED') === 'Yes',
      optional: tagText(own, 'ISOPTIONAL') === 'Yes',
    };
  });
}

// ---------- what callers use ----------

export function tallyClient(conn = DEFAULT_TALLY) {
  const ask = (xml) => tallyRequest(xml, conn);
  return {
    url: tallyUrl(conn),

    // Names of the companies open in Tally right now.
    async openCompanies() {
      const tdl = '<COLLECTION NAME="NelaCompanies" ISMODIFY="No"><TYPE>Company</TYPE><NATIVEMETHOD>Name</NATIVEMETHOD></COLLECTION>';
      return parseCompanies(await ask(envelope({ type: 'Collection', id: 'NelaCompanies', tdl })));
    },

    // Closing balance of each line in a group, and the group total, on a date.
    async groupClosing(company, group, date) {
      const xml = envelope({ type: 'Data', id: 'Group Summary', company, from: date, to: date, extraVars: `<GROUPNAME>${escapeXml(group)}</GROUPNAME>` });
      return parseGroupSummary(await ask(xml));
    },

    // Pending bills (Bills Receivable) on a date.
    async billsReceivable(company, date) {
      return parseBillsReceivable(await ask(envelope({ type: 'Data', id: 'Bills Receivable', company, from: date, to: date })));
    },

    // Every voucher dated exactly `date`.
    async vouchersOn(company, date) {
      const fields = ['Date', 'VoucherTypeName', 'VoucherNumber', 'Amount', 'IsCancelled', 'IsOptional'].map((f) => `<NATIVEMETHOD>${f}</NATIVEMETHOD>`).join('');
      const tdl = `<COLLECTION NAME="NelaVouchers" ISMODIFY="No"><TYPE>Voucher</TYPE>${fields}<FILTER>NelaOnDay</FILTER></COLLECTION>`
        + `<SYSTEM TYPE="Formulae" NAME="NelaOnDay">$Date = $$Date:"${tallyDate(date)}"</SYSTEM>`;
      const vouchers = parseVouchers(await ask(envelope({ type: 'Collection', id: 'NelaVouchers', company, tdl })));
      const wrong = vouchers.filter((v) => v.date !== date);
      if (wrong.length) throw new TallyError(`Asked Tally for vouchers dated ${date} but got ${wrong.length} with other dates (e.g. ${wrong[0].date}).`);
      return vouchers;
    },
  };
}
