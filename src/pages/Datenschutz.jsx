import Reveal from '../components/Reveal.jsx'
import legalText from './datenschutz-text.txt?raw'
import { aktiveDienste, DATENSCHUTZ_ALLGEMEIN } from '../lib/marketing.js'
import { AKTIV as CONCIERGE_AKTIV } from '../components/concierge/api.js'

/**
 * ACHTUNG – INTERNER STATUS (nicht im öffentlichen Text sichtbar):
 *
 * Diese Datenschutzerklärung ist eine FAKTISCHE ROHFASSUNG. Sie wurde technisch
 * bereinigt (falsche Dienste Strato-Hosting, „Real Cookie Banner“ und Google
 * Drive entfernt, defektes HTML-Markup beseitigt) und benennt nur die
 * tatsächlich eingesetzten Dienste (Vercel, Supabase inkl. Datei-Speicher,
 * SMTP-Mailversand, funktionaler localStorage, lokale Google Fonts,
 * mailto-Anfrage im Merch-Bereich, Kontakt-/Beratungs-/Bewerbungs-/
 * Stilfinder-Formulare über /api/lead).
 *
 * Sie ist NOCH NICHT anwaltlich bzw. durch einen Rechtstexte-Anbieter geprüft
 * und bleibt damit ein Livegang-Blocker. Vor Freischaltung offen (siehe
 * docs/compliance/DATENSCHUTZ-RECHTSTEXTE-CHECKLISTE.md): AV-Verträge nach
 * Art. 28 DSGVO (Vercel, Supabase, ggf. SMTP-Anbieter), Bestätigung der
 * Anbieteranschriften und Drittland-/Transfermechanismen sowie die finale
 * juristische Prüfung des Gesamttextes.
 */

// line-based parser: numbered lines -> h2, short heading-like lines -> h3, rest -> p
const ELEMENTS = legalText
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean)
  .map((l, idx) => {
    if (/^\d+\.\s/.test(l)) return { tag: 'h2', text: l, key: idx }
    const headingLike = l.length < 95 && /[A-ZÄÖÜ0-9]/.test(l[0]) && !/[.:,;]$/.test(l)
    return { tag: headingLike ? 'h3' : 'p', text: l, key: idx }
  })

// Werbe- und Statistikdienste erscheinen nur, wenn ihre ID gesetzt ist (src/lib/marketing.js),
// und zwar am Ende von Abschnitt 4, direkt vor „5. Plugins und Tools“.
const DIENSTE = aktiveDienste()
if (DIENSTE.length) {
  const vor = ELEMENTS.findIndex((el) => el.tag === 'h2' && el.text.startsWith('5.'))
  const neu = [
    { tag: 'h3', text: 'Werbe- und Statistikdienste (nur mit Einwilligung)', key: 'mk-h' },
    ...DIENSTE.map((d, i) => ({ tag: 'p', text: `${d.name} (${d.zweck === 'statistik' ? 'Statistik' : 'Marketing'}), Anbieter: ${d.anbieter}. ${d.text}`, key: `mk-${i}` })),
    { tag: 'p', text: DATENSCHUTZ_ALLGEMEIN, key: 'mk-a' },
  ]
  ELEMENTS.splice(vor < 0 ? ELEMENTS.length : vor, 0, ...neu)
}

// Digitaler Empfang (VIDEKO Concierge): Abschnitt erscheint nur, wenn das
// Widget per VITE_CONCIERGE_API_URL eingeschaltet ist. ROHFASSUNG – vor dem
// Livegang juristisch prüfen (AV-Verträge Anthropic, OpenAI, Google, Resend).
if (CONCIERGE_AKTIV) {
  const vor = ELEMENTS.findIndex((el) => el.tag === 'h2' && el.text.startsWith('5.'))
  const t = [
    'Auf dieser Website kannst du auf Klick unseren digitalen Empfang („VIDEKO Concierge“) öffnen. Es handelt sich um einen KI-Assistenten, nicht um einen Menschen. Er öffnet sich nie von selbst. Seine Antworten sind unverbindlich; Preise, Lieferzeiten und Termine bestätigt dir ausschließlich unser Team.',
    'Verarbeitete Daten: deine Chat-Nachrichten, die aufgerufene Unterseite, eine zufällige Sitzungskennung (im sessionStorage deines Browsers, kein Cookie) sowie ein nicht umkehrbarer Hash deiner IP-Adresse zum Schutz vor Missbrauch. Die IP-Adresse selbst speichern wir nicht. Bei Rückruf- oder Terminwunsch zusätzlich die Angaben, die du in das Formular einträgst (Name, Telefon, E-Mail, Wunschzeit, Thema, optional Budgetrahmen und gewünschter Lieferzeitraum).',
    'Zweck und Rechtsgrundlage: Beantwortung deiner Fragen und Bearbeitung deiner Anfrage (Art. 6 Abs. 1 lit. b DSGVO – vorvertragliche Maßnahmen); Speicherung von Kontaktdaten und Chatverlauf zur Bearbeitung auf Grundlage deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du jederzeit per Mail an info@videko-kuechen.de widerrufen kannst; Missbrauchsschutz (Art. 6 Abs. 1 lit. f DSGVO).',
    'Empfänger: Die Texte werden zur Erzeugung der Antworten an Anthropic PBC (USA) übertragen. Beim Sprachgespräch wird dein Audio in Echtzeit an OpenAI (USA) übertragen und dort in Text umgewandelt; Audioaufnahmen speichern wir nicht, nur das Text-Protokoll. Gespeichert wird bei Supabase (Server in der EU). Für das Anbieten freier Termine werten wir in unserem Google Kalender (Google Ireland Limited, Dublin; Verarbeitung auch durch Google LLC, USA) nur aus, welche Zeiten belegt sind; Inhalte anderer Termine werden dir nie angezeigt. Bestätigte Termine tragen wir dort mit deinen Formularangaben ein. Benachrichtigungen an unser Team und Bestätigungen an dich versenden wir über den E-Mail-Dienst Resend (Resend, Inc., USA). Für Übermittlungen in die USA stützen wir uns auf das EU-US Data Privacy Framework bzw. Standardvertragsklauseln.',
    'Speicherdauer: Gesprächsverläufe ohne Anfrage löschen wir automatisch nach spätestens 180 Tagen. Verläufe zu einer Anfrage bewahren wir auf, solange die Anfrage bearbeitet wird; danach werden sie ebenfalls automatisch gelöscht. Du kannst jederzeit Auskunft und Löschung verlangen.',
  ]
  const neu = [
    { tag: 'h3', text: 'Digitaler Empfang (KI-Assistent „VIDEKO Concierge“)', key: 'vc-h', id: 'concierge' },
    ...t.map((text, i) => ({ tag: 'p', text, key: `vc-${i}` })),
  ]
  ELEMENTS.splice(vor < 0 ? ELEMENTS.length : vor, 0, ...neu)
}

export default function Datenschutz() {
  return (
    <>
      <section className="section section--light legal-page">
        <div className="container">
          <Reveal className="legal-head">
            <span className="kicker kicker--gold">Rechtliches</span>
            <h1 className="legal-head__title">Datenschutz</h1>
          </Reveal>
          <Reveal className="legal legal--doc">
            {ELEMENTS.map((el) =>
              el.tag === 'h2' ? <h2 key={el.key}>{el.text}</h2>
                : el.tag === 'h3' ? <h3 key={el.key} id={el.id}>{el.text}</h3>
                  : <p key={el.key}>{el.text}</p>
            )}
          </Reveal>
        </div>
      </section>
    </>
  )
}
