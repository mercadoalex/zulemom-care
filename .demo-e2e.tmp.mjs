import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:5199';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('dialog', (d) => d.accept());
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ': ' + d : ''}`); };
const text = () => page.evaluate(() => document.body.innerText);
const clickText = async (t) => { const ok = await page.evaluate((t) => { const b = [...document.querySelectorAll('button, a')].find((x) => x.textContent.trim() === t && !x.disabled); if (b) { b.click(); return true; } return false; }, t); if (!ok) throw new Error(`button not found: ${t}`); await new Promise((r) => setTimeout(r, 700)); };
const go = async (p) => { await page.goto(BASE + p, { waitUntil: 'networkidle0' }); await new Promise((r) => setTimeout(r, 800)); };
const shot = (n) => page.screenshot({ path: `/tmp/demo-shots/${n}.png`, fullPage: true });

await go('/');
let t = await text();
check('Role picker shows both choices', t.includes('Entrar como Familia (Alejandro)') && t.includes('Entrar como Cuidadora (María)'));
await shot('01-picker');

await clickText('Entrar como Cuidadora (María)');
await go('/hoy');
t = await text();
check('MODO DEMO banner on /hoy', t.includes('MODO DEMO') && t.includes('María (cuidadora)'));
check('/hoy lists today\'s doses with Tomada/Rechazada', t.includes('Medicinas de hoy') && t.includes('Tomada') && t.includes('Rechazada') && t.includes('Losartán'));
check('/hoy shows today\'s logs from the seed', t.includes('Desayunó avena') && t.includes('Platicó con María'));
await shot('02-hoy-caregiver');
const pendingBefore = (t.match(/Pendiente/g) || []).length;
await clickText('Tomada');
t = await text();
check('Tomada marks the dose and reports it', /Anotado: tomó/.test(t) && (t.match(/Pendiente/g) || []).length === pendingBefore - 1, `${pendingBefore} -> ${(t.match(/Pendiente/g) || []).length}`);
await clickText('Comió');
t = await text();
check('Comió adds a log', /Anotado: comió/.test(t));

await go('/medicinas');
t = await text();
check('/medicinas lists 3 medications (caregiver: read-only)', ['Losartán', 'Metformina', 'Atorvastatina'].every((m) => t.includes(m)) && t.includes('Solo la familia puede'));

await clickText('Cambiar rol');
await clickText('Entrar como Familia (Alejandro)');
await go('/medicinas');
t = await text();
const recetaDisabled = await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Foto de receta'))?.disabled);
check('Family sees Agregar medicina and a disabled "Foto de receta (requiere AWS)"', t.includes('Agregar medicina') && t.includes('Foto de receta (requiere AWS)') && recetaDisabled === true);
await clickText('Agregar medicina');
await page.type('input[required]', 'Vitamina D');
await clickText('Guardar');
t = await text();
check('Creating a medication works', t.includes('Guardado: Vitamina D') && t.includes('Vitamina D'));
await shot('03-medicinas-family');

await go('/familia');
t = await text();
check('/familia shows the 2 seeded alerts with Resolver', t.includes('Decidir') && t.includes('Aviso') && (t.match(/Resolver/g) || []).length >= 2);
check('/familia shows listening minutes, voices, books, TV, contacts and calls', t.includes('Hoy escuchó') && t.includes('Mensaje de Sofi') && t.includes('Cien años de soledad') && t.includes('Programa del día') && t.includes('Dra. López') && /Contestada|Perdida/.test(t));
await shot('04-familia');

await go('/zulemom');
t = await text();
check('MODO DEMO banner on /zulemom', t.includes('MODO DEMO'));
check('/zulemom announces the unheard message from Sofi', t.includes('Sofi le mandó un mensaje'));
await clickText('Escribir una frase');
const say = async (phrase) => {
  await page.click('#z-text', { clickCount: 3 });
  await page.type('#z-text', phrase);
  await clickText('Enviar');
  // Wait until the screen is idle again (reply spoken), up to 25 s.
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Enviar'); return b && !b.disabled; }, { timeout: 25000 });
  return page.evaluate(() => document.querySelector('.z-message')?.textContent ?? '');
};
const r1 = await say('ya me tomé la pastilla');
check('"ya me tomé la pastilla" (real voice-brain logic)', /Ya anoté que tomó/.test(r1) || /No encuentro ninguna pastilla/.test(r1), r1);
const r2 = await say('me duele mucho el pecho');
check('"me duele mucho el pecho" -> urgent reply', /Ya avisé a su familia ahora mismo/.test(r2), r2);
const r3 = await say('quiero oír a mis nietas');
check('"quiero oír a mis nietas" -> Le habla Sofi', /Le habla Sofi, su nieta/.test(r3), r3);
const r4 = await say('estoy aburrida');
check('"estoy aburrida" -> one suggestion', r4.length > 10 && !/No le entendí|Perdón/.test(r4), r4);
const r5 = await say('¿qué hay hoy en la tele?');
check('"¿qué hay hoy en la tele?" -> program', /Hoy tiene:/.test(r5), r5);
await shot('05-zulemom');

await go('/familia');
t = await text();
check('The chest-pain alert now shows in /familia as Urgente', t.includes('Urgente') && t.includes('me duele mucho el pecho'));

await page.reload({ waitUntil: 'networkidle0' }); await new Promise((r) => setTimeout(r, 800));
t = await text();
check('State persists across reload (localStorage)', t.includes('Urgente'));
await clickText('Reiniciar demo');
await new Promise((r) => setTimeout(r, 1500));
await go('/familia');
t = await text();
check('Reiniciar demo restores the seed (no urgent alert)', !t.includes('Urgente') && t.includes('Decidir'));

const real = errors.filter((e) => !/favicon|speechSynthesis|NotAllowedError|play\(\)/i.test(e));
check('No page errors', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`\n${pass} PASS, ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
