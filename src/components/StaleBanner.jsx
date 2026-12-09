// src/components/StaleBanner.jsx
// Tells the user how old the figures are: today's date versus the last
// date in the books (asOfDate). Older than 1 day = clear warning.
import { daysBetween, isStale, todayISO } from '../lib/calc.js';
import { formatDate } from '../lib/format.js';

export default function StaleBanner({ asOfDate, readAt }) {
  const today = todayISO();
  const age = daysBetween(asOfDate, today);
  const isOld = isStale(asOfDate, today);

  return (
    <div className={`banner ${isOld ? 'warn' : 'ok'}`} role={isOld ? 'alert' : 'status'}>
      <strong>
        Books read on {formatDate(asOfDate)}, {age} {age === 1 ? 'day' : 'days'} ago.
      </strong>
      {isOld && (
        <span>
          {' '}⚠ These figures are old. Today is {formatDate(today)};
          anything entered in Tally after {formatDate(asOfDate)} is not shown here.
        </span>
      )}
      <div className="small">
        Converted from the Excel export on {new Date(readAt).toLocaleString('en-IN')}.
      </div>
    </div>
  );
}
