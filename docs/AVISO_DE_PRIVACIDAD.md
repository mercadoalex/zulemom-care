# Aviso de privacidad

**Estado: versión preliminar.** El texto vive en la página `/privacidad` (`src/pages/Privacidad.tsx`, en español e inglés, sin
iniciar sesión). Se escribió revisándolo contra lo que el código realmente hace con los datos el 1 de enero de 2027. **No es
asesoría legal.**

## Qué dice (resumen)
Quién es responsable; qué datos se guardan (de la persona, del equipo, de quien entra; son datos de salud); para qué se usan
(cuidar, resumen diario con Bedrock, voz, correo y SMS); que no se venden ni hay publicidad ni perfiles; quién los ve (solo el
círculo; el responsable técnico tiene acceso a la cuenta de AWS); con quién se procesan (AWS, Alexa, el navegador de la tableta, un
monitoreo técnico en prueba); que se guardan en EE. UU.; micrófono, fotos y ubicación; el memorial; cuánto tiempo se guarda; los
derechos de acceso, rectificación, cancelación y oposición y cómo ejercerlos; menores y cambios.

## Velas del memorial (qué se guarda)

Verificado en el código (`amplify/functions/memorial-public/logic.ts`, `src/pages/Memorial.tsx`): por cada vela se guarda el día, la hora, el nombre y el lugar **si la persona los escribe** (opcionales, máximo 60 caracteres cada uno; solo los ve la familia en `memorialView`, nunca la página pública), y 16 caracteres de SHA-256 de `memorialId:visitante`, donde "visitante" es un número al azar que el navegador guarda en `zc.visitor`. No se guarda el número original, ni nombre, correo o IP, y la función no los escribe en los registros. Se conservan las últimas 300 velas; el contador sigue sumando. AWS recibe la IP en cada petición (como cualquier sitio); la Function URL no tiene registros de acceso propios configurados. Esto último no se revisó en la cuenta de AWS.

## Lo que falta antes de ofrecer Zulemom Care como servicio a otras familias
1. **Revisión por una persona abogada** (Ley Federal de Protección de Datos Personales en Posesión de los Particulares). No se
   verificaron aquí los requisitos formales del aviso.
2. **Nombre legal y domicilio** de quien es responsable (hoy dice "Alejandro Mercado" y "por completar").
3. **Consentimiento expreso para datos sensibles, registrado.** El aviso dice que quien registra a una persona declara tener su
   autorización, pero la app todavía no lo pide: falta una casilla al registrar ("Tengo la autorización de la persona, o de quien la
   representa, y leí el aviso de privacidad") que quede guardada con la fecha.
4. **Un procedimiento para las solicitudes** de derechos (plazos, quién responde, cómo se identifica a quien pide).
5. **Contrato con los proveedores** y revisión de las condiciones de cada uno (AWS, Amazon Alexa).
6. **Retirar el monitoreo técnico** (Bronto) o declararlo con detalle si se queda.
7. Mantener el texto al día: cada función nueva que toque datos (por ejemplo, el Jardín de recuerdos con audio y video) cambia lo
   que dice, y hay que cambiar también la fecha `UPDATED` de la página.
