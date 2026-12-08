// scripts/convert.js
// Reads the four TallyPrime Excel exports and writes ONE file:
// public/data/books.json. It only copies and cleans what is in the exports.
// Settings: settings.json (defaults) and settings.local.json (yours, git-ignored).
//
// Run with: npm run convert
// Exit code 1 when the exports cannot be converted (the message says why).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConvertError } from './lib/convert-error.js';
import { convertExports } from './lib/convert-lib.js';
import { sanityChecks } from './lib/sanity.js';
import { loadSettings } from './lib/settings.js';
import { green, printChecks, red, yellow } from './lib/print.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = path.join(ROOT, 'public', 'data', 'books.json');

function main() {
  const settings = loadSettings(ROOT);
  const dataDir = path.resolve(ROOT, settings.dataFolder);
  const { books, warnings, voucherTypesFound, garbled } = convertExports({ dataDir, settings });

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(books, null, 2));

  const { balances } = books;
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)} from ${path.relative(ROOT, dataDir) || '.'}`);
  console.log(`  company:        ${books.companyName} (id ${books.companyId})`);
  console.log(`  period:         ${books.period}`);
  console.log(`  as of:          ${books.asOfDate} (last Day Book voucher date)`);
  console.log(`  bills:          ${books.bills.length} (test entries labelled: ${books.bills.filter((b) => b.isTestEntry).length})`);
  console.log(`  vouchers:       ${books.vouchers.length} (test entries labelled: ${books.vouchers.filter((v) => v.isTestEntry).length})`);
  console.log(`  voucher types:  ${voucherTypesFound.map(([t, n]) => `${t} ${n}`).join(', ')}`);
  console.log(`  counted as:     sales = ${books.voucherTypes.sales.join(', ')}; receipts = ${books.voucherTypes.receipts.join(', ')}`);
  console.log(`  cash ledgers:   ${balances.cashAccounts.map((a) => a.name).join(', ') || '(none)'}`);
  console.log(`  banks:          ${balances.banks.map((b) => b.name).join(', ') || '(none)'}`);
  console.log(`  garbled text left: ${garbled.length}`);
  if (garbled.length) console.log(garbled.slice(0, 5));

  if (warnings.length) {
    console.log('');
    for (const w of warnings) console.log(yellow(`WARNING  ${w}`));
  }

  const checks = sanityChecks(books);
  console.log('');
  console.log('Sanity checks (Tally\'s own totals inside the exports; no typed-in numbers)');
  printChecks(checks);
  const bad = checks.filter((c) => c.status === 'WARNING');
  console.log(bad.length
    ? red(`  !! ${bad.length} sanity check(s) did not match. Look into them before trusting the dashboard.`)
    : green('  All sanity checks that could run passed.'));

  if (garbled.length) process.exitCode = 1;
}

try {
  main();
} catch (err) {
  if (err instanceof ConvertError) {
    console.error(red('CONVERT FAILED'));
    console.error(err.message);
    console.error('Nothing was written.');
  } else {
    console.error(red('CONVERT FAILED (unexpected error)'));
    console.error(err);
  }
  process.exitCode = 1;
}
