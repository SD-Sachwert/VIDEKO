// Verbindung zum VIDEKO Concierge im Studio-Backend (studio.videko-kuechen.de).
// Hier liegen KEINE Schlüssel: Claude, OpenAI, Kalender und Mail laufen
// ausschließlich serverseitig im Studio. Die Website kennt nur die Basis-URL.

export const API = (import.meta.env.VITE_CONCIERGE_API_URL || '').replace(/\/+$/, '')
export const AKTIV = Boolean(API)

const BASIS = `${API}/api/concierge/public`
const SITZUNG_KEY = 'videko-concierge-sitzung'

/** Zufällige Sitzungs-ID je Browser-Tab (sessionStorage, kein Cookie, kein Tracking). */
export function sitzung() {
  try {
    let s = sessionStorage.getItem(SITZUNG_KEY)
    if (!s || !/^[A-Za-z0-9_-]{16,64}$/.test(s)) {
      s = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '')
      sessionStorage.setItem(SITZUNG_KEY, s)
    }
    return s
  } catch {
    return `t${Date.now()}${Math.random().toString(36).slice(2)}`.slice(0, 40)
  }
}

const seite = () => (typeof location !== 'undefined' ? location.pathname : '')

async function json(res) {
  const d = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new Error(d.fehler || 'Das hat gerade nicht geklappt. Ruf uns gern an: 0931 29764861.')
    e.daten = d
    e.status = res.status
    throw e
  }
  return d
}

export const ladeConfig = () => fetch(`${BASIS}/config`).then(json)
export const ladeTermine = () => fetch(`${BASIS}/termine`).then(json)

export const sendeAnfrage = (daten) =>
  fetch(`${BASIS}/anfrage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...daten, sitzung: sitzung(), seite: seite() }),
  }).then(json)

export const starteSprache = () =>
  fetch(`${BASIS}/voice-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sitzung: sitzung(), seite: seite() }),
  }).then(json)

export const beendeSprache = (transkript, dauer) =>
  fetch(`${BASIS}/voice-ende`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sitzung: sitzung(), transkript, dauer }),
    keepalive: true,
  }).catch(() => {})

/**
 * Chat-Nachricht senden, Antwort als NDJSON-Stream lesen.
 * Ereignisse: {t:'text',d} {t:'termine',d:[Slot]} {t:'formular',d} {t:'fehler',d} {t:'fertig'}
 */
export async function chat(nachricht, onEreignis, signal) {
  const res = await fetch(`${BASIS}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sitzung: sitzung(), nachricht, seite: seite() }),
    signal,
  })
  if (!res.ok || !res.body) {
    await json(res)
    throw new Error('Keine Antwort erhalten.')
  }
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let puffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    puffer += dec.decode(value, { stream: true })
    let i
    while ((i = puffer.indexOf('\n')) >= 0) {
      const zeile = puffer.slice(0, i).trim()
      puffer = puffer.slice(i + 1)
      if (!zeile) continue
      try { onEreignis(JSON.parse(zeile)) } catch { /* kaputte Zeile überspringen */ }
    }
  }
  if (puffer.trim()) {
    try { onEreignis(JSON.parse(puffer)) } catch { /* ignorieren */ }
  }
}
