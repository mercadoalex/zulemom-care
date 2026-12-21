import { useEffect, useState } from 'react';
import { repositionHours } from '../../amplify/functions/shared/bedcare';
import { bathEveryDays, diaperHours, DENTURE_TIMES } from '../../amplify/functions/shared/hygiene';
import { bpLimits } from '../../amplify/functions/shared/vitals';
import { compartmentFor, compartmentLabel, COMPARTMENTS, DAY_COLORS } from '../../amplify/functions/shared/pastillero';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderAge, elderName } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';
import { useElderPhoto } from '../lib/useElderPhoto';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null; active?: boolean | null };

/**
 * Ficha para la cuidadora de reemplazo (/ficha): lo que necesita saber quien llega por primera vez. Una hoja para
 * imprimir o guardar como PDF y mandar por WhatsApp. En el idioma de la pantalla. Usa los estilos del reporte para el médico.
 */
export default function Ficha() {
  const client = getClient();
  const { t, lang } = useT();
  const { elder, loaded } = useElder();
  const [meds, setMeds] = useState<Med[] | null>(null);
  const { photos } = useMedicationPhotos(elder?.id);
  const elderPhoto = useElderPhoto(elder?.id);

  useEffect(() => {
    if (!elder) return;
    let alive = true;
    client.models.Medication.listMedicationByElderId({ elderId: elder.id }).then(({ data }) => alive && setMeds((data as Med[]).filter((m) => m.active !== false)));
    return () => {
      alive = false;
    };
  }, [client, elder]);

  if (loaded && !elder) return <p className="empty">{t('Todavía no hay una persona registrada.', 'No person registered yet.')}</p>;
  if (!elder || !meds) return <p className="empty">{t('Cargando…', 'Loading…')}</p>;

  const name = elderName(elder);
  const age = elderAge(elder);
  const limits = bpLimits(elder);
  const byTime = meds
    .flatMap((m) => (m.schedule ?? []).filter((h): h is string => !!h).map((h) => ({ h, m })))
    .sort((a, b) => a.h.localeCompare(b.h));
  const contacts = (elder.emergencyContacts ?? []).filter((c): c is NonNullable<typeof c> => !!c);

  return (
    <section className="reporte" aria-labelledby="t-ficha">
      <div className="rep-tools no-print">
        <h1 id="t-ficha">{t('Ficha para la cuidadora de reemplazo', 'Sheet for the replacement caregiver')}</h1>
        <p className="cfg-intro">
          {t(
            'Lo que necesita saber quien viene por primera vez. Guárdela como PDF y mándela por WhatsApp, o imprímala y déjela junto a la cama. La ficha sale en el idioma de la pantalla.',
            'What someone coming for the first time needs to know. Save it as a PDF and send it by WhatsApp, or print it and leave it by the bed. The sheet comes out in the language of the screen.',
          )}
        </p>
        <p><button type="button" className="ui-btn ui-btn-primary" onClick={() => window.print()}><Icon name="upload" size={20} /> {t('Descargar o imprimir (PDF)', 'Download or print (PDF)')}</button></p>
      </div>

      <article className="rep-doc" lang={lang} aria-label={t('Ficha', 'Sheet')}>
        <header className="rep-head">
          <img src="/logo.png" alt="" className="rep-logo" />
          <div>
            <p className="rep-kicker">ZuleMom Care · {t('Ficha para la cuidadora', 'Caregiver sheet')}</p>
            <h2 className="rep-name">{elder.fullName || elder.name}</h2>
            <p className="rep-period">{t(`Dígale «${name}».`, `Call her “${name}”.`)}{age ? t(` ${age} años.`, ` ${age} years old.`) : ''}</p>
          </div>
          {elderPhoto.url && <img className="rep-photo" src={elderPhoto.url} alt={t(`Foto de ${name}`, `Photo of ${name}`)} />}
        </header>

        <h3>{t('Lo más importante', 'Most important')}</h3>
        <dl className="rep-patient">
          <div><dt>{t('Padecimientos', 'Conditions')}</dt><dd>{elder.healthConditions || t('No registrados', 'Not recorded')}</dd></div>
          <div><dt>{t('Alergias', 'Allergies')}</dt><dd><strong>{elder.allergies || t('No registradas', 'Not recorded')}</strong></dd></div>
          <div><dt>{t('Médico', 'Doctor')}</dt><dd>{elder.doctorName ? `${elder.doctorName}${elder.doctorPhone ? ` · ${elder.doctorPhone}` : ''}` : t('No registrado', 'Not recorded')}</dd></div>
          <div><dt>{t('Presión: avisar si', 'Blood pressure: tell the family if')}</dt><dd>{t(`pasa de ${limits.highSys}/${limits.highDia} o baja de ${limits.lowSys}/${limits.lowDia}`, `it goes above ${limits.highSys}/${limits.highDia} or below ${limits.lowSys}/${limits.lowDia}`)}</dd></div>
        </dl>
        {elder.notes && <p><strong>{t('Notas de la familia:', 'Notes from the family:')}</strong> {elder.notes}</p>}

        <h3>{t('Medicinas del día', 'Medications of the day')}</h3>
        {elder.pillbox && (
          <p>
            {lang === 'en' ? (
              <>
                She uses a <strong>weekly pill organizer</strong>: one colored box per day ({DAY_COLORS.map((d) => `${d.en} ${d.colorEn}`).join(', ')}), each with morning, afternoon and night. Take the pills from the box of the day and the compartment of the time.
              </>
            ) : (
              <>
                Usa un <strong>pastillero semanal</strong>: una cajita de color por día (domingo rosa, lunes naranja, martes amarillo, miércoles verde, jueves azul claro, viernes azul, sábado morado), cada una con mañana, tarde y noche. Tome las pastillas de la cajita del día y del compartimento de la hora.
              </>
            )}
            <span className="no-print"> <Link to="/pastillero">{t('Ver la guía del pastillero', 'See the pill organizer guide')}</Link>.</span>
          </p>
        )}
        {byTime.length === 0 ? (
          <p>{t('Sin medicinas con horario.', 'No medications with a schedule.')}</p>
        ) : (
          <table className="rep-table">
            <thead><tr><th scope="col">{t('Hora', 'Time')}</th><th scope="col">{t('Medicina', 'Medication')}</th><th scope="col">{t('Para qué / cómo', 'What for / how')}</th>{elder.pillbox && <th scope="col">{t('Pastillero', 'Pill organizer')}</th>}</tr></thead>
            <tbody>
              {byTime.map(({ h, m }) => (
                <tr key={`${h}-${m.id}`}>
                  <td>{h}</td>
                  <th scope="row">{photos[m.id] && <img src={photos[m.id]} alt="" className="pb-photo" />}{m.name}{m.dose ? ` ${m.dose}` : ''}</th>
                  <td>{[m.purpose ? `${t('para', 'for')} ${m.purpose}` : '', m.instructions ?? ''].filter(Boolean).join('. ') || '—'}</td>
                  {elder.pillbox && <td>{(() => { const c = compartmentFor(m, h); return c ? (lang === 'en' ? COMPARTMENTS.find((x) => x.id === c)!.en : compartmentLabel(c)) : t('fuera del pastillero', 'outside the organizer'); })()}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <section className="rep-section">
          <h3>{t('Cuidados de todos los días', 'Everyday care')}</h3>
          <ul>
            <li><strong>{t('Pañal y protector de cama:', 'Diaper and bed protector:')}</strong> {t(`revisar cada ${diaperHours(elder)} horas y cambiarla en cuanto se moje o se ensucie. Limpiar de adelante hacia atrás y secar bien sin tallar.`, `check every ${diaperHours(elder)} hours and change it as soon as it is wet or soiled. Clean from front to back and dry well without rubbing.`)}</li>
            <li><strong>{t('Postura:', 'Position:')}</strong> {t(`cambiarla de lado cada ${repositionHours(elder)} horas de día (derecho, boca arriba, izquierdo), con almohadas para que los talones no toquen la cama.`, `turn her every ${repositionHours(elder)} hours during the day (right side, on her back, left side), with pillows so her heels do not touch the bed.`)}</li>
            <li><strong>{t('Para comer y beber:', 'For eating and drinking:')}</strong> {t('sentarla a 45° o más y que siga así 30 minutos después. Bocados pequeños y despacio.', 'sit her up at 45° or more and keep her that way for 30 minutes afterwards. Small bites, slowly.')}</li>
            <li><strong>{t('Dentadura y boca:', 'Dentures and mouth:')}</strong> {t(`${DENTURE_TIMES} veces al día. De noche, la dentadura en un vaso con agua limpia.`, `${DENTURE_TIMES} times a day. At night, the dentures in a glass of clean water.`)}</li>
            <li><strong>{t('Pies:', 'Feet:')}</strong> {t('revisarlos todos los días (planta, talón y entre los dedos). Si hay una herida o ampolla, avisar a la familia.', 'check them every day (sole, heel and between the toes). If there is a sore or blister, tell the family.')}</li>
            <li><strong>{t('Baño completo:', 'Full bath:')}</strong> {t(`cada ${bathEveryDays(elder) === 1 ? 'día' : `${bathEveryDays(elder)} días`}, con agua tibia, tapando lo que no se está lavando.`, `every ${bathEveryDays(elder) === 1 ? 'day' : `${bathEveryDays(elder)} days`}, with warm water, covering whatever is not being washed.`)}</li>
            <li><strong>{t('Piel:', 'Skin:')}</strong> {t('revisar una vez al día las zonas de hueso (talones, caderas, espalda baja) y poner crema neutra.', 'check the bony areas once a day (heels, hips, lower back) and apply neutral cream.')}</li>
          </ul>
        </section>

        <section className="rep-section">
          <h3>{t('Si algo pasa', 'If something happens')}</h3>
          <ul>
            <li>{t('Dolor de pecho, falta de aire, una caída, desmayo o confusión repentina:', 'Chest pain, shortness of breath, a fall, fainting or sudden confusion:')} <strong>{t('llame al 911', 'call 911')}</strong> {t('y luego a la familia.', 'and then the family.')}</li>
            <li>{t('Fiebre, una herida en la piel o en los pies, orina con olor fuerte, o si no quiere comer ni tomar líquidos: avise a la familia el mismo día.', 'Fever, a sore on the skin or feet, strong-smelling urine, or if she will not eat or drink: tell the family the same day.')}</li>
            <li>{t('Antes de darle una medicina que no sabe si ya se tomó, pregunte a la familia: no se la dé dos veces.', 'Before giving a medication you are not sure she has already taken, ask the family: do not give it twice.')}</li>
          </ul>
          {contacts.length > 0 && (
            <table className="rep-table">
              <thead><tr><th scope="col">{t('Contacto', 'Contact')}</th><th scope="col">{t('Parentesco', 'Relationship')}</th><th scope="col">{t('Teléfono', 'Phone')}</th></tr></thead>
              <tbody>{contacts.map((c) => <tr key={c.phone}><th scope="row">{c.name}</th><td>{c.relationship || '—'}</td><td>{c.phone}</td></tr>)}</tbody>
            </table>
          )}
        </section>

        <section className="rep-section">
          <h3>{t('La app ZuleMom Care', 'The ZuleMom Care app')}</h3>
          <p>{t('Si la familia la invita, le llega un correo para entrar. En «Hoy» verá qué toca (medicinas, pañal, postura) y puede anotar cada cuidado con un toque. La familia lo ve al momento.', 'If the family invites you, you will get an email to sign in. Under “Today” you will see what is due (medications, diaper, position) and can log each care with one tap. The family sees it right away.')}</p>
        </section>

        <footer className="rep-foot">
          <p>{t('Ficha preparada por la familia en ZuleMom Care. No sustituye las indicaciones de su médico.', 'Sheet prepared by the family in ZuleMom Care. It does not replace the instructions of her doctor.')}</p>
        </footer>
      </article>
    </section>
  );
}
