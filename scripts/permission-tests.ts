/** Mensajes amables de permisos (src/lib/friendlyError.ts) y nombre de quien administra el círculo. Se llama desde logic-test.ts. */
import { adminNameOf, friendlyError, isPermissionError } from '../src/lib/friendlyError';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function permissionTests(check: Check) {
  const es = (m?: string) => friendlyError(m, (a) => a);
  const en = (m?: string) => friendlyError(m, (_a, b) => b);
  const admin = 'Solo el administrador del círculo puede hacer este cambio.';
  check('permisos: "Solo el administrador…" dice quién sí puede y qué hacer', /quien administra el círculo/.test(es(admin)) && /Ask that person/.test(en(admin)) && !/administrador del círculo puede hacer/.test(es(admin)));
  check('permisos: "No autorizado" y los rechazos de AppSync se explican', ['No autorizado', 'Not Authorized to access saveElder on type Mutation', 'Unauthorized', 'Access denied'].every((m) => /no tiene permiso/.test(es(m)) && /does not have permission/.test(en(m))));
  check('permisos: "Solo quien subió… o el administrador" se traduce y no suena técnico', /quien lo subió/.test(es('Solo quien subió la foto o el administrador pueden borrarla.')) && /whoever added it/.test(en('Solo quien grabó el mensaje o el administrador pueden borrarlo.')));
  check('errores: red, vacío y desconocido', /conexión/.test(es('Failed to fetch')) && /Error desconocido/.test(es('')) && es('Ese número ya está en la lista.') === 'Ese número ya está en la lista.');
  check('permisos: isPermissionError reconoce los rechazos y no los errores de validación', isPermissionError('No autorizado') && isPermissionError(admin) && !isPermissionError('El nombre es muy corto.') && !isPermissionError(undefined));
  const team = [{ displayName: 'Alejandro', cognitoSub: 'ale-sub' }, { displayName: 'Gaby', cognitoSub: 'gaby-sub' }, { displayName: 'Rosa', cognitoSub: null }];
  check('administrador: se busca en el equipo por sub; sin coincidencia es null', adminNameOf(team, 'ale-sub::ale') === 'Alejandro' && adminNameOf(team, 'gaby-sub') === 'Gaby' && adminNameOf(team, 'otro::x') === null && adminNameOf(team, null) === null);
}
