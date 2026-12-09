import { useEffect, useState } from 'react';
import { getCurrentUser } from 'aws-amplify/auth';
import { getClient } from '../lib/client';

type Elder = {
  id: string;
  name: string;
  careCircleId: string;
  familyMembers?: string[] | null;
  caregiverMembers?: string[] | null;
};

const CODE_TTL_MIN = 15;

/** Dashboard familiar: alertas que requieren decisión, resumen diario y vinculación de Alexa. */
export default function Familia() {
  const client = getClient();
  const [elders, setElders] = useState<Elder[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    client.models.Elder.list().then(({ data }) => setElders(data));
  }, [client]);

  // Código de 6 dígitos que Zulemom/cuidador dicta una sola vez a Alexa (sin account linking OAuth).
  async function generateCode(elder: Elder) {
    setError('');
    try {
      await getCurrentUser(); // asegura sesión vigente
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      const code = String(100000 + (buf[0] % 900000));
      const { errors } = await client.models.AlexaLink.create({
        careCircleId: elder.careCircleId,
        elderId: elder.id,
        code,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
        familyMembers: elder.familyMembers,
        caregiverMembers: elder.caregiverMembers,
      });
      if (errors?.length) throw new Error(errors[0].message);
      setCodes((c) => ({ ...c, [elder.id]: code }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el código');
    }
  }

  return (
    <section aria-labelledby="t-familia">
      <h1 id="t-familia">Familia</h1>
      <p>Alertas que necesitan una decisión y el resumen del día.</p>
      {/* TODO: lista de Alert sin resolver (DECISION / URGENT) con acción "Resolver". */}
      {/* TODO: DailySummary del día (generado con client.generations.dailySummary). */}
      <p className="empty">Sin alertas pendientes.</p>

      <h2>Vincular Alexa</h2>
      <p>
        Genere un código y dígalo una vez a Alexa: “Alexa, abre mi cuidadora” y luego “mi código es…”. Vence en{' '}
        {CODE_TTL_MIN} minutos.
      </p>
      {elders.length === 0 && <p className="empty">Primero registre a la persona mayor.</p>}
      {elders.map((e) => (
        <p key={e.id}>
          <button type="button" className="btn" onClick={() => void generateCode(e)}>
            Generar código para {e.name}
          </button>{' '}
          {codes[e.id] && (
            <strong aria-live="polite" className="code">
              {codes[e.id]}
            </strong>
          )}
        </p>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
