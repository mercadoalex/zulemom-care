/** Modo cuidador: botones grandes y alto contraste. */
export default function Hoy() {
  return (
    <section className="hoy" aria-labelledby="t-hoy">
      <h1 id="t-hoy">Hoy</h1>
      <p>Registro rápido de medicina, comida, agua y ánimo.</p>
      {/* TODO: lista de dosis de hoy (DoseEvent PENDING) con botones Tomó / Rechazó. */}
      {/* TODO: botones de registro rápido de CareLog (comida, agua, ánimo, síntoma, nota). */}
      <p className="empty">Aún no hay nada que registrar.</p>
    </section>
  );
}
