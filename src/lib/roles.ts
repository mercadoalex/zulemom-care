import { useEffect, useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';

export type Role = 'FAMILY' | 'CAREGIVER' | 'NONE';

/** Lee el grupo de Cognito del usuario (FAMILY tiene prioridad si pertenece a ambos). */
export function useRole(): Role | undefined {
  const [role, setRole] = useState<Role>();
  useEffect(() => {
    let active = true;
    fetchAuthSession()
      .then((session) => {
        const groups = (session.tokens?.accessToken.payload['cognito:groups'] as string[] | undefined) ?? [];
        if (active) setRole(groups.includes('FAMILY') ? 'FAMILY' : groups.includes('CAREGIVER') ? 'CAREGIVER' : 'NONE');
      })
      .catch(() => active && setRole('NONE'));
    return () => {
      active = false;
    };
  }, []);
  return role;
}
