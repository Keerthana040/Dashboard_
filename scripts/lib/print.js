// scripts/lib/print.js
// Terminal output shared by npm run convert and npm run verify: colours
// (off when not a terminal or NO_COLOR is set) and one line per check.
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const red = (s) => paint('1;31', s);
export const green = (s) => paint(32, s);
export const yellow = (s) => paint(33, s);

const TAGS = { PASS: () => green('PASS   '), WARNING: () => red('WARNING'), SKIP: () => 'SKIP   ', INFO: () => 'INFO   ' };

// "  PASS     label: detail"
export function printChecks(checks) {
  for (const c of checks) console.log(`  ${(TAGS[c.status] ?? (() => c.status))()}  ${c.label}: ${c.detail}`);
}
