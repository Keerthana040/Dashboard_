// src/components/CallToday.jsx
// "Suggested call today": the top parties by money that just crossed into overdue,
// from callList() in src/lib/calc.js. "Add note" opens a small form with
// that party selected; the note is saved through useNotes() like any other.
import { useMemo, useState } from 'react';
import { callList, partyOverview } from '../lib/calc.js';
import { formatDate, formatINR } from '../lib/format.js';
import { normaliseParty } from '../lib/notes.js';
import LateDot from './LateDot.jsx';
import { TagSelect } from './NoteCard.jsx';

const PROMPTS = ['Promised pay date?', 'Is a bill disputed? Which one?', 'Who is the contact person?'];

export default function CallToday({ books, notes, onOpenParty }) {
  const rows = useMemo(() => callList(books), [books]);
  const parties = useMemo(() => partyOverview(books.bills).groups.map((g) => g.party).sort(), [books]);
  const [form, setForm] = useState(null); // null, or { party, tag, text }

  const countFor = (party) => notes.notes.filter((n) => normaliseParty(n.party) === normaliseParty(party)).length;

  function save() {
    notes.add({ party: form.party, tag: form.tag, text: form.text });
    setForm(null);
  }

  return (
    <section className="call-today" aria-labelledby="call-heading">
      <h3 id="call-heading">Suggested call today</h3>
      <p className="small">
        The {rows.length} parties with the most money that just crossed into overdue (due {formatDate(books.asOfDate)}).
        "Total overdue" = their bills already 1 or more days late, as Tally gave them.
      </p>
      {rows.length === 0 ? (
        <p className="small">No bills just crossed into overdue.</p>
      ) : (
        <table className="call-table">
          <thead>
            <tr>
              <th>Party</th>
              <th className="num">Just crossed</th>
              <th className="num">Total overdue</th>
              <th>Oldest bill</th>
              <th>Notes</th>
              <th><span className="visually-hidden">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const n = countFor(r.party);
              return (
                <tr key={r.party}>
                  <td>
                    <button type="button" className="link" onClick={() => onOpenParty(r.party)} title={`Open ${r.party}'s bills`}>{r.party}</button>
                  </td>
                  <td className="num">{formatINR(r.crossedAmount)}</td>
                  <td className="num">{formatINR(r.totalOverdue)}</td>
                  <td className="nowrap"><LateDot days={r.oldestDays} showText /></td>
                  <td className="nowrap">{n} {n === 1 ? 'note' : 'notes'}</td>
                  <td>
                    <button type="button" aria-label={`Add note for ${r.party}`} onClick={() => setForm({ party: r.party, tag: '', text: '' })}>
                      Add note
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <ul className="prompts small" aria-label="Tips for a good note">
        {PROMPTS.map((p) => <li key={p}>{p}</li>)}
      </ul>

      {form && (
        <div className="call-form" role="group" aria-label="New note">
          <label>
            Party{' '}
            <select value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} aria-label="Party for new note">
              {parties.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <textarea
            rows={3}
            value={form.text}
            aria-label="Note text"
            placeholder={PROMPTS.join('  ')}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
          />
          <div className="note-actions">
            <TagSelect value={form.tag} onChange={(tag) => setForm({ ...form, tag })} id="call-note-tag" label="Tag for call note" />
            <button type="button" onClick={save} disabled={!form.text.trim()}>Save note</button>
            <button type="button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
