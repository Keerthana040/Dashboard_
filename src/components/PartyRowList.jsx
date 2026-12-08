// src/components/PartyRowList.jsx
// The one list style for parties in the Overdue section: dot, party,
// amount, bill count. Clicking a party opens its bills in the Parties panel.
// rows: from rankParties() in src/lib/calc.js. notDue: the rows are bills
// not yet due, so the dot says so instead of "days late".
import { formatINR } from '../lib/format.js';
import LateDot from './LateDot.jsx';

export default function PartyRowList({ rows, onOpen, notDue = false }) {
  if (!rows.length) return <p className="small">No parties.</p>;
  return (
    <ul className="party-rows">
      {rows.map((r) => (
        <li key={r.party}>
          <button type="button" onClick={() => onOpen(r.party)} title={`Open ${r.party}'s bills`}>
            {notDue
              ? <span className="dot dot-none" role="img" aria-label="Not yet due" title="Not yet due" />
              : <LateDot days={r.oldestDays} />}
            <span className="pr-name">{r.party}</span>
            <span className="num">{formatINR(r.total)}</span>
            <span className="small pr-bills">{r.billCount} {r.billCount === 1 ? 'bill' : 'bills'}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
