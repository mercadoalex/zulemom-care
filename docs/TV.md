# Tele y entretenimiento por voz (Fire TV)

Zulemom tiene, o tendrá, un Fire TV junto a su Echo.

## Qué hace Alexa y qué hace nuestra app

| Quién | Qué |
|---|---|
| Alexa (nativo) | Encender y apagar el Fire TV (HDMI-CEC), abrir YouTube, Netflix o Prime Video, buscar, volumen, pausa |
| Familia, en la app de Alexa | Crea **Rutinas**: una frase ("Alexa, quiero ver las noticias") que enciende la tele y abre algo |
| Nuestra app | Guarda las frases, arma el **programa del día**, y **sugiere** la frase a Zulemom en el momento justo |
| Nuestra skill personalizada | **No controla el Fire TV.** Amazon no lo permite para skills personalizadas, así que no se intenta |

La idea: nuestra app no ejecuta la tele; le dice a Zulemom qué frase decir, y es Alexa (la rutina) quien la ejecuta.

## Guía para la familia: crear una Rutina de Alexa

La misma guía está dentro de la app, en `/familia`, sección "Tele". Los nombres de pantallas de la app de Alexa y de los menús de cada tele cambian con la versión y el modelo.

1. **Activar HDMI-CEC en la tele.** Así el Fire TV puede encender la tele y cambiar de entrada.

   | Marca | Nombre de la función |
   |---|---|
   | Samsung | Anynet+ (HDMI-CEC) |
   | LG | SIMPLINK (HDMI-CEC) |
   | Sony | Bravia Sync / Control para HDMI |
   | Otras | Buscar "HDMI-CEC" o "Control HDMI" |

2. **En el Fire TV:** Configuración, Pantalla y sonidos, y activar el control de dispositivos HDMI-CEC.
3. **Comprobar que Alexa lo ve:** en la app de Alexa, Dispositivos, debe aparecer el Fire TV. Probar: "Alexa, enciende el Fire TV".
4. **Crear la rutina:** app de Alexa, Más, Rutinas, "+".
   - *Cuando*: "Tú dices", y la frase **sin** la palabra Alexa. Ejemplo: `quiero ver las noticias`.
   - *Acciones*: (1) Fire TV, encender. (2) Una pausa de unos segundos. (3) Una acción personalizada con lo que debe pasar, por ejemplo `abre YouTube y busca noticias en vivo`.
5. **Probar** la frase completa frente a la tele: "Alexa, quiero ver las noticias".
6. **Registrarla** en `/familia > Tele`, con la **misma frase**, un tipo (noticias, novela, música, película, otro) y, si quieres, hora y días.

### Límites

- **Cable e Izzi:** los canales de cable o de Izzi con su propia caja normalmente no se controlan con Alexa. La caja responde a su propio control remoto. Para televisión en vivo, lo que sí funciona bien es una app del Fire TV (YouTube, canales de noticias en YouTube, Pluto TV y similares).
- Una rutina solo puede hacer lo que Alexa ya sabe hacer. Si "abre YouTube y busca X" no encuentra lo que esperas, ajusta la búsqueda en la rutina.
- Hay que verificar en la tele de Zulemom que HDMI-CEC encienda y apague de verdad. Algunas teles lo hacen solo con ciertas entradas.

## Programa del día

Cada `TvRoutine` puede tener hora (`HH:mm`, en America/Mexico_City) y días de la semana (vacío = todos). La lista "Programa del día" de `/familia` muestra las rutinas activas con hora que aplican hoy, por ejemplo "19:00 su novela".

## Dónde se usa

| Dónde | Qué pasa |
|---|---|
| `/zulemom` | A la hora del programa, texto enorme y voz: "Ya va a empezar tu novela. Di: Alexa, quiero ver mi novela". La voz respeta la regla del primer toque (el navegador no deja sonar audio antes) |
| Alexa, al abrir la skill | Si un programa empieza en los próximos 15 minutos, lo dice |
| `voiceBrain` `BORED_SUGGEST` | "estoy aburrida", "¿qué hago?", "no hay nada que hacer", "quiero ver la tele" |
| `voiceBrain` `ASK_TV_SCHEDULE` | "¿qué hay hoy en la tele?", "¿a qué hora es mi novela?" |

### BORED_SUGGEST

Responde con **una** sugerencia. Arma una lista por prioridad y elige una:

1. Voz de la familia sin escuchar.
2. Programa de tele que toca pronto (en la próxima hora, o que empezó hace menos de 15 minutos).
3. Libro sugerido, o libro libre en progreso.
4. Cualquier rutina de tele registrada.

Rotación: si lo repite en 3 horas, pasa a la siguiente de la lista. Así no le repite siempre lo mismo.

Si es tele, la respuesta termina con la frase exacta: "Puedes decir: Alexa, quiero ver las noticias".

Si no hay nada que sugerir, avisa a la familia con una Alert INFO.

Cada vez registra un `CareLog` de tipo `MOOD` con valor `aburrida`, para que la familia lo vea (el resumen diario aún no está cableado: ver pendientes).

### Prioridades del saludo de Alexa

1. Es hora de una medicina (dosis pendiente en la ventana actual).
2. Voz nueva de la familia ("Sofi te mandó un mensaje. ¿Quieres oírlo?").
3. Programa de tele en los próximos 15 minutos.
4. Libro sugerido.
5. Saludo normal.

Cuando la respuesta pide decir una frase que empieza con "Alexa," (rutina de tele, "Alexa, lee..."), la skill **cierra la sesión**. Así esa frase la atiende Alexa (la rutina o Audible) y no nuestra skill. No se verificó en un Echo real qué hace Alexa si la sesión sigue abierta; cerrar es lo seguro.

## Qué es funcional y qué no

- Funcional (compila, sin desplegar ni probar contra AWS): modelo, formulario, programa del día, anuncios en `/zulemom`, intenciones de voz, saludo de Alexa.
- Stub o pendiente: el resumen diario aún no incluye los registros de ánimo; la zona horaria es fija (America/Mexico_City); el clasificador es por reglas (ver `docs/ARCHITECTURE.md`).

## Fases futuras (no implementadas)

- **Alexa Video Skill API:** permitiría que Alexa trate nuestra app como un proveedor de video ("Alexa, pon <programa> en zulemom-care"). Es una integración distinta, requiere un catálogo de video y revisión de Amazon. No tiene sentido para un hackathon de este tamaño.
- **Control del Fire TV por ADB con Home Assistant (integración `androidtv`):** permitiría abrir apps o cambiar de contenido sin una rutina de Alexa. **No es oficial y es frágil**: requiere activar la depuración ADB en el Fire TV, depende de la red local y de versiones del sistema, y Amazon puede cambiarlo sin aviso. Si se hace, que sea un extra opcional, nunca el único camino.
- Sincronizar el programa del día con una Rutina de Alexa por hora (la API de Rutinas no es pública).

## Tratamiento

Lo que la app o Alexa le dicen a la persona va de **tú** o de **usted**, según el ajuste de cada persona (Configuración › Datos de la persona › Cómo le hablamos). De tú: "Te habla Sofi, tu nieta", "¿Quieres contestar?", "Ya va a empezar tu novela. Di: Alexa, quiero ver mi novela". De usted: "Le habla Sofi, su nieta", "¿Quiere contestar?", "Ya va a empezar su novela. Diga: Alexa, quiero ver mi novela". Los textos para la familia y las cuidadoras van siempre de usted. Si se agrega un mensaje nuevo para ella, hay que escribirlo en las dos formas con `u(tú, usted)` (ver ARCHITECTURE.md, "Tú o usted"); `npm run test:logic` revisa que ninguna respuesta de voz mezcle las formas.
