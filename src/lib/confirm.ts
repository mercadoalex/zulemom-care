import { createContext, useContext, type ReactNode } from 'react';

/** Lo que pide una confirmación. `irreversible` agrega el aviso "no se puede deshacer"; `danger` pinta el botón en rojo. */
export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  irreversible?: boolean;
};

export type Ask = (opts: ConfirmOptions) => Promise<boolean>;

// Sin proveedor (pruebas), se cae al cuadro nativo del navegador para no dejar la acción sin confirmar.
const fallback: Ask = async (o) => (typeof window !== 'undefined' ? window.confirm(`${o.title}${typeof o.body === 'string' ? `\n${o.body}` : ''}`) : false);

export const ConfirmContext = createContext<Ask>(fallback);

/** `const ask = useConfirm(); if (!(await ask({ title, body, confirmLabel, danger }))) return;` */
export const useConfirm = () => useContext(ConfirmContext);
