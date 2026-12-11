import { createContext, useContext } from 'react';
import type { Role } from './roles';

/**
 * Who is using the app. Real mode: filled from the Amplify Authenticator (the role comes from the
 * Cognito groups, see useRole). Demo mode: filled by the role picker.
 */
export type Session = {
  /** Shown in the header and saved as `recordedBy`. */
  displayName?: string;
  /** Cognito sub; links the user to their CareMember (CareMember.cognitoSub). */
  sub?: string;
  /** Login email. */
  email?: string;
  /** Demo mode only: the identity the data rules compare ("sub::username"). Real mode reads it from the ID token. */
  identity?: string;
  signOut?: () => void;
  /** Demo mode only: a fixed role instead of reading Cognito groups. */
  role?: Role;
};

export const SessionContext = createContext<Session>({});
export const useSession = () => useContext(SessionContext);
