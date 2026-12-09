// src/components/SummaryExport.jsx
// "Export summary" button: downloads Summary-<company-id>-<as-of-date>.xlsx
// with the dashboard's headline figures. The file is made in the browser and
// saved by the browser into its normal Downloads folder; nothing is written
// into the project and nothing is sent anywhere.
import { useState } from 'react';
import { summaryFileName, summaryItems } from '../lib/summary.js';
// The Excel library is large, so it is loaded only when the button is used.
const loadXlsx = () => import('../lib/summary-xlsx.js');

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function SummaryExport({ books, company }) {
  const [message, setMessage] = useState(null); // { kind: 'ok' | 'warn', text }

  async function exportSummary() {
    try {
      const { summaryWorkbookBytes } = await loadXlsx();
      const bytes = summaryWorkbookBytes(summaryItems(books, company));
      const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
      const a = document.createElement('a');
      a.href = url;
      a.download = summaryFileName(company.id, books.asOfDate);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage({ kind: 'ok', text: `Saved ${a.download} to your browser's Downloads folder. This file holds your figures: treat it like the books.` });
    } catch {
      setMessage({ kind: 'warn', text: 'The summary could not be made. Nothing was downloaded.' });
    }
  }

  return (
    <>
      <button onClick={exportSummary}>Export summary</button>
      {message && (
        <div className={`banner ${message.kind}`} role={message.kind === 'warn' ? 'alert' : 'status'}>
          {message.text} <button className="link" onClick={() => setMessage(null)}>Close</button>
        </div>
      )}
    </>
  );
}
