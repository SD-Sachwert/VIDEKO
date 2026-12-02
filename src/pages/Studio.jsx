import { useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { Check, ArrowRight, MapPin, Mail, Phone, Plus, Minus } from 'lucide-react'

import Reveal from '../components/Reveal.jsx'
import LazyVideo from '../components/LazyVideo.jsx'
import CTAButton from '../components/CTAButton.jsx'
import SectionHeader from '../components/SectionHeader.jsx'
import TextLink from '../components/TextLink.jsx'
import { KiBadge, KiHinweis } from '../components/legal/KiKennzeichnung.jsx'
import { BRAND, STUDIO_MAPS_URL } from '../data/company.js'
import { STUDIO_FAQS } from '../data/leistungsseiten.js'

import heroImg from '../assets/images/studio/bilder/01_hero_studio_showroom.webp'
import introImg from '../assets/images/studio/bilder/02_intro_showroom_hell.webp'
import cAnkommen from '../assets/images/studio/bilder/03_studio_card_ankommen_lounge.webp'
import cWelten from '../assets/images/studio/bilder/04_studio_card_kuechenwelten_entdecken.webp'
import cMaterial from '../assets/images/studio/bilder/05_studio_card_materialien_fuehlen.webp'
import cPlanung from '../assets/images/studio/bilder/06_studio_card_planung_erleben.webp'
import cBeratung from '../assets/images/studio/bilder/07_studio_card_beratung_vertiefen.webp'
import splitImg from '../assets/images/studio/bilder/08_split_section_showroom_gross.webp'
import teamImg from '../assets/images/studio/bilder/09_team_beratung_auf_augenhoehe.webp'
import umbauVideo from '../assets/images/studio/bilder/Umbau.mp4'

const HERO_BADGES = ['Persönliche Beratung', 'Hochwertige Materialien', 'Planung auf höchstem Niveau']

const JOURNEY = [
  { title: 'Ankommen', text: 'Erstmal ankommen, durchatmen, wohlfühlen. Kein Druck, kein Geschwätz.', img: cAnkommen },
  { title: 'Raumgefühl spüren', text: 'Echte Küchenwelten zum Durchgehen – Proportion und Atmosphäre live.', img: introImg },
  { title: 'Materialien anfassen', text: 'Oberflächen fühlen, Qualität spüren. Bilder lügen, Material nicht.', img: cMaterial },
  { title: 'Licht erleben', text: 'Wie Licht deine Küche verändert – morgens, abends, beim Kochen.', img: cWelten },
  { title: 'Planung sehen', text: 'Deine Küche in 3D – realistisch, bevor irgendwas gebaut wird.', img: cPlanung },
  { title: 'Beratung vertiefen', text: 'In Ruhe Fragen klären, ehrlich und auf Augenhöhe.', img: cBeratung },
  { title: 'Entscheidung treffen', text: 'Kein Druck. Du entscheidest in deinem Tempo – mit einem klaren Plan.', img: splitImg },
]

const STANCE = ['Diskret & respektvoll', 'Ehrlich & transparent', 'Erfahren & spezialisiert']
const TEAM_USP = ['Ehrlich & transparent', 'Persönlich & nah', 'Kompetent & erfahren']

const FINAL_HL = ['Individuelle Beratung', 'Premium Materialien', 'Planung auf höchstem Niveau']

/* Einzugsgebiet – uebernommen von der bisherigen Seite /showroom, die seit
   SEO-Phase 2 dauerhaft hierher weiterleitet. */
const AREA = ['Würzburg', 'Tauberbischofsheim', 'Kitzingen', 'Main-Tauber', 'Schweinfurt']

const MAPS_URL = STUDIO_MAPS_URL

export default function Studio() {
  const heroRef = useRef(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const imgY = useTransform(scrollYProgress, [0, 1], ['0%', '16%'])
  const imgScale = useTransform(scrollYProgress, [0, 1], [1.06, 1.16])
  const [active, setActive] = useState(0)
  const [offen, setOffen] = useState(-1)

  return (
    <div className="leist-page studio-page">
      {/* HERO */}
      <section className="pagehero leist-hero" ref={heroRef}>
        <div className="pagehero__media">
          <motion.img src={heroImg} alt="" className="pagehero__img" style={{ y: imgY, scale: imgScale }} aria-hidden="true" />
          <div className="pagehero__veil" aria-hidden="true" />
          <KiHinweis className="pagehero__ainote" variant="visualization" />
        </div>
        <div className="container pagehero__inner">
          <Reveal>
            <span className="kicker kicker--gold">Studio Würzburg</span>
            <h1 className="pagehero__title">Küchenstudio Würzburg.<br /><span className="grad">Mehr als nur ansehen.</span></h1>
            <p className="pagehero__lead">
              Unsere Ausstellung in Würzburg befindet sich noch im Aufbau – geplant sind
              rund 600 m² Ausstellungsfläche mit Küchenwelten zum Durchgehen. Persönliche
              Küchenberatung und Planung sind bereits jetzt nach Terminvereinbarung
              möglich. Die offizielle Ausstellungseröffnung ist für den
              {BRAND.plannedOpeningLabel} geplant.
            </p>
            <div className="pagehero__actions">
              <CTAButton to="/beratung">Termin vereinbaren</CTAButton>
              <a className="leist-hero__link" href="#erlebnis">Studio entdecken <ArrowRight size={16} strokeWidth={1.9} /></a>
            </div>
            <div className="hero-badges">
              {HERO_BADGES.map((b) => <span className="hero-badge" key={b}><Check size={13} strokeWidth={2.4} /> {b}</span>)}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Bestätigtes Sortiment und Projektgeschäft, ohne Herstellerstatus zu behaupten. */}
      <section className="section section--light">
        <div className="container">
          <Reveal>
            <span className="kicker">Unsere Marken</span>
            <h2 className="lp-h2">Küchen, Geräte und Ausstattung.</h2>
            <p className="lp-lead">Wir führen Küchen von {BRAND.assortment.kitchens.join(', ')}.</p>
            <p className="lp-lead">Elektrogeräte: {BRAND.assortment.appliances.join(', ')}. Spülen und Armaturen: {BRAND.assortment.sinksAndTaps.join(', ')}.</p>
            <p className="lp-lead"><TextLink href="/marken">Alle Marken im Überblick</TextLink></p>
            <h2 className="lp-h2">Küchen für Bauträger und Immobilieninvestoren.</h2>
            <p className="lp-lead">Auch für Bauträger und Immobilieninvestoren bieten wir Küchenplanung und Montage an. Umfang, Ausstattung und Terminplanung stimmen wir im persönlichen Projektgespräch ab.</p>
            <p className="lp-lead">
              Mehr dazu: <TextLink href="/kuechen-fuer-bautraeger">Küchen für Bauträger</TextLink> und{' '}
              <TextLink href="/kuechen-fuer-immobilieninvestoren">Küchen für Immobilieninvestoren</TextLink>.
            </p>
            <CTAButton to="/beratung">Projekt anfragen</CTAButton>
          </Reveal>
        </div>
      </section>

      {/* VIDEO SHOWCASE – Studio im Aufbau */}
      <section className="section studio-video-sec">
        <div className="container">
          <Reveal className="vfeature">
            <LazyVideo className="vfeature__vid" src={umbauVideo} poster={introImg} aria-hidden="true" />
            <span className="vfeature__veil" aria-hidden="true" />
            <div className="vfeature__copy">
              <span className="kicker kicker--gold">Studio im Aufbau</span>
              <h2 className="vfeature__title">Hier entsteht<br /><span className="grad">etwas Besonderes.</span></h2>
              <p className="vfeature__text">Schau uns beim Aufbau über die Schulter – Schritt für Schritt entsteht dein neues Lieblings-Küchenstudio in Würzburg.</p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* DEIN STUDIO ERLEBNIS — interaktive Journey */}
      <section className="section studio-exp" id="erlebnis">
        <div className="container">
          <SectionHeader align="center" kicker="Dein Studio-Erlebnis" title={<>Erlebe, wie deine Küche entsteht.<br /><span className="grad">Schritt für Schritt. Mit Gefühl.</span></>} lead="Klick dich durch deinen Besuch – vom Ankommen bis zur Entscheidung." />
          <div className="sjourney">
            <div className="sjourney__steps">
              {JOURNEY.map((s, i) => (
                <button key={s.title} type="button" className={`sjstep ${active === i ? 'is-active' : ''}`} onClick={() => setActive(i)} onMouseEnter={() => setActive(i)}>
                  <span className="sjstep__n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="sjstep__body">
                    <span className="sjstep__title">{s.title}</span>
                    <span className="sjstep__text">{s.text}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="sjourney__stage">
              <AnimatePresence mode="wait">
                <motion.div key={active} className="sjourney__card" initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                  <span className="sjourney__img" style={{ backgroundImage: `url(${JOURNEY[active].img})` }} aria-hidden="true" />
                  <span className="sjourney__scrim" aria-hidden="true" />
                  <span className="sjourney__cap">
                    <span className="sjourney__capn">{String(active + 1).padStart(2, '0')}</span>
                    <span className="sjourney__captitle">{JOURNEY[active].title}</span>
                  </span>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <KiHinweis
            className="vnc__ainote"
            variant="section-notice"
            text="Die gezeigten Studio-Szenen sind KI-generierte Visualisierungen. Das Studio in Würzburg befindet sich noch im Aufbau."
          />
        </div>
      </section>

      {/* KEIN VERKAUFSRAUM */}
      <section className="section studio-stance">
        <div className="container">
          <div className="lintro">
            <Reveal className="lintro__copy">
              <span className="kicker">Unsere Haltung</span>
              <h2 className="lintro__title">Kein Verkaufsraum.<br /><span className="grad">Ein Raum für Entscheidungen.</span></h2>
              <p className="lintro__text">
                Wir nehmen uns Zeit, hören zu und beraten ehrlich – ohne
                Möbelhaus-Druck. Du entscheidest in deinem Tempo, nicht in unserem.
              </p>
              <ul className="lstances">
                {STANCE.map((u) => <li key={u}><Check size={16} strokeWidth={2.4} /> {u}</li>)}
              </ul>
            </Reveal>
            <Reveal className="lintro__media" delay={0.08}>
              <div className="lintro__frame"><img src={splitImg} alt="Visualisierung eines VIDEKO Showrooms (KI-generiert)" loading="lazy" /><span className="lintro__rim" aria-hidden="true" /><KiBadge variant="visualization" title="KI-generierte Visualisierung" /></div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* TEAM / AUGENHÖHE */}
      <section className="section studio-team">
        <div className="container">
          <div className="lintro">
            <Reveal className="lintro__media">
              <div className="lintro__frame"><img src={teamImg} alt="Beratungssituation (KI-generiertes Symbolbild)" loading="lazy" /><span className="lintro__rim" aria-hidden="true" /><KiBadge /></div>
            </Reveal>
            <Reveal className="lintro__copy" delay={0.08}>
              <span className="kicker">Beratung auf Augenhöhe</span>
              <h2 className="lintro__title">Ehrlich. Persönlich.<br /><span className="grad">Auf Augenhöhe.</span></h2>
              <p className="lintro__text">
                So beraten wir: ohne Fachchinesisch, ohne Show. Dafür mit echtem
                Interesse an dir und deinem Projekt.
              </p>
              <ul className="lstances">
                {TEAM_USP.map((u) => <li key={u}><Check size={16} strokeWidth={2.4} /> {u}</li>)}
              </ul>
            </Reveal>
          </div>
        </div>
      </section>

      {/* STANDORT — von /showroom uebernommen. Beide Seiten bedienten dieselbe
          Suchintention („das Küchenstudio in Würzburg ansehen"); /showroom
          leitet seither dauerhaft hierher. */}
      <section className="section section--light standort">
        <div className="container">
          <SectionHeader
            kicker="Standort"
            title="Küchenstudio Würzburg."
            lead="Planung, Material und Architektur an einem Ort – in der Hertzstraße, im Würzburger Osten."
          />
          <div className="standort__grid">
            <Reveal className="standort__info">
              <ul className="standort__list">
                <li>
                  <MapPin size={18} strokeWidth={1.7} />
                  <span>
                    <strong>{BRAND.name}</strong><br />
                    {BRAND.studio.street}<br />
                    {BRAND.studio.postalCode} {BRAND.studio.city}
                  </span>
                </li>
                <li>
                  <Mail size={18} strokeWidth={1.7} />
                  <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
                </li>
                <li>
                  <Phone size={18} strokeWidth={1.7} />
                  <a href={`tel:${BRAND.phoneHref}`}>{BRAND.phone}</a>
                </li>
              </ul>
              <p className="standort__note">
                Besuche laufen nach Terminvereinbarung – so ist sichergestellt, dass
                jemand Zeit für dich hat und nicht nebenbei berät.
              </p>
              <div className="standort__area">
                <span className="standort__area-label">Regionales Kerneinzugsgebiet</span>
                <div className="standort__chips">
                  {AREA.map((a) => <span className="chip" key={a}>{a}</span>)}
                </div>
                <p className="standort__note">Planung, Aufmaß und Montage machen wir in Würzburg und der Region. Liefern können wir Küchen auch deutschlandweit – die Lieferkosten trägt der Kunde, wir nennen sie vorab im Angebot. Montage außerhalb der Region nur nach gesonderter Absprache.</p>
              </div>
              <CTAButton to="/beratung">Studio-Termin vereinbaren</CTAButton>
            </Reveal>
            <Reveal className="standort__map" delay={0.08}>
              {/* Statt eines sichtbaren „Map-Platzhalters" jetzt ein echter Weg
                  zur Route. Keine eingebettete Karte, damit ohne Einwilligung
                  nichts an Google geht. */}
              <a
                className="standort__map-ph"
                href={MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPin size={30} strokeWidth={1.4} />
                <span>Route auf Google Maps öffnen</span>
              </a>
            </Reveal>
          </div>
        </div>
      </section>

      {/* WEITER IM PROJEKT — bis Phase 2 fuehrte von hier nur ein einziger
          interner Link weg (/beratung). */}
      <section className="section studio-weiter">
        <div className="container">
          <SectionHeader
            kicker="Nach dem Besuch"
            title={<>Was danach <span className="grad">passiert.</span></>}
            lead="Ein Studiobesuch ist der Anfang. Wie es weitergeht, steht hier."
          />
          <Reveal as="p" className="lintro__text">
            Der komplette Weg von der ersten Idee bis zur Abnahme steht unter{' '}
            <TextLink href="/planung">Küchenplanung</TextLink>. Wie eine Küche für einen
            konkreten Raum entsteht, zeigt die Seite{' '}
            <TextLink href="/kuechen-nach-mass">Küchen nach Maß</TextLink>. Und was am
            Ende bei dir zuhause passiert, beschreibt die{' '}
            <TextLink href="/kuechenmontage-wuerzburg">Küchenmontage</TextLink>.
          </Reveal>
          {/* Heller Abschnitt (leist-page), deshalb TextLink statt
              leist-hero__link — das ist mit --gold-bright fuer die dunkle
              Hero-Flaeche gedacht. */}
          <div className="aaeh-split__links">
            <TextLink href="/leistungen">Alle Leistungen im Überblick</TextLink>
            <TextLink href="/arbeitsplatten">Arbeitsplatten</TextLink>
          </div>
        </div>
      </section>

      <section className="section section--light">
        <div className="container">
          <SectionHeader
            kicker="Häufige Fragen"
            title={<>Vor dem ersten Besuch <span className="grad">oft gefragt.</span></>}
          />
          <div className="aaeh-faq">
            {STUDIO_FAQS.map((f, i) => (
              <Reveal key={f.q} as="div" className={`jacc ${offen === i ? 'is-open' : ''}`} delay={(i % 2) * 0.05}>
                <button type="button" className="jacc__q" onClick={() => setOffen(offen === i ? -1 : i)} aria-expanded={offen === i}>
                  <span>{f.q}</span>
                  <span className="jacc__icon">{offen === i ? <Minus size={16} strokeWidth={2.2} /> : <Plus size={16} strokeWidth={2.2} />}</span>
                </button>
                <div className="jacc__a"><div className="jacc__a-in"><p>{f.a}</p></div></div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FINALER CTA */}
      <section className="section studio-final">
        <div className="container aaeh-final">
          <Reveal>
            <span className="kicker kicker--gold">Nächster Schritt</span>
            <h2 className="aaeh-final__title">Jetzt Beratungstermin vereinbaren.</h2>
            <p className="aaeh-final__text">
              Wir beraten und planen schon jetzt persönlich – nach vorheriger
              Terminvereinbarung. Erzähl uns von deinem Raum; den Rest sortieren
              wir gemeinsam.
            </p>
            <ul className="lstances lstances--center">
              {FINAL_HL.map((u) => <li key={u}><Check size={16} strokeWidth={2.4} /> {u}</li>)}
            </ul>
            <div className="aaeh-final__btns">
              <CTAButton to="/beratung">Termin vereinbaren</CTAButton>
              <CTAButton to="/stylefinder" variant="dark">Erst den Stil finden</CTAButton>
            </div>
          </Reveal>
        </div>
      </section>

    </div>
  )
}
