// src/components/PartyBills.jsx
// Left: list of parties with their pending total. Click one to see its
// bills on the right, with a total row, and a notes box for that party.
// Which party is open is held by App (selected / onSelect), so the Overdue
// section and the call list can open a party here too.
import { useMemo, useState } from 'react';
import { oldestDaysByParty, partyOverview, sumMoney } from '../lib/calc.js';
import LateDot from './LateDot.jsx';
import { formatDate, formatINR } from '../lib/format.js';
import NotesBox from './NotesBox.jsx';
import { normaliseParty } from '../lib/notes.js';

// notes: the object from useNotes() in App ({ notes, add, update, remove }).
export default function PartyBills({ books, notes = null, selected = null, onSelect }) {
  // useMemo: group the bills once, not on every keystroke.
  const { groups, partyCount, billCount, grandTotal } = useMemo(() => partyOverview(books.bills), [books.bills]);
  const [search, setSearch] = useState('');
  const oldest = useMemo(() => oldestDaysByParty(books.bills), [books.bills]);

  const shown = groups.filter((g) => g.party.toLowerCase().includes(search.toLowerCase()));
  const current = groups.find((g) => g.party === selected);

  return (
    <>
      <h2 id="parties-heading">Parties and bills</h2>
      <p className="small">
        {partyCount} parties, {billCount} pending bills, total pending {formatINR(grandTotal)}.
      </p>

      <div className="split" id="parties-panel">
        <div className="party-list">
          <input
            type="search"
            placeholder="Search party…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <ul>
            {shown.map((g) => (
              <li key={g.party}>
                <button
                  className={g.party === selected ? 'active' : ''}
                  onClick={() => onSelect(g.party)}
                >
                  <LateDot days={oldest.get(g.party) ?? null} />
                  <span className="pr-name">{g.party}</span>
                  <span className="num">{formatINR(g.total)}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="small">No party matches.</li>}
          </ul>
        </div>

        <div className="party-detail">
          {!current && <p className="small">Click a party to see its bills.</p>}
          {current && (
            <>
              <h3>{current.party}</h3>
              <table>
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Bill date</th>
                    <th>Due date</th>
                    <th className="num">Pending</th>
                    <th className="num">Days overdue<br /><span className="small">(as Tally gave)</span></th>
                  </tr>
                </thead>
                <tbody>
                  {current.bills.map((b, i) => (
                    <tr key={`${b.ref}-${i}`}>
                      <td>
                        {b.ref}
                        {b.isTestEntry && <span className="badge">test entry</span>}
                      </td>
                      <td>{formatDate(b.date)}</td>
                      <td>{formatDate(b.dueDate)}</td>
                      <td className="num">{formatINR(b.pending)}</td>
                      <td className="num">{b.dueDate && b.dueDate > books.asOfDate ? 'not yet due' : (b.overdueDays ?? '—')}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="total">
                    <td colSpan={3}>Total ({current.bills.length} bills)</td>
                    {/* Added up again from the rows shown, so the total is the rows' own sum. */}
                    <td className="num">{formatINR(sumMoney(current.bills, (b) => b.pending))}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
              {/* key: a fresh "add note" box for each party */}
              {notes && (
                <NotesBox
                  key={current.party}
                  party={current.party}
                  notes={notes.notes.filter((n) => normaliseParty(n.party) === normaliseParty(current.party))}
                  onAdd={notes.add}
                  onUpdate={notes.update}
                  onDelete={notes.remove}
                />
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
