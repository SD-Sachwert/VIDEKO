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
    const e = new Error(d.fehler || 'Da ist mir gerade etwas Digitales dazwischengekommen. Versuch es bitte noch einmal oder ruf uns an: 0931 29764861.')
    e.daten = d
    e.status = res.status
    throw e
  }
  return d
}

const CONFIG_KEY = 'videko-concierge-config'
const CONFIG_TTL = 10 * 60 * 1000

/**
 * Konfiguration mit robusten Defaults – das alte Backend liefert
 * autoOeffnen/terminArten/sprachMaxSekunden noch nicht.
 */
export function normalisiereConfig(c = {}) {
  const auto = c.autoOeffnen || {}
  const ms = Number(auto.verzoegerungMs)
  const arten = Array.isArray(c.terminArten)
    ? c.terminArten.filter((a) => a && typeof a.key === 'string' && a.key && typeof a.label === 'string')
    : []
  return {
    ...c,
    autoOeffnen: {
      aktiv: auto.aktiv !== false,
      verzoegerungMs: Number.isFinite(ms) && ms >= 0 ? Math.min(ms, 60000) : 1500,
    },
    terminArten: arten.length ? arten : null,
  }
}

/** Config einmal je Tab laden (sessionStorage, 10 min), damit nicht jede Seite fragt. */
export async function ladeConfig() {
  try {
    const c = JSON.parse(sessionStorage.getItem(CONFIG_KEY) || 'null')
    if (c && Date.now() - c.zeit < CONFIG_TTL && c.daten) return normalisiereConfig(c.daten)
  } catch { /* Storage gesperrt */ }
  const daten = await fetch(`${BASIS}/config`).then(json)
  try { sessionStorage.setItem(CONFIG_KEY, JSON.stringify({ zeit: Date.now(), daten })) } catch { /* egal */ }
  return normalisiereConfig(daten)
}

/** Freie Termine je Terminart. Antwort: {kalender_verbunden, termine:[{start,ende,label}], fehler?} */
export const ladeTermine = (art) =>
  fetch(`${BASIS}/termine${art ? `?art=${encodeURIComponent(art)}` : ''}`).then(json)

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

export const beendeSprache = (transkript, dauer, verbrauch) =>
  fetch(`${BASIS}/voice-ende`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sitzung: sitzung(), transkript, dauer, verbrauch }),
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
    throw new Error('Meine Verbindung ist gerade etwas unpässlich. Versuch es bitte noch einmal.')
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

/**
 * Bilder vor dem Hochladen verkleinern (längste Kante max. 2400 px, JPEG).
 * Spart Upload-Zeit und hält das Server-Limit ein. PDFs bleiben unverändert.
 * Klappt das Verkleinern nicht, geht das Original raus — der Server prüft die Größe.
 */
async function verkleinere(datei) {
  if (!/^image\/(jpeg|png|webp)$/.test(datei.type) || typeof createImageBitmap !== 'function') return datei
  try {
    const bild = await createImageBitmap(datei)
    const max = 2400
    const f = Math.min(1, max / Math.max(bild.width, bild.height))
    if (f === 1 && datei.size < 1.5 * 1024 * 1024) { bild.close?.(); return datei }
    const c = document.createElement('canvas')
    c.width = Math.round(bild.width * f)
    c.height = Math.round(bild.height * f)
    c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height)
    bild.close?.()
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85))
    if (!blob || blob.size >= datei.size) return datei
    return new File([blob], datei.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return datei
  }
}

/** Datei (PDF, Foto, Skizze, Grundriss) an den Concierge schicken. Antwort: {antwort, dateiId} */
export async function sendeDatei(datei, { direktMaxMb = 4 } = {}) {
  const fertig = await verkleinere(datei)
  // Große Dateien (z. B. Grundriss-PDF bis 20 MB) passen nicht durch die
  // Server-Funktion: Sie gehen per signierter URL direkt in den privaten
  // Speicher und werden danach serverseitig geprüft.
  if (fertig.size > direktMaxMb * 1024 * 1024) {
    const kopf = { 'Content-Type': 'application/json' }
    const basis = { sitzung: sitzung(), seite: seite(), name: fertig.name }
    const s = await fetch(`${BASIS}/datei`, {
      method: 'POST', headers: kopf,
      body: JSON.stringify({ ...basis, schritt: 'start', groesse: fertig.size, typ: fertig.type }),
    }).then(json)
    const hoch = s?.uploadUrl && await fetch(s.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': fertig.type || 'application/octet-stream' },
      body: fertig,
    }).catch(() => null)
    if (!hoch?.ok) throw new Error('Hochladen hat nicht geklappt. Schick die Datei gern an info@videko-kuechen.de.')
    return fetch(`${BASIS}/datei`, {
      method: 'POST', headers: kopf,
      body: JSON.stringify({ ...basis, schritt: 'fertig', pfad: s.pfad }),
    }).then(json)
  }
  const form = new FormData()
  form.append('sitzung', sitzung())
  form.append('seite', seite())
  form.append('datei', fertig, fertig.name)
  return fetch(`${BASIS}/datei`, { method: 'POST', body: form }).then(json)
}

// Anonyme Tageszähler (nur wenn im Cockpit eingeschaltet): kein Cookie, keine ID,
// kein Speicher im Browser — je Seitenaufruf höchstens einmal je Ereignis.
const gezaehlt = new Set()
export function zaehle(ereignis) {
  if (gezaehlt.has(ereignis)) return
  gezaehlt.add(ereignis)
  fetch(`${BASIS}/ereignis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ereignis }),
    keepalive: true,
  }).catch(() => { /* Zählung ist nie wichtiger als die Seite */ })
}
