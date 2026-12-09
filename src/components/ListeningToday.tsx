import { useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import type { ElderLite } from '../lib/types';

const LABEL: Record<string, string> = { FAMILY_VOICE: 'voces de la familia', BOOK: 'libros', AUDIBLE_SUGGESTION: 'Audible' };

/** "Hoy escuchó X minutos". También es el dato que alimentará el resumen diario (TODO). */
export default function ListeningToday({ elder }: { elder: ElderLite }) {
  const [totals, setTotals] = useState<Record<string, number>>({});

  useEffect(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0); // día local del navegador de la familia
    getClient()
      .models.ListeningSession.listListeningSessionByElderIdAndStartedAt({
        elderId: elder.id,
        startedAt: { ge: start.toISOString() },
      })
      .then(({ data }) => {
        const t: Record<string, number> = {};
        for (const s of data) t[s.sourceType ?? 'BOOK'] = (t[s.sourceType ?? 'BOOK'] ?? 0) + s.durationSec;
        setTotals(t);
      });
  }, [elder.id]);

  const total = Object.values(totals).reduce((a, b) => a + b, 0);
  if (total === 0) return <p className="empty">Hoy todavía no ha escuchado nada.</p>;
  const detail = Object.entries(totals).map(([k, v]) => `${Math.max(1, Math.round(v / 60))} min de ${LABEL[k] ?? k}`).join(', ');
  return <p>Hoy escuchó <strong>{Math.max(1, Math.round(total / 60))} minutos</strong> ({detail}).</p>;
}
