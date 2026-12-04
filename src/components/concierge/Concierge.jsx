/**
 * VIKO (DEVIKO) – der digitale Küchenbutler von VIDEKO auf der Website.
 * Texte und Persönlichkeit: Studio lib/concierge/persoenlichkeit.ts (Version kommt per Config).
 *
 * - Beim ersten Besuch erscheint nach der konfigurierten Verzögerung eine kleine
 *   Begrüßungsblase (Desktop und mobil) – der Chat selbst öffnet sich nie von
 *   allein. Die Blase kommt je Tab-Sitzung höchstens einmal (nicht auf jeder
 *   Unterseite), danach frühestens nach 7 Tagen wieder; wer sie wegklickt oder
 *   den Chat benutzt, hat 30 Tage Ruhe. Abschaltbar über config.autoOeffnen.aktiv.
 * - Dezente KI-Kennzeichnung im Kopf („KI-gestützt“), im Fuß und vor dem Sprachgespräch.
 * - Rückruf/Termin werden erst nach ausdrücklicher Bestätigung + Einwilligung
 *   gesendet; die KI selbst bucht und verschickt nie etwas.
 * - Keine Schlüssel im Browser – alles läuft über das Studio-Backend.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, Mic, MicOff, Paperclip, PhoneCall, PhoneOff, X } from 'lucide-react'
import { useLenis } from 'lenis/react'
import logo from '../../assets/brand/logo-web-auf-dunkel.webp'
import { chat, ladeConfig, ladeTermine, sendeDatei, zaehle } from './api.js'
import { FormularKarte } from './FormularKarte.jsx'
import { formularSprache } from './sprachwahl.js'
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
// Fallback, falls die Config nicht lädt – identisch mit VIKO_GRUSS im Studio.
const STANDARD_GRUSS = 'Willkommen bei VIDEKO! Ich bin Deviko, aber meine Freunde nennen mich Viko. Dein persönlicher digitaler Küchenbutler – charmant, gut informiert und glücklicherweise völlig immun gegen Montagmorgen. Was kann ich für dich tun?'
// Ladezustand: wechselt alle paar Sekunden, solange noch kein Text da ist.
const LADE_TEXTE = ['VIKO kümmert sich darum …', 'Ich schaue kurz nach …', 'Einen kleinen Augenblick …', 'Mein digitaler Butler-Service ist unterwegs …']
const TEXT_VERBINDUNG = 'Meine Verbindung ist gerade etwas unpässlich. Versuch es bitte noch einmal.'
const TEXT_TECHNIK = 'Da ist mir gerade etwas Digitales dazwischengekommen. Versuch es bitte noch einmal.'
// fetch() wirft TypeError, wenn gar keine Antwort ankommt (offline, DNS, CORS).
const fehlerText = (err) => (err instanceof TypeError ? TEXT_VERBINDUNG : err?.message || TEXT_TECHNIK)
const FORMULAR_ARTEN = ['rueckruf', 'termin', 'anfrage']

// Begrüßungsblase: Häufigkeit über die Tab-Sitzung hinaus (nur Zeitstempel, keine Inhalte).
const BLASE_KEY = 'videko-concierge-blase'
// Eingebauter Text, falls das Cockpit keine aktive Variante liefert.
const STANDARD_BLASE = { titel: 'Guten Tag! VIKO mein Name.', text: 'Dein persönlicher Küchenbutler. Für deine Traumküche bin ich zuständig – den Abwasch überlasse ich allerdings dir 😉' }
// Je Besuch zufällig eine der im Cockpit gepflegten, aktiven Varianten.
const waehleBlase = (liste) => {
  const gueltig = Array.isArray(liste) ? liste.filter((b) => b && b.titel && b.text) : []
  return gueltig.length ? gueltig[Math.floor(Math.random() * gueltig.length)] : STANDARD_BLASE
}
// Alle Blasentexte dieses Besuchs: die zufällig gewählte zuerst, dann die übrigen – sie wechseln, solange die Blase steht.
const blasenReihe = (liste) => {
  const gueltig = Array.isArray(liste) ? liste.filter((b) => b && b.titel && b.text) : []
  if (!gueltig.length) return [STANDARD_BLASE]
  const erste = waehleBlase(gueltig)
  return [erste, ...gueltig.filter((b) => b !== erste).sort(() => Math.random() - 0.5)]
}
const BLASE_WECHSEL_MS = 7000
const BLASE_TITEL = 'VIKO – Dein digitaler Küchenbutler'
const STANDARD_SLOGAN = 'Zu deinen Diensten. Außer beim Abwasch.'

// VIKO-Bilder (Visual Identity V1.0) – WebP, liegen unter public/viko/. Originale: Studio brand/viko/.
const VIKO_PFAD = `${import.meta.env.BASE_URL || '/'}viko/`
const vikoSet = (name, breiten) => breiten.map((b) => `${VIKO_PFAD}viko-${name}-${b}.webp ${b}w`).join(', ')
const TAG = 24 * 60 * 60 * 1000
const BLASE_WIEDER_NACH = 7 * TAG // gesehen, aber nicht reagiert
const BLASE_RUHE_NACH_ZU = 30 * TAG // weggeklickt oder Chat benutzt
const BLASE_STEHT_MS = { mobil: 20000, desktop: 30000 } // blendet sich danach leise aus

function leseBlase() {
  try {
    const b = JSON.parse(localStorage.getItem(BLASE_KEY) || '{}')
    return { gezeigt: Number(b.gezeigt) || 0, ruhe: Number(b.ruhe) || 0 }
  } catch { return { gezeigt: 0, ruhe: 0 } }
}
function merkeBlase(teil) {
  try { localStorage.setItem(BLASE_KEY, JSON.stringify({ ...leseBlase(), ...teil })) } catch { /* privat-Modus: egal */ }
}
function blaseFaellig() {
  const { gezeigt, ruhe } = leseBlase()
  const jetzt = Date.now()
  return jetzt - ruhe > BLASE_RUHE_NACH_ZU && jetzt - gezeigt > BLASE_WIEDER_NACH
}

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
    // Die Blase selbst wird bewusst nicht mitgenommen: Sie erscheint auf genau
    // einer Seite und taucht beim Seitenwechsel nicht wieder auf.
    return { offen: u.offen === true, autoErledigt: u.autoErledigt === true || !blaseFaellig() }
  } catch { return { offen: false, autoErledigt: true } }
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

// VIKO-Gesicht. Eine Bild-URL aus der Config (CONCIERGE_AVATAR_URL) hat Vorrang, sonst die
// mitgelieferten Größen per srcset (HiDPI). Lädt das Bild nicht, erscheint das VIDEKO-Logo.
function Gesicht({ url, px }) {
  const [kaputt, setKaputt] = useState(false)
  if (kaputt) return <img className="vc-logo" src={logo} alt="" />
  return (
    <img
      className="vc-gesicht"
      src={url || `${VIKO_PFAD}viko-face-192.webp`}
      srcSet={url ? undefined : vikoSet('face', [96, 192, 384])}
      sizes={url ? undefined : `${px}px`}
      width={px}
      height={px}
      alt=""
      decoding="async"
      onError={() => setKaputt(true)}
    />
  )
}

// Freigestellte VIKO-Figur (Begrüßung, Chat-Hero). Feste Maße gegen Layout-Sprünge;
// lädt sie nicht, meldet sie das und der Aufrufer zeigt stattdessen das Gesicht.
function Figur({ name, breite, hoehe, className, onFehler, onGeladen }) {
  return (
    <img
      className={className}
      src={`${VIKO_PFAD}viko-${name}-360.webp`}
      srcSet={vikoSet(name, [360, 720])}
      sizes={`${breite}px`}
      width={breite}
      height={hoehe}
      alt=""
      decoding="async"
      onError={onFehler}
      onLoad={onGeladen}
    />
  )
}

// M3 Stufe A (CSS-Bewegung, keine Animation der Figur): Beim Öffnen blendet die Willkommens-Pose
// einmal in die Hero-Pose über – nur wenn die Willkommens-Pose schon geladen war (Blase), also
// ohne zusätzlichen Download. Nach Seitenwechsel oder bei reduzierter Bewegung: nur das Standbild.
function HeldFigur({ ueberblenden, onFehler }) {
  const [vorherKaputt, setVorherKaputt] = useState(false)
  const mitVorher = ueberblenden && !vorherKaputt
  return (
    <div className={`vc-held__figur${mitVorher ? ' vc-held__figur--blende' : ''}`}>
      <Figur name="charming" breite={120} hoehe={150} className="vc-held__bild" onFehler={onFehler} />
      {mitVorher && (
        <Figur name="welcome" breite={120} hoehe={150} className="vc-held__bild vc-held__vorher" onFehler={() => setVorherKaputt(true)} />
      )}
    </div>
  )
}

function LadeText() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % LADE_TEXTE.length), 2400)
    return () => clearInterval(t)
  }, [])
  return <span className="vc-tippt__text">{LADE_TEXTE[i]}</span>
}

// Sprachansicht: großes Porträt mit Goldring. Der Ring folgt nur echten Ereignissen und dem
// echten Audiopegel (wer gerade spricht) – keine Lippen- oder Gesichtsanimation.
function sprachZustandVon(z) {
  if (z.verbindung === 'getrennt') return { key: 'getrennt', text: 'Verbindung getrennt' }
  if (z.verbindung !== 'verbunden') return { key: 'verbinde', text: 'Verbindung wird aufgebaut …' }
  if (z.sprecher === 'assistent') return { key: 'spricht', text: 'VIKO spricht' }
  if (z.mikro === 'stumm') return { key: 'stumm', text: 'Mikrofon deaktiviert' }
  if (z.sprecher === 'du') return { key: 'du', text: 'Du sprichst – VIKO hört zu' }
  if (z.sprecher === 'denkt') return { key: 'denkt', text: 'VIKO denkt nach …' }
  return { key: 'hoert', text: 'VIKO hört zu' }
}

function SprachAnsicht({ z, ctrl, startZeit, onAuflegen, wenigBewegung }) {
  const [jetzt, setJetzt] = useState(() => Date.now())
  const [wechselFehler, setWechselFehler] = useState('')
  const [bildKaputt, setBildKaputt] = useState(false)
  const bildRef = useRef(null)
  useEffect(() => {
    const t = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const zustand = sprachZustandVon(z)
  // Pegel des aktuellen Sprechers als CSS-Variable – ohne React-Renders.
  useEffect(() => {
    const el = bildRef.current
    if (!el) return undefined
    if (wenigBewegung) { el.style.setProperty('--pegel', '0'); return undefined }
    const quelle = zustand.key === 'spricht' ? ctrl?.pegelKi : zustand.key === 'du' ? ctrl?.pegelMikro : null
    let raf = 0
    const schritt = () => {
      const p = Math.min(1, (quelle?.() ?? 0) * 1.6)
      el.style.setProperty('--pegel', p.toFixed(3))
      raf = requestAnimationFrame(schritt)
    }
    raf = requestAnimationFrame(schritt)
    return () => cancelAnimationFrame(raf)
  }, [ctrl, zustand.key, wenigBewegung])

  const rest = ctrl && startZeit ? Math.max(0, ctrl.maxSekunden - Math.floor((jetzt - startZeit) / 1000)) : null
  const stumm = z.mikro === 'stumm'
  const mehrereMikros = (z.geraete?.length || 0) > 1

  const geraetWechseln = async (e) => {
    setWechselFehler('')
    try { await ctrl?.wechsleGeraet(e.target.value) } catch (err) { setWechselFehler(err.message) }
  }

  return (
    <div className={`vc-sprache vc-sprache--${zustand.key}`} role="group" aria-label="Sprachgespräch mit VIKO">
      <div className="vc-sprache__bild" ref={bildRef}>
        <span className="vc-sprache__ring" aria-hidden="true" />
        {bildKaputt ? (
          <img className="vc-logo" src={logo} alt="" />
        ) : (
          <img
            className="vc-sprache__portrait"
            src={`${VIKO_PFAD}viko-portrait-384.webp`}
            srcSet={vikoSet('portrait', [384, 768])}
            sizes="(max-width: 640px) 104px, 136px"
            width={136}
            height={136}
            alt="VIKO"
            decoding="async"
            onError={() => setBildKaputt(true)}
          />
        )}
        <span className={`vc-sprache__punkt vc-sprache__punkt--${z.verbindung}`} aria-hidden="true" />
      </div>
      <p className="vc-sprache__zustand" aria-live="polite">{zustand.text}</p>
      <div className="vc-sprache__status">
        <span>{z.verbindung === 'verbunden' ? 'verbunden' : z.verbindung === 'getrennt' ? 'getrennt' : 'verbinde …'}</span>
        <span aria-hidden="true">·</span>
        <span>Mikrofon {stumm ? 'aus' : 'an'}</span>
        {rest !== null && <><span aria-hidden="true">·</span><span className="vc-sprache__rest">noch {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}</span></>}
      </div>
      <div className="vc-sprache__reihe">
        <Pegel quelle={ctrl?.pegelMikro} label="Du" aktiv={z.sprecher === 'du'} />
        <Pegel quelle={ctrl?.pegelKi} label="VIKO" aktiv={z.sprecher === 'assistent'} />
      </div>
      <div className="vc-sprache__knoepfe">
        <button type="button" className="vc-knopf" onClick={() => ctrl?.stumm(!stumm)} disabled={!ctrl} aria-pressed={stumm}>
          {stumm ? <MicOff size={16} /> : <Mic size={16} />} {stumm ? 'Mikrofon an' : 'Stummschalten'}
        </button>
        <button type="button" className="vc-knopf vc-knopf--rot" onClick={onAuflegen} disabled={!ctrl}>
          <PhoneOff size={16} /> Gespräch beenden
        </button>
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
  const [blase, setBlase] = useState(false)
  const [blasenListe, setBlasenListe] = useState([STANDARD_BLASE])
  const [blasenNr, setBlasenNr] = useState(0)
  const [figurKaputt, setFigurKaputt] = useState(false)
  const [heldKaputt, setHeldKaputt] = useState(false)
  const blasenText = blasenListe[blasenNr % blasenListe.length] || STANDARD_BLASE
  // 'wiederher' = nach Seitenwechsel ohne Animation, 'auto' = sanftes Auto-Öffnen, 'klick'
  const [oeffnenArt, setOeffnenArt] = useState(anfang.offen ? 'wiederher' : 'klick')
  const [config, setConfig] = useState(null) // null = noch nicht geladen
  const [configFehler, setConfigFehler] = useState(null)
  const [nachrichten, setNachrichten] = useState(leseVerlauf)
  const [eingabe, setEingabe] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [karte, setKarte] = useState(null) // { id, art, vorbelegt, termine }
  const [sprache, setSprache] = useState(null) // null | 'einwilligung' | 'verbinde' | 'aktiv'
  // Gesprächssprache (ISO-Code), sobald der Concierge sie meldet – für Formular und Bestätigungen.
  const [gespraechSprache, setGespraechSprache] = useState(null)
  const lang = formularSprache(gespraechSprache)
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
  const dateiRef = useRef(null)
  const offenRef = useRef(offen)
  const amEndeRef = useRef(true)
  const lenis = useLenis()
  const wenigBewegung = useReducedMotion()
  const willkommenGeladenRef = useRef(false)

  useEffect(() => { offenRef.current = offen }, [offen])

  // Verlauf im Tab behalten (Seitenwechsel/Reload), aber nicht über den Tab hinaus.
  useEffect(() => {
    try { sessionStorage.setItem(VERLAUF_KEY, JSON.stringify(nachrichten.filter((n) => n.text).slice(-60))) } catch { /* egal */ }
  }, [nachrichten])

  // Offen/zu und „Begrüßung erledigt“ gelten für die ganze Tab-Sitzung.
  useEffect(() => {
    try { sessionStorage.setItem(UI_KEY, JSON.stringify({ offen, autoErledigt })) } catch { /* egal */ }
  }, [offen, autoErledigt])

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

  // Begrüßungsblase: einmal je Sitzung nach der konfigurierten Verzögerung –
  // nur wenn sie laut Häufigkeitsregel fällig ist. Der Chat bleibt zu.
  useEffect(() => {
    if (autoErledigt || !config || config.aktiv === false || !config.autoOeffnen?.aktiv) return
    const t = setTimeout(() => {
      setAutoErledigt(true)
      if (offenRef.current || !blaseFaellig()) return
      merkeBlase({ gezeigt: Date.now() })
      setBlasenListe(blasenReihe(config.blasenTexte)); setBlasenNr(0)
      setBlase(true)
      if (config.statistik) zaehle('blase_gezeigt')
    }, config.autoOeffnen.verzoegerungMs)
    return () => clearTimeout(t)
  }, [autoErledigt, config])

  // Die Blase blendet sich nach einer Weile leise aus (zählt nicht als Wegklicken).
  const blaseHoverRef = useRef(false)
  useEffect(() => {
    if (!blase) return
    const t = setTimeout(() => { if (!blaseHoverRef.current) setBlase(false) }, istMobil() ? BLASE_STEHT_MS.mobil : BLASE_STEHT_MS.desktop)
    return () => clearTimeout(t)
  }, [blase])

  // Solange die Blase steht, wechseln die Texte (nicht bei Hover, nicht bei reduzierter Bewegung).
  useEffect(() => {
    if (!blase || wenigBewegung || blasenListe.length < 2) return undefined
    const t = setInterval(() => { if (!blaseHoverRef.current) setBlasenNr((n) => n + 1) }, BLASE_WECHSEL_MS)
    return () => clearInterval(t)
  }, [blase, wenigBewegung, blasenListe])

  const oeffnen = () => {
    if (blase) merkeBlase({ ruhe: Date.now() })
    setOeffnenArt('klick'); setBlase(false); setAutoErledigt(true); setOffen(true)
    if (config?.statistik) zaehle('geoeffnet')
  }
  const blaseZu = () => { merkeBlase({ ruhe: Date.now() }); setBlase(false) }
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
        else if (e.t === 'formular') {
          if (e.d?.sprache) setGespraechSprache(e.d.sprache)
          setKarte({ id: neueId(), art: FORMULAR_ARTEN.includes(e.d?.art) ? e.d.art : 'anfrage', vorbelegt: e.d || {}, termine: e.d?.termine || null })
        }
        else if (e.t === 'termine' && Array.isArray(e.d) && e.d.length) {
          setKarte((k) => ({ id: neueId(), art: 'termin', vorbelegt: k?.art === 'termin' ? k.vorbelegt : {}, termine: e.d }))
        } else if (e.t === 'fehler') aendere((m) => ({ ...m, fehler: true, text: m.text || e.d }))
      }, ctrl.signal)
    } catch (err) {
      if (err.name !== 'AbortError') aendere((m) => ({ ...m, fehler: true, text: m.text || fehlerText(err) }))
    } finally {
      setLaeuft(false)
      abortRef.current = null
      setNachrichten((n) => n.filter((m) => m.id !== antwortId || m.text))
    }
  }, [laeuft])

  // Datei an den Concierge: Besucher-Zeile mit Dateinamen, Antwort kommt vom Server
  // (Claude hat die Datei angesehen). Fehler werden ehrlich angezeigt.
  const dateiGewaehlt = async (e) => {
    // Mehrere Fotos auf einmal: nacheinander, jede Datei mit eigener Antwort.
    // Höchstzahl pro Gespräch prüft der Server und meldet sie verständlich.
    const dateien = Array.from(e.target.files ?? []).slice(0, 5)
    e.target.value = ''
    if (!dateien.length || laeuft) return
    setKarte(null)
    amEndeRef.current = true
    setLaeuft(true)
    try {
      for (const datei of dateien) {
        const antwortId = neueId()
        setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: `📎 ${datei.name}` }, { id: antwortId, rolle: 'assistent', text: '' }])
        const aendere = (f) => setNachrichten((n) => n.map((m) => (m.id === antwortId ? f(m) : m)))
        try {
          const d = await sendeDatei(datei, { direktMaxMb: config?.upload?.direktMaxMb ?? 4 })
          aendere((m) => ({ ...m, text: d.antwort || 'Danke, die Datei ist angekommen. Das Team sieht sie sich an.' }))
        } catch (err) {
          aendere((m) => ({ ...m, fehler: true, text: err.message }))
          if (err.status === 429 || err.status === 403) break
        }
      }
    } finally {
      setLaeuft(false)
    }
  }
  const uploadAn = Boolean(config?.upload?.aktiv)

  const chip = (c) => {
    if (c.karte) {
      amEndeRef.current = true
      setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: c.label }])
      zeigeKarte(c.karte)
    } else senden(c.text)
  }

  const karteFertig = (ergebnis) => {
    const art = karte?.art
    setKarte(null)
    amEndeRef.current = true
    // Nur das bestätigen, was der Server sagt – nie eine Buchung vortäuschen.
    const text = ergebnis?.hinweis
      || (lang === 'de'
        ? (ergebnis?.gebucht ? 'Dein Termin ist eingetragen.' : ergebnis?.vorgemerkt ? 'Dein Wunschtermin ist vorgemerkt, aber noch nicht fest. Das Team bestätigt ihn dir.' : art === 'rueckruf' ? 'Erledigt! Dein Rückrufwunsch ist bei unserem Team hinterlegt. Ab hier übernimmt ein Kollege aus Fleisch und Blut.' : 'Dein Anliegen ist angekommen und für unser Team hinterlegt. Vielen Dank!')
        : (ergebnis?.gebucht ? 'Your appointment is booked.' : ergebnis?.vorgemerkt ? 'Your preferred time is noted but not fixed yet. The team will confirm it.' : 'Thank you, your request has arrived. The team will get back to you.'))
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
        return { fehler: err.message || 'Die freien Termine lassen sich gerade nicht abrufen.' }
      }
    }
    if (name === 'formular_anzeigen') {
      if (args?.sprache) setGespraechSprache(args.sprache)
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
            { id: neueId(), rolle: 'system', text: grund === 'zeit' ? 'Unsere Sprechzeit ist um – schreib mir gern hier weiter.' : grund === 'verbindung' ? 'Die Verbindung ist abgebrochen.' : 'Gespräch beendet. Schreib mir gern, wenn noch etwas offen ist.' },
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
  const avatarUrl = config?.persoenlichkeit?.avatarUrl || null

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
            aria-label="VIKO – dein digitaler Küchenbutler, KI-gestützt"
            data-lenis-prevent
            {...panelAnimation}
            transition={wenigBewegung ? { duration: 0.15 } : { type: 'spring', stiffness: 380, damping: 32 }}
          >
            <header className="vc-kopf">
              <div className={`vc-avatar${laeuft ? ' vc-avatar--wartet' : ''}`}><Gesicht url={avatarUrl} px={44} /></div>
              <div className="vc-kopf__text">
                <strong>VIKO</strong>
                <span><i className="vc-punkt" aria-hidden="true" />Dein digitaler Küchenbutler · KI-gestützt</span>
              </div>
              <button type="button" className="vc-icon" onClick={schliessen} aria-label="Chat schließen">
                <X size={20} />
              </button>
            </header>

            <div className="vc-liste-rahmen">
              <div className="vc-liste" ref={listeRef} onScroll={beimScrollen} aria-live="polite">
                {leer && (
                  <div className="vc-held">
                    {!heldKaputt && (
                      <HeldFigur
                        ueberblenden={!wenigBewegung && oeffnenArt !== 'wiederher' && willkommenGeladenRef.current}
                        onFehler={() => setHeldKaputt(true)}
                      />
                    )}
                    <div className="vc-held__text">
                      <strong>VIKO</strong>
                      <p>{config?.persoenlichkeit?.slogan || STANDARD_SLOGAN}</p>
                      <span>Digitaler Küchenbutler von VIDEKO · KI-gestützt</span>
                    </div>
                  </div>
                )}
                <div className="vc-msg vc-msg--assistent">
                  <Text text={gruss} />
                </div>

                {!aktiv && (
                  <div className="vc-hinweis">
                    {configFehler || 'VIKO ist gerade nicht erreichbar.'} Du erreichst uns direkt unter{' '}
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
                  <div className="vc-msg vc-msg--assistent vc-tippt" role="status" aria-label="VIKO schreibt"><i /><i /><i /><LadeText /></div>
                )}

                {karte && (
                  <div ref={karteRef} className="vc-karte-halter">
                    <FormularKarte
                      key={karte.id}
                      art={karte.art}
                      vorbelegt={karte.vorbelegt}
                      sprache={gespraechSprache}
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
                    <strong className="vc-karte__titel"><PhoneCall size={16} /> {lang === 'de' ? 'Lieber sprechen als tippen?' : 'Rather talk than type?'}</strong>
                    {lang === 'de' ? (
                      <p>
                        VIKO steht dir auch per Sprachgespräch zur Verfügung. Kurz vorab: Am Apparat ist VIKO, ein KI-Assistent, kein Mensch aus dem Team. Dafür braucht dein Browser Zugriff aufs Mikrofon.
                        Deine Sprache wird zur Verarbeitung an OpenAI (USA) übertragen und als Text-Protokoll bei uns gespeichert,
                        damit das Team deine Anfrage bearbeiten kann. Aufnahmen speichern wir nicht.
                      </p>
                    ) : (
                      <p>
                        VIKO is also available for a voice conversation. Just so you know: you will be talking to VIKO, an AI assistant, not a person from the team. Your browser needs access to the microphone.
                        Your voice is sent to OpenAI (USA) for processing and stored with us as a text transcript
                        so the team can handle your request. We do not store recordings.
                      </p>
                    )}
                    <div className="vc-karte__aktionen">
                      <button type="button" className="vc-knopf vc-knopf--gold" onClick={spracheStarten}>{lang === 'de' ? 'Einverstanden, starten' : 'I agree, start'}</button>
                      <button type="button" className="vc-knopf" onClick={() => setSprache(null)}>{lang === 'de' ? 'Lieber schreiben' : 'Type instead'}</button>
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
                <SprachAnsicht
                  wenigBewegung={wenigBewegung}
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
                  <PhoneCall size={18} /> {sprache === 'verbinde' ? 'Mikrofon wird geprüft …' : 'Mit VIKO sprechen'}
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
                placeholder={aktiv ? 'Was darf ich für dich tun?' : 'Gerade nicht verfügbar'}
                disabled={!aktiv || Boolean(imGespraech)}
                onChange={(e) => setEingabe(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); senden(eingabe) }
                }}
                aria-label="Nachricht an VIKO"
              />
              {uploadAn && (
                <>
                  <input
                    ref={dateiRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    multiple
                    hidden
                    onChange={dateiGewaehlt}
                  />
                  <button
                    type="button"
                    className="vc-anhang"
                    disabled={laeuft || !aktiv || Boolean(imGespraech)}
                    onClick={() => dateiRef.current?.click()}
                    aria-label={`Grundriss, Foto oder PDF anhängen (max. ${config.upload.maxMb} MB)`}
                    title={`Grundriss, Foto oder PDF anhängen (max. ${config.upload.maxMb} MB)`}
                  >
                    <Paperclip size={18} />
                  </button>
                </>
              )}
              <button type="submit" className="vc-senden" disabled={!eingabe.trim() || laeuft || !aktiv} aria-label="Senden">
                <ArrowUp size={20} />
              </button>
            </form>
            <p className="vc-fuss">
              VIKO ist KI-gestützt – meine Antworten sind unverbindlich und können mal danebenliegen. Preise und Zusagen kommen immer vom Team.{' '}
              {uploadAn && 'Hochgeladene Dateien sieht nur das VIDEKO-Team; sie werden automatisch gelöscht. '}
              <a href="/datenschutz#concierge">Datenschutz</a>
            </p>
          </motion.section>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!offen && blase && (
          <motion.div
            key="blase"
            className={`vc-blase${figurKaputt ? ' vc-blase--ohne-figur' : ''}`}
            role="complementary"
            aria-label="Begrüßung von VIKO"
            onMouseEnter={() => { blaseHoverRef.current = true }}
            onMouseLeave={() => { blaseHoverRef.current = false }}
            initial={wenigBewegung ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={wenigBewegung ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.25 } }}
            transition={wenigBewegung ? { duration: 0.2 } : { duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            {figurKaputt ? (
              <span className="vc-blase__gesicht" aria-hidden="true"><Gesicht url={avatarUrl} px={56} /></span>
            ) : (
              <>
                <span className="vc-blase__licht" aria-hidden="true" />
                <Figur
                  name="welcome"
                  breite={124}
                  hoehe={162}
                  className="vc-blase__figur"
                  onFehler={() => setFigurKaputt(true)}
                  onGeladen={() => { willkommenGeladenRef.current = true }}
                />
              </>
            )}
            <button type="button" className="vc-blase__text" onClick={oeffnen}>
              <strong>{BLASE_TITEL}</strong>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={blasenNr}
                  className="vc-blase__wechsel"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.3 }}
                >
                  <em>{blasenText.titel}</em> {blasenText.text}
                </motion.span>
              </AnimatePresence>
            </button>
            <button type="button" className="vc-blase__zu" onClick={blaseZu} aria-label="Begrüßung ausblenden">
              <X size={15} />
            </button>
            <div className="vc-blase__aktionen">
              <button type="button" className="vc-blase__aktion" onClick={oeffnen}>Frag VIKO</button>
              <button
                type="button"
                className="vc-blase__aktion vc-blase__aktion--gold"
                onClick={() => { oeffnen(); chip(CHIPS.find((c) => c.karte === 'termin')) }}
              >
                <CalendarDays size={14} /> Termin finden
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        className={`vc-start${offen ? ' vc-start--offen' : ''}${blase && !offen ? ' vc-start--ruft' : ''}`}
        onClick={() => (offen ? schliessen() : oeffnen())}
        aria-label={offen ? 'VIKO schließen' : 'VIKO öffnen – dein digitaler Küchenbutler'}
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
              <Gesicht url={avatarUrl} px={56} />
              <i className="vc-start__online" aria-hidden="true" />
            </motion.span>
          )}
        </AnimatePresence>
        {!offen && <span className="vc-start__label">Frag VIKO</span>}
      </motion.button>
    </>
  )
}
