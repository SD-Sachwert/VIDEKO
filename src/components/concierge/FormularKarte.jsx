// Rückruf-/Termin-/Anfrage-Karte. Die KI darf Felder vorbelegen, abschicken
// kann nur der Besucher selbst – mit ausdrücklicher Einwilligung.
import { useEffect, useState } from 'react'
import { CalendarDays, Phone, Send } from 'lucide-react'
import { ladeTermine, sendeAnfrage } from './api.js'

const TITEL = { rueckruf: 'Rückruf anfragen', termin: 'Beratungstermin', anfrage: 'Anfrage ans Team' }

/** Termin-Antwort (Array aus dem Chat oder {kalender_verbunden, termine, fehler}) vereinheitlichen. */
function termineAus(d) {
  if (Array.isArray(d)) return { status: d.length ? 'ok' : 'ohne', liste: d, verbunden: d.length > 0 }
  if (!d || typeof d !== 'object') return null
  const liste = Array.isArray(d.termine) ? d.termine.filter((t) => t?.start && t?.label) : []
  if (d.fehler || !d.kalender_verbunden) return { status: 'ohne', liste: [], verbunden: false, kalenderFehler: Boolean(d.fehler) }
  return { status: liste.length ? 'ok' : 'ohne', liste, verbunden: true }
}

const ORT_TEXT = { studio: 'bei uns im Studio', telefon: 'am Telefon' }

export function FormularKarte({ art, vorbelegt = {}, termineVorab, kalender, terminArten, onFertig, onAbbrechen }) {
  const [f, setF] = useState({
    name: vorbelegt.name || '',
    telefon: vorbelegt.telefon || '',
    email: vorbelegt.email || '',
    rueckruf_wunsch: vorbelegt.rueckruf_wunsch || '',
    thema: vorbelegt.thema || '',
    budget: vorbelegt.budget || '',
    lieferzeitraum: vorbelegt.lieferzeitraum || '',
    nachricht: '',
    wunschtermin: '',
    website: '', // Honeypot – bleibt für Menschen unsichtbar
  })
  const arten = Array.isArray(terminArten) && terminArten.length ? terminArten : null
  const [terminArt, setTerminArt] = useState(() => {
    if (!arten) return vorbelegt.termin_art || ''
    return arten.some((a) => a.key === vorbelegt.termin_art) ? vorbelegt.termin_art : arten[0].key
  })
  const [slot, setSlot] = useState(vorbelegt.slot_start || vorbelegt.slot?.start || '')
  const ohneKalender = kalender === false
  // null = lädt; {status:'ok'|'ohne', liste, verbunden}
  const [termine, setTermine] = useState(() => termineAus(termineVorab) || (ohneKalender ? { status: 'ohne', liste: [], verbunden: false } : null))
  const [ladeZaehler, setLadeZaehler] = useState(0) // erzwingt Neuladen (Wechsel, 409)
  const [einwilligung, setEinwilligung] = useState(false)
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState('')
  const [hinweis, setHinweis] = useState('')

  useEffect(() => {
    if (art !== 'termin' || ohneKalender) return
    if (ladeZaehler === 0 && termine) return // Vorab-Slots aus Chat/Sprache nutzen
    let ab = false
    ladeTermine(terminArt || undefined)
      .then((d) => { if (!ab) setTermine(termineAus(d) || { status: 'ohne', liste: [], verbunden: false }) })
      .catch(() => { if (!ab) setTermine({ status: 'ohne', liste: [], verbunden: false, kalenderFehler: true }) })
    return () => { ab = true }
    // termine bewusst nicht als Abhängigkeit: nur Art-Wechsel/Neuladen lösen aus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, terminArt, ladeZaehler, ohneKalender])

  const neuLaden = () => { setTermine(null); setSlot(''); setLadeZaehler((z) => z + 1) }
  const artWechseln = (e) => {
    setTerminArt(e.target.value)
    setHinweis('')
    neuLaden()
  }

  const set = (k) => (e) => setF((alt) => ({ ...alt, [k]: e.target.value }))

  const absenden = async (e) => {
    e.preventDefault()
    setFehler('')
    setHinweis('')
    if (!einwilligung) { setFehler('Bitte bestätige kurz die Einwilligung.'); return }
    setSendet(true)
    try {
      const d = await sendeAnfrage({
        art,
        ...f,
        slot_start: art === 'termin' && slot ? slot : undefined,
        termin_art: art === 'termin' && terminArt ? terminArt : undefined,
        zusammenfassung: vorbelegt.zusammenfassung,
        einwilligung: true,
      })
      if (d && d.ok === false) throw Object.assign(new Error(d.fehler || 'Das hat gerade nicht geklappt.'), { daten: d })
      onFertig(d)
    } catch (err) {
      if (err.daten?.slotVergeben || err.status === 409) {
        setHinweis(err.message || 'Dieser Termin ist gerade vergeben worden. Hier sind die aktuellen freien Termine.')
        neuLaden()
      } else {
        setFehler(err.message)
      }
    } finally {
      setSendet(false)
    }
  }

  const artInfo = arten?.find((a) => a.key === terminArt)
  const dauer = artInfo?.dauer_min ?? artInfo?.dauerMin
  const mitSlots = termine?.status === 'ok'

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

      {art === 'termin' && arten && (
        <label className="vc-feld">
          <span>Art des Termins</span>
          <select value={terminArt} onChange={artWechseln} disabled={sendet}>
            {arten.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
          {artInfo && (dauer || artInfo.ort) && (
            <small className="vc-leise">
              {[dauer ? `ca. ${dauer} Min.` : '', ORT_TEXT[artInfo.ort] || ''].filter(Boolean).join(' · ')}
            </small>
          )}
        </label>
      )}

      {art === 'termin' && (
        <div className="vc-feld">
          <span>{mitSlots ? 'Freie Termine' : 'Wunschtermin'}</span>
          {hinweis && <p className="vc-hinweis" role="status">{hinweis}</p>}
          {termine === null ? (
            <p className="vc-leise">Freie Termine werden geladen …</p>
          ) : mitSlots ? (
            <>
              <div className="vc-slots" role="group" aria-label="Freie Termine">
                {termine.liste.slice(0, 12).map((t) => (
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
              {!slot && (
                <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder="… oder Wunschtermin eintragen" maxLength={200} />
              )}
            </>
          ) : (
            <>
              <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder="Dein Wunschtermin, z. B. Samstagvormittag" maxLength={200} />
              <p className="vc-leise">
                {termine.verbunden ? 'Gerade sind keine freien Termine online. ' : termine.kalenderFehler ? 'Die freien Termine lassen sich gerade nicht abrufen. ' : ''}
                Das Team bestätigt dir den Termin.
              </p>
            </>
          )}
        </div>
      )}

      <label className="vc-feld">
        <span>Worum geht es? (optional)</span>
        <input value={f.thema} onChange={set('thema')} placeholder="z. B. neue Küche, Umbau, Innenausbau" maxLength={200} />
      </label>

      {art !== 'rueckruf' && (
        <>
          <label className="vc-feld">
            <span>Budgetrahmen (optional)</span>
            <input value={f.budget} onChange={set('budget')} placeholder="z. B. 25.000–35.000 €" maxLength={120} />
          </label>
          <label className="vc-feld">
            <span>Wann soll die Küche kommen? (optional)</span>
            <input value={f.lieferzeitraum} onChange={set('lieferzeitraum')} placeholder="z. B. Frühjahr 2027" maxLength={120} />
          </label>
        </>
      )}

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
