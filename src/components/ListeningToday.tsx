import { useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { startOfTodayIso } from '../lib/time';
import type { ElderLite } from '../lib/types';

const LABEL: Record<string, { es: string; en: string }> = { FAMILY_VOICE: { es: 'voces de la familia', en: 'family voices' }, BOOK: { es: 'libros', en: 'books' }, AUDIBLE_SUGGESTION: { es: 'Audible', en: 'Audible' } };

/** "Hoy escuchó X minutos". También es el dato que alimentará el resumen diario (TODO). */
export default function ListeningToday({ elder }: { elder: ElderLite }) {
  const { t } = useT();
  const [totals, setTotals] = useState<Record<string, number>>({});

  useEffect(() => {
    getClient()
      .models.ListeningSession.listListeningSessionByElderIdAndStartedAt({
        elderId: elder.id,
        startedAt: { ge: startOfTodayIso() }, // día en America/Mexico_City
      })
      .then(({ data }) => {
        const sums: Record<string, number> = {};
        for (const s of data) sums[s.sourceType ?? 'BOOK'] = (sums[s.sourceType ?? 'BOOK'] ?? 0) + s.durationSec;
        setTotals(sums);
      });
  }, [elder.id]);

  const total = Object.values(totals).reduce((a, b) => a + b, 0);
  if (total === 0) return <p className="empty">{t('Hoy todavía no ha escuchado nada.', 'She has not listened to anything yet today.')}</p>;
  const detail = Object.entries(totals).map(([k, v]) => t(`${Math.max(1, Math.round(v / 60))} min de ${LABEL[k]?.es ?? k}`, `${Math.max(1, Math.round(v / 60))} min of ${LABEL[k]?.en ?? k}`)).join(', ');
  return <p>{t('Hoy escuchó', 'Today she listened to')} <strong>{Math.max(1, Math.round(total / 60))} {t('minutos', 'minutes')}</strong> ({detail}).</p>;
}
