// src/components/NotesTransfer.jsx
// "Export notes" / "Import notes" for the CURRENT company, in the browser
// only. Export downloads <CompanyName>-notes.xlsx. Import reads an .xlsx,
// shows a preview, and saves nothing until the user confirms.
// App renders this with key={companyId}, so a preview can never be
// applied to a company other than the one it was made for.
// All reading and saving goes through src/lib/notes.js; after an import,
// onImported() reloads the notes held in React state (useNotes).
import { useRef, useState } from 'react';
import {
  applyImport, exportFileName, lastSync, listNotes, markExported, parseImportRows, planImport,
} from '../lib/notes.js';
// The Excel library is large, so it is loaded only when a button is used.
const loadXlsx = () => import('../lib/notes-xlsx.js');

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const short = (s) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);

// children: extra buttons shown in the same row (App puts "Export summary" there).
export default function NotesTransfer({ companyId, companyName, notes, onImported, children }) {
  const fileInput = useRef(null);
  const [message, setMessage] = useState(null); // { kind: 'ok' | 'warn', text }
  const [pending, setPending] = useState(null); // { fileName, parsed, plan }

  async function exportNotes() {
    if (!notes.length) {
      setMessage({ kind: 'warn', text: `No notes saved for ${companyName}, so there is nothing to export.` });
      return;
    }
    const { notesWorkbookBytes } = await loadXlsx();
    const blob = new Blob([notesWorkbookBytes(companyName, notes)], { type: XLSX_MIME });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(companyName);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markExported(companyId);
    setMessage({ kind: 'ok', text: `Exported ${notes.length} notes to ${a.download}. This file leaves the computer if you share it.` });
  }

  async function fileChosen(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    setPending(null);
    let rows;
    try {
      const { readNotesFile } = await loadXlsx();
      rows = readNotesFile(new Uint8Array(await file.arrayBuffer()));
    } catch {
      setMessage({ kind: 'warn', text: `Could not read "${file.name}" as an Excel file. Nothing was imported.` });
      return;
    }
    const parsed = parseImportRows(rows, companyName);
    if (parsed.error) {
      setMessage({ kind: 'warn', text: `"${file.name}": ${parsed.error}` });
      return;
    }
    const plan = planImport(parsed, listNotes(companyId), lastSync(companyId));
    setMessage(null);
    setPending({ fileName: file.name, parsed, plan });
  }

  function confirmImport() {
    // Decide again against the notes as they are now, then save.
    const plan = planImport(pending.parsed, listNotes(companyId), lastSync(companyId));
    applyImport(companyId, plan);
    setPending(null);
    setMessage({ kind: 'ok', text: `Imported into ${companyName}: ${plan.added.length} new, ${plan.updated.length} updated. No notes were deleted.` });
    onImported?.();
  }

  const plan = pending?.plan;
  return (
    <div className="transfer">
      <button onClick={exportNotes}>Export notes</button>
      <button onClick={() => fileInput.current.click()}>Import notes</button>
      <input ref={fileInput} type="file" accept=".xlsx" hidden onChange={fileChosen} />
      {children}

      {message && (
        <div className={`banner ${message.kind}`} role={message.kind === 'warn' ? 'alert' : 'status'}>
          {message.text} <button className="link" onClick={() => setMessage(null)}>Close</button>
        </div>
      )}

      {plan && (
        <div className="banner preview" role="dialog" aria-label="Import preview">
          <strong>Import preview for {companyName}: {pending.fileName}</strong>
          <p className="small">Nothing has been saved yet.</p>
          <ul className="counts">
            <li>New: <strong>{plan.added.length}</strong></li>
            <li>Updated (file copy is newer): <strong>{plan.updated.length}</strong></li>
            <li>Skipped because older: <strong>{plan.skippedOlder.length}</strong></li>
            <li>Rejected: <strong>{plan.rejected.length}</strong></li>
            <li className="muted">Unchanged (already the same): {plan.unchanged.length}</li>
          </ul>

          {plan.conflicts.length > 0 && (
            <>
              <p><strong>Conflicts: {plan.conflicts.length}</strong> <span className="small">(the same note was edited here and in the file; the newer copy will be kept)</span></p>
              <table className="mini">
                <thead><tr><th>Row</th><th>Party</th><th>Here</th><th>In file</th><th>Kept</th></tr></thead>
                <tbody>
                  {plan.conflicts.map((c) => (
                    <tr key={c.id}>
                      <td>{c.row}</td>
                      <td>{c.party}</td>
                      <td>{c.ours.edited}: {c.ours.tag && `[${c.ours.tag}] `}{short(c.ours.text)}</td>
                      <td>{c.file.edited}: {c.file.tag && `[${c.file.tag}] `}{short(c.file.text)}</td>
                      <td>{c.keeps === 'file' ? 'file' : 'here'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {plan.rejected.length > 0 && (
            <>
              <p><strong>Rejected rows</strong> <span className="small">(not imported)</span></p>
              <ul className="small rejected">
                {plan.rejected.map((r) => <li key={r.row}>Row {r.row}: {r.reason}</li>)}
              </ul>
            </>
          )}

          <p className="small">Notes that are not in the file are kept. Import never deletes a note.</p>
          <button onClick={confirmImport} disabled={!plan.added.length && !plan.updated.length}>
            Apply import ({plan.added.length + plan.updated.length} changes)
          </button>{' '}
          <button onClick={() => setPending(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
