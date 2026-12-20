import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COMPARTMENTS, DAY_COLORS, pillboxContents } from '../../amplify/functions/shared/pastillero';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null; active?: boolean | null };

/** Orden de las cajitas en la guía: de lunes a domingo, como se llena en la semana. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/**
 * Guía para llenar el pastillero (/pastillero): qué va en cada compartimento (mañana, tarde, noche) de las 7 cajitas.
 * Los horarios son diarios, así que cada día lleva lo mismo. Se imprime o se guarda como PDF, con los estilos del
 * reporte para el médico. Sale de Medicinas: si algo no coincide con el pastillero real, se corrige allá.
 */
export default function Pastillero() {
  const client = getClient();
  const { t } = useT();
  const { elder, loaded } = useElder();
  const [meds, setMeds] = useState<Med[] | null>(null);
  const { photos } = useMedicationPhotos(elder?.id);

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

  const { by, outside } = pillboxContents(meds);
  const pill = (x: { med: Med; hhmm: string }) => `${x.med.name}${x.med.dose ? ` ${x.med.dose}` : ''}`;
  const count = (c: keyof typeof by) => by[c].length;

  return (
    <section className="reporte" aria-labelledby="t-pastillero">
      <div className="rep-tools no-print">
        <h1 id="t-pastillero">{t('Guía para llenar el pastillero', 'Pill organizer filling guide')}</h1>
        <p className="cfg-intro">
          {t(
            'Lo que va en cada compartimento de las 7 cajitas, según las medicinas y horarios de la app. Revísela con quien llena el pastillero; si algo no coincide, corríjalo en Medicinas. La guía va en español.',
            'What goes in each compartment of the 7 boxes, from the medications and schedules in the app. Check it with whoever fills the organizer; if something does not match, fix it in Medications. The guide is in Spanish.',
          )}
        </p>
        {!elder.pillbox && (
          <p className="empty">
            {t('El pastillero no está activado. Actívelo en ', 'The pill organizer is not turned on. Turn it on in ')}
            <Link to="/medicinas">{t('Medicinas', 'Medications')}</Link>.
          </p>
        )}
        <p><button type="button" className="ui-btn ui-btn-primary" onClick={() => window.print()}><Icon name="upload" size={20} /> {t('Descargar o imprimir (PDF)', 'Download or print (PDF)')}</button></p>
      </div>

      <article className="rep-doc" lang="es" aria-label="Guía del pastillero">
        <header className="rep-head">
          <img src="/logo.png" alt="" className="rep-logo" />
          <div>
            <p className="rep-kicker">ZuleMom Care · Guía del pastillero</p>
            <h2 className="rep-name">{elder.fullName || elderName(elder)}</h2>
            <p className="rep-period">Cada cajita lleva lo mismo todos los días. Llenar una vez por semana.</p>
          </div>
        </header>

        <table className="rep-table pb-table">
          <thead>
            <tr>
              <th scope="col">Compartimento</th>
              {WEEK.map((w) => (
                <th key={w} scope="col" className="pb-head" style={{ background: DAY_COLORS[w].bg, color: DAY_COLORS[w].ink }}>
                  {DAY_COLORS[w].day.charAt(0).toUpperCase() + DAY_COLORS[w].day.slice(1)}
                  <br />
                  <small>{DAY_COLORS[w].color}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARTMENTS.map((c) => (
              <tr key={c.id}>
                <th scope="row">
                  {c.label.charAt(0).toUpperCase() + c.label.slice(1)}
                  <br />
                  <small>{count(c.id) === 1 ? '1 pastilla' : `${count(c.id)} pastillas`}</small>
                </th>
                <td colSpan={7}>
                  {by[c.id].length === 0 ? (
                    '— Vacío —'
                  ) : (
                    <ul className="pb-list">
                      {by[c.id].map((x) => (
                        <li key={`${x.med.id}-${x.hhmm}`}>
                          {photos[x.med.id] && <img src={photos[x.med.id]} alt="" className="pb-photo" />}
                          <strong>{pill(x)}</strong> · {x.hhmm}{x.med.instructions ? ` · ${x.med.instructions}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {outside.length > 0 && (
          <section className="rep-section">
            <h3>Fuera del pastillero</h3>
            <p>No van en las cajitas (por ejemplo, gotas o insulina). Se dan a su hora:</p>
            <ul>
              {outside.map((x) => (
                <li key={`${x.med.id}-${x.hhmm}`}>
                  {photos[x.med.id] && <img src={photos[x.med.id]} alt="" className="pb-photo" />}
                  <strong>{pill(x)}</strong> · {x.hhmm}{x.med.instructions ? ` · ${x.med.instructions}` : ''}
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="rep-foot">
          Mañana: antes de las 12:00. Tarde: de 12:00 a 18:00. Noche: desde las 18:00 (salvo que la familia haya elegido otro
          compartimento). Generado por ZuleMom Care con lo registrado en la app.
        </p>
      </article>
    </section>
  );
}
