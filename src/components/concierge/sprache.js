// Echtes Sprachgespräch im Browser über die OpenAI Realtime API (WebRTC).
// Das Studio stellt ein kurzlebiges Sitzungstoken aus; der eigentliche
// OpenAI-Schlüssel verlässt nie den Server.
//
// Ablauf: erst Mikrofon prüfen und freigeben lassen (kostet nichts), dann
// Sitzung holen. So verbrennt eine verweigerte Freigabe keine Sitzung.
import { beendeSprache, starteSprache } from './api.js'

const GERAET_KEY = 'videko-concierge-mikro'
const PEGEL_SCHWELLE = 0.06 // 0..1, ab hier gilt "du wirst gehört"
const STILLE_HINWEIS_MS = 8000
const TRENN_GNADE_MS = 3000

const istIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

function sprachFehler(text, code) {
  const e = new Error(text)
  e.code = code
  return e
}

/** null = alles da, sonst eine verständliche deutsche Meldung. */
export function pruefeSprachUnterstuetzung() {
  if (typeof window === 'undefined') return 'Sprachgespräche gehen nur im Browser.'
  if (!window.isSecureContext) return 'Sprachgespräche funktionieren nur über eine sichere Verbindung (https). Schreib mir gern stattdessen.'
  if (!navigator.mediaDevices?.getUserMedia) return 'Dein Browser erlaubt hier keinen Mikrofonzugriff. Probier es in einem aktuellen Chrome, Safari, Edge oder Firefox – oder schreib mir einfach.'
  if (typeof window.RTCPeerConnection !== 'function') return 'Dein Browser unterstützt keine Sprachverbindungen (WebRTC). Probier einen aktuellen Browser – oder schreib mir einfach.'
  return null
}

function mikroFehlerText(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return istIOS()
        ? 'Ich würde dich gerne hören, aber dein Mikrofon hat offenbar andere Pläne. Prüfe bitte kurz die Mikrofonfreigabe deines Browsers: Einstellungen → Safari → Mikrofon (oder „aA“ in der Adressleiste → Website-Einstellungen → Mikrofon → Erlauben) und lade die Seite neu.'
        : 'Ich würde dich gerne hören, aber dein Mikrofon hat offenbar andere Pläne. Prüfe bitte kurz die Mikrofonfreigabe deines Browsers: links in der Adressleiste auf das Schloss-Symbol → Mikrofon → Zulassen, dann die Seite neu laden.'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Ich finde kein Mikrofon. Schließ eins an (oder ein Headset) und versuch es noch mal – oder schreib mir einfach.'
    case 'OverconstrainedError':
      return 'Das gewählte Mikrofon ist nicht mehr verfügbar. Wähl ein anderes aus oder versuch es noch mal.'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'Dein Mikrofon ist gerade von einer anderen App belegt (z. B. Teams, Zoom). Schließ sie und versuch es noch mal.'
    default:
      return 'Ich würde dich gerne hören, aber dein Mikrofon hat offenbar andere Pläne. Prüfe bitte kurz die Mikrofonfreigabe deines Browsers – oder schreib mir einfach.'
  }
}

const gemerktesGeraet = () => { try { return localStorage.getItem(GERAET_KEY) || '' } catch { return '' } }
const merkeGeraet = (id) => { try { if (id) localStorage.setItem(GERAET_KEY, id); else localStorage.removeItem(GERAET_KEY) } catch { /* egal */ } }

function audioRegeln(geraetId) {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      deviceId: geraetId ? { exact: geraetId } : undefined,
    },
  }
}

/** Mikrofon holen; fällt bei verschwundenem Gerät auf den Standard zurück. */
async function holeMikro(geraetId) {
  try {
    return await navigator.mediaDevices.getUserMedia(audioRegeln(geraetId))
  } catch (err) {
    if (geraetId && (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')) {
      merkeGeraet('')
      try { return await navigator.mediaDevices.getUserMedia(audioRegeln('')) } catch (err2) { throw sprachFehler(mikroFehlerText(err2), err2?.name) }
    }
    throw sprachFehler(mikroFehlerText(err), err?.name)
  }
}

async function listeMikros() {
  try {
    const alle = await navigator.mediaDevices.enumerateDevices()
    return alle
      .filter((d) => d.kind === 'audioinput' && d.deviceId)
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Mikrofon ${i + 1}` }))
  } catch { return [] }
}

/** RMS-Pegel 0..1 eines AnalyserNodes. */
function messer(ctx, stream) {
  const quelle = ctx.createMediaStreamSource(stream)
  const an = ctx.createAnalyser()
  an.fftSize = 512
  an.smoothingTimeConstant = 0.6
  quelle.connect(an)
  const daten = new Uint8Array(an.fftSize)
  return {
    pegel() {
      an.getByteTimeDomainData(daten)
      let summe = 0
      for (let i = 0; i < daten.length; i++) { const v = (daten[i] - 128) / 128; summe += v * v }
      return Math.min(1, Math.sqrt(summe / daten.length) * 4)
    },
    trennen() { try { quelle.disconnect(); an.disconnect() } catch { /* egal */ } },
  }
}

/**
 * Startet das Gespräch.
 * onZustand({verbindung, mikro, sprecher, hinweisStille, geraete, geraetId})
 * onTranskript({rolle, text})
 * onWerkzeug(name, args) → Promise<object>  (Ergebnis geht als function_call_output zurück)
 * onEnde(grund, meldung?)
 */
export async function sprachGespraech({ onZustand, onTranskript, onWerkzeug, onEnde }) {
  const fehlt = pruefeSprachUnterstuetzung()
  if (fehlt) throw sprachFehler(fehlt, 'unsupported')

  // 1) Mikrofon – vor der (kostenpflichtigen) Sitzung.
  let mikro = await holeMikro(gemerktesGeraet())
  let track = mikro.getAudioTracks()[0]
  let geraete = await listeMikros() // erst nach der Freigabe mit Namen
  let geraetId = track?.getSettings?.().deviceId || ''

  const Ctx = window.AudioContext || window.webkitAudioContext
  let ctx = null
  let mikroMesser = null
  let kiMesser = null
  try {
    ctx = new Ctx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    mikroMesser = messer(ctx, mikro)
  } catch { ctx = null }

  const zustand = {
    verbindung: 'verbinde',
    mikro: 'erlaubt',
    sprecher: 'hoert',
    hinweisStille: false,
    geraete,
    geraetId,
  }
  const melde = (aenderung) => { Object.assign(zustand, aenderung); onZustand?.({ ...zustand }) }
  melde({})

  const stopMikro = () => { mikro?.getTracks().forEach((t) => t.stop()) }
  const aufraeumenVorVerbindung = () => {
    stopMikro()
    mikroMesser?.trennen()
    ctx?.close().catch(() => {})
  }

  // 2) Sitzung beim Studio holen.
  let sitzung
  try {
    sitzung = await starteSprache()
  } catch (err) {
    aufraeumenVorVerbindung()
    throw err
  }
  const { token, modell } = sitzung
  const maxSekunden = Number(sitzung.maxSekunden) > 0 ? Number(sitzung.maxSekunden) : 300
  // Sprechhilfen ("Battler", "Kuker" …) zurück in korrekte Schreibweisen – für
  // Assistent und Besucher-Transkript. Liste kommt vom Studio; fehlt sie oder ist sie
  // fehlerhaft, bleibt der Text unverändert.
  let regeln = []
  try {
    regeln = (Array.isArray(sitzung.schreibweisen) ? sitzung.schreibweisen : [])
      .filter((r) => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string')
      .map(([quelle, ziel]) => [new RegExp(quelle, 'giu'), ziel])
  } catch { regeln = [] }
  const korrigiere = (t) => {
    if (typeof t !== 'string' || !t) return t
    try { return regeln.reduce((s, [re, ziel]) => s.replace(re, ziel), t) } catch { return t }
  }
  // Freitextfelder, die das Modell formuliert. Name, Telefon, E-Mail bleiben wörtlich.
  const FREITEXT = ['thema', 'rueckruf_wunsch', 'budget', 'lieferzeitraum', 'zusammenfassung']

  const pc = new RTCPeerConnection()
  const audio = document.createElement('audio')
  audio.autoplay = true
  audio.setAttribute('playsinline', '')
  pc.ontrack = (e) => {
    const stream = e.streams[0]
    audio.srcObject = stream
    audio.play?.().catch(() => {})
    if (ctx && stream && !kiMesser) { try { kiMesser = messer(ctx, stream) } catch { /* nur Anzeige */ } }
  }
  const sender = pc.addTrack(track, mikro)

  let beendet = false
  let timer = null
  let stilleTimer = null
  let trennTimer = null
  let start = Date.now()

  const transkript = []
  // Echter Verbrauch aus den response.done-Ereignissen (für die Kostenrechnung im Cockpit).
  const verbrauch = { text_ein: 0, audio_ein: 0, cache_text: 0, cache_audio: 0, text_aus: 0, audio_aus: 0, antworten: 0 }
  const zaehle = (u) => {
    if (!u) return
    const i = u.input_token_details || {}, o = u.output_token_details || {}, c = i.cached_tokens_details || {}
    verbrauch.text_ein += i.text_tokens || 0
    verbrauch.audio_ein += i.audio_tokens || 0
    verbrauch.cache_text += c.text_tokens || 0
    verbrauch.cache_audio += c.audio_tokens || 0
    verbrauch.text_aus += o.text_tokens || 0
    verbrauch.audio_aus += o.audio_tokens || 0
    verbrauch.antworten += 1
  }
  const erledigteCalls = new Set()
  let antwortLaeuft = false
  let responseNachDone = false
  let gespraechAngefangen = false // Nutzer hat mindestens einmal gesprochen
  let begruessungEnde = 0
  let ersteAntwortFertig = false
  let letzterPegelUeber = 0
  let kiSpricht = false

  const kanal = pc.createDataChannel('oai-events')
  const sende = (obj) => { try { if (kanal.readyState === 'open') kanal.send(JSON.stringify(obj)) } catch { /* Kanal zu */ } }

  const werkzeug = async (name, callId, argsText) => {
    if (!callId || erledigteCalls.has(callId)) return
    erledigteCalls.add(callId)
    let args
    try { args = argsText ? JSON.parse(argsText) : {} } catch { args = {} }
    let output
    try {
      const angezeigt = args && typeof args === 'object'
        ? Object.fromEntries(Object.entries(args).map(([k, v]) => [k, FREITEXT.includes(k) ? korrigiere(v) : v]))
        : args
      output = onWerkzeug ? await onWerkzeug(name, angezeigt) : { fehler: 'unbekannt' }
    } catch (err) {
      output = { fehler: err?.message || 'Werkzeug fehlgeschlagen' }
    }
    if (beendet) return
    sende({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(output ?? {}) } })
    // Neue Antwort erst, wenn die laufende abgeschlossen ist – sonst lehnt die API ab.
    if (antwortLaeuft) responseNachDone = true
    else sende({ type: 'response.create' })
  }

  // „denkt nach“: zwischen Sprechende des Besuchers und erstem KI-Ton. Nur aus echten
  // Ereignissen abgeleitet; fällt nach 10 s ohne Antwort auf „hört zu“ zurück.
  let denktTimer = 0
  const denkt = () => {
    if (kiSpricht || zustand.sprecher === 'du') return
    melde({ sprecher: 'denkt' })
    clearTimeout(denktTimer)
    denktTimer = setTimeout(() => { if (zustand.sprecher === 'denkt') melde({ sprecher: 'hoert' }) }, 10000)
  }
  const sprecherAus = () => {
    if (zustand.sprecher !== 'du') melde({ sprecher: kiSpricht ? 'assistent' : 'hoert' })
  }

  kanal.onmessage = (ev) => {
    let e
    try { e = JSON.parse(ev.data) } catch { return }
    switch (e.type) {
      case 'conversation.item.input_audio_transcription.completed':
        if (e.transcript?.trim()) {
          // Auch die Spracherkennung schreibt „Kuker“/„Battler“ – korrekt anzeigen und speichern.
          const z = { rolle: 'besucher', text: korrigiere(e.transcript.trim()) }
          transkript.push(z)
          onTranskript?.(z)
        }
        break
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done':
        if (e.transcript?.trim()) {
          const z = { rolle: 'assistent', text: korrigiere(e.transcript.trim()) }
          transkript.push(z)
          onTranskript?.(z)
        }
        break
      case 'input_audio_buffer.speech_started':
        // Unterbrechung stoppt der Server (VAD interrupt_response); hier nur Status.
        gespraechAngefangen = true
        kiSpricht = false
        melde({ sprecher: 'du', hinweisStille: false })
        break
      case 'input_audio_buffer.speech_stopped':
        melde({ sprecher: 'hoert' })
        denkt()
        break
      case 'output_audio_buffer.started':
        kiSpricht = true
        if (zustand.sprecher !== 'du') melde({ sprecher: 'assistent' })
        break
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        kiSpricht = false
        if (!ersteAntwortFertig) { ersteAntwortFertig = true; begruessungEnde = Date.now() }
        sprecherAus()
        break
      case 'response.created':
        antwortLaeuft = true
        if (gespraechAngefangen) denkt()
        break
      case 'response.function_call_arguments.done':
        werkzeug(e.name, e.call_id, e.arguments)
        break
      case 'response.done': {
        antwortLaeuft = false
        zaehle(e.response?.usage)
        for (const item of e.response?.output || []) {
          if (item?.type === 'function_call') werkzeug(item.name, item.call_id, item.arguments)
        }
        if (responseNachDone) { responseNachDone = false; sende({ type: 'response.create' }) }
        // Fallback, falls output_audio_buffer.* nicht kommt: Begrüßung gilt als fertig.
        if (!ersteAntwortFertig) setTimeout(() => { if (!ersteAntwortFertig && !kiSpricht) { ersteAntwortFertig = true; begruessungEnde = Date.now() } }, 1500)
        break
      }
      case 'error': {
        // Meist nicht fatal (z. B. abgelehnte response.create). Ausnahme:
        // Kontingent/Guthaben erschöpft – dann kann VIKO gar nicht sprechen.
        // Nicht stumm verbunden bleiben, sondern verständlich beenden.
        const code = String(e.error?.code || '')
        const text = String(e.error?.message || '')
        if (/insufficient_quota|billing/i.test(code) || /no credits|quota|billing/i.test(text)) {
          beenden('fehler', 'Meine Stimme ist gerade nicht verfügbar. Schreib mir gern hier – oder ruf uns an: 0931 29764861.')
          break
        }
        if (import.meta.env?.DEV) console.warn('[Concierge Sprache]', e.error?.message || e)
        break
      }
      default:
        break
    }
  }
  kanal.onopen = () => {
    melde({ verbindung: 'verbunden' })
    // Begrüßung anstoßen, damit der Assistent zuerst spricht.
    sende({ type: 'response.create' })
  }

  const beenden = (grund, meldung) => {
    if (beendet) return
    beendet = true
    clearTimeout(timer)
    clearTimeout(denktTimer)
    clearInterval(stilleTimer)
    clearTimeout(trennTimer)
    navigator.mediaDevices.removeEventListener?.('devicechange', geraeteNeu)
    try { kanal.close() } catch { /* egal */ }
    stopMikro()
    mikroMesser?.trennen()
    kiMesser?.trennen()
    ctx?.close().catch(() => {})
    try { pc.close() } catch { /* egal */ }
    audio.srcObject = null
    melde({ verbindung: 'getrennt', sprecher: 'hoert' })
    beendeSprache(transkript, Math.round((Date.now() - start) / 1000), verbrauch.antworten ? verbrauch : null)
    onEnde?.(grund, meldung)
  }

  async function geraeteNeu() {
    geraete = await listeMikros()
    melde({ geraete })
  }
  navigator.mediaDevices.addEventListener?.('devicechange', geraeteNeu)

  // 3) SDP-Austausch.
  try {
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    const res = await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(modell)}`, {
      method: 'POST',
      body: offer.sdp,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/sdp' },
    })
    if (!res.ok) throw new Error(`SDP ${res.status}`)
    await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() })
  } catch {
    beendet = true
    navigator.mediaDevices.removeEventListener?.('devicechange', geraeteNeu)
    try { pc.close() } catch { /* egal */ }
    aufraeumenVorVerbindung()
    beendeSprache([], 0)
    throw sprachFehler('Meine Verbindung ist gerade etwas unpässlich. Versuch es bitte noch einmal – oder schreib mir einfach.', 'verbindung')
  }

  start = Date.now()
  timer = setTimeout(() => beenden('zeit'), maxSekunden * 1000)

  pc.onconnectionstatechange = () => {
    const s = pc.connectionState
    if (s === 'connected') {
      clearTimeout(trennTimer)
      trennTimer = null
      melde({ verbindung: 'verbunden' })
    } else if (s === 'failed' || s === 'closed') {
      beenden('verbindung', 'Die Sprachverbindung ist abgebrochen. Du kannst hier im Chat weiterschreiben.')
    } else if (s === 'disconnected') {
      melde({ verbindung: 'verbinde' })
      clearTimeout(trennTimer)
      trennTimer = setTimeout(() => {
        if (['disconnected', 'failed'].includes(pc.connectionState)) {
          beenden('verbindung', 'Die Sprachverbindung ist abgebrochen. Du kannst hier im Chat weiterschreiben.')
        }
      }, TRENN_GNADE_MS)
    }
  }

  // "Ich höre dich nicht"-Hinweis: 8 s nach Ende der Begrüßung kein Pegel und keine Sprache.
  stilleTimer = setInterval(() => {
    if (beendet || !mikroMesser) return
    const p = track?.enabled ? mikroMesser.pegel() : 0
    if (p > PEGEL_SCHWELLE) letzterPegelUeber = Date.now()
    if (!ersteAntwortFertig || gespraechAngefangen || !track?.enabled) {
      if (zustand.hinweisStille && (gespraechAngefangen || !track?.enabled)) melde({ hinweisStille: false })
      return
    }
    const still = Date.now() - begruessungEnde > STILLE_HINWEIS_MS && letzterPegelUeber < begruessungEnde
    if (still !== zustand.hinweisStille) melde({ hinweisStille: still })
  }, 400)

  return {
    maxSekunden,
    beenden: () => beenden('nutzer'),
    /** Pegel 0..1 für die Anzeige (per requestAnimationFrame abfragen). */
    pegelMikro: () => (mikroMesser && track?.enabled && !beendet ? mikroMesser.pegel() : 0),
    pegelKi: () => (kiMesser && !beendet ? kiMesser.pegel() : 0),
    stumm(an) {
      if (track) track.enabled = !an
      melde({ mikro: an ? 'stumm' : 'erlaubt' })
    },
    async wechsleGeraet(id) {
      if (beendet || id === geraetId) return
      const neu = await holeMikro(id)
      const neuerTrack = neu.getAudioTracks()[0]
      const warStumm = track && !track.enabled
      await sender.replaceTrack(neuerTrack)
      stopMikro()
      mikroMesser?.trennen()
      mikro = neu
      track = neuerTrack
      track.enabled = !warStumm
      if (ctx) { try { mikroMesser = messer(ctx, mikro) } catch { mikroMesser = null } }
      geraetId = track.getSettings?.().deviceId || id
      merkeGeraet(geraetId)
      letzterPegelUeber = 0
      if (ersteAntwortFertig) begruessungEnde = Date.now() // Stille-Uhr neu starten
      melde({ geraetId, hinweisStille: false })
    },
  }
}
