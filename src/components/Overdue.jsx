// src/components/Overdue.jsx
// Row 2: "Overdue". Thin "just crossed" and "not yet due" lines, then three
// cards by how late the bills are (1-30, 31-90, over 90 days, as Tally gave
// them), and one line showing that all of it adds up to total pending.
// Every figure comes from overdueOverview() in src/lib/calc.js.
import { useMemo, useState } from 'react';
import { overdueOverview } from '../lib/calc.js';
import { formatDate, formatINR } from '../lib/format.js';
import { TOP_PARTIES } from '../lib/overdue-rules.js';
import { InfoTip } from './LateDot.jsx';
import PartyRowList from './PartyRowList.jsx';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function BucketCard({ bucket, onOpenParty }) {
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? bucket.parties : bucket.top;
  const hidden = bucket.partyCount - bucket.top.length;
  return (
    <section className="card bucket" aria-label={bucket.label}>
      <h3>{bucket.label}</h3>
      <p className="big">{formatINR(bucket.total)}</p>
      <p className="small">{plural(bucket.billCount, 'bill')} · {plural(bucket.partyCount, 'party', 'parties')}</p>
      <p className="small list-head">{showAll ? `All ${bucket.partyCount} parties` : `Top ${bucket.top.length} parties`} by amount</p>
      <div className={showAll ? 'scroll' : ''}>
        <PartyRowList rows={rows} onOpen={onOpenParty} />
      </div>
      {hidden > 0 && (
        <button type="button" className="link" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? `Show top ${TOP_PARTIES} only` : `Show all ${bucket.partyCount}`}
        </button>
      )}
    </section>
  );
}

export default function Overdue({ books, onOpenParty }) {
  const o = useMemo(() => overdueOverview(books), [books]);
  const [crossedOpen, setCrossedOpen] = useState(false);
  const [notDueOpen, setNotDueOpen] = useState(false);
  const { crossed, notYetDue } = o;
  const rule = `Bills whose due date is ${formatDate(o.day)}, the last date in the books. Tally shows them as 0 days overdue that day; they become overdue the next morning.`;
  const notDueRule = `Bills whose due date is after ${formatDate(o.day)}. They are not overdue yet.`;
  const addsUp = Math.round(o.allTotal * 100) === Math.round(o.totalPending * 100) && o.allBillCount === o.billCount;

  return (
    <section className="overdue" aria-labelledby="overdue-heading">
      <h2 id="overdue-heading">Overdue</h2>
      <p className="small">Money customers owe us past the due date, by how late (days late as Tally gave them on {formatDate(o.day)}).</p>

      <div className="crossed-line">
        <button type="button" className="crossed-btn" aria-expanded={crossedOpen} onClick={() => setCrossedOpen(!crossedOpen)}>
          <strong>Just crossed today: {formatINR(crossed.total)}</strong>
          {' · '}{plural(crossed.billCount, 'bill')} · {plural(crossed.partyCount, 'party', 'parties')}
          <span className="small"> · due {formatDate(o.day)}</span>
          <span className="chev" aria-hidden="true">{crossedOpen ? '▲' : '▼'}</span>
        </button>
        <InfoTip label="How 'just crossed' is worked out" text={rule} />
      </div>
      {crossedOpen && (
        <div className="crossed-list scroll">
          <PartyRowList rows={crossed.parties} onOpen={onOpenParty} />
        </div>
      )}

      <div className="crossed-line">
        <button type="button" className="crossed-btn" aria-expanded={notDueOpen} onClick={() => setNotDueOpen(!notDueOpen)}>
          <strong>Not yet due: {formatINR(notYetDue.total)}</strong>
          {' · '}{plural(notYetDue.billCount, 'bill')} · {plural(notYetDue.partyCount, 'party', 'parties')}
          <span className="small"> · due after {formatDate(o.day)}</span>
          <span className="chev" aria-hidden="true">{notDueOpen ? '▲' : '▼'}</span>
        </button>
        <InfoTip label="How 'not yet due' is worked out" text={notDueRule} />
      </div>
      {notDueOpen && (
        <div className="crossed-list scroll">
          <PartyRowList rows={notYetDue.parties} onOpen={onOpenParty} notDue />
        </div>
      )}

      <div className="bucket-cards">
        {o.buckets.map((b) => <BucketCard key={b.id} bucket={b} onOpenParty={onOpenParty} />)}
      </div>

      <p className="small adds-up">
        Overdue groups {formatINR(o.bucketsTotal)} + not yet due {formatINR(notYetDue.total)} + just crossed {formatINR(crossed.total)}
        {' '}= {formatINR(o.allTotal)} ({plural(o.allBillCount, 'bill')})
        {addsUp
          ? <>, the total pending.</>
          : <strong>; total pending is {formatINR(o.totalPending)} ({plural(o.billCount, 'bill')}). {plural(o.unplacedBills.length, 'bill')} already due {o.unplacedBills.length === 1 ? 'has' : 'have'} no days overdue from Tally.</strong>}
      </p>
    </section>
  );
}
