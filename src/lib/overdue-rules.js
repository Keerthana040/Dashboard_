// src/lib/overdue-rules.js
// The ONE place the lateness thresholds live. The Overdue buckets, the
// traffic-light dots, the call list, scripts/verify.js and
// scripts/crosscheck.js all read them from here.
// "Days late" is always the "Overdue by days" figure as Tally gave it.

export const LATE_LIMITS = {
  yellowMax: 30, // up to 30 days late  -> yellow
  orangeMax: 90, // 31 to 90 days late  -> orange; over 90 -> red
};

// The three Overdue cards. A bill goes in the bucket whose range holds its
// days late. 0 days ("just crossed") is in no bucket: it has its own line.
export const OVERDUE_BUCKETS = [
  { id: '1-30', label: '1-30 days late', minDays: 1, maxDays: LATE_LIMITS.yellowMax, level: 'yellow' },
  { id: '31-90', label: '31-90 days late', minDays: LATE_LIMITS.yellowMax + 1, maxDays: LATE_LIMITS.orangeMax, level: 'orange' },
  { id: 'over-90', label: 'Over 90 days late', minDays: LATE_LIMITS.orangeMax + 1, maxDays: Infinity, level: 'red' },
];

export const TOP_PARTIES = 5; // parties listed on each Overdue card before "show all"
export const CALL_LIST_SIZE = 5; // parties in the "Call today" panel
