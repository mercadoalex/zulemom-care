# PLAN_GPU_ZULEMOM: IA abierta en GPU AMD para el SaaS de Zulemom Care

Proyecto: `zulemom-care` (https://github.com/mercadoalex/zulemom-care)
Meta: cambiar el "cerebro" de voz y agregar funciones de IA para el SaaS, con modelos abiertos en GPU AMD. Comparar con NVIDIA.
Estado: borrador para evaluar factibilidad.

## 1. Modelo de negocio

| Quién | Paga | Qué recibe |
|---|---|---|
| Familias | Nada | Todo el cuidado de su familiar |
| Casas hogar y geriátricos | Suscripción | Registro, alertas, reportes e IA para muchos residentes |
| Empresas de cuidadores a domicilio | Suscripción por usuario | Turnos, bitácora, reportes a familias y IA |

Etapas:

| Etapa | Qué se hace | Hablar con clientes |
|---|---|---|
| 1. MVP sólido | Terminar y probar la app con Zulemom | No hace falta |
| 2. Versión SaaS | Varios residentes, panel de institución, IA | Demos informales |
| 3. Piloto | 1 casa hogar o empresa usa la app gratis 2 meses | Sí |

## 2. Cómo funciona la voz hoy

Voz → texto → `voice-brain` → respuesta en texto → voz

| Paso | Quién lo hace hoy |
|---|---|
| 1. Oír y pasar a texto | Alexa (Amazon). En la tableta, por confirmar |
| 2. Entender qué quiere | `voice-brain` con reglas fijas (regex). Bedrock Nova está marcado como pendiente |
| 3. Actuar | Anota la pastilla, avisa a la cuidadora, pone audio |
| 4. Hablar | Amazon Polly, voz es-MX |

Contrato del cerebro (en `amplify/functions/voice-brain/types.ts`):

- Entra: `elderId`, `utterance`, `channel`, `locale`, `intentHint`.
- Sale: `replyText`, `actions[]`, `intent`.

Este contrato separa el cerebro del resto. Es la base del cambio.

## 3. Qué cambia con AMD

| Paso | Cambio |
|---|---|
| 1 (tableta) | Whisper abierto pasa la voz a texto |
| 2 | Un modelo abierto (Llama 3.1 8B o Qwen 2.5 7B) entiende frases libres |
| 4 | Una voz abierta en español sustituye a Polly |

Todo corre en un servidor con GPU AMD, con vLLM. `voice-brain` llama a ese servidor.

Lo que NO cambia: en Alexa, el paso 1 lo hace Amazon.

## 4. Ventajas y límites del cambio

| Ventaja | Por qué |
|---|---|
| Privacidad | Los datos de salud no salen a un servicio externo |
| Costo estable | Pagas el servidor, no cada petición |
| Libertad de modelo | Cambias de modelo sin tocar la app |
| Ajuste fino | Entrenas con tu español y tus casos |
| Más clientes | Una institución pide que los datos se queden en su nube |
| Comparación | Corres lo mismo en AMD y NVIDIA |

Vendor lock-in:

| Pieza | ¿Sigue atada a AWS? |
|---|---|
| Cerebro (`voice-brain`) | No |
| Voz de salida (Polly) | No, con voz abierta |
| Alexa | Sí |
| Base de datos (DynamoDB) | Sí |
| Login (Cognito) | Sí |
| Hosting (Amplify) | Sí |

Costos del cambio:

- Tú operas el servidor de GPU.
- Un modelo abierto puede ser peor que Claude o Nova en español.
- Para una sola familia, las reglas actuales son más baratas.

Decisión de diseño: dejar una opción para elegir el cerebro.

| Valor de `BRAIN_PROVIDER` | Qué usa |
|---|---|
| `rules` | Reglas fijas (hoy) |
| `bedrock` | Bedrock Nova |
| `openai-compatible` | Tu servidor vLLM (AMD o NVIDIA) |

## 5. Lista de funciones de IA para el SaaS

Prioridad: A = primero, B = después, C = más tarde.

| # | Función | Qué hace | Quién la usa | Datos que necesita | Prior. |
|---|---|---|---|---|---|
| 1 | Resumen del turno | Un párrafo por residente: qué pasó, qué comió, qué pastillas | Cuidadora, jefa de turno | `CareLog`, `DoseEvent`, `BedCareEvent` | A |
| 2 | Reporte amable a la familia | Texto cálido y claro con lo importante del día | Familia | `DailySummary` | A |
| 3 | Frases libres de voz | Entiende "me duele aquí" sin reglas fijas | Residente | `utterance` | A |
| 4 | Aviso de cambios | "Comió menos 3 días seguidos", "durmió peor" | Jefa de turno, familia | `VitalReading`, `CareLog` | B |
| 5 | Voz en la tableta | Whisper y voz abierta en es-MX | Residente con poca vista | Audio | B |
| 6 | Entrega de turno | Resumen de lo que debe saber quien llega | Cuidadora entrante | Turno anterior | B |
| 7 | Receta a datos | Lee una receta y crea los medicamentos | Administrador | Foto de receta (`parse-prescription`) | B |
| 8 | Reporte para la institución | Resumen semanal de todos los residentes | Directora | Datos agregados | B |
| 9 | Preguntas en texto | "¿Cómo durmió la señora Ana esta semana?" | Directora, familia | Todos los registros | C |
| 10 | Reporte de cuidadoras (empresas) | Prueba de qué se hizo en cada visita | Empresa de cuidadores | Bitácora de visita | C |

Reglas para todas:

- La IA no diagnostica. Solo resume y avisa.
- Lo grave (caída, falta de aire, sangre) sigue en reglas fijas, no en el modelo.
- Cada resumen muestra de dónde salió cada dato.
- Una persona puede corregir cualquier texto antes de enviarlo.

## 6. Datos para probar

No hay datos de varios residentes. Opciones:

| Opción | Calidad | Esfuerzo |
|---|---|---|
| Datos de ejemplo del modo demo (`npm run dev:demo`) | Baja | Bajo |
| Generar 20 residentes falsos con un script | Media | Medio |
| Datos reales de tu mamá, solo con tu permiso y sin nombre | Alta | Bajo |

Para la prueba: residentes falsos más datos anonimizados de tu mamá. Dilo claro en el reporte.

Privacidad: son datos de salud. En México aplica la ley de datos personales. No subir datos reales a servicios externos.

## 7. Dónde correr

| Opción | Hardware | Costo | Nota |
|---|---|---|---|
| AMD Developer Cloud | MI300X (192 GB) | Créditos del programa AMD | Primera opción |
| GCP | NVIDIA L4 (24 GB) | Bajo, por hora | Para comparar |
| Local | Sin GPU | Cero | Solo pruebas del código |

## 8. Plan de 3 semanas

| Día | Paso | Resultado |
|---|---|---|
| 1 | Unirse al AMD AI Developer Program y pedir créditos | Cuenta activa |
| 2 | Crear MI300X, instalar ROCm y vLLM | `vllm` responde |
| 3 | Servir Llama 3.1 8B | Respuesta en menos de 5 s |
| 4 | Revisar `voice-brain` y hacer el cerebro intercambiable | `BRAIN_PROVIDER` funciona |
| 5 | Conectar `voice-brain` a vLLM | Frases libres funcionan |
| 6 | Probar las reglas graves: no deben depender del modelo | Pruebas en verde |
| 7 | Crear 20 residentes falsos y una semana de registros | `seed-residentes.json` |
| 8 | Función 1: resumen del turno | Primer resumen |
| 9 | Función 2: reporte a la familia | Primer reporte |
| 10 | Medir calidad con 10 resúmenes revisados a mano | Tabla de calidad |
| 11 | Repetir en NVIDIA L4 | Mismas medidas |
| 12 | Tabla AMD contra NVIDIA | Velocidad y costo |
| 13 | Whisper con 5 a 10 voces de adultos mayores, con permiso | Tasa de errores |
| 14 | Función 4: aviso de cambios | Primera alerta |
| 15 | Función 3 en la tableta: frases libres | Prueba con Zulemom |
| 16 | Probar con 1 o 2 cuidadoras reales | Notas de uso |
| 17 | (Opcional) LoRA con frases de mayores | Modelo ajustado |
| 18 | Escribir `REPORTE_FACTIBILIDAD.md` | Reporte |
| 19 | Enviar el proyecto al AMD AI Developer Program | Envío listo |
| 20 | Decidir: seguir, cambiar o parar | Decisión |

## 9. Qué medir

| Medida | AMD MI300X | NVIDIA L4 | Reglas fijas |
|---|---|---|---|
| Frases entendidas bien (de 100) | ? | ? | ? |
| Resúmenes aceptados sin cambios (de 10) | ? | ? | n/a |
| Tiempo por respuesta | ? | ? | ? |
| Costo por 1 000 resúmenes | ? | ? | n/a |
| Errores de Whisper en voces mayores | ? | ? | n/a |
| Pasos para instalar | ? | ? | n/a |
| Errores encontrados | ? | ? | n/a |

## 10. Cuándo decir "sí es viable"

- [ ] El modelo entiende más frases que las reglas fijas.
- [ ] Los resúmenes se aceptan casi sin cambios (8 de 10 o más).
- [ ] Responde en menos de 5 segundos.
- [ ] Cuesta menos que Bedrock por resumen.
- [ ] Las alertas graves siguen funcionando igual (0 fallas).
- [ ] Al menos 2 cuidadoras dicen que lo usarían.
- [ ] El código corre en AMD sin cambios grandes.

Si fallan 3 o más, no es viable ahora.

## 11. Riesgos

| Riesgo | Qué hacer |
|---|---|
| Datos de salud en un servidor propio | Cifrar, no guardar audio, registrar accesos |
| El modelo inventa algo en un resumen | Mostrar fuente y dejar que una persona corrija |
| Whisper falla con voz baja o débil | Probar antes. Mantener botones grandes como plan B |
| Créditos de AMD no alcanzan | Medir uso desde el día 2. Apagar la máquina siempre |
| ROCm falla con algún modelo | Usar imágenes oficiales de vLLM para ROCm |
| La GPU casi no se usa con una sola familia | Probar con residentes falsos en bloque |
| Vender a instituciones es lento | Piloto en etapa 3, no antes |
| Mezclar el proyecto personal con negocio | Mantener la versión familiar gratis y abierta |

## 12. Antes de empezar

- [ ] Leer `amplify/functions/voice-brain/` y ver dónde entra el clasificador.
- [ ] Confirmar cómo la tableta pasa la voz a texto.
- [ ] Crear la rama `feature/gpu-brain`.
- [ ] Poner un tope de gasto en la nube.
- [ ] Revisar los términos de los créditos de AMD.

## 13. Enlaces

- AMD AI Developer Program: https://developer.amd.com/ai-developer-program
- vLLM: https://docs.vllm.ai
- ROCm: https://rocm.docs.amd.com
- Whisper: https://github.com/openai/whisper
