/**
 * VIDEKO Concierge – digitaler Empfang auf der Website.
 *
 * - Öffnet sich beim ersten Besuch je Tab-Sitzung einmal von selbst (Desktop),
 *   mobil erscheint stattdessen nur eine kleine Begrüßungsblase. Wer schließt,
 *   hat für die Sitzung Ruhe. Abschaltbar über config.autoOeffnen.aktiv.
 * - KI-Kennzeichnung im Kopf und im Fuß.
 * - Rückruf/Termin werden erst nach ausdrücklicher Bestätigung + Einwilligung
 *   gesendet; die KI selbst bucht und verschickt nie etwas.
 * - Keine Schlüssel im Browser – alles läuft über das Studio-Backend.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, Mic, MicOff, PhoneCall, PhoneOff, X } from 'lucide-react'
import { useLenis } from 'lenis/react'
import logo from '../../assets/brand/logo-web-auf-dunkel.webp'
import { chat, ladeConfig, ladeTermine } from './api.js'
import { FormularKarte } from './FormularKarte.jsx'
import './concierge.css'

const VERLAUF_KEY = 'videko-concierge-verlauf'
const UI_KEY = 'videko-concierge-ui'
const NAH_AM_ENDE = 80 // px – darunter folgt die Liste neuen Nachrichten automatisch
const CHIPS = [
  { label: 'Küche planen', text: 'Ich möchte eine neue Küche planen. Wie läuft das bei euch ab?' },
  { label: 'Termin vereinbaren', karte: 'termin' },
  { label: 'Rückruf anfragen', karte: 'rueckruf' },
  { label: 'Studio entdecken', text: 'Was erwartet mich in eurem Studio in Würzburg?' },
  { label: 'Innenausbau', text: 'Macht ihr auch Innenausbau außerhalb der Küche?' },
  { label: 'Unsere Marken', text: 'Mit welchen Herstellern arbeitet ihr?' },
]
const STANDARD_GRUSS = 'Hi, ich bin der digitale Empfang von VIDEKO. Frag mich alles rund um Küche, Studio und Innenausbau – oder lass dir direkt einen Termin oder Rückruf geben.'
const FORMULAR_ARTEN = ['rueckruf', 'termin', 'anfrage']

let naechsteId = 1
const neueId = () => `m${Date.now()}${naechsteId++}`
const istMobil = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches

function leseVerlauf() {
  try {
    const v = JSON.parse(sessionStorage.getItem(VERLAUF_KEY) || '[]')
    return Array.isArray(v) ? v.slice(-60) : []
  } catch { return [] }
}

function leseUi() {
  try {
    const u = JSON.parse(sessionStorage.getItem(UI_KEY) || '{}')
    return { offen: u.offen === true, autoErledigt: u.autoErledigt === true, blase: u.blase === true }
  } catch { return { offen: false, autoErledigt: false, blase: false } }
}

/** Minimales, sicheres Format: Absätze und **fett**. Kein HTML aus der KI. */
function Text({ text }) {
  return text.split(/\n{2,}/).map((absatz, i) => (
    <p key={i}>
      {absatz.split('\n').map((zeile, j) => (
        <span key={j}>
          {j > 0 && <br />}
          {zeile.split(/(\*\*[^*]+\*\*)/g).map((teil, k) =>
            teil.startsWith('**') && teil.endsWith('**') ? <strong key={k}>{teil.slice(2, -2)}</strong> : teil,
          )}
        </span>
      ))}
    </p>
  ))
}

/** Fünf Pegelbalken; liest den Pegel per requestAnimationFrame, ohne React-Renders. */
function Pegel({ quelle, label, aktiv }) {
  const ref = useRef(null)
  useEffect(() => {
    let raf = 0
    const schritt = () => {
      const p = quelle?.() ?? 0
      const balken = ref.current?.children || []
      for (let i = 0; i < balken.length; i++) {
        const an = p > (i + 1) * 0.09
        balken[i].dataset.an = an ? '1' : '0'
      }
      raf = requestAnimationFrame(schritt)
    }
    raf = requestAnimationFrame(schritt)
    return () => cancelAnimationFrame(raf)
  }, [quelle])
  return (
    <span className={`vc-pegel${aktiv ? ' vc-pegel--aktiv' : ''}`} aria-hidden="true" title={label}>
      <span ref={ref} className="vc-pegel__balken"><i /><i /><i /><i /><i /></span>
      <span className="vc-pegel__label">{label}</span>
    </span>
  )
}

function SprachLeiste({ z, ctrl, startZeit, onAuflegen }) {
  const [jetzt, setJetzt] = useState(() => Date.now())
  const [wechselFehler, setWechselFehler] = useState('')
  useEffect(() => {
    const t = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const rest = ctrl && startZeit ? Math.max(0, ctrl.maxSekunden - Math.floor((jetzt - startZeit) / 1000)) : null
  const verbindungText = z.verbindung === 'verbunden' ? 'verbunden' : z.verbindung === 'getrennt' ? 'getrennt' : 'verbinde …'
  const sprecherText = z.verbindung !== 'verbunden' ? '' : z.sprecher === 'du' ? 'Du sprichst' : z.sprecher === 'assistent' ? 'Assistent spricht' : 'Hört zu'
  const stumm = z.mikro === 'stumm'
  const mehrereMikros = (z.geraete?.length || 0) > 1

  const geraetWechseln = async (e) => {
    setWechselFehler('')
    try { await ctrl?.wechsleGeraet(e.target.value) } catch (err) { setWechselFehler(err.message) }
  }

  return (
    <div className="vc-sprache" role="group" aria-label="Sprachgespräch">
      <div className="vc-sprache__status" aria-live="polite">
        <span className={`vc-sprache__punkt vc-sprache__punkt--${z.verbindung}`} aria-hidden="true" />
        <span>{verbindungText}</span>
        {sprecherText && <><span aria-hidden="true">·</span><strong>{sprecherText}</strong></>}
        <span aria-hidden="true">·</span>
        <span>Mikrofon {stumm ? 'stumm' : 'an'}</span>
        {rest !== null && <span className="vc-sprache__rest">noch {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}</span>}
      </div>
      <div className="vc-sprache__reihe">
        <Pegel quelle={ctrl?.pegelMikro} label="Du" aktiv={z.sprecher === 'du'} />
        <Pegel quelle={ctrl?.pegelKi} label="KI" aktiv={z.sprecher === 'assistent'} />
        <span className="vc-sprache__knoepfe">
          <button type="button" className="vc-knopf vc-knopf--klein" onClick={() => ctrl?.stumm(!stumm)} disabled={!ctrl} aria-pressed={stumm}>
            {stumm ? <MicOff size={15} /> : <Mic size={15} />} {stumm ? 'Stumm' : 'Stummschalten'}
          </button>
          <button type="button" className="vc-knopf vc-knopf--klein vc-knopf--rot" onClick={onAuflegen} disabled={!ctrl}>
            <PhoneOff size={15} /> Auflegen
          </button>
        </span>
      </div>
      {mehrereMikros && (
        <label className="vc-sprache__mikro">
          <span>Mikrofon</span>
          <select value={z.geraetId || ''} onChange={geraetWechseln} disabled={!ctrl}>
            {z.geraete.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
      )}
      {z.hinweisStille && (
        <p className="vc-sprache__hinweis" role="status">
          Ich höre dich gerade nicht – sprich etwas lauter{mehrereMikros ? ' oder wähl ein anderes Mikrofon' : ' oder prüf dein Mikrofon'}.
        </p>
      )}
      {wechselFehler && <p className="vc-fehler" role="alert">{wechselFehler}</p>}
    </div>
  )
}

export default function Concierge() {
  const [anfang] = useState(leseUi)
  const [offen, setOffen] = useState(anfang.offen)
  const [autoErledigt, setAutoErledigt] = useState(anfang.autoErledigt)
  const [blase, setBlase] = useState(anfang.blase)
  // 'wiederher' = nach Seitenwechsel ohne Animation, 'auto' = sanftes Auto-Öffnen, 'klick'
  const [oeffnenArt, setOeffnenArt] = useState(anfang.offen ? 'wiederher' : 'klick')
  const [config, setConfig] = useState(null) // null = noch nicht geladen
  const [configFehler, setConfigFehler] = useState(null)
  const [nachrichten, setNachrichten] = useState(leseVerlauf)
  const [eingabe, setEingabe] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [karte, setKarte] = useState(null) // { id, art, vorbelegt, termine }
  const [sprache, setSprache] = useState(null) // null | 'einwilligung' | 'verbinde' | 'aktiv'
  const [sprachZustand, setSprachZustand] = useState(null)
  const [sprachCtrl, setSprachCtrl] = useState(null)
  const [sprachStart, setSprachStart] = useState(0)
  const [neuUnten, setNeuUnten] = useState(false)
  const sprachRef = useRef(null)
  const panelRef = useRef(null)
  const listeRef = useRef(null)
  const karteRef = useRef(null)
  const eingabeRef = useRef(null)
  const abortRef = useRef(null)
  const offenRef = useRef(offen)
  const amEndeRef = useRef(true)
  const lenis = useLenis()
  const wenigBewegung = useReducedMotion()

  useEffect(() => { offenRef.current = offen }, [offen])

  // Verlauf im Tab behalten (Seitenwechsel/Reload), aber nicht über den Tab hinaus.
  useEffect(() => {
    try { sessionStorage.setItem(VERLAUF_KEY, JSON.stringify(nachrichten.filter((n) => n.text).slice(-60))) } catch { /* egal */ }
  }, [nachrichten])

  // Offen/zu, Auto-Öffnen und Blase gelten für die ganze Tab-Sitzung.
  useEffect(() => {
    try { sessionStorage.setItem(UI_KEY, JSON.stringify({ offen, autoErledigt, blase })) } catch { /* egal */ }
  }, [offen, autoErledigt, blase])

  // Konfiguration nur laden, wenn das Fenster offen ist oder das Auto-Öffnen
  // noch aussteht – danach liegt sie im sessionStorage (kein Request je Seite).
  const brauchtConfig = offen || !autoErledigt
  useEffect(() => {
    if (!brauchtConfig || config) return
    let ab = false
    ladeConfig().then((c) => { if (!ab) setConfig(c) }).catch((e) => {
      if (ab) return
      if (offenRef.current) {
        setConfigFehler(e.message)
        setConfig({ aktiv: false, autoOeffnen: { aktiv: false }, terminArten: null })
      } else {
        setAutoErledigt(true) // Backend nicht erreichbar: nicht ungefragt aufgehen
      }
    })
    return () => { ab = true }
  }, [brauchtConfig, config])

  // Auto-Öffnen: einmal je Sitzung, nach der konfigurierten Verzögerung.
  useEffect(() => {
    if (autoErledigt || !config || config.aktiv === false || !config.autoOeffnen?.aktiv) return
    const t = setTimeout(() => {
      setAutoErledigt(true)
      if (offenRef.current) return
      if (istMobil()) setBlase(true)
      else { setOeffnenArt('auto'); setOffen(true) }
    }, config.autoOeffnen.verzoegerungMs)
    return () => clearTimeout(t)
  }, [autoErledigt, config])

  const oeffnen = () => { setOeffnenArt('klick'); setBlase(false); setAutoErledigt(true); setOffen(true) }
  const schliessen = () => { setOffen(false); setBlase(false) }

  // Fokus nur bei aktivem Öffnen – Auto-Öffnen darf keine Tastatur kapern.
  useEffect(() => {
    if (!offen) return
    const esc = (e) => { if (e.key === 'Escape') { setOffen(false); setBlase(false) } }
    window.addEventListener('keydown', esc)
    const t = oeffnenArt === 'klick' && !istMobil() ? setTimeout(() => eingabeRef.current?.focus({ preventScroll: true }), 250) : null
    return () => { window.removeEventListener('keydown', esc); clearTimeout(t) }
  }, [offen, oeffnenArt])

  // Mobil (Vollbild): Seite dahinter sperren, Position merken (iOS-tauglich).
  useEffect(() => {
    if (!offen || !istMobil()) return
    const y = window.scrollY
    const b = document.body.style
    const alt = { position: b.position, top: b.top, left: b.left, right: b.right, width: b.width, overflow: b.overflow }
    lenis?.stop()
    Object.assign(b, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' })
    return () => {
      Object.assign(b, alt)
      // Lenis kennt noch die gesperrte (kurze) Seitenhöhe und würde auf 0 klemmen → erst neu vermessen.
      const zurueck = () => {
        if (lenis) { lenis.resize(); lenis.start(); lenis.scrollTo(y, { immediate: true, force: true }) }
        window.scrollTo(0, y)
      }
      zurueck()
      requestAnimationFrame(() => { if (Math.abs(window.scrollY - y) > 2) zurueck() })
    }
  }, [offen, lenis])

  // Mobil: Panel an den sichtbaren Bereich koppeln (Tastatur offen → Eingabe bleibt sichtbar).
  useEffect(() => {
    if (!offen || !istMobil() || !window.visualViewport) return
    const vv = window.visualViewport
    const el = panelRef.current
    const anpassen = () => {
      if (!el) return
      el.style.height = `${Math.round(vv.height)}px`
      el.style.top = `${Math.round(vv.offsetTop)}px`
    }
    anpassen()
    vv.addEventListener('resize', anpassen)
    vv.addEventListener('scroll', anpassen)
    return () => {
      vv.removeEventListener('resize', anpassen)
      vv.removeEventListener('scroll', anpassen)
      if (el) { el.style.height = ''; el.style.top = '' }
    }
  }, [offen])

  useEffect(() => () => { abortRef.current?.abort(); sprachRef.current?.beenden() }, [])

  // ---- Scrollen im Nachrichtenbereich ----------------------------------
  const nachUnten = useCallback((sanft) => {
    const el = listeRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: sanft && !wenigBewegung ? 'smooth' : 'auto' })
    amEndeRef.current = true
    setNeuUnten(false)
  }, [wenigBewegung])

  const beimScrollen = () => {
    const el = listeRef.current
    if (!el) return
    const nah = el.scrollHeight - el.scrollTop - el.clientHeight < NAH_AM_ENDE
    amEndeRef.current = nah
    if (nah) setNeuUnten(false)
  }

  // Beim Öffnen ans Ende springen.
  useLayoutEffect(() => {
    if (!offen) return
    const el = listeRef.current
    if (el) el.scrollTop = el.scrollHeight
    amEndeRef.current = true
  }, [offen])

  // Neue Inhalte: nur mitlaufen, wenn der Nutzer nahe am Ende ist.
  const einwilligungOffen = sprache === 'einwilligung'
  useLayoutEffect(() => {
    const el = listeRef.current
    if (!el) return
    if (amEndeRef.current) el.scrollTop = el.scrollHeight
    else zeigeNeuUnten()
  }, [nachrichten, laeuft, einwilligungOffen])
  function zeigeNeuUnten() { setNeuUnten(true) }

  // Neue Formularkarte: an ihren Anfang scrollen, damit sie ganz lesbar ist.
  const karteId = karte?.id
  useLayoutEffect(() => {
    const el = listeRef.current
    const k = karteRef.current
    if (!karteId || !el || !k) return
    el.scrollTop = Math.max(0, k.offsetTop - 12)
    amEndeRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NAH_AM_ENDE
  }, [karteId])

  const aktiv = config?.aktiv !== false

  const zeigeKarte = (art, vorbelegt = {}, termine = null) =>
    setKarte({ id: neueId(), art: FORMULAR_ARTEN.includes(art) ? art : 'anfrage', vorbelegt, termine })

  const senden = useCallback(async (text) => {
    const nachricht = text.trim()
    if (!nachricht || laeuft) return
    setEingabe('')
    setKarte(null)
    amEndeRef.current = true // eigene Nachricht: immer ans Ende
    const antwortId = neueId()
    setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: nachricht }, { id: antwortId, rolle: 'assistent', text: '' }])
    setLaeuft(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const aendere = (f) => setNachrichten((n) => n.map((m) => (m.id === antwortId ? f(m) : m)))
    try {
      await chat(nachricht, (e) => {
        if (e.t === 'text') aendere((m) => ({ ...m, text: m.text + e.d }))
        else if (e.t === 'formular') setKarte({ id: neueId(), art: FORMULAR_ARTEN.includes(e.d?.art) ? e.d.art : 'anfrage', vorbelegt: e.d || {}, termine: e.d?.termine || null })
        else if (e.t === 'termine' && Array.isArray(e.d) && e.d.length) {
          setKarte((k) => ({ id: neueId(), art: 'termin', vorbelegt: k?.art === 'termin' ? k.vorbelegt : {}, termine: e.d }))
        } else if (e.t === 'fehler') aendere((m) => ({ ...m, fehler: true, text: m.text || e.d }))
      }, ctrl.signal)
    } catch (err) {
      if (err.name !== 'AbortError') aendere((m) => ({ ...m, fehler: true, text: m.text || err.message }))
    } finally {
      setLaeuft(false)
      abortRef.current = null
      setNachrichten((n) => n.filter((m) => m.id !== antwortId || m.text))
    }
  }, [laeuft])

  const chip = (c) => {
    if (c.karte) {
      amEndeRef.current = true
      setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: c.label }])
      zeigeKarte(c.karte)
    } else senden(c.text)
  }

  const karteFertig = (ergebnis) => {
    setKarte(null)
    amEndeRef.current = true
    // Nur das bestätigen, was der Server sagt – nie eine Buchung vortäuschen.
    const text = ergebnis?.hinweis
      || (ergebnis?.gebucht ? 'Dein Termin ist eingetragen.' : ergebnis?.vorgemerkt ? 'Dein Wunschtermin ist vorgemerkt, aber noch nicht fest. Das Team bestätigt ihn dir.' : 'Danke, deine Anfrage ist angekommen. Das Team meldet sich bei dir.')
    setNachrichten((n) => [...n, { id: neueId(), rolle: 'assistent', text, bestaetigt: true }])
  }

  // Werkzeuge, die der Sprachassistent aufrufen darf.
  const sprachWerkzeug = async (name, args) => {
    if (name === 'freie_termine') {
      try {
        const d = await ladeTermine(args?.art)
        setKarte((k) => ({ id: neueId(), art: 'termin', vorbelegt: { ...(k?.art === 'termin' ? k.vorbelegt : {}), termin_art: args?.art }, termine: d }))
        if (d?.fehler) return { fehler: d.fehler }
        return {
          kalender_verbunden: Boolean(d?.kalender_verbunden),
          termine: (Array.isArray(d?.termine) ? d.termine : []).slice(0, 12).map((t) => ({ start: t.start, label: t.label })),
        }
      } catch (err) {
        setKarte((k) => ({ id: neueId(), art: 'termin', vorbelegt: { ...(k?.art === 'termin' ? k.vorbelegt : {}), termin_art: args?.art }, termine: { kalender_verbunden: false, termine: [], fehler: err.message } }))
        return { fehler: err.message || 'Termine nicht abrufbar' }
      }
    }
    if (name === 'formular_anzeigen') {
      zeigeKarte(args?.art, args || {})
      return { angezeigt: true }
    }
    return { fehler: 'unbekannt' }
  }

  const spracheStarten = async () => {
    setSprache('verbinde')
    setSprachZustand(null)
    try {
      const { sprachGespraech } = await import('./sprache.js')
      const s = await sprachGespraech({
        onZustand: setSprachZustand,
        onTranskript: (z) => setNachrichten((n) => [...n, { id: neueId(), rolle: z.rolle, text: z.text, sprache: true }]),
        onWerkzeug: sprachWerkzeug,
        onEnde: (grund, meldung) => {
          sprachRef.current = null
          setSprache(null)
          setSprachCtrl(null)
          setSprachZustand(null)
          setNachrichten((n) => [
            ...n,
            ...(meldung ? [{ id: neueId(), rolle: 'assistent', text: meldung, fehler: true }] : []),
            { id: neueId(), rolle: 'system', text: grund === 'zeit' ? 'Sprachgespräch beendet (Zeitlimit erreicht).' : grund === 'verbindung' ? 'Die Verbindung ist abgebrochen.' : 'Sprachgespräch beendet.' },
          ])
        },
      })
      sprachRef.current = s
      setSprachCtrl(s)
      setSprachStart(Date.now())
      setSprache('aktiv')
    } catch (e) {
      setSprache(null)
      setSprachZustand(null)
      setNachrichten((n) => [...n, { id: neueId(), rolle: 'assistent', text: e.message, fehler: true }])
    }
  }

  const leer = nachrichten.length === 0
  const imGespraech = sprache === 'aktiv' || (sprache === 'verbinde' && sprachZustand)
  const gruss = config?.begruessung || STANDARD_GRUSS

  const panelAnimation = oeffnenArt === 'klick' && !wenigBewegung
    ? { initial: { opacity: 0, y: 24, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 24, scale: 0.96 } }
    : { initial: false, animate: { opacity: 1 }, exit: { opacity: 0 } }

  return (
    <>
      <AnimatePresence>
        {offen && (
          <motion.section
            ref={panelRef}
            className={`vc-panel${oeffnenArt === 'auto' ? ' vc-panel--auto' : ''}`}
            role="dialog"
            aria-modal="false"
            aria-label="VIDEKO Concierge – KI-Assistent"
            data-lenis-prevent
            {...panelAnimation}
            transition={wenigBewegung ? { duration: 0.15 } : { type: 'spring', stiffness: 380, damping: 32 }}
          >
            <header className="vc-kopf">
              <div className="vc-avatar"><img src={logo} alt="" /></div>
              <div className="vc-kopf__text">
                <strong>VIDEKO Concierge</strong>
                <span><i className="vc-punkt" aria-hidden="true" />KI-Assistent · antwortet sofort</span>
              </div>
              <button type="button" className="vc-icon" onClick={schliessen} aria-label="Chat schließen">
                <X size={20} />
              </button>
            </header>

            <div className="vc-liste-rahmen">
              <div className="vc-liste" ref={listeRef} onScroll={beimScrollen} aria-live="polite">
                <div className="vc-msg vc-msg--assistent">
                  <Text text={gruss} />
                </div>

                {!aktiv && (
                  <div className="vc-hinweis">
                    {configFehler || 'Der digitale Empfang ist gerade nicht erreichbar.'} Du erreichst uns direkt unter{' '}
                    <a href="tel:+4993129764861">0931 29764861</a> oder <a href="mailto:info@videko-kuechen.de">info@videko-kuechen.de</a>.
                  </div>
                )}

                {nachrichten.map((m) => (
                  <div key={m.id} className={`vc-msg vc-msg--${m.rolle}${m.fehler ? ' vc-msg--fehler' : ''}${m.bestaetigt ? ' vc-msg--ok' : ''}`}>
                    {m.sprache && <span className="vc-msg__tag"><Mic size={11} /> gesprochen</span>}
                    <Text text={m.text} />
                  </div>
                ))}

                {laeuft && nachrichten.at(-1)?.text === '' && (
                  <div className="vc-msg vc-msg--assistent vc-tippt" aria-label="Assistent schreibt"><i /><i /><i /></div>
                )}

                {karte && (
                  <div ref={karteRef} className="vc-karte-halter">
                    <FormularKarte
                      key={karte.id}
                      art={karte.art}
                      vorbelegt={karte.vorbelegt}
                      termineVorab={karte.termine}
                      kalender={config?.kalender}
                      terminArten={config?.terminArten}
                      onFertig={karteFertig}
                      onAbbrechen={() => setKarte(null)}
                    />
                  </div>
                )}

                {sprache === 'einwilligung' && (
                  <div className="vc-karte">
                    <strong className="vc-karte__titel"><PhoneCall size={16} /> Mit dem Assistenten sprechen</strong>
                    <p>
                      Du sprichst mit einer KI, nicht mit einem Menschen. Dafür braucht dein Browser Zugriff aufs Mikrofon.
                      Deine Sprache wird zur Verarbeitung an OpenAI (USA) übertragen und als Text-Protokoll bei uns gespeichert,
                      damit das Team deine Anfrage bearbeiten kann. Aufnahmen speichern wir nicht.
                    </p>
                    <div className="vc-karte__aktionen">
                      <button type="button" className="vc-knopf vc-knopf--gold" onClick={spracheStarten}>Einverstanden, starten</button>
                      <button type="button" className="vc-knopf" onClick={() => setSprache(null)}>Lieber schreiben</button>
                    </div>
                  </div>
                )}
              </div>

              {neuUnten && (
                <button type="button" className="vc-neu" onClick={() => nachUnten(true)}>
                  Neue Nachricht <ArrowDown size={14} />
                </button>
              )}
            </div>

            {leer && !karte && aktiv && (
              <div className="vc-chips">
                {CHIPS.map((c) => (
                  <button key={c.label} type="button" className="vc-chip" onClick={() => chip(c)} disabled={laeuft}>
                    {c.karte === 'termin' && <CalendarDays size={14} />}
                    {c.label}
                  </button>
                ))}
              </div>
            )}

            {aktiv && config?.sprache && (
              imGespraech && sprachZustand ? (
                <SprachLeiste
                  z={sprachZustand}
                  ctrl={sprachCtrl}
                  startZeit={sprachStart}
                  onAuflegen={() => sprachRef.current?.beenden()}
                />
              ) : (
                <button
                  type="button"
                  className="vc-anruf"
                  disabled={sprache === 'verbinde' || laeuft}
                  onClick={() => setSprache(sprache === 'einwilligung' ? null : 'einwilligung')}
                >
                  <PhoneCall size={18} /> {sprache === 'verbinde' ? 'Mikrofon wird geprüft …' : 'Assistent anrufen'}
                </button>
              )
            )}

            <form
              className="vc-eingabe"
              onSubmit={(e) => { e.preventDefault(); senden(eingabe) }}
            >
              <textarea
                ref={eingabeRef}
                rows={1}
                value={eingabe}
                maxLength={1200}
                placeholder={aktiv ? 'Schreib deine Frage …' : 'Gerade nicht verfügbar'}
                disabled={!aktiv || Boolean(imGespraech)}
                onChange={(e) => setEingabe(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); senden(eingabe) }
                }}
                aria-label="Nachricht an den Assistenten"
              />
              <button type="submit" className="vc-senden" disabled={!eingabe.trim() || laeuft || !aktiv} aria-label="Senden">
                <ArrowUp size={20} />
              </button>
            </form>
            <p className="vc-fuss">
              KI-Assistent – Antworten können Fehler enthalten und sind unverbindlich. Preise und Termine bestätigt dir das Team.{' '}
              <a href="/datenschutz#concierge">Datenschutz</a>
            </p>
          </motion.section>
        )}
      </AnimatePresence>

      {!offen && blase && (
        <div className="vc-blase" role="status">
          <button type="button" className="vc-blase__text" onClick={oeffnen}>
            <strong>VIDEKO Concierge</strong>
            <span>{gruss}</span>
          </button>
          <button type="button" className="vc-blase__zu" onClick={() => setBlase(false)} aria-label="Begrüßung ausblenden">
            <X size={16} />
          </button>
        </div>
      )}

      <motion.button
        type="button"
        className={`vc-start${offen ? ' vc-start--offen' : ''}`}
        onClick={() => (offen ? schliessen() : oeffnen())}
        aria-label={offen ? 'Concierge schließen' : 'VIDEKO Concierge öffnen – KI-Assistent'}
        aria-expanded={offen}
        whileTap={{ scale: 0.94 }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {offen ? (
            <motion.span key="zu" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
              <ChevronDown size={26} />
            </motion.span>
          ) : (
            <motion.span key="auf" className="vc-start__inhalt" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
              <img src={logo} alt="" />
            </motion.span>
          )}
        </AnimatePresence>
        {!offen && <span className="vc-start__label">Fragen? Concierge</span>}
      </motion.button>
    </>
  )
}
