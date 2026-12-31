# Jardín de recuerdos

> **Idea de Alejandro Mercado, 31 de diciembre de 2026.** Un lugar para guardar las historias de la vida de la persona que se
> cuida (su boda, un viaje, la primera comunión de la nieta, el pueblo donde creció, el terremoto del 85…) y volver a
> contárselas, con texto, fotos, audio y video, para ayudarla a recordar lo importante. **No es el memorial** y **no es para
> quien ya no está.** Estado: diseño para discutir; no se ha construido nada.

## Para qué sirve (y para qué no)

Recordar su propia historia con apoyos (fotos, objetos, música, relatos) es una práctica conocida en el cuidado de personas con
pérdida de memoria; se llama **terapia de reminiscencia**. La evidencia es honesta pero modesta: una revisión de Cochrane encontró
que puede mejorar **un poco** la calidad de vida, la comunicación y, quizá, el ánimo y la cognición, y que el efecto en las
pruebas de cognición se ve justo después y no semanas más tarde
([Cochrane](https://www.cochrane.org/evidence/CD001120_reminiscence-therapy-dementia)).

Por eso Zulemom lo plantea así, sin prometer más:
- **Sí:** compañía, identidad y conversación. Dar a la familia algo concreto que contarle y recordar con ella.
- **No:** prevenir ni curar una enfermedad, ni diagnosticar, ni evaluar su memoria. Nunca se le hacen preguntas de examen ni se le
  corrige. La app no mide aciertos.

## Qué lo distingue de lo que ya existe

| Ya existe | Es para | El Jardín es distinto porque… |
|---|---|---|
| **Noticias** ("mañana es el cumpleaños de tu sobrina") | Lo inmediato, de hoy | Guarda **historias de toda la vida**, con detalle, y no caducan |
| **Fotos y voces** | Cariño de ahora: fotos para el salvapantallas y mensajes | Cada historia tiene **título, época y personas** y se cuenta completa |
| **Memorial** | Recordar a quien ya no está | Es para **quien está**, para que recuerde su vida mientras tanto |

El propósito debe ser obvio a primera vista: el nombre, el ícono (una planta, no una vela) y una frase fija arriba de la sección:
*"Las historias de su vida, para recordarlas juntos."*

## Qué se guarda: una historia

- **Título** ("Mi boda", "La vida en Monclova", "El temblor del 85").
- **Cuándo** (año o época, aproximado) y **dónde** (opcional).
- **Quiénes aparecen** (nombres de la familia, opcional).
- **El relato**, escrito con las palabras de la familia o de ella.
- **Medios:** fotos, **audio** (su propia voz contando, o la de un familiar) y, más adelante, **video**.
- **Para quién es:** *Solo la familia* o *También para ella*. Hay recuerdos duros (una pérdida, un desastre): la familia decide
  cuáles se le cuentan.

## Cómo se usa

**La familia agrega** (Familia › Jardín de recuerdos): "Agregar un recuerdo", con ayudas para empezar, por etapa de la vida:
*"¿Cómo conoció a su esposo?", "¿Cómo era la casa donde creció?", "¿Qué comida le recuerda a su mamá?"*.

**Ella escucha** (tableta y Echo): por voz, *"cuéntame un recuerdo"* o un botón gigante **"Mis recuerdos"**. La tableta muestra la
foto grande y se lee el relato en voz alta (Polly), o se reproduce el audio grabado. Una historia a la vez, sin prisa, sin examen.

**Ella cuenta** (más adelante, y solo si ella quiere): *"¿Quiere contarme más?"*; si dice que sí, la tableta graba su relato y lo
guarda con su permiso. Sus palabras son lo más valioso del Jardín.

**Estar juntos:** un modo para que la familia se siente con ella a ver y escuchar las historias, el uso que más se parece a la
terapia de reminiscencia.

## Reglas

- **Es de ella.** Se le pregunta si quiere guardar su voz. Si dice que no, o se cansa, se para.
- **Nunca se le corrige ni se le pregunta "¿te acuerdas?".** Se le cuenta, no se le evalúa.
- **Privado por omisión:** solo el círculo. No hay enlace público como en el memorial.
- **Sin diagnóstico ni consejo médico**, como en toda la app. Si la familia nota cambios, la app solo sugiere comentarlo con su médico.
- **Se puede descargar todo:** entra en la copia de datos (ZIP) y se borra con la cuenta.

## Diseño técnico (borrador)

- **Datos:** `MemoryStory` (círculo, persona, título, época, lugar, personas, relato, visibilidad, quién la creó) y sus medios.
  Los medios se guardan en S3 como las fotos y voces de hoy (`media-url`, URL firmadas, carpeta por círculo).
- **Voz:** nueva intención en `voice-brain` ("cuéntame un recuerdo"); Polly lee el relato si no hay audio.
- **Video:** es lo caro (almacenamiento y transferencia). Empezar sin video; después, clips cortos con límite de tamaño.
- **Tableta:** botón "Mis recuerdos"; las historias para ella se cargan como las fotos del salvapantallas.
- **Pruebas:** validación en el servidor (largos, símbolos, visibilidad), permisos (cuidadora solo lee lo que la familia le abra) y
  la copia de datos.

## Por fases

1. **Primera versión:** historias con texto y fotos, lectura en voz alta, botón "Mis recuerdos", ayudas para empezar y visibilidad.
2. **Audio:** grabar su voz y la de la familia; entrar en la copia de datos.
3. **Video** y modo "estar juntos".
4. **Sugerencias suaves** de cuándo contar cuál (por fecha: aniversario, cumpleaños) y, si algún día, una entrevista guiada con IA,
   con las mismas reglas de arriba.

## Cuándo

**Después del 15 de enero.** Para el concurso puede entrar como parte del camino a seguir (es una línea de #social-good), sin
prometer fechas. Antes conviene probar en AWS real lo que ya está construido.

## Preguntas abiertas

- ¿El nombre es "Jardín de recuerdos" o "Mis recuerdos" para ella (más cálido) y "Jardín de recuerdos" para la familia?
- ¿Quién puede agregar: toda la familia, o solo quien administra? (Hoy las noticias las agrega cualquiera de la familia o la cuidadora.)
- ¿Las historias duras se ocultan por omisión? Propuesta: sí, la familia marca explícitamente cuáles se le cuentan.
