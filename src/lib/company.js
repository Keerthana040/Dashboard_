// src/lib/company.js
// The company id is derived from the company name in the Tally export, so
// each company's notes are kept apart. Used by scripts/convert.js and the app.

// Before ids were derived, every company was stored under one fixed id.
// Notes saved then are offered once for moving (see moveLegacyNotes in notes.js).
// That id was made from a real company name, so it is NOT in the code: set it
// on your own computer in .env.local (git-ignored), for example
//   VITE_LEGACY_COMPANY_ID=old-company-id
// and restart npm run dev. Not set -> old notes are not looked for.
export function legacyCompanyId() {
  const v = import.meta.env?.VITE_LEGACY_COMPANY_ID;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

// "Kaveri Agro Traders" -> "kaveri-agro-traders". A name with no Latin
// letters or digits (e.g. only Hindi) gets "company-" plus a short hash of
// the name, so the id is still stable and safe in a storage key.
export function companyIdFromName(name) {
  const text = String(name ?? '').normalize('NFC').trim();
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug) return slug;
  if (!text) return 'company';
  let h = 2166136261; // FNV-1a
  for (const ch of text) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `company-${h.toString(16).padStart(8, '0')}`;
}
