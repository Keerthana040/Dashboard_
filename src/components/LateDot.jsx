// src/components/LateDot.jsx
// A small traffic-light dot for how late a party is: yellow up to 30 days,
// orange 31-90, red over 90 (thresholds in src/lib/overdue-rules.js).
// Colour is never the only signal: the words ("Late 45 days") are in the
// aria-label for screen readers and in a tooltip on hover; showText also
// prints them next to the dot.
import { lateLevel, lateText } from '../lib/calc.js';

export default function LateDot({ days, showText = false }) {
  const level = lateLevel(days);
  const text = lateText(days);
  return (
    <>
      <span className={`dot dot-${level ?? 'none'}`} role="img" aria-label={text} title={text} />
      {showText && <span className="small late-text">{text}</span>}
    </>
  );
}

// A small "i" that shows a short explanation on hover or keyboard focus.
export function InfoTip({ label, text }) {
  return (
    <span className="info">
      <button type="button" className="info-btn" aria-label={label}>i</button>
      <span role="tooltip" className="tip">{text}</span>
    </span>
  );
}
