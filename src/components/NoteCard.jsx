// src/components/NoteCard.jsx
// One note as a card: party, tag icon, text, created / last edited, with
// Edit and Delete. Used by the Notes section and the party panel alike.
import { useState } from 'react';
import { TAGS, formatStamp } from '../lib/notes.js';

// One icon per tag (src/lib/notes.js lists the tags).
const TAG_ICON = {
  disputed: '⚠️',
  'call later': '📞',
  'promise to pay': '🤝',
  'partial payment': '💰',
  'credit note pending': '🧾',
  escalated: '🔺',
};

export function TagSelect({ value, onChange, id, label = 'Tag' }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      <option value="">no tag</option>
      {TAGS.map((t) => <option key={t} value={t}>{TAG_ICON[t]} {t}</option>)}
    </select>
  );
}

export function TagBadge({ tag }) {
  if (!tag) return null;
  return <span className={`tag tag-${tag.replace(/ /g, '-')}`}><span aria-hidden="true">{TAG_ICON[tag]}</span> {tag}</span>;
}

export default function NoteCard({ note, showParty = true, onUpdate, onDelete }) {
  const [mode, setMode] = useState('view'); // 'view' | 'edit' | 'confirm-delete'
  const [text, setText] = useState(note.text);
  const [tag, setTag] = useState(note.tag || '');

  function startEdit() {
    setText(note.text);
    setTag(note.tag || '');
    setMode('edit');
  }
  function save() {
    onUpdate(note.id, { text, tag });
    setMode('view');
  }

  return (
    <article className="note-card" aria-label={`Note for ${note.party}`} data-note-id={note.id}>
      <header className="note-head">
        {showParty && <strong className="note-party">{note.party}</strong>}
        <TagBadge tag={note.tag} />
      </header>

      {mode === 'edit' ? (
        <div className="note-edit">
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit note text" />
          <div className="note-actions">
            <TagSelect value={tag} onChange={setTag} label="Edit tag" />
            <button onClick={save} disabled={!text.trim()}>Save</button>
            <button onClick={() => setMode('view')}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className="note-text">{note.text}</p>
      )}

      <p className="small note-times">created {formatStamp(note.created)} · last edited {formatStamp(note.edited)}</p>

      {mode === 'view' && (
        <div className="note-actions">
          <button onClick={startEdit}>Edit</button>
          <button onClick={() => setMode('confirm-delete')}>Delete</button>
        </div>
      )}
      {mode === 'confirm-delete' && (
        <div className="note-actions" role="alert">
          <span className="small">Delete this note?</span>
          <button onClick={() => onDelete(note.id)}>Yes, delete</button>
          <button onClick={() => setMode('view')}>No</button>
        </div>
      )}
    </article>
  );
}
