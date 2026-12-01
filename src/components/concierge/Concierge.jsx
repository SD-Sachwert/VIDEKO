/**
 * VIDEKO Concierge – digitaler Empfang auf der Website.
 *
 * - Öffnet sich NUR auf Klick (kein Auto-Pop-up).
 * - KI-Kennzeichnung im Kopf und im Fuß.
 * - Rückruf/Termin werden erst nach ausdrücklicher Bestätigung + Einwilligung
 *   gesendet; die KI selbst bucht und verschickt nie etwas.
 * - Keine Schlüssel im Browser – alles läuft über das Studio-Backend.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, CalendarDays, ChevronDown, Mic, PhoneCall, PhoneOff, X } from 'lucide-react'
import logo from '../../assets/brand/logo-web-auf-dunkel.webp'
import { chat, ladeConfig } from './api.js'
import { FormularKarte } from './FormularKarte.jsx'
import './concierge.css'

const VERLAUF_KEY = 'videko-concierge-verlauf'
const CHIPS = [
  { label: 'Küche planen', text: 'Ich möchte eine neue Küche planen. Wie läuft das bei euch ab?' },
  { label: 'Termin vereinbaren', karte: 'termin' },
  { label: 'Rückruf anfragen', karte: 'rueckruf' },
  { label: 'Studio entdecken', text: 'Was erwartet mich in eurem Studio in Würzburg?' },
  { label: 'Innenausbau', text: 'Macht ihr auch Innenausbau außerhalb der Küche?' },
  { label: 'Unsere Marken', text: 'Mit welchen Herstellern arbeitet ihr?' },
]
const STANDARD_GRUSS = 'Hi, ich bin der digitale Empfang von VIDEKO. Frag mich alles rund um Küche, Studio und Innenausbau – oder lass dir direkt einen Termin oder Rückruf geben.'

let naechsteId = 1
const neueId = () => `m${Date.now()}${naechsteId++}`

function leseVerlauf() {
  try {
    const v = JSON.parse(sessionStorage.getItem(VERLAUF_KEY) || '[]')
    return Array.isArray(v) ? v.slice(-60) : []
  } catch { return [] }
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

export default function Concierge() {
  const [offen, setOffen] = useState(false)
  const [config, setConfig] = useState(null) // null = noch nicht geladen
  const [configFehler, setConfigFehler] = useState(null)
  const [nachrichten, setNachrichten] = useState(leseVerlauf)
  const [eingabe, setEingabe] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [karte, setKarte] = useState(null) // { art, vorbelegt, termine }
  const [sprache, setSprache] = useState(null) // null | 'einwilligung' | 'verbinde' | {status, rest}
  const sprachRef = useRef(null)
  const listeRef = useRef(null)
  const eingabeRef = useRef(null)
  const abortRef = useRef(null)

  // Verlauf im Tab behalten (Seitenwechsel/Reload), aber nicht über den Tab hinaus.
  useEffect(() => {
    try { sessionStorage.setItem(VERLAUF_KEY, JSON.stringify(nachrichten.filter((n) => n.text).slice(-60))) } catch { /* egal */ }
  }, [nachrichten])

  // Konfiguration erst beim ersten Öffnen laden – kein Request auf jeder Seite.
  useEffect(() => {
    if (!offen || config) return
    ladeConfig().then(setConfig).catch((e) => {
      setConfigFehler(e.message)
      setConfig({ aktiv: false })
    })
  }, [offen, config])

  useEffect(() => {
    const el = listeRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [nachrichten, karte, laeuft, sprache])

  useEffect(() => {
    if (!offen) return
    const esc = (e) => { if (e.key === 'Escape') setOffen(false) }
    window.addEventListener('keydown', esc)
    const t = setTimeout(() => eingabeRef.current?.focus(), 250)
    return () => { window.removeEventListener('keydown', esc); clearTimeout(t) }
  }, [offen])

  // Mobil: Seite hinter dem Vollbild-Panel nicht mitscrollen.
  useEffect(() => {
    if (!offen || !window.matchMedia('(max-width: 640px)').matches) return
    const alt = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = alt }
  }, [offen])

  useEffect(() => () => { abortRef.current?.abort(); sprachRef.current?.beenden() }, [])

  const aktiv = config?.aktiv !== false

  const senden = useCallback(async (text) => {
    const nachricht = text.trim()
    if (!nachricht || laeuft) return
    setEingabe('')
    setKarte(null)
    const antwortId = neueId()
    setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: nachricht }, { id: antwortId, rolle: 'assistent', text: '' }])
    setLaeuft(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const aendere = (f) => setNachrichten((n) => n.map((m) => (m.id === antwortId ? f(m) : m)))
    try {
      await chat(nachricht, (e) => {
        if (e.t === 'text') aendere((m) => ({ ...m, text: m.text + e.d }))
        else if (e.t === 'formular') setKarte({ art: e.d.art, vorbelegt: e.d, termine: e.d.termine })
        else if (e.t === 'fehler') aendere((m) => ({ ...m, fehler: true, text: m.text || e.d }))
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
      setNachrichten((n) => [...n, { id: neueId(), rolle: 'besucher', text: c.label }])
      setKarte({ art: c.karte, vorbelegt: {}, termine: null })
    } else senden(c.text)
  }

  const karteFertig = (ergebnis) => {
    setKarte(null)
    setNachrichten((n) => [...n, { id: neueId(), rolle: 'assistent', text: ergebnis.hinweis || 'Danke, ist angekommen.', bestaetigt: true }])
  }

  const spracheStarten = async () => {
    setSprache('verbinde')
    try {
      const { sprachGespraech } = await import('./sprache.js')
      const s = await sprachGespraech({
        onStatus: (status) => setSprache((alt) => (alt && typeof alt === 'object' ? { ...alt, status } : alt)),
        onTranskript: (z) => setNachrichten((n) => [...n, { id: neueId(), rolle: z.rolle, text: z.text, sprache: true }]),
        onEnde: (grund) => {
          sprachRef.current = null
          setSprache(null)
          setNachrichten((n) => [...n, { id: neueId(), rolle: 'system', text: grund === 'zeit' ? 'Sprachgespräch beendet (Zeitlimit erreicht).' : grund === 'verbindung' ? 'Die Verbindung ist abgebrochen.' : 'Sprachgespräch beendet.' }])
        },
      })
      sprachRef.current = s
      setSprache({ status: 'verbinde', max: s.maxSekunden })
    } catch (e) {
      setSprache(null)
      setNachrichten((n) => [...n, { id: neueId(), rolle: 'assistent', text: e.message, fehler: true }])
    }
  }

  const leer = nachrichten.length === 0

  return (
    <>
      <AnimatePresence>
        {offen && (
          <motion.section
            className="vc-panel"
            role="dialog"
            aria-modal="false"
            aria-label="VIDEKO Concierge – KI-Assistent"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          >
            <header className="vc-kopf">
              <div className="vc-avatar"><img src={logo} alt="" /></div>
              <div className="vc-kopf__text">
                <strong>VIDEKO Concierge</strong>
                <span><i className="vc-punkt" aria-hidden="true" />KI-Assistent · antwortet sofort</span>
              </div>
              <button type="button" className="vc-icon" onClick={() => setOffen(false)} aria-label="Chat schließen">
                <X size={20} />
              </button>
            </header>

            <div className="vc-liste" ref={listeRef} aria-live="polite">
              <div className="vc-msg vc-msg--assistent">
                <Text text={config?.begruessung || STANDARD_GRUSS} />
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
                <FormularKarte
                  key={`${karte.art}-${nachrichten.length}`}
                  art={karte.art}
                  vorbelegt={karte.vorbelegt}
                  termineVorab={karte.termine}
                  kalender={config?.kalender}
                  onFertig={karteFertig}
                  onAbbrechen={() => setKarte(null)}
                />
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
              sprache && typeof sprache === 'object' ? (
                <button type="button" className="vc-anruf vc-anruf--aktiv" onClick={() => sprachRef.current?.beenden()}>
                  <PhoneOff size={18} />
                  {sprache.status === 'spricht' ? 'Assistent spricht …' : sprache.status === 'hoert' ? 'Ich höre zu …' : sprache.status === 'verbinde' ? 'Verbinde …' : 'Sprich einfach los'}
                  <span className="vc-anruf__ende">Auflegen</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="vc-anruf"
                  disabled={sprache === 'verbinde' || laeuft}
                  onClick={() => setSprache(sprache === 'einwilligung' ? null : 'einwilligung')}
                >
                  <PhoneCall size={18} /> {sprache === 'verbinde' ? 'Verbinde …' : 'Assistent anrufen'}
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
                disabled={!aktiv || (sprache && typeof sprache === 'object')}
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

      <motion.button
        type="button"
        className={`vc-start${offen ? ' vc-start--offen' : ''}`}
        onClick={() => setOffen((o) => !o)}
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
