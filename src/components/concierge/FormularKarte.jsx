// Rückruf-/Termin-/Anfrage-Karte. Die KI darf Felder vorbelegen, abschicken
// kann nur der Besucher selbst – mit ausdrücklicher Einwilligung.
import { useEffect, useState } from 'react'
import { CalendarDays, Phone, Send } from 'lucide-react'
import { ladeTermine, sendeAnfrage } from './api.js'
import { formularSprache } from './sprachwahl.js'

// Texte je Sprache. Deutsch für de, Englisch für jede andere erkannte
// Gesprächssprache (internationale Rückfallsprache). Anrede immer „du“.
const TEXTE = {
  de: {
    titel: { rueckruf: 'Rückruf anfragen', termin: 'Beratungstermin', anfrage: 'Anfrage ans Team' },
    name: 'Name', telefon: 'Telefon', email: 'E-Mail',
    rueckrufWunsch: 'Wann passt es dir?', rueckrufBeispiel: 'z. B. werktags ab 16 Uhr',
    terminArt: 'Art des Termins', min: 'Min.', ort: { studio: 'bei uns im Studio', telefon: 'am Telefon' },
    freieTermine: 'Freie Termine', wunschtermin: 'Wunschtermin', laedt: 'Freie Termine werden geladen …',
    oderWunsch: '… oder Wunschtermin eintragen', wunschBeispiel: 'Dein Wunschtermin, z. B. Samstagvormittag',
    keineOnline: 'Gerade sind keine freien Termine online. ', kalenderFehler: 'Die freien Termine lassen sich gerade nicht abrufen. ',
    teamBestaetigt: 'Das Team bestätigt dir den Termin.',
    thema: 'Worum geht es? (optional)', themaBeispiel: 'z. B. neue Küche, Umbau, Innenausbau',
    budget: 'Budgetrahmen (optional)', budgetBeispiel: 'z. B. 25.000–35.000 €',
    zeitraum: 'Wann soll die Küche kommen? (optional)', zeitraumBeispiel: 'z. B. Frühjahr 2027',
    uebernommen: 'Aus unserem Gespräch übernommen',
    einwilligung: 'Ich bin einverstanden, dass VIDEKO meine Angaben und diesen Chatverlauf speichert, um meine Anfrage zu bearbeiten. Widerruf jederzeit per Mail an info@videko-kuechen.de.',
    datenschutz: 'Datenschutz',
    einwilligungFehlt: 'Bitte bestätige kurz die Einwilligung.',
    fehler: 'Das hat gerade nicht geklappt.',
    vergeben: 'Dieser Termin ist gerade vergeben worden. Hier sind die aktuellen freien Termine.',
    sendet: 'Wird gesendet …', buchen: 'Diesen Termin buchen', absenden: 'Absenden', abbrechen: 'Abbrechen',
  },
  en: {
    titel: { rueckruf: 'Request a call back', termin: 'Consultation appointment', anfrage: 'Message to the team' },
    name: 'Name', telefon: 'Phone', email: 'Email',
    rueckrufWunsch: 'When suits you best?', rueckrufBeispiel: 'e.g. weekdays after 4 pm',
    terminArt: 'Type of appointment', min: 'min', ort: { studio: 'at our studio', telefon: 'by phone' },
    freieTermine: 'Available times', wunschtermin: 'Preferred time', laedt: 'Loading available times …',
    oderWunsch: '… or enter a preferred time', wunschBeispiel: 'Your preferred time, e.g. Saturday morning',
    keineOnline: 'There are no free times online right now. ', kalenderFehler: 'Available times cannot be loaded right now. ',
    teamBestaetigt: 'The team will confirm your appointment.',
    thema: 'What is it about? (optional)', themaBeispiel: 'e.g. new kitchen, renovation, interior fit-out',
    budget: 'Budget range (optional)', budgetBeispiel: 'e.g. €25,000–35,000',
    zeitraum: 'When should the kitchen be installed? (optional)', zeitraumBeispiel: 'e.g. spring 2027',
    uebernommen: 'Taken from our conversation (notes in German)',
    einwilligung: 'I agree that VIDEKO stores my details and this chat history in order to handle my request. You can withdraw this consent at any time by emailing info@videko-kuechen.de.',
    datenschutz: 'Privacy policy (German)',
    einwilligungFehlt: 'Please confirm your consent.',
    fehler: 'That did not work just now. Feel free to call us: +49 931 29764861.',
    vergeben: 'This time has just been taken. Here are the currently available times.',
    sendet: 'Sending …', buchen: 'Book this time', absenden: 'Send', abbrechen: 'Cancel',
  },
}

// Feldnamen der Gesprächsnotizen (Werte bleiben, wie der Besucher sie gesagt hat).
const QUALI_LABEL = {
  de: { projektart: 'Projektart', kuechenform: 'Küchenform', raumgroesse: 'Raumgröße', stil: 'Stil', farben: 'Farben/Materialien', hersteller: 'Hersteller', geraete: 'Elektrogeräte', budget: 'Budget', lieferzeitraum: 'Zeitraum', grundriss: 'Grundriss/Pläne', besonderheiten: 'Besonderheiten', wuensche: 'Wünsche' },
  en: { projektart: 'Project', kuechenform: 'Kitchen layout', raumgroesse: 'Room size', stil: 'Style', farben: 'Colours/materials', hersteller: 'Brands', geraete: 'Appliances', budget: 'Budget', lieferzeitraum: 'Timeframe', grundriss: 'Floor plan', besonderheiten: 'Special features', wuensche: 'Wishes' },
}

const EN_ZEIT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
function slotLabelEn(start, ersatz) {
  const d = new Date(start)
  return Number.isNaN(d.getTime()) ? ersatz : EN_ZEIT.format(d)
}


/** Termin-Antwort (Array aus dem Chat oder {kalender_verbunden, termine, fehler}) vereinheitlichen. */
function termineAus(d) {
  if (Array.isArray(d)) return { status: d.length ? 'ok' : 'ohne', liste: d, verbunden: d.length > 0 }
  if (!d || typeof d !== 'object') return null
  const liste = Array.isArray(d.termine) ? d.termine.filter((t) => t?.start && t?.label) : []
  if (d.fehler || !d.kalender_verbunden) return { status: 'ohne', liste: [], verbunden: false, kalenderFehler: Boolean(d.fehler) }
  return { status: liste.length ? 'ok' : 'ohne', liste, verbunden: true }
}

export function FormularKarte({ art, vorbelegt = {}, sprache, termineVorab, kalender, terminArten, onFertig, onAbbrechen }) {
  const lang = formularSprache(vorbelegt.sprache || sprache)
  const T = TEXTE[lang]
  // Nur übernehmen, was der Besucher im Gespräch selbst gesagt hat – nichts ergänzen.
  const quali = vorbelegt.qualifikation && typeof vorbelegt.qualifikation === 'object' ? vorbelegt.qualifikation : {}
  const notizen = Object.keys(QUALI_LABEL.de)
    .filter((k) => typeof quali[k] === 'string' && quali[k].trim() && !['budget', 'lieferzeitraum'].includes(k))
    .map((k) => [QUALI_LABEL[lang][k], quali[k].trim()])
  const [f, setF] = useState({
    name: vorbelegt.name || '',
    telefon: vorbelegt.telefon || '',
    email: vorbelegt.email || '',
    rueckruf_wunsch: vorbelegt.rueckruf_wunsch || '',
    thema: vorbelegt.thema || quali.projektart || '',
    budget: vorbelegt.budget || quali.budget || '',
    lieferzeitraum: vorbelegt.lieferzeitraum || quali.lieferzeitraum || '',
    nachricht: vorbelegt.nachricht || '',
    wunschtermin: vorbelegt.wunschtermin || '',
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
    if (!einwilligung) { setFehler(T.einwilligungFehlt); return }
    setSendet(true)
    try {
      const d = await sendeAnfrage({
        art,
        ...f,
        slot_start: art === 'termin' && slot ? slot : undefined,
        termin_art: art === 'termin' && terminArt ? terminArt : undefined,
        zusammenfassung: vorbelegt.zusammenfassung,
        // Sprachgespräch: Notizen und Sprache existieren nur im Browser und
        // müssen mitgeschickt werden (der Server ergänzt, überschreibt nichts).
        qualifikation: Object.keys(quali).length ? quali : undefined,
        sprache: vorbelegt.sprache || sprache || undefined,
        einwilligung: true,
      })
      if (d && d.ok === false) throw Object.assign(new Error(d.fehler || T.fehler), { daten: d })
      onFertig(d)
    } catch (err) {
      if (err.daten?.slotVergeben || err.status === 409) {
        setHinweis(lang === 'de' ? err.message || T.vergeben : T.vergeben)
        neuLaden()
      } else {
        // Servertexte sind deutsch – auf Englisch eine eigene, ehrliche Meldung.
        setFehler(lang === 'de' ? err.message || T.fehler : T.fehler)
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
        {art === 'termin' ? <CalendarDays size={16} /> : <Phone size={16} />} {T.titel[art] || T.titel.anfrage}
      </strong>

      <label className="vc-feld">
        <span>{T.name} *</span>
        <input value={f.name} onChange={set('name')} autoComplete="name" maxLength={120} required />
      </label>
      <div className="vc-feld-reihe">
        <label className="vc-feld">
          <span>{T.telefon}{art === 'rueckruf' ? ' *' : ''}</span>
          <input value={f.telefon} onChange={set('telefon')} type="tel" autoComplete="tel" maxLength={30} />
        </label>
        <label className="vc-feld">
          <span>{T.email}</span>
          <input value={f.email} onChange={set('email')} type="email" autoComplete="email" maxLength={200} />
        </label>
      </div>

      {art === 'rueckruf' && (
        <label className="vc-feld">
          <span>{T.rueckrufWunsch}</span>
          <input value={f.rueckruf_wunsch} onChange={set('rueckruf_wunsch')} placeholder={T.rueckrufBeispiel} maxLength={200} />
        </label>
      )}

      {art === 'termin' && arten && (
        <label className="vc-feld">
          <span>{T.terminArt}</span>
          <select value={terminArt} onChange={artWechseln} disabled={sendet}>
            {arten.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
          {artInfo && (dauer || artInfo.ort) && (
            <small className="vc-leise">
              {[dauer ? `${lang === 'de' ? 'ca.' : 'approx.'} ${dauer} ${T.min}` : '', T.ort[artInfo.ort] || ''].filter(Boolean).join(' · ')}
            </small>
          )}
        </label>
      )}

      {art === 'termin' && (
        <div className="vc-feld">
          <span>{mitSlots ? T.freieTermine : T.wunschtermin}</span>
          {hinweis && <p className="vc-hinweis" role="status">{hinweis}</p>}
          {termine === null ? (
            <p className="vc-leise">{T.laedt}</p>
          ) : mitSlots ? (
            <>
              <div className="vc-slots" role="group" aria-label={T.freieTermine}>
                {termine.liste.slice(0, 12).map((t) => (
                  <button
                    key={t.start}
                    type="button"
                    className={`vc-slot${slot === t.start ? ' vc-slot--aktiv' : ''}`}
                    onClick={() => setSlot(slot === t.start ? '' : t.start)}
                    aria-pressed={slot === t.start}
                  >
                    {lang === 'de' ? t.label : slotLabelEn(t.start, t.label)}
                  </button>
                ))}
              </div>
              {!slot && (
                <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder={T.oderWunsch} maxLength={200} />
              )}
            </>
          ) : (
            <>
              <input value={f.wunschtermin} onChange={set('wunschtermin')} placeholder={T.wunschBeispiel} maxLength={200} />
              <p className="vc-leise">
                {termine.verbunden ? T.keineOnline : termine.kalenderFehler ? T.kalenderFehler : ''}
                {T.teamBestaetigt}
              </p>
            </>
          )}
        </div>
      )}

      <label className="vc-feld">
        <span>{T.thema}</span>
        <input value={f.thema} onChange={set('thema')} placeholder={T.themaBeispiel} maxLength={200} />
      </label>

      {art !== 'rueckruf' && (
        <>
          <label className="vc-feld">
            <span>{T.budget}</span>
            <input value={f.budget} onChange={set('budget')} placeholder={T.budgetBeispiel} maxLength={120} />
          </label>
          <label className="vc-feld">
            <span>{T.zeitraum}</span>
            <input value={f.lieferzeitraum} onChange={set('lieferzeitraum')} placeholder={T.zeitraumBeispiel} maxLength={120} />
          </label>
        </>
      )}

      {notizen.length > 0 && (
        <div className="vc-feld">
          <span>{T.uebernommen}</span>
          <ul className="vc-leise vc-notizen">
            {notizen.map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}
          </ul>
        </div>
      )}

      <input className="vc-honig" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" name="website" />

      <label className="vc-check">
        <input type="checkbox" checked={einwilligung} onChange={(e) => setEinwilligung(e.target.checked)} />
        <span>
          {T.einwilligung} <a href="/datenschutz#concierge" target="_blank" rel="noreferrer">{T.datenschutz}</a>
        </span>
      </label>

      {fehler && <p className="vc-fehler" role="alert">{fehler}</p>}

      <div className="vc-karte__aktionen">
        <button type="submit" className="vc-knopf vc-knopf--gold" disabled={sendet}>
          <Send size={15} /> {sendet ? T.sendet : art === 'termin' && slot ? T.buchen : T.absenden}
        </button>
        <button type="button" className="vc-knopf" onClick={onAbbrechen} disabled={sendet}>{T.abbrechen}</button>
      </div>
    </form>
  )
}
