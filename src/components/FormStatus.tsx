/** Resultado de una acción (éxito o error), anunciado a lectores de pantalla. Va arriba, donde se ve. */
export type Result = { kind: 'ok' | 'error'; text: string } | null;

export default function FormStatus({ result }: { result: Result }) {
  if (!result) return <p className="sr-only" role="status" aria-live="polite" />;
  return (
    <p className={`team-status${result.kind === 'error' ? ' is-error' : ''}`} role={result.kind === 'error' ? 'alert' : 'status'} aria-live={result.kind === 'error' ? 'assertive' : 'polite'}>
      {result.kind === 'ok' ? '✓ ' : '⚠ '}{result.text}
    </p>
  );
}
