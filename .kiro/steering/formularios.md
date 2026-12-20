# Regla de UX para todos los formularios

Vale para toda pantalla de Zulemom Care, nueva o existente. Si un formulario no la cumple, se corrige en el mismo cambio.

1. **Todo formulario que agrega o edita datos se abre en una ventana modal** (`src/components/Modal.tsx`), nunca debajo de una lista ni incrustado en la página. Las páginas de ajustes (Datos de la persona, Mi cuenta, registrar a una persona) muestran un resumen o un botón y abren el formulario en la ventana al pulsar "Editar" o "Registrar". Excepciones: buscadores y filtros (no guardan datos) y los campos de captura rápida de Hoy cuando el modal estorbaría el uso (se justifica en el PR).
2. **Se valida antes de enviar** (nunca después): campos obligatorios marcados con `*`, largo máximo, formato (correo, teléfono con +país, hora, año), caracteres permitidos y tipo de dato. El error sale **junto al campo**, con un resumen arriba y el cursor en el primer campo con error. La ayuda de cada campo dice el límite y el formato esperados.
3. **El servidor repite las mismas reglas** (un módulo compartido en `amplify/functions/shared/*-validation.ts`): la pantalla se puede saltar. Cada regla nueva lleva pruebas en `scripts/`.
4. **Al pulsar Guardar siempre hay progreso y resultado:** el botón se bloquea y muestra un indicador ("Guardando…"), y al terminar se dice qué pasó (éxito o error con el motivo), en una región `aria-live`. Nunca dos envíos a la vez.
5. **Los errores del servidor se traducen** con `src/lib/friendlyError.ts`; no se muestra texto técnico.
6. **Español e inglés** en todo texto, y usar los componentes compartidos: `Modal`, `Field`, `SubmitButton`, `FormStatus`.
7. **Accesible:** etiquetas visibles, `aria-invalid` y `aria-describedby` en campos con error, objetivos táctiles de 44 px como mínimo, y que funcione con teclado (Escape cierra, el foco vuelve a quien abrió).
