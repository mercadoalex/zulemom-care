# Análisis de hábitos (spike)

Qué puede y qué no puede decir la app a partir de lo que registran la cuidadora y la familia. El código está en `amplify/functions/shared/insights.ts`, la pantalla en `/analisis` y las pruebas en `scripts/insights-tests.ts`.

## Principio

La app **no diagnostica**. Una anemia se confirma con un análisis de sangre y unas hemorroides con una exploración médica. Lo que sí puede hacer:

1. Juntar en un solo lugar señales que sueltas pasan desapercibidas, por ejemplo cansancio, palidez y comer poco en la misma semana.
2. Decir en qué se basa cada observación ("según lo registrado") y qué hacer.
3. Recomendar consultar al médico y llevar los datos a la consulta.

Cada regla pide un mínimo de datos. Con pocos registros no se concluye nada y la app pide registrar más. Las reglas son explícitas y deterministas, sin IA, para que la familia y el médico puedan revisarlas.

## Qué se registra (nuevo en el registro rápido de `/hoy`)

| Registro | Opciones | Por qué |
|---|---|---|
| Sueño de anoche | menos de 4 h, 4 a 6, 6 a 8, más de 8; durmió bien, despertó varias veces, casi no durmió | Referencia de 7 a 8 h para mayores de 65 |
| Evacuación | Escala de Bristol en palabras sencillas; sin sangre, sangre roja o negra; con esfuerzo | Estreñimiento, sangrado |
| Orina | normal, poca u oscura, con ardor o mal olor | Hidratación, posible infección |
| Señales | muy cansada, pálida, mareada, le falta el aire, confundida, con fiebre | Se comentan con el médico |

## Reglas

| Observación | Cuándo aparece | Tono |
|---|---|---|
| Días sin evacuar | 3 días o más desde la última evacuación registrada (solo si se registra el baño) | Rojo |
| Posible estreñimiento | 2 o más evacuaciones duras (Bristol 1 a 2) en 2 semanas, o menos de 3 en 7 días | Ámbar |
| Sangre roja al evacuar | Al menos 1 vez en 2 semanas. Con heces duras o esfuerzo menciona hemorroides o fisura, pero siempre pide revisión médica | Rojo |
| Evacuación negra | Al menos 1 vez en 2 semanas. Puede ser sangrado digestivo; también la causan el hierro y el subsalicilato de bismuto | Rojo, 911 si hay mareo o palidez |
| Señales que pueden tener relación con anemia | 2 o más de cansancio, palidez, mareo o falta de aire en 2 semanas. Es rojo si además comió mal en 40 % de las comidas o más, bajó 3 % de peso en un mes o hubo sangre | Ámbar o rojo |
| Pocos líquidos | Promedio de 7 días menor a 1.5 L (rojo si es menor a 1 L), o 2 o más veces orina oscura. Mínimo 3 días con líquidos | Ámbar o rojo |
| Duerme poco | Promedio menor a 5 h o 3 noches casi sin dormir, con al menos 3 noches registradas | Ámbar |
| Come poco | 40 % o más de las comidas mal o nada en 7 días, con al menos 5 comidas. Rojo si además bajó de peso | Ámbar o rojo |
| Ánimo | Triste o inquieta 3 de 7 días | Ámbar |
| Presión | 30 % o más de los días fuera de los límites, o algún día muy alta o muy baja. Mínimo 5 días | Ámbar o rojo; verde si está en rango |
| Postura | Días con un hueco mayor a las horas configuradas + 1 | Ámbar o rojo; verde si está al día |

Los líquidos se calculan por cantidad: ½ vaso = 125 ml, vaso = 250 ml, taza = 240 ml, lata = 300 ml y sin cantidad = 200 ml. Es aproximado y la pantalla lo dice.

## Avisos inmediatos (al registrar, no en el análisis)

Usan la misma alerta y SMS que el resto de la app (`shared/quicklog.ts` `logAlert`):

- **URGENT:** evacuación negra; le falta el aire.
- **DECISION:** sangre roja al evacuar; orina con ardor; confusión; fiebre.

## Fuentes consultadas

- **Escala de Bristol:** los tipos 1 y 2 indican estreñimiento y los 6 y 7 diarrea. Se debe consultar si hay sangre o heces negras. Fuentes: [Cleveland Clinic](https://my.clevelandclinic.org/health/articles/bristol-stool-chart) y [Orlando Health](https://www.orlandohealth.com/services/digestive-health-institute/content-hub/decoding-the-poo-in-your-loo).
- **Heces negras:** pueden indicar sangrado digestivo y también aparecen tras tomar bismuto. Fuente: [Orlando Health](https://www.orlandohealth.com/services/cancer-institute/content-hub/what-your-poop-is-telling-you).
- **Hemorroides:** el estreñimiento y el esfuerzo al evacuar aumentan el riesgo. El manejo inicial es fibra, líquidos y evitar el esfuerzo. Fuentes: [Merck Manual](https://www.merckmanuals.com/professional/gastrointestinal-disorders/anorectal-disorders/hemorrhoids) y [guía ASCRS resumida por AAFP](https://www.aafp.org/afp/2025/1200/practice-guidelines-hemorrhoids).
- **Sangrado rectal:** no se debe suponer que viene de hemorroides hasta descartar otras causas. Fuente: [Medscape](https://emedicine.medscape.com/article/184704-workup).
- **Anemia:** los síntomas (cansancio, debilidad, mareo, palidez, falta de aire) varían mucho entre personas. A menudo no da síntomas y se detecta en un análisis. El estudio inicial es la biometría hemática. Fuentes: [NCBI Bookshelf](https://www.ncbi.nlm.nih.gov/books/NBK499905), [Merck Manual](https://www.merckmanuals.com/professional/hematology/approach-to-the-patient-with-anemia/evaluation-of-anemia) y [Banner Health](https://www.bannerhealth.com/healthcareblog/teach-me/signs-and-treatment-of-anemia-in-older-adults). Esta última aclara que el cansancio nuevo o que empeora no es normal con la edad.
- **Deshidratación en personas mayores:** es frecuente. Las señales son boca seca, cansancio, orina oscura, mareo y orinar menos. Fuentes: [Healthline](https://www.healthline.com/health/symptoms-of-dehydration-in-elderly/) y [US News](https://health.usnews.com/health-care/patient-advice/articles/what-older-adults-need-to-know-about-hydration). La meta de 1.5 L es orientativa y no aplica si el médico indicó restricción de líquidos.
- **Sueño:** la National Sleep Foundation recomienda de 7 a 8 horas para mayores de 65. Fuente: [NSF](https://www.thensf.org/how-many-hours-of-sleep-do-you-really-need/).
- **Presión arterial:** guía AHA/ACC 2025 (ver la sección "Signos vitales" en `ARCHITECTURE.md`).

El contenido de las fuentes se parafraseó y no se citó textualmente.

## Límites conocidos

- La calidad del análisis depende de que se registre. Un día sin registrar no es un día sin comer ni sin evacuar, y las reglas lo tratan así.
- Los umbrales son generales. Su médico puede indicar otros (líquidos, presión, frecuencia de postura). Hoy solo la presión y la postura se configuran por persona.
- No se usa IA para estas observaciones. Si en el futuro se agrega un resumen con IA, debe seguir el prompt de `summary-prompt.ts`: sin diagnósticos y sin inventar datos.
