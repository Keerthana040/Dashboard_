# NELA Dashboard

A morning dashboard for TallyPrime data: yesterday's sales and collections, cash and bank balances, overdue bills by age, and per-party notes.

## Contents

1. [Setup](#1-setup)
2. [The dashboard, section by section](#2-the-dashboard-section-by-section)
3. [Notes](#3-notes)

---

## 1. Setup

**You need:** Node.js 18 or newer, and the project folder.

```bash
git clone https://github.com/Keerthana040/Dashboard_.git
cd Dashboard_
```

### Step 1: Install the libraries

```bash
npm install
```

> The "1 high severity vulnerability" warning is expected. It comes from the Excel library.

### Step 2: Export four reports from TallyPrime

Export these reports to Excel and save them in a folder named `data-raw`. Use the **same company** and the **same end date** for all four.

| File | Tally report |
|---|---|
| `Bills.xlsx` | Bills Receivable |
| `DayBook.xlsx` | Day Book |
| `GrpSum.xlsx` | Group Summary (Cash-in-Hand and Bank Accounts) |
| `sales-register.xlsx` | Sales Register (monthly) |

### Step 3: Convert the exports

```bash
npm run convert
```

Every sanity check should say **PASS**.

### Step 4: Check against live Tally (optional)

Keep Tally open on the same company. Visiting http://localhost:9000 should show "TallyPrime Server is Running". Then run:

```bash
npm run verify
```

Every line should say **PASS**. **INFO** lines are fine.

### Step 5: Start the dashboard

```bash
npm run dev
```

Open http://localhost:5173. Press `Ctrl+C` in the terminal to stop.

### Step 6: Run the tests

```bash
npm test
```

### If something fails

| Message | What it means | What to do |
|---|---|---|
| `CONVERT FAILED` | It names the file and the problem. | Fix it and run `npm run convert` again. |
| `Could not reach Tally` | TallyPrime is closed or its server is off. | Open Tally, turn its server on, and run `npm run verify` again. |
| `WARNING` | Tally changed after your export. | Re-export the files and run Steps 3–4 again. |

---

## 2. The dashboard, section by section

Video demo of the dashbaord: refer the docs folder!


From top to bottom:

### 1. Header
The title **NELA** and the **Company** menu. The first choice is the company from your `books.json`. The second is **"Test Traders (demo)"**, a made-up company with no data, there only to show that notes stay separate.

### 2. Export notes / Import notes buttons
See [Notes](#3-notes).

Next to them is **Export summary**. It downloads `Summary-<company-id>-<as-of-date>.xlsx` (one sheet, "Summary") with the headline figures: sales, collected, cash, bank, just crossed into overdue, the three overdue groups and the "Call today" parties. The figures come from the same functions as the cards, so the sheet always matches the screen. Amounts are real numbers in Indian format. If the books are more than 1 day old, the first row says `Figures are old, books updated till <date>`. The browser saves the file in its Downloads folder, never inside the project, and `*.xlsx` is git-ignored. The file holds your figures: treat it like the books.

### 3. Age banner

### 4. Morning picture
States which date "yesterday" is, then shows four cards:

- **Yesterday's sales**: the total of sales-type vouchers on the as-of date, the count, and "incl. GST". If test entries are included, a small line says so.
- **Collected**: the same for receipt-type vouchers.
- **Cash**: the Cash-in-Hand group total, with its ledgers.
- **Bank**: each bank, and the total.

> **Look at:** Is the date right? Do the sales look like a normal day?

### 5. Overdue
- **"Just crossed today"**: money due on the as-of date. Click it to see the parties.
- **"Not yet due"**: money due later. Click it to see the parties.
- **Three cards**: 1–30, 31–90 and over 90 days late. Each shows the amount, the number of bills and parties, and the top 5 parties by amount. **Show all** lists every party.
- **Last line**: overdue groups + not yet due + just crossed = total pending. If something doesn't add up, it says so in bold.
- **Coloured dot** on each party row, based on the party's oldest bill:

  | Dot | Days late |
  |---|---|
  | 🟡 Yellow | up to 30 |
  | 🟠 Orange | 31–90 |
  | 🔴 Red | over 90 |

  The tooltip also shows the words (e.g. "Late 45 days"), so colour is never the only signal.
- Clicking a party opens its bills in the Parties panel.

### 6. Parties and bills
- **Header line**: number of parties, number of pending bills, and total pending.
- **Left**: a searchable list of parties, biggest amount first.
- **Right**: click a party to see its bills: Ref, Bill date, Due date, Pending, and Days overdue (as Tally gave them). Bills not yet due say "not yet due". There is a total row, and a notes box for that party.
- Test entries have a **"test entry"** badge.

### 7. Notes
At the top is **"Suggested call today"**: the 5 parties with the most money that has just crossed into overdue. For each one:

- the just-crossed amount
- their total overdue (bills already 1 or more days late)
- the oldest bill's dot
- a note count
- an **Add note** button

Below that are all notes for this company as cards, newest first.

---

## 3. Notes

### Saving a note

1. Open a party (or click **Add note** in "Suggested call today").
2. Type the note, pick a tag if you like, and click **Add note**.
3. The note is saved at once in your browser's **localStorage** (a small storage area inside the browser), and the card appears straight away.

### Where notes are stored

Each party's notes are stored under a key like:

```
nela:notes:<companyId>:<party name>
```

Example: `nela:notes:kaveri-agro-traders:Sunrise Farms`

Each key holds a list of that party's notes. Each note has an id, a tag, the text, and its "created" and "last edited" times.

### Company separation

The company id is part of the key, so different companies never mix. The id is made from the company name in the export: "Kaveri Agro Traders" becomes `kaveri-agro-traders`. A name with no English letters gets `company-` plus a short code.

You can test this with **"Test Traders (demo)"**: a note added there doesn't appear in your real company, and the other way round.

### Edit and Delete

Every card has **Edit** and **Delete**. Delete asks you to confirm ("Yes, delete").

### Tags

Defined in `src/lib/notes.js` (`TAGS`):

| Tag | Meaning |
|---|---|
| ⚠️ | Disputed |
| 📞 | Call later |
| 🤝 | Promise to pay |
| 💰 | Partial payment |
| 🧾 | Credit note pending |
| 🔺 | Escalated |
| — | No tag |

### Export notes

Downloads `<Company name>-notes.xlsx` with the current company's notes.

- **Columns:** `id, company, party, tag, note, created, last edited`
- **Times:** text like `2031-03-15 09:30`, in your computer's local time

> ⚠️ **This file contains your notes and party names. Keep it as safe as your account books.**

### Import notes

Pick a notes `.xlsx` file. It is read in the browser, and nothing is uploaded. First you see a **preview**:

| Status | Meaning |
|---|---|
| New | Will be added |
| Updated | Will replace an older copy |
| Skipped because older | The copy here is newer, so it stays |
| Rejected | The row has an error (row number and reason shown) |
| Unchanged | Already identical |
| Conflicts | Changed in both places (see below) |

Nothing is saved until you click **Apply import**.

### Merge rules

- If **any** row names a different company, the **whole file is refused**.
- A row **with an id we already have** replaces our copy only if its "last edited" time is **newer** (compared to the minute).
- A row **without an id** becomes a new note. A row with an id we don't have is added as a new note with that id.
- A wrong tag, an empty party, an empty note or a bad date rejects **that row only**, with the row number and the reason.
- **Import never deletes a note.** Notes that aren't in the file stay.
- A **conflict** means the same note was changed both here and in the file since your last export or import. The newer copy still wins. The preview lists it so you can check.
