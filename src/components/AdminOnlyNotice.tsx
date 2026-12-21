import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import { adminNameOf } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { useRole } from '../lib/roles';
import { useAdmin } from '../lib/useAdmin';
import { useElder } from '../lib/useElder';

/**
 * Lo que ve en Configuración quien no administra el círculo: qué pasa, quién sí puede, y qué puede hacer mientras
 * (sus datos y sus avisos están en Mi cuenta; las fotos, voces y noticias en Familia).
 */
export default function AdminOnlyNotice() {
  const { t } = useT();
  const role = useRole();
  const { elder } = useElder();
  const { adminIdentity } = useAdmin();
  const client = getClient();
  const [name, setName] = useState<string | null>(null);
  const circleId = elder?.careCircleId;
  useEffect(() => {
    if (!circleId || !adminIdentity) return;
    let alive = true;
    void client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: circleId }).then(({ data }) => {
      if (alive) setName(adminNameOf(data, adminIdentity));
    });
    return () => {
      alive = false;
    };
  }, [client, circleId, adminIdentity]);

  return (
    <div className="admin-notice" role="note">
      <p><strong>{t('Solo quien administra este círculo puede cambiar esto.', 'Only whoever manages this circle can change this.')}</strong></p>
      <p>
        {name
          ? t(`Administra este círculo: ${name}. Si algo necesita cambiar (datos de la persona, el equipo, las agencias de respaldo o la tableta), pídaselo.`, `This circle is managed by ${name}. If something needs to change (the person's details, the team, backup agencies or the tablet), ask them.`)
          : t('Si algo necesita cambiar (datos de la persona, el equipo, las agencias de respaldo o la tableta), pídaselo a quien registró a la persona.', "If something needs to change (the person's details, the team, backup agencies or the tablet), ask whoever registered the person.")}
      </p>
      <p>
        {t('Lo que sí puede hacer: ', 'What you can do: ')}
        <Link to="/cuenta">{t('cambiar su nombre y sus avisos', 'change your name and notifications')}</Link>
        {role === 'FAMILY' && (
          <>
            {t(', y en ', ', and in ')}
            <Link to="/familia">{t('Familia', 'Family')}</Link>
            {t(' subir fotos, grabar mensajes de voz y agregar noticias.', ' upload photos, record voice messages and add news.')}
          </>
        )}
      </p>
    </div>
  );
}
