// src/hooks/useNotes.js
// The ONE place the screen gets notes from. Holds the current company's
// notes in React state; every add / edit / delete / import goes through
// src/lib/notes.js and then reloads this state from storage, so every view
// (Notes section, party panel, export) shows exactly what is saved.
import { useCallback, useEffect, useState } from 'react';
import { addNote, deleteNote, listNotes, notesKey, updateNote } from '../lib/notes.js';

export function useNotes(companyId) {
  const [state, setState] = useState(() => ({ companyId, notes: listNotes(companyId) }));

  // Company switched: load its notes in this same render, so the previous
  // company's notes are never shown, not even for one frame.
  let current = state;
  if (state.companyId !== companyId) {
    current = { companyId, notes: listNotes(companyId) };
    setState(current);
  }

  const reload = useCallback(() => setState({ companyId, notes: listNotes(companyId) }), [companyId]);

  // Notes changed in another tab of this browser: show them here too.
  useEffect(() => {
    const prefix = notesKey(companyId, '');
    const onStorage = (e) => { if (e.key === null || e.key.startsWith(prefix)) reload(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [companyId, reload]);

  return {
    notes: current.notes,
    add: useCallback((input) => { addNote(companyId, input); reload(); }, [companyId, reload]),
    update: useCallback((id, changes) => { updateNote(companyId, id, changes); reload(); }, [companyId, reload]),
    remove: useCallback((id) => { deleteNote(companyId, id); reload(); }, [companyId, reload]),
    reload,
  };
}
