/**
 * Pruebas del análisis de hábitos (shared/insights.ts) y del registro de baño y señales (shared/quicklog.ts):
 * series por día, cada regla con su mínimo de datos, el orden y los avisos. Se llama desde logic-test.ts.
 */
import { daySeries, insights, periodDays, type InsightInput } from '../amplify/functions/shared/insights';
import { logAdvice, logAlert, logLabel } from '../amplify/functions/shared/quicklog';
import { alertKind, smsPhrase } from '../amplify/functions/shared/sms-alert';
import { buildReport, fallbackSummary } from '../amplify/functions/shared/report';
import type { LogIn } from '../amplify/functions/shared/report';
import { mxLocalToUtc, mxNow } from '../amplify/functions/shared/time';
import { bpLimits } from '../amplify/functions/shared/vitals';

type Check = (name: string, ok: boolean, detail?: string) => void;
const NOW = mxLocalToUtc('2026-12-15', '18:00');
/** Instante "d días antes de hoy" a una hora de CDMX. */
const at = (d: number, hhmm = '10:00') => mxLocalToUtc(mxNow(new Date(NOW.getTime() - d * 86_400_000)).ymd, hhmm).toISOString();
const L = (d: number, row: Omit<LogIn, 'createdAt'>, hhmm?: string): LogIn => ({ ...row, createdAt: at(d, hhmm) });
const base = (logs: LogIn[], extra: Partial<InsightInput> = {}): InsightInput => ({ logs, vitals: [], bedcare: [], limits: bpLimits(null), repositionHours: 2, days: 14, now: NOW, ...extra });
const ids = (i: InsightInput) => insights(i).map((x) => x.id);

export function insightsTests(check: Check) {
  // --- Registro de baño y señales
  check('baño: etiquetas legibles', logLabel({ type: 'BOWEL', bowelType: 2, blood: 'ROJA', strain: true }) === 'Evacuación: Dura, con grumos, sangre roja, con esfuerzo' && logLabel({ type: 'SLEEP', sleepHours: 5, sleepQuality: 'INQUIETA' }) === 'Sueño: 4 a 6 h, despertó varias veces' && logLabel({ type: 'SIGN', sign: 'PALIDEZ' }) === 'Señal: Pálida', logLabel({ type: 'BOWEL', bowelType: 2, blood: 'ROJA', strain: true }));
  const black = logAlert('Zulemom', { type: 'BOWEL', bowelType: 4, blood: 'NEGRA' });
  check('baño: evacuación negra es URGENT; sangre roja, ardor, confusión y fiebre son DECISION; falta de aire URGENT',
    black?.severity === 'URGENT' && logAlert('Zulemom', { type: 'BOWEL', blood: 'ROJA' })?.severity === 'DECISION' && logAlert('Zulemom', { type: 'URINE', urine: 'ARDOR' })?.severity === 'DECISION' &&
    logAlert('Zulemom', { type: 'SIGN', sign: 'CONFUSION' })?.severity === 'DECISION' && logAlert('Zulemom', { type: 'SIGN', sign: 'FALTA_AIRE' })?.severity === 'URGENT' &&
    logAlert('Zulemom', { type: 'SIGN', sign: 'CANSANCIO' }) === null && logAlert('Zulemom', { type: 'BOWEL', bowelType: 4, blood: 'NO' }) === null);
  check('sms: frases para baño y señales (la falta de aire usa la de respirar)',
    smsPhrase(black!.reason) === 'evacuacion negra, avisar a su medico hoy' && smsPhrase('Zulemom: sangre roja al evacuar, con esfuerzo (registró Rosa).') === 'sangre roja al evacuar' &&
    alertKind(logAlert('Zulemom', { type: 'SIGN', sign: 'FALTA_AIRE' })!.reason) === 'RESPIRAR' && smsPhrase('Zulemom: tiene fiebre.') === 'tiene fiebre' && smsPhrase('Zulemom: está confundida, más de lo habitual.') === 'esta confundida');
  check('baño: consejo con 911 en la evacuación negra; ninguno si todo está normal', /911/.test(logAdvice({ type: 'BOWEL', blood: 'NEGRA' }) ?? '') && logAdvice({ type: 'BOWEL', blood: 'NO' }) === null);

  // --- Series
  check('series: 7 días terminando hoy (CDMX)', JSON.stringify(periodDays(3, NOW)) === '["2026-12-13","2026-12-14","2026-12-15"]');
  const s = daySeries(base([
    L(1, { type: 'LIQUID', amount: 'VASO' }), L(1, { type: 'LIQUID', amount: 'TAZA' }), L(1, { type: 'WATER' }),
    L(1, { type: 'MEAL', rating: 'BIEN' }), L(1, { type: 'MEAL', rating: 'NO_COMIO' }),
    L(1, { type: 'BOWEL', bowelType: 1, blood: 'ROJA', strain: true }),
  ], { days: 3, vitals: [{ measuredAt: at(1, '09:00'), systolic: 150, diastolic: 85 }, { measuredAt: at(1, '09:10'), systolic: 138, diastolic: 82 }] }));
  const y = s[1];
  check('series: ayer 690 ml (vaso 250 + taza 240 + sin cantidad 200), 1 comida bien y 1 mal, evacuación dura con sangre, la primera presión del día', s.length === 3 && s[2].partial && y.liquidsMl === 690 && y.mealsGood === 1 && y.mealsPoor === 1 && y.hardBowels === 1 && y.blood === 'ROJA' && y.strain && y.sys === 150, JSON.stringify(y));

  // --- Reglas
  const bowelEvery2 = Array.from({ length: 7 }, (_, k) => L(2 * k + 1, { type: 'BOWEL', bowelType: 4, blood: 'NO' }));
  check('reglas: evacuaciones normales cada 2 días: nada que destacar sobre el baño', !ids(base(bowelEvery2)).some((i) => ['sin-evacuar', 'estrenimiento', 'sangre-roja'].includes(i)), ids(base(bowelEvery2)).join());
  const noBowel = base([L(4, { type: 'BOWEL', bowelType: 2, blood: 'NO' }, '09:00'), L(0, { type: 'MEAL', rating: 'BIEN' })]);
  check('reglas: 4 días sin evacuar = rojo, primero de la lista, y no repite "estreñimiento"', insights(noBowel)[0]?.id === 'sin-evacuar' && insights(noBowel)[0].tone === 'red' && /Lleva 4 días/.test(insights(noBowel)[0].title) && !ids(noBowel).includes('estrenimiento'), JSON.stringify(insights(noBowel).map((i) => i.title)));
  // En inglés: las mismas observaciones (mismos ids y tonos), sin español.
  const en = insights({ ...noBowel, lang: 'en' });
  const es = insights(noBowel);
  check('inglés: mismas observaciones que en español, mismos ids y tonos', en.map((i) => i.id + i.tone).join() === es.map((i) => i.id + i.tone).join());
  check('inglés: título, detalle y acciones en inglés', en[0]?.title === '4 days without a bowel movement' && /^According to the records/.test(en[0].detail) && en[0].actions.includes('Offer her fluids throughout the day.') && en[0].actions.at(-1) === 'Talk to her doctor about it.');
  const spanishLeft = en.flatMap((i) => [i.title, i.detail, ...i.actions]).filter((t) => /\b(el|la|los|las|de|con|sin|su|médico|días)\b/i.test(t));
  check('inglés: ningún texto se queda en español (con datos suficientes para varias reglas)', spanishLeft.length === 0, spanishLeft.join(' | '));
  check('inglés: la etiqueta del día va en inglés ("Dec 15") y en español ("15 dic")', daySeries({ ...noBowel, lang: 'en' }).at(-1)?.label === 'Dec 15' && daySeries(noBowel).at(-1)?.label === '15 dic');
  check('reglas: si nunca se registra el baño, se pide registrarlo (no se concluye nada)', ids(base([L(1, { type: 'MEAL', rating: 'BIEN' })])).includes('registrar-bano'));
  const hard = base([L(1, { type: 'BOWEL', bowelType: 2 }), L(2, { type: 'BOWEL', bowelType: 1 })]);
  check('reglas: dos evacuaciones duras = posible estreñimiento (ámbar)', insights(hard).some((i) => i.id === 'estrenimiento' && i.tone === 'yellow'));
  const red = insights(base([L(1, { type: 'BOWEL', bowelType: 2, blood: 'ROJA', strain: true })])).find((i) => i.id === 'sangre-roja');
  check('reglas: sangre roja con esfuerzo menciona hemorroides o fisura, pero pide que lo revise el médico', !!red && red.tone === 'red' && /hemorroides o de una fisura/.test(red.detail) && /no hay que suponer/.test(red.detail));
  check('reglas: evacuación negra en 2 semanas = rojo con 911', insights(base([L(5, { type: 'BOWEL', bowelType: 4, blood: 'NEGRA' })])).some((i) => i.id === 'evacuacion-negra' && i.actions.some((a) => /911/.test(a))));

  // Anemia: necesita al menos 2 señales; con otra pista (comer mal, bajar de peso, sangre) es rojo.
  const one = base([L(2, { type: 'SIGN', sign: 'CANSANCIO' })]);
  check('anemia: una sola señal no basta', !ids(one).includes('anemia'));
  const two = insights(base([L(2, { type: 'SIGN', sign: 'CANSANCIO' }), L(4, { type: 'SIGN', sign: 'PALIDEZ' })])).find((i) => i.id === 'anemia');
  check('anemia: cansancio + palidez = ámbar, pide biometría hemática y aclara que solo un análisis la confirma', two?.tone === 'yellow' && /biometría hemática/.test(two.actions[0]) && /solo se confirma con un análisis de sangre/.test(two.detail), JSON.stringify(two));
  const meals = Array.from({ length: 6 }, (_, k) => L(k + 1, { type: 'MEAL', rating: k % 2 ? 'MAL' : 'NO_COMIO' }));
  const strong = insights(base([L(2, { type: 'SIGN', sign: 'CANSANCIO' }), L(4, { type: 'SIGN', sign: 'MAREO' }), L(3, { type: 'BOWEL', bowelType: 2, blood: 'ROJA' }), ...meals])).find((i) => i.id === 'anemia');
  check('anemia: con señales + comer mal + sangre = rojo, y explica en qué se basa', strong?.tone === 'red' && /comió mal o no comió en 100 %/.test(strong.detail) && /hubo sangre al evacuar/.test(strong.detail), strong?.detail);

  // Líquidos, sueño, comida, ánimo
  const drinks = (d: number, n: number) => Array.from({ length: n }, () => L(d, { type: 'LIQUID', amount: 'VASO' }));
  const dry = insights(base([1, 2, 3, 4].flatMap((d) => drinks(d, 3)))).find((i) => i.id === 'liquidos');
  check('líquidos: 750 ml al día = rojo, con la salvedad de restricción médica', dry?.tone === 'red' && /unos 800 ml/.test(dry.title) && /salvo que su médico/.test(dry.detail), dry?.title);
  check('líquidos: 6 vasos (1.5 L) al día no se marca; con menos de 3 días registrados no se concluye', !ids(base([1, 2, 3].flatMap((d) => drinks(d, 6)))).includes('liquidos') && !ids(base([1, 2].flatMap((d) => drinks(d, 2)))).includes('liquidos'));
  const sleep = insights(base([1, 2, 3, 4].map((d) => L(d, { type: 'SLEEP', sleepHours: 3, sleepQuality: 'MAL' })))).find((i) => i.id === 'sueno');
  check('sueño: 3 h por noche = ámbar, con la referencia de 7 a 8 h', !!sleep && /3 h por noche/.test(sleep.title) && /7 a 8 horas/.test(sleep.detail));
  check('comida: 6 de 6 comidas mal = ámbar; con pérdida de peso = rojo',
    insights(base(meals)).find((i) => i.id === 'comida')?.tone === 'yellow' &&
    insights(base(meals, { vitals: [{ measuredAt: at(28), weightKg: 60 }, { measuredAt: at(1), weightKg: 57 }] })).find((i) => i.id === 'comida')?.tone === 'red');
  check('ánimo: triste 3 de 7 días sugiere compañía y médico', insights(base([1, 3, 5].map((d) => L(d, { type: 'MOOD', moodValue: 'TRISTE' })))).some((i) => i.id === 'animo' && /compañía/.test(i.actions[0])));

  // Presión y postura (con su versión positiva)
  // Un escenario que activa casi todas las reglas: en inglés no debe quedar nada en español.
  const bpAll = (vals: [number, number][]) => vals.map(([sy, di], k) => ({ measuredAt: at(k + 1, '09:00'), systolic: sy, diastolic: di }));
  const turnsAll = (d: number, hhmm: string[]) => hhmm.map((h) => ({ kind: 'POSTURA', position: 'DERECHO', doneAt: at(d, h) }));
  const gapAll = [1, 2, 3].flatMap((d) => turnsAll(d, d === 2 ? ['07:30', '15:30', '21:30'] : ['07:30', '09:30', '11:30', '13:30', '15:30', '17:30']));
  const big = base(
    [
      L(4, { type: 'BOWEL', bowelType: 1, blood: 'NEGRA', strain: true }, '09:00'),
      L(5, { type: 'BOWEL', bowelType: 2, blood: 'ROJA', strain: true }, '09:00'),
      ...[1, 2, 3, 4].flatMap((d) => drinks(d, 3)),
      ...[1, 2, 3, 4].map((d) => L(d, { type: 'URINE', urine: 'OSCURA' })),
      ...[1, 2, 3, 4].map((d) => L(d, { type: 'SLEEP', sleepHours: 3, sleepQuality: 'MAL' })),
      ...[1, 2, 3].map((d) => L(d, { type: 'MOOD', moodValue: 'TRISTE' })),
      L(2, { type: 'SIGN', sign: 'CANSANCIO' }),
      L(4, { type: 'SIGN', sign: 'MAREO' }),
      ...meals,
    ],
    { vitals: [...bpAll([[185, 80], [150, 85], [128, 78], [130, 80], [125, 75]]), { measuredAt: at(28), weightKg: 60 }, { measuredAt: at(1), weightKg: 57 }], bedcare: gapAll },
  );
  const bigEs = insights(big);
  const bigEn = insights({ ...big, lang: 'en' });
  const leftover = bigEn.flatMap((i) => [i.title, i.detail, ...i.actions]).filter((t) => /[áéíóúñ¿¡]|\b(el|la|los|las|de|del|con|sin|su|sus|días?|médico|evacu\w+)\b/i.test(t));
  check('inglés: con casi todas las reglas activas, mismos ids y nada en español', bigEs.length >= 8 && bigEn.map((i) => i.id).join() === bigEs.map((i) => i.id).join() && leftover.length === 0, `${bigEs.map((i) => i.id).join()} | ${leftover.join(' | ')}`);

  const bp = (vals: [number, number][]) => vals.map(([sy, di], k) => ({ measuredAt: at(k + 1, '09:00'), systolic: sy, diastolic: di }));
  check('presión: 2 de 5 días altos = ámbar; uno muy alto = rojo; todos en rango = verde',
    insights(base([], { vitals: bp([[150, 80], [145, 85], [128, 78], [130, 80], [125, 75]]) })).find((i) => i.id === 'presion')?.tone === 'yellow' &&
    insights(base([], { vitals: bp([[185, 80], [128, 78], [130, 80], [125, 75], [126, 76]]) })).find((i) => i.id === 'presion')?.tone === 'red' &&
    insights(base([], { vitals: bp([[128, 78], [130, 80], [125, 75], [126, 76], [124, 74]]) })).some((i) => i.id === 'presion-ok' && i.tone === 'green'));
  const turns = (d: number, hhmm: string[]) => hhmm.map((h) => ({ kind: 'POSTURA', position: 'DERECHO', doneAt: at(d, h) }));
  const good = [1, 2, 3].flatMap((d) => turns(d, ['07:30', '09:30', '11:30', '13:30', '15:30', '17:30', '19:30', '21:30']));
  const gap = [...good.filter((e) => !(e.doneAt === at(2, '11:30') || e.doneAt === at(2, '13:30')))];
  check('postura: al día = verde; un día con 6 h sin cambio = ámbar', insights(base([], { bedcare: good })).some((i) => i.id === 'postura-ok') && insights(base([], { bedcare: gap })).find((i) => i.id === 'postura')?.tone === 'yellow');

  const order = insights(base([L(4, { type: 'BOWEL', bowelType: 2 }, '09:00'), ...[1, 3, 5].map((d) => L(d, { type: 'MOOD', moodValue: 'TRISTE' }))], { vitals: bp([[128, 78], [130, 80], [125, 75], [126, 76], [124, 74]]) }));
  check('orden: rojo, luego ámbar, luego verde', order.map((i) => i.tone).join() === 'red,yellow,green', order.map((i) => `${i.id}:${i.tone}`).join());

  // --- Reporte diario
  const rep = buildReport({ elder: { name: 'Zulemom' }, ymd: '2026-12-14', members: new Map(), medications: [], contacts: [], doses: [], alerts: [], listening: [], calls: [], tvRoutines: [], logs: [L(1, { type: 'SLEEP', sleepHours: 5 }), L(1, { type: 'BOWEL', bowelType: 2, blood: 'ROJA', strain: true }), L(1, { type: 'SIGN', sign: 'PALIDEZ' })] });
  const sum = fallbackSummary(rep);
  check('reporte: sueño, baño y señales; lo importante va en "Para comentar con su médico"', rep.body.lines.length === 3 && rep.body.bowels === 1 && /Para comentar con su médico: evacuación: dura, con grumos, sangre roja, con esfuerzo y señal: pálida\./.test(sum), sum);
}
