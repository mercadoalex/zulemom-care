/** Foto redonda de la persona; sin foto, sus iniciales. Decorativa: el nombre ya está escrito al lado. */
export default function ElderAvatar({ name, url, size = 56 }: { name: string; url?: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  return url ? (
    <img className="elder-avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="elder-avatar elder-avatar-empty" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.4 }}>{initials || '·'}</span>
  );
}
