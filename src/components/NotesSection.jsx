// src/components/NotesSection.jsx
// Every note of the CURRENT company as its own card, newest first.
// The notes come from useNotes() in App; edits and deletes go back through it.
import NoteCard from './NoteCard.jsx';

export default function NotesSection({ companyName, notes, onUpdate, onDelete, children = null }) {
  return (
    <section className="notes-section" aria-labelledby="notes-heading">
      <h2 id="notes-heading">Notes</h2>
      {children /* the Call today panel, above the notes list */}
      <p className="small">
        {notes.length === 0
          ? `No notes for ${companyName} yet. Add one from a party's bills panel.`
          : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} for ${companyName}, newest first (by last edited). Saved only in this browser.`}
      </p>
      <div className="note-cards grid">
        {notes.map((n) => <NoteCard key={`${n.id}:${n.edited}`} note={n} onUpdate={onUpdate} onDelete={onDelete} />)}
      </div>
    </section>
  );
}
