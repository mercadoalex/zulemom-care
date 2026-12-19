import { useState } from 'react';
import { exportCircleData, type ExportResult } from '../lib/exportData';
import { useT } from '../lib/i18n';
import { type ElderLite } from '../lib/types';
import Icon from './Icon';

const mb = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/**
 * "Descargar una copia de tus datos" (Configuración › Administrador, solo el administrador). Un ZIP con todo lo del círculo:
 * tablas que abre Excel, un datos.json completo y las fotos y voces. Se arma en el navegador (ver lib/exportData.ts).
 * Conviene hacerla antes de eliminar la cuenta, que no se puede deshacer.
 */
export default function ExportData({ elder }: { elder: ElderLite }) {
  const { t, lang } = useT();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setResult(null);
    setError('');
    try {
      const r = await exportCircleData(elder.careCircleId, lang, (p) =>
        setProgress(p.step === 'datos' ? t(`Reuniendo los datos… ${p.done} de ${p.total}`, `Gathering the data… ${p.done} of ${p.total}`) : t(`Bajando fotos y voces… ${p.done} de ${p.total}`, `Downloading photos and voices… ${p.done} of ${p.total}`)),
      );
      setResult(r);
    } catch (e) {
      setError(`${t('No se pudo armar la copia', 'Could not build the copy')}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  return (
    <div className="ui-card cfg-export">
      <h3><Icon name="list" size={22} /> {t('Descargar una copia de tus datos', 'Download a copy of your data')}</h3>
      <p>
        {t(
          'Un archivo ZIP con todo lo de la familia: las tablas de medicinas, tomas, presión y peso, bitácora, cuidados, alertas, equipo e historial (se abren con Excel o Google Sheets), un archivo completo con todos los datos y las fotos y mensajes de voz.',
          "A ZIP file with everything of the family's: tables of medications, doses, blood pressure and weight, log, care, alerts, team and history (they open in Excel or Google Sheets), one complete file with all the data, and the photos and voice messages.",
        )}
      </p>
      <p className="cfg-hint">
        {t(
          'Incluye datos de salud y teléfonos: guárdalo en un lugar privado. No incluye contraseñas ni claves. Se arma en tu navegador; con muchas fotos y voces puede tardar un par de minutos.',
          'It includes health data and phone numbers: keep it somewhere private. It does not include passwords or keys. It is built in your browser; with many photos and voices it may take a couple of minutes.',
        )}
      </p>
      <p>
        <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void run()}>
          <Icon name="list" size={18} /> {busy ? t('Armando la copia…', 'Building the copy…') : t('Descargar copia', 'Download copy')}
        </button>
      </p>
      <p role="status" aria-live="polite">{progress}</p>
      {result && (
        <p role="status">
          {t(`Listo: ${result.fileName} (${mb(result.bytes)}, ${result.files} archivos de fotos y voces).`, `Done: ${result.fileName} (${mb(result.bytes)}, ${result.files} photo and voice files).`)}
          {result.failed.length > 0 && ` ${t(`No se pudieron bajar ${result.failed.length}; quedan anotados en el LEEME.`, `${result.failed.length} could not be downloaded; they are listed in the README.`)}`}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
