// scripts/verify.js
// Compares the dashboard's figures (public/data/books.json) with the same
// figures fetched LIVE from TallyPrime's XML server. Read-only: it writes
// nothing, and it never changes anything in Tally.
//
//   balances and receivables: on the exports' end date (books.periodEnd)
//   sales and receipts:       on the as-of date (books.asOfDate)
//
// Run with: npm run verify   (after npm run convert, with Tally open)
// Options:  --host <name> --port <number>   (default: "tally" in settings)
// Exit code 0: every check passed. 1: a check did not match, or the check
// could not run (Tally not reachable, company not open, no books.json).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConvertError } from './lib/convert-error.js';
import { green, printChecks, red } from './lib/print.js';
import { loadSettings } from './lib/settings.js';
import { tallyChecks, TOLERANCE } from './lib/tally-checks.js';
import { TallyError, tallyClient } from './lib/tally-client.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOKS_FILE = path.join(ROOT, 'public', 'data', 'books.json');

function option(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw new ConvertError(`--${name} needs a value, e.g. --${name} ${name === 'port' ? '9000' : 'localhost'}`);
  return v;
}

function readBooks() {
  if (!fs.existsSync(BOOKS_FILE)) throw new ConvertError(`No converted books found (${path.relative(ROOT, BOOKS_FILE)}). Run npm run convert first.`);
  let books;
  try {
    books = JSON.parse(fs.readFileSync(BOOKS_FILE, 'utf8'));
  } catch (err) {
    throw new ConvertError(`${path.relative(ROOT, BOOKS_FILE)} could not be read: ${err.message}. Run npm run convert again.`);
  }
  for (const k of ['companyName', 'asOfDate', 'bills', 'vouchers', 'balances']) {
    if (books[k] === undefined) throw new ConvertError(`${path.relative(ROOT, BOOKS_FILE)} has no "${k}". It was made by an older version; run npm run convert again.`);
  }
  return books;
}

// The dashboard's company must be open in Tally under exactly the same name.
async function checkCompany(client, company) {
  const open = await client.openCompanies();
  if (open.includes(company)) return;
  if (!open.length) throw new TallyError(`No company is open in Tally. Open "${company}" in TallyPrime and run npm run verify again.`);
  const close = open.find((c) => c.trim().toLowerCase() === company.trim().toLowerCase());
  if (close) throw new TallyError(`The company names do not match exactly: the dashboard has "${company}", Tally has "${close}" open. Re-export from that company and run npm run convert, or open the right company.`);
  throw new TallyError(`The dashboard's company "${company}" is not open in Tally.\nOpen in Tally: ${open.map((c) => `"${c}"`).join(', ')}.\nOpen "${company}" in TallyPrime (or run npm run convert on exports from an open company).`);
}

async function main() {
  const settings = loadSettings(ROOT);
  const port = option('port') ?? settings.tally.port;
  const conn = { host: option('host') ?? settings.tally.host, port: Number(port) };
  if (!Number.isInteger(conn.port) || conn.port < 1 || conn.port > 65535) throw new ConvertError(`--port must be a port number, got ${JSON.stringify(port)}`);

  const books = readBooks();
  const company = books.companyName;
  const balancesDate = books.periodEnd ?? books.asOfDate;
  const vouchersDate = books.asOfDate;
  const client = tallyClient(conn);

  console.log(`Checking ${path.relative(ROOT, BOOKS_FILE)} against Tally at ${client.url}`);
  console.log(`  company:        ${company}`);
  console.log(`  balances, bills on ${balancesDate} (the exports' end date)`);
  console.log(`  sales, receipts on ${vouchersDate} (the dashboard's as-of date)`);
  console.log(`  allowance:      ₹${TOLERANCE} for rounding`);

  await checkCompany(client, company);
  const tally = {
    balancesDate,
    vouchersDate,
    cash: await client.groupClosing(company, 'Cash-in-Hand', balancesDate),
    banks: await client.groupClosing(company, 'Bank Accounts', balancesDate),
    bills: await client.billsReceivable(company, balancesDate),
    debtors: await client.groupClosing(company, 'Sundry Debtors', balancesDate),
    vouchers: await client.vouchersOn(company, vouchersDate),
  };

  const checks = tallyChecks(books, tally);
  console.log('');
  console.log('Dashboard vs live Tally');
  printChecks(checks);
  const bad = checks.filter((c) => c.status === 'WARNING');
  console.log(bad.length
    ? red(`  !! ${bad.length} check(s) did not match Tally. Re-export from Tally and run npm run convert, or look into the lines above.`)
    : green('  The dashboard matches Tally on every check.'));
  if (bad.length) process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  if (err instanceof TallyError || err instanceof ConvertError) {
    console.error(red('VERIFY COULD NOT RUN'));
    console.error(err.message);
  } else {
    console.error(red('VERIFY COULD NOT RUN (unexpected error)'));
    console.error(err);
  }
  process.exitCode = 1;
}
