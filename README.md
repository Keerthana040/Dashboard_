# How this app works (for a new teammate)

This guide explains the app in simple words. Every example uses a **made-up** company, "Kaveri Agro Traders", with made-up dates in 2031 and made-up amounts. They are the same made-up data the tests use. No real books are shown here.

If something says "I did not check this", it means exactly that: I read the code but did not try it.

---

## 1. What this app is

- A shop owner keeps their accounts in **TallyPrime**. Every morning they want one page that answers three questions: "What did we sell yesterday?", "How much money came in?" and "Who owes us money, and how late are they?"
- This app is that page. You export four reports from Tally into Excel files. One command turns them into a single data file, and a web page shows the answers.
- It also lets you write **notes** about each customer, like "Called on Monday, will pay by Friday".
- It **only reads**. It never changes anything in Tally.
- It does **not** have: login, payments, voucher posting (entering new entries), GST filing, or messaging.

---

## 2. The folder map

Think of the project folder as a house. Each room has one job.

| Folder or file | What it is | Private / git-ignored? |
|---|---|---|
| `data-raw/` | Your four Tally Excel exports go here. | **Private, git-ignored.** These are your real books. |
| `public/data/books.json` | The one data file the converter makes from the exports. The web page reads only this. | **Private, git-ignored.** It holds every amount and name from your books. |
| `settings.json` | The default settings (folder name, file names, voucher type names). Same for everyone. | Shared (committed). Never put your own names in it. |
| `settings.local.json` | **Your** settings. They override `settings.json`. You create this file yourself if you need it. | **Private, git-ignored.** It may name your own ledgers or test entries. |
| `.env.local` | **Your** values for the web page (today only `VITE_LEGACY_COMPANY_ID`, see section 7). Copy `.env.example` to make it. | **Private, git-ignored.** |
| `.env.example` | The empty template for `.env.local`. | Shared. |
| `scripts/convert.js` | The command behind `npm run convert`: reads the exports and writes `books.json`. | Shared. |
| `scripts/lib/convert-lib.js` | The part that actually reads the four Excel files and checks them. | Shared. |
| `scripts/lib/sanity.js` | The "Sanity checks" printed at the end of `npm run convert`. | Shared. |
| `scripts/lib/settings.js` | Reads and checks the two settings files. | Shared. |
| `scripts/lib/convert-error.js` | A small helper for "a problem you can fix" errors. | Shared. |
| `scripts/verify.js` | The command behind `npm run verify`: compares the dashboard with live figures from Tally. | Shared. |
| `scripts/lib/tally-client.js` | Talks to TallyPrime's XML server and returns plain numbers. It knows nothing about the dashboard. | Shared. |
| `scripts/lib/tally-checks.js` | The rules for comparing the dashboard with Tally (the ₹1 allowance, PASS / WARNING / INFO). | Shared. |
| `scripts/lib/print.js` | Prints the PASS / WARNING lines for both `convert` and `verify`. | Shared. |
| `src/` | The web page (React). | Shared. |
| `src/App.jsx` | The top of the page: loads `books.json`, the company menu, and puts all the sections together. | Shared. |
| `src/components/` | The sections of the page, one file each (cards, overdue, party list, notes). | Shared. |
| `src/lib/calc.js` | **All the maths** the page shows. If you wonder "where does this number come from?", start here. | Shared. |
| `src/lib/overdue-rules.js` | The day limits for the overdue groups (30 and 90) and the "top 5" sizes. | Shared. |
| `src/lib/company.js` | Turns a company name into a company id. | Shared. |
| `src/lib/notes.js`, `src/lib/notes-xlsx.js` | Everything about notes: saving, editing, Excel export and import. | Shared. |
| `src/lib/format.js` | Shows money the Indian way (₹12,34,567.00) and dates like "15 Mar 2031". | Shared. |
| `src/hooks/useNotes.js` | Keeps the current company's notes in the page's memory. | Shared. |
| `tests/` | Automatic tests. They use only made-up data. `tests/helpers/tally-exports.js` writes a tiny made-up set of the four exports. | Shared. |
| `_parked/` | Old check scripts that are switched off (see section 11). | **Private, git-ignored.** They contain figures from private books. |
| `reports/` | Old output folder of those parked scripts. | **Private, git-ignored.** |
| `dist/` | Made by `npm run build`. A ready-to-host copy of the page. | Git-ignored. **Warning:** it contains a copy of `books.json` (see section 4). |
| `node_modules/` | Downloaded libraries (made by `npm install`). | Git-ignored. |
| `index.html`, `vite.config.js`, `package.json`, `package-lock.json` | The page's starting file, the build tool's settings, the list of commands and libraries. | Shared. |
| `README.md` | This guide (the same text as `docs/HOW-IT-WORKS.md`). | Shared. |
| `docs/HOW-IT-WORKS.md` | This file. | Shared. |

**Why are some things private?** Anything made from your books (the Excel files, `books.json`, reports, the `dist/` copy) contains real customer names and money. It must never go to GitHub.

---

## 3. The first 15 minutes

**You need:** Node.js 18 or newer, and the project folder.

### Step 1: install the libraries

```
npm install
```

When it works, it prints a line like `added N packages, and audited M packages` (I did not note the exact numbers) and then:

```
1 high severity vulnerability
...
Run `npm audit` for details.
```

That warning is about the Excel library (`xlsx`); see section 11. Install still worked (exit code 0).

### Step 2: export four reports from Tally

Export these four reports from TallyPrime to Excel. **All four must be for the same company and end on the same date.**

| Save it as | Tally report | Sheet name inside the file | What must be in it |
|---|---|---|---|
| `Bills.xlsx` | Bills Receivable (pending bills) | `Bills Receivable` | Columns `Date`, `Ref. No.`, `Party's Name`, `Opening`, `Pending`, `Due on`, `Overdue` (the "Overdue by days" column), and Tally's total line at the bottom |
| `DayBook.xlsx` | Day Book | `Day Book` | Columns `Date`, `Particulars`, `Vch Type`, `Vch No.`, `Debit Amount`, `Credit Amount` |
| `GrpSum.xlsx` | Group Summary showing the **Cash-in-Hand** and **Bank Accounts** groups | `Bank Accounts` | A `Particulars` heading, then a row with `Debit` and `Credit`, then the Cash-in-Hand group and its ledgers, the Bank Accounts group and its ledgers, and `Grand Total` |
| `sales-register.xlsx` | Sales Register, monthly summary | `Sales Register` | A `Particulars` heading, a row with `Debit` and `Credit`, one row per month, `Grand Total` |

Each file must also have the **company name in cell A1** and the **period line** (like `1-Mar-31 to 15-Mar-31`) above the column headings. Tally puts both there.

I did not check which exact Tally menu path and export options produce each file. The table describes what the converter reads, not the Tally clicks. If unsure, open one of your exports and compare it with the table.

### Step 3: put the files in `data-raw/`

```
nela-dashboard/
  data-raw/
    Bills.xlsx
    DayBook.xlsx
    GrpSum.xlsx
    sales-register.xlsx
```

Want a different folder or different file names? See section 8.

### Step 4: convert

```
npm run convert
```

**When it works** (made-up example):

```
Wrote public\data\books.json from data-raw
  company:        Kaveri Agro Traders (id kaveri-agro-traders)
  period:         1-Mar-31 to 15-Mar-31
  as of:          2031-03-15 (last Day Book voucher date)
  bills:          6 (test entries labelled: 0)
  vouchers:       6 (test entries labelled: 0)
  voucher types:  Sales 4, Payment 1, Receipt 1
  counted as:     sales = Sales; receipts = Receipt
  cash ledgers:   Main Cash, Petty Cash
  banks:          Canara Bank, Dollar Account, Axis Bank OD
  garbled text left: 0

Sanity checks (Tally's own totals inside the exports; no typed-in numbers)
  PASS     Bills: pending adds up to Tally's total line: 1,19,500.74 = the total line
  PASS     Bills: opening adds up to Tally's total line: 1,40,000.24 = the total line
  PASS     Banks add up to the "Bank Accounts" group total: 2,15,000.00 = the group total
  PASS     Cash ledgers add up to the "Cash-in-Hand" group total: 8,450.00 = the group total
  PASS     Each party's bills add up to its total: 5 parties; party totals add up to total pending
  PASS     Overdue groups + not yet due + just crossed = total pending: overdue groups 90,000.75 + not yet due 7,000.00 + just crossed 22,499.99 = 1,19,500.74 (6 bills)
  PASS     Day Book sales for the as-of month = Sales Register month: 41,301.00 = Sales Register March
  All sanity checks that could run passed.
```

**When the folder is missing:**

```
CONVERT FAILED
Data folder not found: ...\data-raw
Create it and put the four Tally exports in it (Bills.xlsx, DayBook.xlsx, GrpSum.xlsx, sales-register.xlsx), or set "dataFolder" in settings.local.json.
Nothing was written.
```

**When a file is missing:**

```
CONVERT FAILED
Missing in ...\data-raw: GrpSum.xlsx
The four Tally exports needed are: Bills.xlsx, DayBook.xlsx, GrpSum.xlsx, sales-register.xlsx (file names can be changed under "files" in settings.local.json).
Nothing was written.
```

Read the summary lines carefully, even when it works. Is the company right? Is "as of" the day you expect? Are your cash ledgers and banks all listed?

### Step 5: start the page

```
npm run dev
```

It prints:

```
  VITE v8.4.1  ready in 768 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

Open that address in your browser. You see the dashboard. Press `Ctrl+C` in the terminal to stop it.

If you skipped Step 4, the page shows: **"No converted books found. Run npm run convert."**

### Step 6 (optional): run the tests

```
npm test
```

When it works: `Test Files  8 passed (8)` and `Tests  58 passed (58)`. The tests do not need your books.

---

## 4. Every npm script

| Script | What it does, in plain words | Reads | Writes | When to run |
|---|---|---|---|---|
| `npm run convert` | Turns the four Excel exports into `books.json`, then checks the numbers | `settings.json`, `settings.local.json`, the four exports | `public/data/books.json` | Every time you have new exports |
| `npm run verify` | Asks TallyPrime (running on this computer) for the same figures and compares them with the dashboard | `public/data/books.json`, the settings, live Tally | Nothing | After `npm run convert`, with Tally open on the same company |
| `npm run dev` | Starts the page on your computer, for daily use | `index.html`, `src/`, `public/data/books.json` | Nothing | Whenever you want to look at the dashboard |
| `npm test` | Runs the automatic tests (made-up data only) | `tests/`, `src/`, `scripts/`, `settings.json` | Made-up Excel files in your system temp folder; they are removed after, except one empty folder per run (see the last list) | After changing any code |
| `npm run build` | Makes a ready-to-host copy of the page in `dist/` | `src/`, `public/` | `dist/` | Only if you really mean to host it (see the warning) |
| `npm run preview` | Shows the `dist/` copy on your computer | `dist/` | Nothing | After `npm run build`, to look at it |

**Good and bad results:**

- **convert, good:** `Wrote public\data\books.json ...`, a summary, and the Sanity checks block. The exit code is 0.
- **convert, bad:** `CONVERT FAILED` and a message saying which file and what is wrong, then `Nothing was written.` The exit code is 1.
- **convert, "good but look":** it wrote the file, but printed `WARNING ...` lines, or a sanity check said `WARNING`. The page will open, but do not trust those numbers until you understand the warning.
- **verify, good:** every line says `PASS` (an `INFO` line is fine), then `The dashboard matches Tally on every check.` The exit code is 0.
- **verify, bad:** a line says `WARNING`, or it prints `VERIFY COULD NOT RUN` and the reason. The exit code is 1. See "Checking against live Tally" below.
- **dev, good:** the `Local: http://localhost:5173/` line. **Bad:** an error instead of that line. I did not check what happens when port 5173 is already busy. Vite usually picks the next free port and prints it.
- **test, good:** everything passed. **Bad:** lines starting with `×` or `FAIL`, and the summary says `x failed`.
- **build, good:** `✓ built in ...`. **Warning:** I checked that the build copies `public/data/books.json` into `dist/data/books.json`. So **`dist/` contains your books**. Never upload `dist/` anywhere you haven't decided on purpose.
- **preview, good:** a `Local: http://localhost:4173/` line (that is Vite's usual preview port; I ran it on another port, so I did not check the default).

### The sanity checks, one by one

They compare the converted data with **Tally's own totals inside the same exports**. You never type a number in.

| Check | What it means | If it says WARNING |
|---|---|---|
| Bills: pending adds up to Tally's total line | Add up every bill's pending amount. It should equal the total line Tally put at the bottom of `Bills.xlsx`. | A bill row may have been skipped, or the export was edited by hand. Export again; do not edit the file. |
| Bills: opening adds up to Tally's total line | The same, for the opening amounts. | Same as above. |
| Banks add up to the "Bank Accounts" group total | Each bank's balance, added up, should equal Tally's group total line. | A bank ledger may sit outside the group, or the file was edited. Check the Group Summary export. |
| Cash ledgers add up to the "Cash-in-Hand" group total | The same, for cash ledgers. | Same as above. |
| Each party's bills add up to its total | The party list's totals are checked against a separate count of each party's bills. | This should never fail. If it does, it is a bug: tell the team. |
| Overdue groups + not yet due + just crossed = total pending | Every pending bill must land in exactly one group on the Overdue section. | Some bills are already due, but Tally gave no "days overdue" for them. Check the "Overdue by days" column in the export. |
| Day Book sales for the as-of month = Sales Register month | The month's sales from the Day Book should equal that month in the Sales Register. | Usually your sales use a different voucher type name (see `voucherTypes.sales` in section 8). It says **SKIP** (not a problem) when the Sales Register has no row for that month, or the Day Book does not start on the 1st of the month. |

A made-up example of a warning (here, the Bills total line was changed by hand):

```
  WARNING  Bills: pending adds up to Tally's total line: 1,19,500.74 vs 1,19,000.00 (difference 500.74) against the total line
  !! 1 sanity check(s) did not match. Look into them before trusting the dashboard.
```

A warning does **not** stop the converter. It still writes `books.json`, and the exit code is still 0. You must read the output.

### Checking against live Tally (`npm run verify`)

The sanity checks only compare the Excel files with themselves. `npm run verify` closes the last gap: it asks **TallyPrime itself** for the same figures and compares them with the dashboard. It only reads: it writes no file and changes nothing in Tally.

**Before you run it:**

1. TallyPrime is running on this computer, with the **same company** open (the name must match exactly).
2. Tally's XML server is on. It listens on `localhost:9000` by default. Another host or port goes under `tally` in `settings.local.json`, or on the command line: `npm run verify -- --port 9100`. (I did not check the exact Tally menu that turns the server on.)
3. You have run `npm run convert`.

**Which dates it asks for:**

- Cash, banks and receivables: the exports' **end date** (the `period` end, which is what the Group Summary and Bills Receivable exports show).
- Sales and receipts: the dashboard's **as-of date** ("yesterday").

Usually both are the same day. The first lines of the output say which dates were used.

**What it checks** (a made-up example):

```
Dashboard vs live Tally
  PASS     Cash-in-Hand on 2031-03-15: dashboard 8,450.00, Tally 8,450.00, difference 0.00
  PASS     Bank: Canara Bank: dashboard 3,00,000.00, Tally 3,00,000.00, difference 0.00
  PASS     Bank: Axis Bank OD: dashboard -1,25,000.00, Tally -1,25,000.00, difference 0.00
  PASS     Bank Accounts total on 2031-03-15: dashboard 1,75,000.00, Tally 1,75,000.00, difference 0.00
  PASS     Total receivables (Bills Receivable) on 2031-03-15: dashboard 72,000.50, Tally 72,000.50, difference 0.00; 2 bills on both
  INFO     Sundry Debtors closing balance on 2031-03-15 (for reference): Tally 80,000.50; ... difference 8,000.00. ...
  PASS     Sales vouchers on 2031-03-15 (Sales): dashboard 23,601.00, Tally 23,601.00, difference 0.00; 2 vouchers on both
  PASS     Receipt vouchers on 2031-03-15 (Receipt): dashboard 12,500.00, Tally 12,500.00, difference 0.00; 1 vouchers on both
  The dashboard matches Tally on every check.
```

- **PASS** means the two figures are within **₹1** of each other (for rounding). Anything more is a **WARNING**.
- The bill and voucher **counts** must match too. Same total but a different count is a WARNING.
- A bank in Tally's "Bank Accounts" group but not on the dashboard, or the other way round, is a WARNING.
- **Receivables:** the dashboard's "total pending" is the sum of the bills in the **Bills Receivable** report, so that is the figure that must match. The **Sundry Debtors** closing balance is shown as **INFO** only. It is often a different number, because of advances, on-account receipts and parties without bill-wise details. It never fails the run.

**If a line says WARNING:** usually something was entered or changed in Tally after you exported. Export the four files again, run `npm run convert`, then `npm run verify`.

---

## 5. How the numbers travel

Think of a relay race. The number is the baton. It passes from Tally, to an Excel file, to the converter, to `books.json`, to the maths, and finally to the card on the screen.

### "Yesterday's sales"

1. **Tally → Excel.** The Day Book export has one block of lines per voucher. The first line of a voucher has the date, the first ledger (for a sale, the customer), the voucher type (`Sales`), and the amount in `Debit Amount` or `Credit Amount`.
   *Example:* `15-Mar-31 · Sunrise Farms · Sales · S-3 · 23,600.00`
2. **Converter** (`scripts/lib/convert-lib.js`, `readDayBook`). It finds the columns by their headings. A row with a date starts a new voucher. It keeps the date, the type, the number, the first ledger and the **amount from that first line**. Rows with an empty date are the voucher's other ledgers; a one-cell row is the narration.
3. **"Yesterday"** is decided in the converter: `asOfDate` = **the last date that has any voucher in the Day Book**. It is not the calendar's yesterday.
   *Example:* the last voucher is on 2031-03-15, so "yesterday" is 15 Mar 2031.
4. **`books.json`** now holds `asOfDate`, a list of `vouchers`, and `voucherTypes` (which type names count as sales and receipts, copied from your settings).
5. **The maths** (`src/lib/calc.js`, `morningPicture` → `dayTotal`). It picks every voucher whose type is in `voucherTypes.sales` and whose date is `asOfDate`, and adds up their amounts in whole paise, so there are no rounding errors.
   *Example:* 23,600.00 + 1.00 = 23,601.00, from 2 vouchers.
6. **The card** (`src/components/MorningPicture.jsx`) shows `₹23,601.00` and "2 Sales vouchers · incl. GST".

"Collected" works the same way, using `voucherTypes.receipts` (default `Receipt`).

### Cash

1. **Excel:** in `GrpSum.xlsx`, the `Cash-in-Hand` line is a group total, and the lines under it are its ledgers.
   *Example:* `Cash-in-Hand 8,450` · `Main Cash 8,000` · `Petty Cash 450`.
2. **Converter** (`readBalances`). A Debit balance counts as plus, a Credit balance as minus. `cash` = the **Cash-in-Hand group total**, and `cashAccounts` lists its ledgers.
3. **Card:** "Cash" shows ₹8,450.00 with a small table: Main Cash, Petty Cash.

### Bank

1. **Excel:** the `Bank Accounts` group line, then one line per bank.
2. **Converter:** each bank becomes `{ name, amount }`. An overdraft (a Credit balance) becomes a **minus** amount.
   *Example:* Axis Bank OD −1,25,000.
3. **Maths:** `bankTotal` = all banks added up.
4. **Card:** "Bank" lists each bank, then "Total (as Tally adds it)". A bank named in `foreignCurrencyAccounts` (settings) is shown **without** a ₹ sign, with a note. The export gives a plain number with no currency, and this app cannot know the currency.

### The overdue groups

1. **Excel:** each row of `Bills.xlsx` has a due date (`Due on`) and Tally's "Overdue by days" number.
2. **Converter:** it keeps both. "Overdue by days" is stored exactly as Tally gave it (empty becomes `null`). **It is never recalculated.**
3. **Maths** (`src/lib/calc.js`, `overdueOverview`). Every bill goes into exactly one place:
   - **Just crossed**: due date = the as-of date. On that day Tally shows 0 days overdue; tomorrow it will be overdue.
   - **Not yet due**: due date is after the as-of date.
   - **1-30 days late**, **31-90 days late**, **Over 90 days late**: by Tally's "Overdue by days" number. The limits 30 and 90 live in `src/lib/overdue-rules.js`.
   *Example:* a bill due 2031-03-15 is "just crossed". One due 2031-03-25 is "not yet due". One that Tally says is 45 days late goes in "31-90 days late".
4. **Screen** (`src/components/Overdue.jsx`): the two thin lines, three cards, and a last line showing that everything adds up to the total pending.

**Where each rule lives:**

| Rule | File and function |
|---|---|
| "Yesterday" = last voucher date | `scripts/lib/convert-lib.js`, `convertExports` (sets `asOfDate`) |
| Which voucher types are sales / receipts | `settings.json` / `settings.local.json` → `voucherTypes`; used in `src/lib/calc.js`, `morningPicture` |
| Overdue groups (30 / 90 days) | `src/lib/overdue-rules.js` (`LATE_LIMITS`, `OVERDUE_BUCKETS`); used in `src/lib/calc.js`, `overdueOverview` |
| Just crossed | `src/lib/calc.js`, `overdueOverview` and `justCrossedOverdue` (due date = as-of date) |
| Not yet due | `src/lib/calc.js`, `isNotYetDue` (due date after the as-of date) |
| Dot colours | `src/lib/calc.js`, `lateLevel` (uses `LATE_LIMITS`) |
| Call list size, top-N size | `src/lib/overdue-rules.js` (`CALL_LIST_SIZE`, `TOP_PARTIES`) |

---

## 6. The dashboard, section by section

From top to bottom:

1. **Header.** The title "NELA" and the **Company** menu. The first choice is the company from your `books.json`. The second is **"Test Traders (demo)"**, a made-up company with no data, there only to show that notes stay separate.
2. **Export notes / Import notes buttons.** See section 7.
3. **Age banner** (`StaleBanner.jsx`). It says "Books read on 15 Mar 2031, 2 days ago." Here "books read on" means **the as-of date**. If that date is more than 1 day before today (by your computer's clock), it turns into a warning: "These figures are old ... anything entered in Tally after ... is not shown here." The small line under it says when you ran the converter.
4. **Morning picture** (`MorningPicture.jsx`, maths in `morningPicture`). It states which date "yesterday" is, then four cards:
   - **Yesterday's sales**: the total of sales-type vouchers on the as-of date, the count, and "incl. GST". If test entries are inside, a small line says so.
   - **Collected**: the same for receipt-type vouchers.
   - **Cash**: the Cash-in-Hand group total, with its ledgers.
   - **Bank**: each bank, and the total.
   *Look at:* is the date right? Do the sales look like a normal day?
5. **Overdue** (`Overdue.jsx`, maths in `overdueOverview`):
   - **"Just crossed today"** line: money due on the as-of date. Click it to see the parties.
   - **"Not yet due"** line: money due later. Click it to see the parties.
   - **Three cards**: 1-30, 31-90 and over 90 days late. Each shows the amount, the number of bills and parties, and the top 5 parties by amount. "Show all" shows every party.
   - **Last line**: overdue groups + not yet due + just crossed = total pending. If something does not add up, it says so in bold.
   - Each party row has a **coloured dot**: yellow up to 30 days late, orange 31-90, red over 90. It uses the party's oldest bill. The words ("Late 45 days") are in the dot's tooltip too, so colour is never the only signal.
   - Clicking a party opens its bills in the Parties panel.
6. **Parties and bills** (`PartyBills.jsx`, maths in `partyOverview`):
   - A header line: how many parties, how many pending bills, and the total pending.
   - On the left, a searchable list of parties, biggest amount first.
   - Click a party to see its bills on the right: Ref, Bill date, Due date, Pending, and Days overdue "as Tally gave". Bills not due yet say "not yet due". There is a total row, and a notes box for that party.
   - Test entries have a "test entry" badge.
7. **Notes** (`NotesSection.jsx`). At the top is **"Suggested call today"** (`CallToday.jsx`, maths in `callList`): the 5 parties with the most money just crossed into overdue. For each: the just-crossed amount, their "total overdue" (bills already 1 or more days late), the oldest bill's dot, a note count, and an **Add note** button. Under it are all notes for this company as cards, newest first.

---

## 7. Notes

**Saving a note, step by step:**

1. Open a party (or click "Add note" in "Suggested call today").
2. Type the note, pick a tag if you like, and click **Add note**.
3. The note is saved at once in your **browser's localStorage** (a small storage box inside the browser), and the card appears straight away.

**Where exactly?** Under a key like `nela:notes:<companyId>:<party name>`. Each key holds the list of that party's notes. Each note has an id, a tag, the text, and the "created" and "last edited" times.
*Example:* `nela:notes:kaveri-agro-traders:Sunrise Farms`.

**Company separation.** The company id is part of the key, so different companies never mix. The id is made from the company name in the export: "Kaveri Agro Traders" becomes `kaveri-agro-traders`. A name with no English letters gets `company-` plus a short code. You can test this with "Test Traders (demo)": a note added there does not appear in your real company, and the other way round.

**Edit and Delete.** Every card has Edit and Delete. Delete asks you to confirm ("Yes, delete").

**The tags** (`src/lib/notes.js`, `TAGS`): ⚠️ disputed, 📞 call later, 🤝 promise to pay, 💰 partial payment, 🧾 credit note pending, 🔺 escalated, or no tag.

**Export notes.** It downloads `<Company name>-notes.xlsx` with the current company's notes. The columns are `id, company, party, tag, note, created, last edited`, and the times are text like `2031-03-15 09:30` in your computer's local time. **This file contains your notes and party names: treat it like the books.**

**Import notes.** Pick a notes `.xlsx`. It is read in the browser; nothing is uploaded. You first see a **preview** (New, Updated, Skipped because older, Rejected, Unchanged, Conflicts). Nothing is saved until you click **Apply import**.

**The merge rules:**

- If **any** row names a different company, the whole file is refused.
- A row **with an id we already have** replaces our copy only if its "last edited" time is **newer** (compared to the minute).
- A row **without an id** becomes a new note. A row with an id we don't have is added as a new note with that id.
- A wrong tag, an empty party, an empty note or a bad date rejects **that row only**, with the row number and the reason.
- **Import never deletes a note.** Notes that are not in the file stay.
- A **conflict** means the same note was changed both here and in the file since your last export or import. The newer copy still wins; the preview just lists it so you can look.

**Notes from an older version.** Older versions saved every company's notes under one fixed company id. That id was made from a real company name, so it is **not in the code**: put it in `.env.local` as `VITE_LEGACY_COMPANY_ID=...` and restart `npm run dev`. If it is not set, the app does not look for old notes. If you load a company with a different id and such old notes exist, a banner offers **once** to move them. A button does it, never automatically. Click it only if those notes were written for this company.

**Limits:**

- Notes live in **one browser on one computer**. A different browser, a different computer, or clearing the browser's data means they are not there.
- Sharing is manual: Export on one computer, carry the file, Import on the other.
- Notes are matched by **party name**. If a party is renamed in Tally, its old notes stay under the old name. (I did not check this with a real rename; it follows from how the key is built.)

---

## 8. What is fixed and what can be changed

### Fixed (it must stay as Tally makes it)

| What | Why |
|---|---|
| Sheet names `Bills Receivable`, `Day Book`, `Bank Accounts`, `Sales Register` | This is how the converter knows which report it is reading. |
| Column headings `Date`, `Ref. No.`, `Party's Name`, `Opening`, `Pending`, `Due on`, `Overdue`, `Particulars`, `Vch Type`, `Vch No.`, `Debit Amount`, `Credit Amount`, `Debit`, `Credit` | Columns are found **by name**, so a renamed heading stops the converter instead of reading the wrong column. |
| Group names `Cash-in-Hand`, `Bank Accounts`, `Grand Total` | They tell cash lines from bank lines. |
| Company name in cell A1, and a period line like `1-Mar-31 to 15-Mar-31` above the headings | Used to check that all four files belong together. |
| The Day Book's shape: a dated first line, then lines with an empty date, then a narration | That is how vouchers are told apart. |
| The notes storage keys `nela:notes:...` | Changing them would hide every note already saved. |

### Changeable (put them in `settings.local.json`)

Make a file `settings.local.json` next to `settings.json` and copy in **only** the keys you want to change. Objects are merged key by key; lists replace the default.

| Key | Default | What it changes |
|---|---|---|
| `dataFolder` | `"data-raw"` | Folder with the exports (relative to the project folder) |
| `files.bills`, `files.dayBook`, `files.groupSummary`, `files.salesRegister` | `Bills.xlsx`, `DayBook.xlsx`, `GrpSum.xlsx`, `sales-register.xlsx` | The file names |
| `voucherTypes.sales` | `["Sales"]` | Voucher types counted as sales |
| `voucherTypes.receipts` | `["Receipt"]` | Voucher types counted as money collected |
| `testEntries.billRefs` | `[]` | Bill references to label "test entry" (they stay in all totals) |
| `testEntries.vouchers` | `[]` | Rules like `{ "party": "Test Party", "narrationPattern": "^trial \\d+$" }` to label test vouchers |
| `foreignCurrencyAccounts` | `[]` | Bank ledgers shown without a ₹ sign, with a note |
| `tally.host`, `tally.port` | `"localhost"`, `9000` | Where `npm run verify` finds TallyPrime's XML server |

*Example* `settings.local.json`:

```json
{
  "dataFolder": "my-exports",
  "voucherTypes": { "sales": ["Sales", "Tax Invoice"] }
}
```

**Changeable in code** (not settings): the 30 / 90 day limits and the "5" sizes in `src/lib/overdue-rules.js`. Change them there and nowhere else. One test (`tests/overdue.test.js`) checks they are exactly 30 and 90, so it will need updating too.

A typo in the settings (a wrong type, an empty list) stops `npm run convert` with `Settings problem:` and a list of every problem.

---

## 9. What can go wrong

| Problem | What you see | Likely cause | Fix |
|---|---|---|---|
| No data folder | `CONVERT FAILED` / `Data folder not found: ...\data-raw` | The folder doesn't exist, or `dataFolder` points somewhere else | Create `data-raw/` and put the four files in it, or fix `dataFolder` |
| A file missing | `CONVERT FAILED` / `Missing in ...: GrpSum.xlsx` | A file wasn't exported, or has another name | Export it, or set its name under `files` |
| Wrong sheet | `...: sheet "Day Book" not found (the file has: ...)` | A different report was exported, or the sheet was renamed | Export the right report; don't rename sheets |
| Renamed or missing heading | `CONVERT FAILED` / `DayBook.xlsx: column "Debit Amount" missing (headings found: ...)` | A different export layout, or the file was edited | Export again from Tally without editing |
| No Debit/Credit row | `GrpSum.xlsx: no "Debit" / "Credit" row under the "Particulars" heading` | The balance wasn't split into Debit and Credit columns | Export with Debit and Credit columns |
| Mixed dates | `The four exports do not have the same period end date:` and one line per file | One file was exported for another period | Export all four again, ending on the same date |
| Mixed companies | `The four exports do not have the same company name:` and one line per file | One file is from another company | Export all four from the same company |
| No period line | `...: period line (like "1-Apr-25 to 30-Apr-25") not found above the column headings` | The top rows were deleted or the layout differs | Export again without editing |
| Custom voucher names | `WARNING  No Day Book voucher has a type counted as sales (Sales). Types found: ...`, the sales card shows ₹0.00, and the Sales Register check says WARNING | Your company uses its own voucher type names | Add them to `voucherTypes.sales` / `voucherTypes.receipts` and run `npm run convert` again |
| Last voucher earlier than the period end | `WARNING  The last Day Book voucher is on ..., but the exports run to ...` | No vouchers on the last day of the period | Fine if expected (for example a holiday); "yesterday" is then the last day with vouchers |
| A sanity check WARNING | `WARNING  ...` and `!! N sanity check(s) did not match` | See the sanity table in section 4 | Read the line; usually export again or fix the settings |
| Tally not reachable | `VERIFY COULD NOT RUN` / `Could not reach Tally at http://localhost:9000 (ECONNREFUSED).` | TallyPrime is closed, or its XML server is off or on another port | Start Tally, turn the server on, or set `tally.port` |
| Company not open in Tally | `VERIFY COULD NOT RUN` / `The dashboard's company "..." is not open in Tally.` and the list of open companies | Another company is open, or none | Open the same company in Tally |
| Company names differ | `VERIFY COULD NOT RUN` / `The company names do not match exactly: ...` | The name differs only in capitals or spaces | Open the right company, or export from it again and convert |
| A verify line says WARNING | `WARNING  ...: dashboard ..., Tally ..., difference ...` | Tally changed after the export, or the exports were for another day | Export again, `npm run convert`, `npm run verify` |
| No `books.json` | The page says `No converted books found. Run npm run convert.` | `npm run convert` never ran, or failed | Run `npm run convert` and read its output |
| Old figures | The banner says "These figures are old" | The exports are older than yesterday | Export again from Tally and convert |
| Cash card empty | `WARNING  GrpSum.xlsx: no "Cash-in-Hand" group line, so the Cash card is empty.` | The Group Summary doesn't include the Cash-in-Hand group | Export the Group Summary with that group |
| Notes "gone" | No note cards | Another browser or computer, browser data cleared, or another company selected | Pick the right company; use Export / Import to move notes |
| Import refused | `This file has notes for "...", but the selected company is "...". Nothing was imported.` | The notes file is from another company | Select that company first |

---

## 10. Before pushing to GitHub

1. Run `npm test`. Everything must pass.
2. Run `git status` and read the list.
3. Run `git add -n .` (a dry run: it only lists, it adds nothing). Check that **none** of these appear:
   - any `.xlsx` file (exports, reports or notes files)
   - `public/data/books.json`
   - anything under `data-raw/`, `_parked/`, `reports/` or `dist/`
   - `settings.local.json`
4. If one appears, **stop**. Check that `.gitignore` still lists it, and don't push.
5. Make sure no test, comment or README line contains a real customer name, bill number, amount, date or phone number. Use made-up values like the ones in `tests/helpers/tally-exports.js`.
6. Never commit `dist/` (it holds a copy of `books.json`).

---

## 11. What is not built yet

- **The live Tally check covers five figures only:** cash, banks, receivables (Bills Receivable), and sales and receipts on the as-of date. It does not check the overdue groups, single parties or the Sales Register. The old hand-typed cross-check scripts are still parked in `_parked/` (git-ignored) and are not used.
- **Convert still reads Excel.** `scripts/lib/tally-client.js` can already fetch these figures from Tally, so a later version of convert could read from Tally directly. That is not built.
- **One company at a time.** `books.json` holds one company. To switch, convert other exports (this replaces the file).
- **Not live.** The figures are only as new as the last export (`npm run verify` tells you when Tally has moved on).
- **Notes are per browser.** There is no shared or online storage.
- **Days overdue are not recalculated.** They are always Tally's numbers at export time.
- **Currency.** Everything is shown as Indian rupees, except banks listed in `foreignCurrencyAccounts`.
- **The Excel library** (`xlsx` 0.18.5) has a known high-severity security warning, and npm offers no fixed version. It reads your own exports and notes files.
- **No hosting.** The app is meant to run on your own computer only.

---

## Glossary

- **Voucher**: one entry in Tally, like one sale or one payment received. It has a date, a type (Sales, Receipt, Payment...) and an amount.
- **Ledger**: a named account in Tally. A customer, a bank, "Main Cash" and "Sales" are all ledgers.
- **Party**: a customer (or supplier) you do business with. Here it means a customer who owes you money.
- **Bill**: one invoice that is not fully paid yet. It has a reference number, a due date and a pending amount.
- **Overdue**: the due date has passed and the bill is still not paid. "45 days overdue" means 45 days past the due date.
- **As-of date**: the last date that has vouchers in the Day Book export. The dashboard calls it "yesterday".
- **Export**: saving a Tally report as an Excel file.
- **JSON**: a plain text format for data, easy for programs to read. `books.json` is the app's data file.
- **localStorage**: a small storage box inside your web browser. Websites can keep data there on your computer. Notes are kept there.

---

## Things that surprised me, or that I could not explain

1. **`npm run build` copies `books.json` into `dist/`.** `dist/` is git-ignored, but anyone who hosts `dist/` publishes the books.
2. **The as-of date is the last voucher date, not the period end.** If the last day of the period has no vouchers, "yesterday" moves earlier. Tally's "days overdue" are still counted to the period end. The converter only warns about this.
3. **The Group Summary file's sheet must be named `Bank Accounts`, but it must also contain the Cash-in-Hand group.** I don't know which Tally screen produces that combination.
4. **The banner says "Books read on" followed by the as-of date.** "Read on" sounds like the day you converted, but it is the last voucher date.
5. **The line says "Just crossed today"**, but "today" there means the as-of date, not the real today.
6. **Sales are the amount on the voucher's first line**, and the card always says "incl. GST". I did not check that this holds for every way a company might post sales.
7. **Notes are tied to the party's exact name**, so renaming a party in Tally separates it from its old notes.
8. **In `src/hooks/useNotes.js`, the notes state is updated during rendering** when the company changes, not in an effect. This is a known React pattern, but it can surprise someone new to React.
9. **The "Opening" amount** is read and checked by a sanity check, but the dashboard doesn't show it anywhere I found.
10. **`tests/convert.test.js` leaves one empty temporary folder behind on each run.** The "missing data folder" test makes a temp folder that is not cleaned up. It is harmless, but untidy.
11. **I could not test against real Tally exports from other companies or Tally versions.** Everything here was tried on made-up files shaped like the sample exports.
