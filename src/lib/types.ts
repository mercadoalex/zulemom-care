import { elderDisplayName } from '../../amplify/functions/shared/elder';

export type EmergencyContact = { name: string; relationship?: string | null; phone: string };

/** Persona mayor, con los campos que la UI necesita para crear registros hijos del mismo círculo. */
export type ElderLite = {
  id: string;
  name: string;
  displayName?: string | null;
  fullName?: string | null;
  birthYear?: number | null;
  healthConditions?: string | null;
  allergies?: string | null;
  doctorName?: string | null;
  doctorPhone?: string | null;
  emergencyContacts?: (EmergencyContact | null)[] | null;
  notes?: string | null;
  careCircleId: string;
  familyMembers?: string[] | null;
  caregiverMembers?: string[] | null;
  phoneAllowlistOnly?: boolean | null;
  bpHighSystolic?: number | null;
  bpHighDiastolic?: number | null;
  bpLowSystolic?: number | null;
  bpLowDiastolic?: number | null;
  repositionHours?: number | null;
  diaperHours?: number | null;
  bathEveryDays?: number | null;
  pillbox?: boolean | null;
  address?: 'TU' | 'USTED' | null;
};

/** Miembros que se copian a cada registro hijo (ver docs/ARCHITECTURE.md). */
export const membersOf = (e: ElderLite) => ({
  careCircleId: e.careCircleId,
  elderId: e.id,
  familyMembers: e.familyMembers,
  caregiverMembers: e.caregiverMembers,
});

/** Cómo la app se dirige a la persona mayor (nunca un nombre hardcodeado). */
export const elderName = elderDisplayName;

/** Edad computada a partir del año de nacimiento (o undefined si no está configurado). */
export const elderAge = (e: ElderLite): number | undefined =>
  e.birthYear ? new Date().getFullYear() - e.birthYear : undefined;
