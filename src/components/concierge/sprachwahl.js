// Sprache für Formular und Bestätigungen im Widget.
/** 'de' für Deutsch, sonst 'en'. Ohne Angabe: Browsersprache, im Zweifel Deutsch. */
export function formularSprache(sprache) {
  const s = String(sprache || '').toLowerCase()
  if (/^[a-z]{2}$/.test(s)) return s === 'de' ? 'de' : 'en'
  const nav = typeof navigator !== 'undefined' ? String(navigator.language || '').toLowerCase() : ''
  return nav && !nav.startsWith('de') ? 'en' : 'de'
}
