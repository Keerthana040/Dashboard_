// src/components/NotesBox.jsx
// The selected party's notes, inside the party panel: its cards plus a box
// to add a note. It holds no notes of its own: they come from useNotes()
// in App (via props), and every change goes back through it.
// Notes are saved in this browser's localStorage only, per company.
import { useState } from 'react';
import NoteCard, { TagSelect } from './NoteCard.jsx';

export default function NotesBox({ party, notes, onAdd, onUpdate, onDelete }) {
  const [draft, setDraft] = useState('');
  const [draftTag, setDraftTag] = useState('');

  function add() {
    onAdd({ party, tag: draftTag, text: draft });
    setDraft('');
    setDraftTag('');
  }

  return (
    <div className="notes">
      <label htmlFor="notes">Notes <span className="small">(saved only in this browser)</span></label>
      {notes.length > 0 && (
        <div className="note-cards">
          {notes.map((n) => <NoteCard key={`${n.id}:${n.edited}`} note={n} showParty={false} onUpdate={onUpdate} onDelete={onDelete} />)}
        </div>
      )}
      <textarea
        id="notes"
        rows={3}
        value={draft}
        placeholder="e.g. Called on Monday, will pay by Friday"
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="note-actions">
        <TagSelect value={draftTag} onChange={setDraftTag} id="new-note-tag" label="Tag for new note" />
        <button onClick={add} disabled={!draft.trim()}>Add note</button>
      </div>
    </div>
  );
}
