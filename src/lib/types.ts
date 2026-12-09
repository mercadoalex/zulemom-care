/** Persona mayor, con los campos que la UI necesita para crear registros hijos del mismo círculo. */
export type ElderLite = {
  id: string;
  name: string;
  careCircleId: string;
  familyMembers?: string[] | null;
  caregiverMembers?: string[] | null;
  phoneAllowlistOnly?: boolean | null;
};

/** Miembros que se copian a cada registro hijo (ver docs/ARCHITECTURE.md). */
export const membersOf = (e: ElderLite) => ({
  careCircleId: e.careCircleId,
  elderId: e.id,
  familyMembers: e.familyMembers,
  caregiverMembers: e.caregiverMembers,
});
