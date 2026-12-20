import type { ReactNode } from 'react';

/**
 * Un campo de formulario con su etiqueta, su ayuda y su error junto al campo. `required` pone el asterisco.
 * `children` recibe lo que hay que poner en el <input>: id, aria-describedby y aria-invalid.
 */
export default function Field({ name, label, required, hint, error, children }: {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid': boolean; 'aria-required'?: boolean }) => ReactNode;
}) {
  const id = `f-${name}`;
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ');
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>
      {children({ id, 'aria-describedby': describedBy || undefined, 'aria-invalid': !!error, ...(required ? { 'aria-required': true } : {}) })}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-err`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}
