// Rückruf-/Termin-/Anfrage-Karte. Die KI darf Felder vorbelegen, abschicken
// kann nur der Besucher selbst – mit ausdrücklicher Einwilligung.
import { useEffect, useState } from 'react'
import { CalendarDays, Phone, Send } from 'lucide-react'
import { ladeTermine, sendeAnfrage } from './api.js'

const TITEL = { rueckruf: 'Rückruf anfragen', termin: 'Beratungstermin', anfrage: 'Anfrage ans Team' }

export function FormularKarte({ art, vorbelegt = {}, termineVorab, kalender, onFertig, onAbbrechen }) {
  const [f, setF] = useState({
    name: vorbelegt.name || '',
    telefon: vorbelegt.telefon || '',
    email: vorbelegt.email || '',
    rueckruf_wunsch: vorbelegt.rueckruf_wunsch || '',
    thema: vorbelegt.thema || '',
    nachricht: '',
    wunschtermin: '',
    website: '', // Honeypot – bleibt für Menschen unsichtbar
  })
  const [slot, setSlot] = useState(vorbelegt.slot?.start || '')
  const ohneKalender = kalender === false
  const [termine, setTermine] = useState(termineVorab?.length ? termineVorab : ohneKalender ? [] : null)
  const [kalenderLive, setKalenderLive] = useState(termineVorab?.length ? true : ohneKalender ? false : null)
  const [einwilligung, setEinwilligung] = useState(false)
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    if (art !== 'termin' || termine) return
    let ab = false
    ladeTermine()
      .then((d) => { if (!ab) { setKalenderLive(Boolean(d.kalender_verbunden)); setTermine(d.termine || []) } })
      .catch(() => { if (!ab) { setKalenderLive(false); setTermine([]) } })
    return () => { ab = true }
  }, [art, termine])

  const set = (k) => (e) => setF((alt) => ({ ...alt, [k]: e.target.value }))

  const absenden = async (e) => {
    e.preventDefault()
    setFehler('')
    if (!einwilligung) { setFehler('Bitte bestätige kurz die Einwilligung.'); return }
    setSendet(true)
    try {
      const d = await sendeAnfrage({
        art,
        ...f,
        slot_start: art === 'termin' && slot ? slot : undefined,
        zusammenfassung: vorbelegt.zusammenfassung,
        einwilligung: true,
      })
      onFertig(d)
    } catch (err) {
      setFehler(err.message)
      if (err.daten?.slotVergeben) {
        setSlot('')
        setTermine(null) // neu laden
      }
    } finally {
      setSendet(false)
    }
  }

  return (
    <form className="vc-karte" onSubmit={absenden} noValidate>
      <strong className="vc-karte__titel">
        {art === 'termin' ? <CalendarDays size={16} /> : <Phone size={16} />} {TITEL[art] || TITEL.anfrage}
      </strong>

      <label className="vc-feld">
        <span>Name *</span>
        <input value={f.name} onChange={set('name')} autoComplete="name" maxLength={120} required />
      </label>
      <div className="vc-feld-reihe">
        <label className="vc-feld">
          <span>Telefon{art === 'rueckruf' ? ' *' : ''}</span>
          <input value={f.telefon} onChange={set('telefon')} type="tel" autoComplete="tel" maxLength={30} />
        </label>
        <label className="vc-feld">
          <span>E-Mail</span>
          <input value={f.email} onChange={set('email')} type="email" autoComplete="email" maxLength={200} />
        </label>
      </div>

      {art === 'rueckruf' && (
        <label className="vc-feld">
          <span>Wann passt es dir?</span>
          <input value={f.rueckruf_wunsch} onChange={set('rueckruf_wunsch')} placeholder="z. B. werktags ab 16 Uhr" maxLength={200} />
        </label>
      )}

      {art === 'termin' && (
        <div className="vc-feld">
          <span>Termin im Studio</span>
          {termine === null ? (
            <p className="vc-leise">Freie Termine werden geladen …</p>
          ) : kalenderLive && termine.length ? (
            <div className="vc-slots">
              {termine.slice(0, 12).map((t) => (
                <button
                  key={t.start}
                  type="button"
                  className={`vc-slot${slot === t.start ? ' vc-slot--aktiv' : ''}`}
                  onClick={() => setSlot(slot === t.start ? '' : t.start)}
                  aria-pressed={slot === t.start}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <>
              <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder="Dein Wunschtermin, z. B. Samstagvormittag" maxLength={200} />
              <p className="vc-leise">
                {kalenderLive ? 'Gerade sind keine freien Termine online.' : 'Der Online-Kalender ist noch nicht verbunden.'} Das Team bestätigt dir den Termin persönlich.
              </p>
            </>
          )}
          {kalenderLive && termine?.length > 0 && !slot && (
            <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder="… oder Wunschtermin eintragen" maxLength={200} />
          )}
        </div>
      )}

      <label className="vc-feld">
        <span>Worum geht es? (optional)</span>
        <input value={f.thema} onChange={set('thema')} placeholder="z. B. neue Küche, Umbau, Innenausbau" maxLength={200} />
      </label>

      <input className="vc-honig" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" name="website" />

      <label className="vc-check">
        <input type="checkbox" checked={einwilligung} onChange={(e) => setEinwilligung(e.target.checked)} />
        <span>
          Ich bin einverstanden, dass VIDEKO meine Angaben und diesen Chatverlauf speichert, um meine Anfrage zu bearbeiten.
          Widerruf jederzeit per Mail an info@videko-kuechen.de. <a href="/datenschutz#concierge" target="_blank" rel="noreferrer">Datenschutz</a>
        </span>
      </label>

      {fehler && <p className="vc-fehler" role="alert">{fehler}</p>}

      <div className="vc-karte__aktionen">
        <button type="submit" className="vc-knopf vc-knopf--gold" disabled={sendet}>
          <Send size={15} /> {sendet ? 'Wird gesendet …' : art === 'termin' && slot ? 'Diesen Termin buchen' : 'Absenden'}
        </button>
        <button type="button" className="vc-knopf" onClick={onAbbrechen} disabled={sendet}>Abbrechen</button>
      </div>
    </form>
  )
}
