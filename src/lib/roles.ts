import { useEffect, useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { useSession } from './session';

/** TABLET: la cuenta de la tableta de la persona (solo abre su pantalla). */
export type Role = 'FAMILY' | 'CAREGIVER' | 'TABLET' | 'NONE';

/** Reads the user's Cognito group (FAMILY wins if the user is in both). Demo mode: the chosen role. */
export function useRole(): Role | undefined {
  const fixed = useSession().role;
  const [role, setRole] = useState<Role>();
  useEffect(() => {
    if (fixed) return;
    let active = true;
    fetchAuthSession()
      .then((session) => {
        const groups = (session.tokens?.accessToken.payload['cognito:groups'] as string[] | undefined) ?? [];
        if (active) setRole(groups.includes('FAMILY') ? 'FAMILY' : groups.includes('CAREGIVER') ? 'CAREGIVER' : groups.includes('TABLET') ? 'TABLET' : 'NONE');
      })
      .catch(() => active && setRole('NONE'));
    return () => {
      active = false;
    };
  }, [fixed]);
  return fixed ?? role;
}

/** Emoji por rol: decorativo (aria-hidden); el rol siempre va también en texto. */
export const ROLE_EMOJI = { FAMILY: '👨‍👩‍👧', CAREGIVER: '👩‍⚕️', TABLET: '', NONE: '' } as const;
