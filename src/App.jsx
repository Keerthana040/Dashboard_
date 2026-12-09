// src/App.jsx
// The top-level screen. Loads books.json once, takes the company name and
// id from it, and passes the data down to the smaller pieces.
import { useEffect, useState } from 'react';
import StaleBanner from './components/StaleBanner.jsx';
import MorningPicture from './components/MorningPicture.jsx';
import PartyBills from './components/PartyBills.jsx';
import NotesTransfer from './components/NotesTransfer.jsx';
import NotesSection from './components/NotesSection.jsx';
import Overdue from './components/Overdue.jsx';
import CallToday from './components/CallToday.jsx';
import { useNotes } from './hooks/useNotes.js';
import { companyIdFromName } from './lib/company.js';
import { legacyNotesToOffer, moveLegacyNotes } from './lib/notes.js';
import SummaryExport from './components/SummaryExport.jsx';

export const DATA_URL = '/data/books.json';

// A made-up second company with no data, labelled "(demo)" in the menu.
// It shows the empty state and that notes are kept apart per company.
export const DEMO_COMPANY = { id: 'test-traders', name: 'Test Traders', label: 'Test Traders (demo)', demo: true };

export const MISSING_BOOKS = 'No converted books found. Run npm run convert.';
class MissingBooks extends Error {}

// Fetch books.json. A missing file is a 404 or, from the Vite dev server,
// the HTML page itself (HTTP 200): both mean "not converted yet".
async function loadBooks() {
  const res = await fetch(DATA_URL);
  if (res.status === 404) throw new MissingBooks();
  if (!res.ok) throw new Error(`Could not load ${DATA_URL} (HTTP ${res.status})`);
  const type = res.headers?.get?.('content-type') ?? '';
  if (type && !type.includes('json')) throw new MissingBooks();
  try {
    return await res.json();
  } catch {
    throw new MissingBooks();
  }
}

export default function App() {
  // status: 'loading' | 'ready' | 'missing' | 'error'
  const [state, setState] = useState({ status: 'loading', books: null, error: null });
  const [chosen, setChosen] = useState(null); // null = the company in the books; else DEMO_COMPANY.id

  useEffect(() => {
    let cancelled = false;
    loadBooks()
      .then((books) => !cancelled && setState({ status: 'ready', books, error: null }))
      .catch((err) => !cancelled && setState(err instanceof MissingBooks
        ? { status: 'missing', books: null, error: null }
        : { status: 'error', books: null, error: err.message }));
    return () => { cancelled = true; };
  }, []);

  const { books } = state;
  const booksCompany = books
    ? { id: books.companyId || companyIdFromName(books.companyName), name: books.companyName, label: books.companyName, demo: false }
    : null;
  const company = chosen === DEMO_COMPANY.id ? DEMO_COMPANY : booksCompany;
  const companyId = company?.id ?? null;
  const notes = useNotes(companyId);
  const options = [
    booksCompany ?? { id: '', label: { loading: 'Loading…', missing: 'No books loaded', error: 'Books could not be loaded' }[state.status] },
    DEMO_COMPANY,
  ];

  // The party open in the Parties panel, stored with its company, so a
  // switch of company never shows the previous company's party.
  const [opened, setOpened] = useState({ companyId, party: null });
  const selectedParty = opened.companyId === companyId ? opened.party : null;
  function openParty(party, scroll = true) {
    setOpened({ companyId, party });
    if (scroll) document.getElementById('parties-heading')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  // Notes saved by an older version under the old fixed company id.
  const [legacyCount, setLegacyCount] = useState(0);
  useEffect(() => {
    setLegacyCount(company && !company.demo ? legacyNotesToOffer(company.id) : 0);
  }, [company?.id, company?.demo]); // eslint-disable-line react-hooks/exhaustive-deps
  function moveLegacy() {
    moveLegacyNotes(company.id);
    setLegacyCount(0);
    notes.reload();
  }

  const showBooks = company && !company.demo && state.status === 'ready';

  return (
    <div className="page">
      <header className="top">
        <h1>NELA</h1>
        <label>
          Company:{' '}
          <select value={chosen === DEMO_COMPANY.id ? DEMO_COMPANY.id : (booksCompany?.id ?? '')} onChange={(e) => setChosen(e.target.value === DEMO_COMPANY.id ? DEMO_COMPANY.id : null)}>
            {options.map((c) => <option key={c.id || 'none'} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      </header>

      {company && (
        // key={companyId}: a fresh import preview per company, never carried across
        <NotesTransfer key={companyId} companyId={company.id} companyName={company.name} notes={notes.notes} onImported={notes.reload}>
          {showBooks && <SummaryExport books={books} company={company} />}
        </NotesTransfer>
      )}

      {legacyCount > 0 && (
        <div className="banner warn" role="alert">
          {legacyCount} {legacyCount === 1 ? 'note was' : 'notes were'} saved by an older version of this app under one fixed company.
          {' '}Move them to <strong>{company.name}</strong> only if they were written for this company.{' '}
          <button type="button" onClick={moveLegacy}>Move {legacyCount} {legacyCount === 1 ? 'note' : 'notes'} to {company.name}</button>
        </div>
      )}

      {!company?.demo && state.status === 'loading' && <p>Loading…</p>}
      {!company?.demo && state.status === 'missing' && <div className="banner warn" role="alert">{MISSING_BOOKS}</div>}
      {!company?.demo && state.status === 'error' && <div className="banner warn" role="alert">{state.error}.</div>}

      {company?.demo && (
        <div className="empty">
          <h2>{company.label}</h2>
          <p>No books loaded for this company.</p>
          <p className="small">This is a made-up company with no data, shown only to prove each company keeps its own notes.</p>
          <p className="small">Notes saved for {company.name}: {notes.notes.length}</p>
        </div>
      )}

      {showBooks && (
        <>
          <StaleBanner asOfDate={books.asOfDate} readAt={books.readAt} />
          <MorningPicture books={books} />
          <Overdue key={`overdue-${companyId}`} books={books} onOpenParty={openParty} />
          {/* key={companyId}: start fresh (no selected party) when the company changes */}
          <PartyBills key={companyId} books={books} notes={notes} selected={selectedParty} onSelect={(p) => openParty(p, false)} />
        </>
      )}

      {company && (showBooks || company.demo) && (
        <NotesSection companyName={company.name} notes={notes.notes} onUpdate={notes.update} onDelete={notes.remove}>
          {showBooks && <CallToday key={companyId} books={books} notes={notes} onOpenParty={openParty} />}
        </NotesSection>
      )}
    </div>
  );
}
