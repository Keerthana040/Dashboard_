// tests/tally.test.js — npm run verify's parts: the Tally XML client
// (scripts/lib/tally-client.js) against a FAKE local Tally server, and the
// comparison rules (scripts/lib/tally-checks.js). Every name, date and
// amount here is MADE UP; the XML shapes copy what TallyPrime sends.
import http from 'node:http';
import { afterEach, describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, checkSettings, mergeSettings } from '../scripts/lib/settings.js';
import { TOLERANCE, tallyChecks } from '../scripts/lib/tally-checks.js';
import {
  TallyError, parseBillsReceivable, parseCompanies, parseGroupSummary, parseTallyAmount, parseVouchers, tallyClient,
} from '../scripts/lib/tally-client.js';

const CO = 'Kaveri Agro Traders';
const DAY = '2031-03-15';

// ---------- made-up Tally responses ----------
const groupXml = (rows) => `<ENVELOPE>${rows.map(([name, dr, cr]) => `
 <DSPACCNAME>
  <DSPDISPNAME>${name}</DSPDISPNAME>
</DSPACCNAME>
 <DSPACCINFO>
  <DSPCLDRAMT>
   <DSPCLDRAMTA>${dr}</DSPCLDRAMTA>
</DSPCLDRAMT>
  <DSPCLCRAMT>
   <DSPCLCRAMTA>${cr}</DSPCLCRAMTA>
</DSPCLCRAMT>
</DSPACCINFO>`).join('')}
</ENVELOPE>`;

const billsXml = (bills) => `<ENVELOPE>${bills.map(([ref, party, cl]) => `
 <BILLFIXED>
  <BILLDATE>1-Mar-31</BILLDATE>
  <BILLREF>${ref}</BILLREF>
  <BILLPARTY>${party}</BILLPARTY>
</BILLFIXED>
 <BILLCL>${cl}</BILLCL>
 <BILLDUE>15-Mar-31</BILLDUE>
 <BILLOVERDUE>0</BILLOVERDUE>`).join('')}
</ENVELOPE>`;

const voucherXml = (vouchers) => `<ENVELOPE><BODY><DATA><COLLECTION>${vouchers.map(([date, type, no, amount, extra = '']) => `
    <VOUCHER REMOTEID="x-${no}" VCHTYPE="${type}" OBJVIEW="Accounting Voucher View">
     <DATE TYPE="Date">${date}</DATE>
     <VOUCHERTYPENAME>${type}</VOUCHERTYPENAME>
     <VOUCHERNUMBER>${no}</VOUCHERNUMBER>
     <ISOPTIONAL TYPE="Logical">${extra === 'optional' ? 'Yes' : 'No'}</ISOPTIONAL>
     <ISCANCELLED TYPE="Logical">No</ISCANCELLED>
     <AMOUNT TYPE="Amount">${amount}</AMOUNT>
     <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME TYPE="String">Sunrise Farms</LEDGERNAME>
      <AMOUNT TYPE="Amount">999999.00</AMOUNT>
      <BILLALLOCATIONS.LIST>      </BILLALLOCATIONS.LIST>
     </ALLLEDGERENTRIES.LIST>
    </VOUCHER>`).join('')}</COLLECTION></DATA></BODY></ENVELOPE>`;

const companiesXml = (names) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION>${names.map((n) => `<COMPANY NAME="${n}" RESERVEDNAME=""><NAME TYPE="String">${n}</NAME></COMPANY>`).join('')}</COLLECTION></DATA></BODY></ENVELOPE>`;

// ---------- amounts ----------
describe('Tally amounts', () => {
  test('plain, signed, Dr/Cr, brackets, commas, ₹ and empty', () => {
    expect(parseTallyAmount('-28174.82')).toBe(-28174.82);
    expect(parseTallyAmount('1,23,456.50')).toBe(123456.5);
    expect(parseTallyAmount('1,234.50 Dr')).toBe(-1234.5);
    expect(parseTallyAmount('1,234.50 Cr')).toBe(1234.5);
    expect(parseTallyAmount('(500.00)')).toBe(-500);
    expect(parseTallyAmount('₹ 75.25')).toBe(75.25);
    expect(parseTallyAmount('−12')).toBe(-12);
    expect(parseTallyAmount('')).toBe(0);
    expect(parseTallyAmount(null)).toBe(0);
  });
  test('anything unreadable is an error, never a silent 0', () => {
    expect(() => parseTallyAmount('12 lakh')).toThrow(TallyError);
    expect(() => parseTallyAmount('1.2.3')).toThrow(/could not be read/);
  });
});

// ---------- parsers ----------
describe('parsing Tally responses', () => {
  test('Group Summary: debit is negative in Tally, positive here; an overdraft is negative', () => {
    const g = parseGroupSummary(groupXml([['Canara Bank', '-3,00,000.00', ''], ['Axis Bank OD', '', '125000.00'], ['Ramesh &amp; Sons', '-10.50', '']]));
    expect(g.rows).toEqual([{ name: 'Canara Bank', amount: 300000 }, { name: 'Axis Bank OD', amount: -125000 }, { name: 'Ramesh & Sons', amount: 10.5 }]);
    expect(g.total).toBe(175010.5);
  });

  test('Bills Receivable: count and total, in Hindi too', () => {
    const b = parseBillsReceivable(billsXml([['KAT-001', 'Sunrise Farms', '-42000.50'], ['KAT-005', 'Sita Agro Kendra सीता कृषि केंद्र', '-9999.99'], ['KAT-009', 'Patel Agro', '500.00']]));
    expect(b.count).toBe(3);
    expect(b.total).toBe(51500.49);
    expect(b.bills[1].party).toBe('Sita Agro Kendra सीता कृषि केंद्र');
  });

  test('Bills Receivable: a layout it does not understand stops with an error', () => {
    expect(() => parseBillsReceivable('<ENVELOPE><BILLCL>-1.00</BILLCL></ENVELOPE>')).toThrow(/layout/);
  });

  test('vouchers: the voucher\'s own AMOUNT, not a ledger line\'s; unsigned like the dashboard', () => {
    const v = parseVouchers(voucherXml([['20310315', 'Sales', 'S-3', '-23600.00'], ['20310315', 'Receipt', 'R-1', '-12500.00', 'optional']]));
    expect(v).toEqual([
      { date: DAY, type: 'Sales', number: 'S-3', amount: 23600, cancelled: false, optional: false },
      { date: DAY, type: 'Receipt', number: 'R-1', amount: 12500, cancelled: false, optional: true },
    ]);
  });

  test('companies', () => {
    expect(parseCompanies(companiesXml([CO, 'Other &amp; Co']))).toEqual([CO, 'Other & Co']);
  });
});

// ---------- comparison rules ----------
const BOOKS = {
  companyName: CO,
  asOfDate: DAY,
  periodEnd: DAY,
  voucherTypes: { sales: ['Sales'], receipts: ['Receipt'] },
  bills: [{ ref: 'KAT-001', party: 'Sunrise Farms', pending: 42000.5 }, { ref: 'KAT-002', party: 'Patel Agro', pending: 30000 }],
  vouchers: [
    { date: DAY, type: 'Sales', amount: 23600 }, { date: DAY, type: 'Sales', amount: 1 },
    { date: DAY, type: 'Receipt', amount: 12500 }, { date: '2031-03-14', type: 'Sales', amount: 5900 },
  ],
  balances: { cash: 8450, banks: [{ name: 'Canara Bank', amount: 300000 }, { name: 'Axis Bank OD', amount: -125000 }] },
};
const TALLY = () => ({
  balancesDate: DAY,
  vouchersDate: DAY,
  cash: { rows: [{ name: 'Main Cash', amount: 8450 }], total: 8450 },
  banks: { rows: [{ name: 'Canara Bank', amount: 300000 }, { name: 'Axis Bank OD', amount: -125000 }], total: 175000 },
  bills: { count: 2, total: 72000.5 },
  debtors: { rows: [], total: 80000.5 },
  vouchers: [
    { type: 'Sales', amount: 23600, optional: false }, { type: 'Sales', amount: 1, optional: false },
    { type: 'Receipt', amount: 12500, optional: false }, { type: 'Payment', amount: 3200, optional: false },
    { type: 'Sales', amount: 777, optional: true },
  ],
});
const statusOf = (checks) => Object.fromEntries(checks.map((c) => [c.label, c.status]));
const find = (checks, start) => checks.find((c) => c.label.startsWith(start));

describe('dashboard vs Tally', () => {
  test('everything agrees: PASS, with Sundry Debtors as INFO only', () => {
    const checks = tallyChecks(BOOKS, TALLY());
    expect(statusOf(checks)).toEqual({
      [`Cash-in-Hand on ${DAY}`]: 'PASS',
      'Bank: Canara Bank': 'PASS',
      'Bank: Axis Bank OD': 'PASS',
      [`Bank Accounts total on ${DAY}`]: 'PASS',
      [`Total receivables (Bills Receivable) on ${DAY}`]: 'PASS',
      [`Sundry Debtors closing balance on ${DAY} (for reference)`]: 'INFO',
      [`Sales vouchers on ${DAY} (Sales)`]: 'PASS',
      [`Receipt vouchers on ${DAY} (Receipt)`]: 'PASS',
    });
    expect(find(checks, 'Sales').detail).toBe('dashboard 23,601.00, Tally 23,601.00, difference 0.00; 2 vouchers on both');
    expect(find(checks, 'Sundry').detail).toContain('difference 8,000.00');
  });

  test('₹1 allowance: 1.00 passes (and says so), 1.01 does not', () => {
    expect(TOLERANCE).toBe(1);
    const t = TALLY();
    t.cash.total = 8451;
    expect(find(tallyChecks(BOOKS, t), 'Cash').status).toBe('PASS');
    expect(find(tallyChecks(BOOKS, t), 'Cash').detail).toContain('within the ₹1 rounding allowance');
    t.cash.total = 8451.01;
    const c = find(tallyChecks(BOOKS, t), 'Cash');
    expect(c.status).toBe('WARNING');
    expect(c.detail).toBe('dashboard 8,450.00, Tally 8,451.01, difference -1.01');
  });

  test('a bank on only one side is a WARNING', () => {
    const t = TALLY();
    t.banks = { rows: [{ name: 'Canara Bank', amount: 300000 }, { name: 'New Bank', amount: 5 }], total: 300005 };
    const s = statusOf(tallyChecks(BOOKS, t));
    expect(s['Bank: Axis Bank OD']).toBe('WARNING');
    expect(s['Bank: New Bank']).toBe('WARNING');
    expect(s[`Bank Accounts total on ${DAY}`]).toBe('WARNING');
  });

  test('same total but a different count of bills or vouchers is a WARNING', () => {
    const t = TALLY();
    t.bills.count = 3;
    t.vouchers.push({ type: 'Receipt', amount: 0, optional: false });
    const checks = tallyChecks(BOOKS, t);
    expect(find(checks, 'Total receivables').status).toBe('WARNING');
    expect(find(checks, 'Total receivables').detail).toContain('2 bills on the dashboard, 3 in Tally');
    expect(find(checks, 'Receipt').status).toBe('WARNING');
  });

  test('voucher types come from the books\' settings', () => {
    const books = { ...BOOKS, voucherTypes: { sales: ['Tax Invoice'], receipts: ['Receipt'] }, vouchers: BOOKS.vouchers.map((v) => (v.type === 'Sales' ? { ...v, type: 'Tax Invoice' } : v)) };
    const t = TALLY();
    t.vouchers = t.vouchers.map((v) => (v.type === 'Sales' ? { ...v, type: 'Tax Invoice' } : v));
    expect(find(tallyChecks(books, t), 'Sales').status).toBe('PASS');
    expect(find(tallyChecks(books, t), 'Sales').label).toBe(`Sales vouchers on ${DAY} (Tax Invoice)`);
  });
});

// ---------- the client against a fake Tally ----------
const servers = [];
afterEach(async () => { while (servers.length) await new Promise((r) => servers.pop().close(r)); });

// answer(body) -> string | { status, body, utf16 }
async function fakeTally(answer) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push(body);
      const a = answer(body);
      const { status = 200, text = a, utf16 = false } = typeof a === 'string' ? {} : a;
      res.writeHead(status, { 'Content-Type': utf16 ? 'text/xml; charset=utf-16' : 'text/xml; charset=utf-8' });
      res.end(utf16 ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]) : text);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return { client: tallyClient({ host: '127.0.0.1', port: server.address().port }), seen };
}

describe('Tally client', () => {
  test('sends the company and the date, and reads the answer', async () => {
    const { client, seen } = await fakeTally(() => groupXml([['Main Cash', '-8000.00', ''], ['Petty Cash', '-450.00', '']]));
    const cash = await client.groupClosing('Ramesh & Sons Traders', 'Cash-in-Hand', DAY);
    expect(cash.total).toBe(8450);
    expect(seen[0]).toContain('<SVCURRENTCOMPANY>Ramesh &amp; Sons Traders</SVCURRENTCOMPANY>');
    expect(seen[0]).toContain('<SVFROMDATE>20310315</SVFROMDATE><SVTODATE>20310315</SVTODATE>');
    expect(seen[0]).toContain('<GROUPNAME>Cash-in-Hand</GROUPNAME>');
    expect(seen[0]).toContain('<ID>Group Summary</ID>');
  });

  test('vouchers: filtered by date in Tally; other dates in the answer are an error', async () => {
    let xml = voucherXml([['20310315', 'Sales', 'S-3', '-23600.00']]);
    const { client, seen } = await fakeTally(() => xml);
    expect((await client.vouchersOn(CO, DAY)).map((v) => v.amount)).toEqual([23600]);
    expect(seen[0]).toContain('$Date = $$Date:"20310315"');
    xml = voucherXml([['20310314', 'Sales', 'S-2', '-5900.00']]);
    await expect(client.vouchersOn(CO, DAY)).rejects.toThrow(/other dates/);
  });

  test('a UTF-16 answer is read correctly', async () => {
    const { client } = await fakeTally(() => ({ text: companiesXml(['Sita Agro Kendra सीता कृषि केंद्र']), utf16: true }));
    expect(await client.openCompanies()).toEqual(['Sita Agro Kendra सीता कृषि केंद्र']);
  });

  test('company not open: Tally\'s own message, as a TallyError', async () => {
    const { client } = await fakeTally(() => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not set &apos;SVCurrentCompany&apos; to &apos;${CO}&apos;</LINEERROR></DATA></BODY></ENVELOPE>`);
    const err = await client.billsReceivable(CO, DAY).catch((e) => e);
    expect(err).toBeInstanceOf(TallyError);
    expect(err.message).toBe(`Tally refused the request: Could not set 'SVCurrentCompany' to '${CO}'`);
  });

  test('HTTP error and non-XML answers', async () => {
    const { client } = await fakeTally((body) => (body.includes('Group Summary') ? { status: 500, text: 'oops' } : 'not xml'));
    await expect(client.groupClosing(CO, 'Bank Accounts', DAY)).rejects.toThrow(/answered HTTP 500/);
    await expect(client.openCompanies()).rejects.toThrow(/did not send XML/);
  });

  test('Tally not running: a plain message naming the address', async () => {
    const server = http.createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    await new Promise((r) => server.close(r));
    const err = await tallyClient({ host: '127.0.0.1', port }).openCompanies().catch((e) => e);
    expect(err).toBeInstanceOf(TallyError);
    expect(err.message).toContain(`Could not reach Tally at http://127.0.0.1:${port}`);
    expect(err.message).toContain('settings.local.json');
  });
});

test('settings: Tally host and port default to localhost:9000 and are checked', () => {
  expect(DEFAULT_SETTINGS.tally).toEqual({ host: 'localhost', port: 9000 });
  expect(checkSettings(mergeSettings(DEFAULT_SETTINGS, { tally: { port: 9100 } })).tally).toEqual({ host: 'localhost', port: 9100 });
  let err = null;
  try { checkSettings(mergeSettings(DEFAULT_SETTINGS, { tally: { port: '9000', host: '' } })); } catch (e) { err = e; }
  expect(err?.message).toContain('"tally.host" must be a host name');
  expect(err?.message).toContain('"tally.port" must be a port number');
});
