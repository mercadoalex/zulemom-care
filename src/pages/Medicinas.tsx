/** Lista de medicinas y alta desde foto de receta. */
export default function Medicinas() {
  return (
    <section aria-labelledby="t-medicinas">
      <h1 id="t-medicinas">Medicinas</h1>
      <p>Medicinas activas y horarios.</p>
      {/* TODO: CRUD de Medication. */}
      {/* TODO: subir foto a prescriptions/{entity_id}/ y llamar client.mutations.parsePrescription. */}
      <p className="empty">Aún no hay medicinas registradas.</p>
    </section>
  );
}
