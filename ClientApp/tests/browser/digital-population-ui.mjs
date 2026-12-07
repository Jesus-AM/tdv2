import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const origin = process.env.TDV2_BROWSER_ORIGIN, key = process.env.TDV2_BROWSER_KEY, artifacts = process.env.TDV2_BROWSER_ARTIFACTS;
if (!origin?.startsWith('https://127.0.0.1:') || !key || !artifacts) throw new Error('Sólo entorno aislado.');
const mode = process.env.TDV2_DIGITAL_VITE === '1' ? 'development' : process.env.TDV2_TEST_PUBLISHED_ROOT ? 'published' : 'compiled';
const base = '/competencias-digitales', report = { mode, syntheticSources: true, realPostgreSql: true, checks: [], colors: [], errors: [], developmentHmrUnavailable: 0 };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
await context.routeWebSocket('**/*', socket => {
    if (new URL(socket.url()).host !== new URL(origin).host) socket.close();
    else socket.connectToServer();
});
await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/connect') {
        const response = await route.fetch({ maxRedirects: 0 }), headers = response.headers();
        if (headers.location?.startsWith('https://login.microsoftonline.com/')) headers.location = `${origin}/connect?code=synthetic-code&state=${encodeURIComponent(new URL(headers.location).searchParams.get('state'))}`;
        return route.fulfill({ response, headers });
    }
    return route.continue();
});
const page = await context.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => {
    // Vite configura HMR para localhost:7136; el host sintético usa un puerto efímero
    // y bloquea otros orígenes. No se prueba HMR ni se cambia la configuración del desarrollador.
    if (mode === 'development' && e.message === 'WebSocket closed without opened.' && e.stack?.includes('@vite/client')) report.developmentHmrUnavailable++;
    else report.errors.push(e.message);
});
const control = async name => { const r = await context.request.post(origin + '/__digitalfixture/' + name, { headers: { 'X-Fixture-Key': key } }); assert.equal(r.status(), 200); return r.json(); };
const survey = async () => { const r = await context.request.get(origin + base + '/api/encuesta'); assert.equal(r.status(), 200); return r.json(); };
const api = async (method, route, data) => { const csrf = await (await context.request.get(origin + '/session/csrf')).json(); const r = await context.request.fetch(origin + base + route, { method, data, headers: { 'X-CSRF-TOKEN': csrf.token, 'X-TDV2-Context': 'own' } }); assert.equal(r.status(), 200); return r.json(); };
const check = async (name, work, progress = false) => {
    if (process.env.TDV2_DIGITAL_PROGRESS_ONLY === '1' && !progress) return;
    await work(); report.checks.push(name); console.log('POPULATION UI PASS ' + name);
};
const shot = async (name, fullPage = true) => { await page.evaluate(async () => { await document.fonts.ready; }); await page.screenshot({ path: path.join(artifacts, `${mode}-${name}.png`), fullPage }); };
async function verifyUnitDetailScroll(cells) {
    const region = page.getByRole('region', { name: 'Detalle jerárquico de unidades' });
    const rows = region.locator('tbody tr');
    const search = page.getByRole('textbox', { name: 'Buscar área por clave o nombre' });
    const header = region.getByRole('columnheader').first();
    const footer = page.getByRole('contentinfo');
    const scrollTop = () => region.evaluate(el => el.scrollTop);
    const checkPageEnd = async () => {
        const gap = await footer.evaluate(el => {
            window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: 'instant' });
            return window.innerHeight - el.getBoundingClientRect().bottom;
        });
        assert(Math.abs(gap) <= 1, `Pie UACJ a ${page.viewportSize().width}px con ${await rows.count()} unidades: ${gap}px de diferencia con el final de la página`);
        return gap;
    };
    const rowCount = await rows.count();
    assert(rowCount >= 24);
    for (const mobile of [false, true]) {
        await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 });
        const manyGap = await checkPageEnd();
        await search.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 150));
        const box = await region.boundingBox();
        const searchY = (await search.boundingBox()).y;
        const last = rows.last();
        const firstY = (await rows.first().boundingBox()).y;
        const headerY = mobile ? 0 : (await header.boundingBox()).y;
        const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
        const touch = mobile ? await context.newCDPSession(page) : null;
        const swipe = async (start, distance) => {
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
            for (let i = 1; i <= 6; i++) {
                await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(start - distance * i / 6) }] });
            }
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        };
        let offset;
        try {
            if (touch) {
                await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
                await swipe(y, 120);
            } else {
                await page.mouse.move(x, y);
                await page.mouse.wheel(0, 240);
            }
            await expect.poll(scrollTop).toBeGreaterThan(0);
            offset = await scrollTop();
            assert((await rows.first().boundingBox()).y < firstY);
            assert.equal((await search.boundingBox()).y, searchY);
            await expect(search).toBeInViewport({ ratio: 1 });
            if (touch) {
                await region.scrollIntoViewIfNeeded();
                const visibleTable = await region.boundingBox();
                const start = visibleTable.y + visibleTable.height - 12;
                for (let i = 0; i < rowCount * 2; i++) {
                    if (await region.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop <= 1)) break;
                    await swipe(start, visibleTable.height - 24);
                }
            } else {
                assert(Math.abs((await header.boundingBox()).y - headerY) <= 1);
                await expect(header).toBeInViewport({ ratio: 1 });
                await search.press('Tab');
                await expect(region).toBeFocused();
                await page.keyboard.press('End');
            }
            await expect(last.getByRole('rowheader')).toBeInViewport({ ratio: 0.99 });
            await expect(last.locator('td').last()).toBeInViewport({ ratio: 0.99 });
        } finally {
            if (touch) {
                await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
                await touch.detach();
            }
        }
        await search.fill('Detalle sintético');
        await expect(rows).toHaveCount(1);
        await expect(rows.first().locator('td')).toHaveText(cells);
        const short = await region.boundingBox();
        assert(short.height < box.height, `Altura de una unidad ${short.height}px, con ${rowCount} unidades ${box.height}px`);
        await region.scrollIntoViewIfNeeded();
        await expect(rows.first().getByRole('rowheader')).toBeInViewport({ ratio: 0.99 });
        await expect(rows.first().locator('td').last()).toBeInViewport({ ratio: 0.99 });
        const singleGap = await checkPageEnd();
        await search.fill('UR sin coincidencia sintética');
        await expect(rows).toHaveCount(0);
        await expect(page.getByText('No hay unidades que coincidan con la búsqueda.', { exact: true })).toBeVisible();
        const emptyGap = await checkPageEnd();
        (report.unitScroll ??= []).push({ input: mobile ? 'touch' : 'wheel+End', rowCount, offset, rowsHeight: box.height, singleHeight: short.height,
            footerGap: { many: manyGap, single: singleGap, empty: emptyGap } });
        await search.fill('');
        await expect(rows).toHaveCount(rowCount);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log('POPULATION UI PASS última UR con teclado y gesto táctil, pie UACJ con muchas unidades, una y ninguna');
}
const save = async () => { const done = page.waitForResponse(r => r.url().endsWith('/api/encuesta/guardar') && r.request().method() === 'POST'); await page.getByRole('button', { name: 'Guardar avance', exact: true }).click(); assert.equal((await done).status(), 200); await expect(page.locator('.cd-save-status')).toHaveText('Avance guardado'); };
try {
    await page.goto(origin + '/connect?returnUrl=' + encodeURIComponent(base + '/avance-dependencia'));
    // Arranque frío de Vite durante otras pruebas SQL: no es un tiempo de captura/autoguardado.
    await expect(page.locator('.cd-site')).toBeVisible({ timeout: 30000 });
    await check('tarjetas contra API al cambiar nivel, aplicar una UR y restablecer el padrón de 113', async () => {
        const checkCards = async (query, expected) => {
            const response = await context.request.get(origin + base + '/api/avance' + query);
            assert.equal(response.status(), 200);
            const { summary: s } = await response.json();
            assert.deepEqual([s.target, s.completed, s.inProgress, s.notStarted], expected);
            const decimal = n => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
            await expect(page.locator('.cd-kpis').first().locator('strong')).toHaveText([...expected.map(String), decimal(s.participation) + ' %']);
            const score = page.getByRole('heading', { name: 'Puntaje promedio de conocimientos digitales' }).locator('..');
            await expect(score.locator('strong')).toHaveText(decimal(s.knowledge.score) + ' / 100');
            await expect(score.locator('p')).toHaveText('Calculado con ' + s.knowledge.evaluated + ' encuestas finalizadas con puntaje');
            const cards = page.locator('.cd-kpis').first();
            const box = await cards.boundingBox();
            assert((await score.boundingBox()).y >= box.y + box.height - 1);
            (report.participation ??= []).push({ query, target: s.target, completed: s.completed, inProgress: s.inProgress,
                notStarted: s.notStarted, participation: s.participation, knowledge: s.knowledge, cards: await cards.locator('strong').allTextContents() });
        };
        const global = [113,35,11,67];
        await checkCards('', global);
        await expect(page.locator('.cd-kpis').first()).toContainText('30.97 %');
        const level = page.getByRole('combobox', { name: 'Nivel de UR' });
        await level.click(); await page.getByRole('option', { name: '3', exact: true }).click();
        await page.getByRole('button', { name: 'Aplicar filtros' }).click(); await page.waitForURL('**/avance-dependencia?level=3');
        await checkCards('?level=3', global);
        await level.click(); await page.getByRole('option', { name: '2', exact: true }).click();
        await page.getByRole('combobox', { name: 'Unidad responsable', exact: true }).click();
        await page.getByRole('option').filter({ hasText: 'sintética A' }).first().click();
        await page.getByRole('button', { name: 'Aplicar filtros' }).click(); await page.waitForURL('**/avance-dependencia?unit=A&level=2');
        await checkCards('?unit=A&level=2', [10,6,2,2]);
        await page.getByRole('button', { name: 'Restablecer filtros' }).click(); await page.waitForURL('**/avance-dependencia');
        await checkCards('', global);
    }, true);
    await check('población 10 = 6 + 2 + 2; indicadores y tabla, filtros sin nivel 1 ni N', async () => {
        const data = await (await context.request.get(origin + base + '/api/avance?unit=A&level=2')).json();
        assert.equal(data.summary.target, 10); assert.equal(data.summary.completed, 6); assert.equal(data.summary.inProgress, 2); assert.equal(data.summary.notStarted, 2); assert.equal(data.summary.participation, 60);
        assert(!data.levels.includes(1)); assert(!data.options.some(u => ['ROOT', 'A3'].includes(u.id)));
        const level3 = await (await context.request.get(origin + base + '/api/avance?unit=A&level=3')).json();
        assert.equal(level3.summary.target, 10); assert(level3.units.some(u => u.id === 'A3'));
        const historical3 = await (await context.request.get(origin + base + '/api/resultados?unit=A&level=3')).json();
        // Seis de la población actual más el histórico sintético sin acceso vigente.
        assert.equal(historical3.summary.completed, 7);
        await page.goto(origin + base + '/avance-dependencia?unit=A&level=2');
        await expect(page.locator('.cd-participation-table')).toContainText('60 %');
        await expect(page.locator('main')).not.toContainText(/Rama|directas|Sin meta completa/);
        for (const width of [1440, 900, 390]) {
            await page.setViewportSize({ width, height: 950 }); await shot(`avance-${width}`);
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
    }, true);
    await check('colores calculados, dos filas, logotipo blanco, cuenta y foco con cinco y dos módulos', async () => {
        for (const role of ['admin', 'participant']) {
            await control(role); await page.goto(origin + base);
            const nav = page.getByRole('navigation', { name: 'Módulos de Competencias digitales' }); await expect(nav.getByRole('button')).toHaveCount(role === 'admin' ? 5 : 2);
            for (const width of [1440, 900, 390]) {
                await page.setViewportSize({ width, height: 950 });
                const styles = await page.evaluate(() => {
                    const nav = document.querySelector('.cd-nav'), header = document.querySelector('.cd-header'), footer = document.querySelector('.cd-footer');
                    const css = e => ({ background: getComputedStyle(e).backgroundColor, image: getComputedStyle(e).backgroundImage, opacity: getComputedStyle(e).opacity });
                    return { nav: css(nav), header: css(header), footer: css(footer), font: getComputedStyle(nav).fontFamily, overflow: document.documentElement.scrollWidth > innerWidth + 1, logo: document.querySelector('.cd-header img')?.getAttribute('src') };
                });
                for (const element of [styles.nav, styles.header, styles.footer]) { assert.equal(element.background, 'rgb(33, 52, 85)'); assert.equal(element.image, 'none'); assert.equal(element.opacity, '1'); }
                assert.match(styles.font, /Noto Sans/); assert.match(styles.logo, /transformacion-digital-blanco\.svg/); assert(!styles.overflow);
                await nav.getByRole('button').first().focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); await expect(nav.getByRole('button').first()).toBeFocused();
                const focus = await nav.getByRole('button').first().evaluate(e => ({ style: getComputedStyle(e).outlineStyle, color: getComputedStyle(e).color })); assert.notEqual(focus.style, 'none'); assert.equal(focus.color, 'rgb(255, 255, 255)');
                report.colors.push({ role, width, ...styles, focus }); await shot(`nav-${role}-${width}`);
                await page.getByRole('button', { name: 'Abrir menú de usuario' }).click(); await expect(page.getByRole('menu')).toContainText('Persona sintética'); await page.keyboard.press('Escape');
                const footer = page.locator('.cd-footer'); await footer.scrollIntoViewIfNeeded();
                await page.screenshot({ path: path.join(artifacts, `${mode}-footer-${role}-${width}.png`) });
            }
        }
        await control('admin');
    });
    await check('adscripción sin UR conserva el total global y las cifras ubicadas de la rama', async () => {
        await control('population-unavailable'); await page.goto(origin + base + '/avance-dependencia');
        await expect(page.locator('.cd-kpis').first().locator('strong')).toHaveText(['113','35','11','67','30.97 %']);
        await page.goto(origin + base + '/avance-dependencia?unit=A');
        await expect(page.locator('.cd-kpis').first().locator('strong')).toHaveText(['9','6','2','1','66.67 %']); await shot('adscripcion-sin-ur');
        await control('population-available'); await page.goto(origin + base + '/avance-dependencia?unit=B'); await expect(page.getByText('No hay personas que deban responder dentro del conjunto consultado.')).toBeVisible();
        await expect(page.getByTitle('Sin encuestas finalizadas con puntaje de conocimientos digitales').first()).toBeVisible(); await shot('sin-poblacion');
    }, true);
    await check('Inicial masivo sólo pendientes de categoría, preserva parcial/NA; guardado coordinado y recarga', async () => {
        let s = await survey(); await api('POST', '/api/aviso', { generation: s.generation, version: s.instrument.notice.version }); s = await survey();
        const profile = Object.fromEntries(s.instrument.profile.map(f => [f.id, f.multiple ? [f.options[0]] : f.options[0]]));
        s = await api('PUT', '/api/encuesta', { version: s.version, generation: s.generation, profile, answers: s.answers });
        await page.goto(origin + base + '/encuesta'); await expect(page.locator('.cd-block h2')).toHaveText('Microsoft 365');
        const block = s.instrument.modules[0], tools = block.tools.filter(t => !t.opt && !t.doc), category = tools[0].cat, grouped = tools.filter(t => t.cat === category);
        assert(grouped.length >= 3);
        await page.locator(`#${grouped[0].id} input[type=radio][value="3"]`).check(); await page.locator(`#${grouped[1].id} input[type=radio][value="na"]`).check();
        const section = page.getByRole('region', { name: category, exact: true }); await expect(section.locator('.cd-category-help')).toHaveCount(0);
        const requests = []; page.on('request', r => { if (r.method() === 'PUT' && r.url().endsWith('/api/encuesta')) requests.push(r); });
        const before = (await control('audit-count')).saves;
        await section.getByRole('button', { name: 'Marcar pendientes como Inicial' }).click(); await expect(section.getByRole('button', { name: 'Marcar pendientes como Inicial' })).toBeDisabled();
        await expect(page.locator('.cd-save-status')).toHaveText('Avance guardado');
        s = await survey(); assert.equal(s.answers[grouped[0].id].level, 3); assert.equal(s.answers[grouped[1].id].state, 'na'); assert(grouped.slice(2).every(t => s.answers[t.id].level === 0));
        assert(tools.filter(t => t.cat !== category).every(t => !s.answers[t.id])); assert.equal((await control('audit-count')).saves, before);
        assert(requests.length <= 2); await save(); assert.equal((await control('audit-count')).saves, before + 1);
        await page.reload(); await expect(page.locator(`#${grouped[0].id} input[value="3"]`)).toBeChecked();
        s = await survey(); for (const t of tools) s.answers[t.id] ||= { state: 'level', level: 0 };
        await api('PUT', '/api/encuesta', { version: s.version, generation: s.generation, profile: s.profile, answers: s.answers });
        await page.goto(origin + base + '/encuesta'); await expect(page.locator('.cd-block h2')).toHaveText('Ciberseguridad');
        s = await survey(); const cyber = s.instrument.modules[1].tools.filter(t => !t.opt && !t.doc), cat = cyber.find(t => cyber.filter(x => x.cat === t.cat).length >= 3).cat, group = cyber.filter(t => t.cat === cat);
        await page.locator('#' + group[0].id).getByRole('checkbox').first().check();
        await page.locator('#' + group[1].id).getByRole('button', { name: 'No aplica', exact: true }).click();
        const section2 = page.getByRole('region', { name: cat, exact: true }); await section2.getByRole('button', { name: 'Marcar pendientes como Inicial' }).click();
        await expect(page.locator('.cd-save-status')).toHaveText('Avance guardado'); s = await survey();
        assert.equal(s.answers[group[0].id].checks, '100000000000'); assert.equal(s.answers[group[1].id].state, 'na'); assert(group.slice(2).every(t => s.answers[t.id].checks === '000000000000'));
        assert(cyber.filter(t => t.cat !== cat).every(t => !s.answers[t.id]));
        await page.reload(); await expect(page.locator('#' + group[0].id).getByRole('checkbox').first()).toBeChecked();
        for (const width of [1440, 900, 390]) {
            await page.setViewportSize({ width, height: 950 }); await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await shot(`instrucciones-${width}`, false);
            await section2.locator('.cd-category-row').evaluate(e => scrollTo({ top: scrollY + e.getBoundingClientRect().top - document.querySelector('.cd-header').getBoundingClientRect().height - document.querySelector('.cd-progress').getBoundingClientRect().height - 12, behavior: 'instant' }));
            await shot(`categoria-${width}`, false); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
        await page.locator('#' + group[2].id).getByRole('checkbox').first().check(); await save(); assert.equal((await survey()).answers[group[2].id].checks, '100000000000');
    });
    await check('responsable N3 conserva contexto acumulativo sin ofrecerlo como filtro y vuelve al total', async () => {
        await control('population-n3'); await page.goto(origin + base + '/avance-dependencia');
        await expect(page.getByRole('combobox', { name: 'Nivel de UR' })).toHaveCount(0);
        await expect(page.getByRole('combobox', { name: 'Contexto de responsabilidad' })).toHaveCount(0);
        const area = page.getByRole('combobox', { name: 'Unidad dependiente' }); await area.click();
        await expect(page.getByRole('option')).toHaveCount(1); await expect(page.getByRole('option')).toContainText('110 - Área sintética A3');
        await page.getByRole('option').click(); await page.getByRole('button', { name: 'Aplicar filtros' }).click();
        await page.waitForURL(url => url.searchParams.get('unit') === 'A4'); await expect(area).toHaveValue('111 - Área sintética A4');
        await area.press('Escape'); await page.getByRole('button', { name: /Clear|Limpiar|Borrar/i }).click();
        await page.getByRole('button', { name: 'Aplicar filtros' }).click(); await page.waitForURL(url => !url.searchParams.has('unit'));
        await expect(page.locator('.cd-kpis .cd-card').first()).toContainText('10'); await shot('responsable-n3', false);
    });
    await check('Configuración conserva padre; reapertura individual, informe histórico y filtros adaptables', async () => {
        await control('admin'); let s = await survey();
        for (const block of s.instrument.modules) {
            for (const t of block.tools.filter(t => !t.opt && !t.doc)) s.answers[t.id] ||= ['ciber', 'datos', 'sii'].includes(block.id) ? { state: 'level', checks: '000000000000' } : { state: 'level', level: 0 };
            s = await api('PUT', '/api/encuesta', { generation: s.generation, version: s.version, profile: s.profile, answers: s.answers });
        }
        s = await api('POST', '/api/encuesta/finalizar', { generation: s.generation, version: s.version });
        assert(s.completedAt);
        const before = await (await context.request.get(origin + base + '/api/avance')).json();
        await page.goto(origin + base + '/configuracion'); await expect(page.locator('.cd-nav button')).toHaveCount(5);
        await expect(page.locator('.cd-config-nav button')).toHaveCount(2);
        await page.getByRole('button', { name: 'Gestión de encuestas', exact: true }).click();
        await page.waitForURL('**/configuracion/encuestas'); await expect(page.locator('.cd-nav [aria-current=page]')).toHaveText('Configuración');
        await page.getByRole('textbox', { name: 'Buscar encuesta por nombre o correo' }).fill('persona@uacj.mx');
        await page.getByRole('button', { name: 'Buscar encuesta', exact: true }).click();
        await expect(page.locator('.cd-survey-people article')).toHaveCount(1);
        for (const width of [1440, 900, 390]) {
            await page.setViewportSize({ width, height: 950 }); await shot(`gestion-${width}`); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
        await page.getByRole('button', { name: 'Reabrir encuesta', exact: true }).click(); const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('Se conservarán todas las respuestas'); await shot('confirmar-reapertura-390', false);
        await dialog.getByRole('button', { name: 'Reabrir encuesta', exact: true }).focus(); await page.keyboard.press('Enter'); await expect(dialog).toContainText('Encuesta reabierta');
        await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
        const after = await (await context.request.get(origin + base + '/api/avance')).json();
        assert.equal(after.summary.target, before.summary.target); assert.equal(after.summary.completed, before.summary.completed - 1); assert.equal(after.summary.inProgress, before.summary.inProgress + 1);
        await page.goto(origin + base + '/mi-informe-ruta'); await expect(page.getByText('Encuesta reabierta ·', { exact: false })).toBeVisible();
        for (const width of [1440, 900, 390]) { await page.setViewportSize({ width, height: 950 }); await shot(`informe-reabierto-${width}`, false); }
        await page.getByRole('button', { name: /^Envío 1 ·/ }).click(); await expect(page.getByText('Informe histórico del envío', { exact: false })).toBeVisible(); await shot('informe-historico-390', false);
        await page.getByRole('button', { name: 'Ver estado actual', exact: true }).click();
        await page.goto(origin + base + '/configuracion/actuar-como-usuario'); await expect(page.getByRole('textbox', { name: 'Buscar persona por nombre o correo' })).toBeVisible(); await shot('representacion-390', false);
        for (const reportPath of ['avance-dependencia', 'resultados-generales']) {
            await page.goto(origin + base + '/' + reportPath); const level = page.getByRole('combobox', { name: 'Nivel de UR', exact: true }); await expect(level).toHaveText('2');
            await level.click(); await expect(page.getByRole('option')).toHaveText(['2', '3', '4', '5']); await page.keyboard.press('Escape');
            await page.goto(origin + base + '/' + reportPath + '?level=3'); await expect(level).toHaveText('3');
            await page.getByRole('button', { name: 'Restablecer filtros' }).click(); await expect(level).toHaveText('2');
            for (const width of [1440, 900, 390]) { await page.setViewportSize({ width, height: 950 }); await shot(`${reportPath}-filtros-${width}`, false); if (width > 760) assert.equal(Math.round((await page.locator('.cd-level-filter').boundingBox()).width), 150); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); }
        }
    });
    await check('detalle y tarjetas: 4 personas, traslado, dos respuestas fuera del puesto, cero y UR vacía', async () => {
        await page.setViewportSize({ width:1440, height:1000 });
        await control('admin');
        await control('population-detail');
        const read = async (query = '', endpoint = 'avance') => {
            const response = await context.request.get(origin + base + '/api/' + endpoint + query);
            assert.equal(response.status(), 200);
            return response.json();
        };
        const aggregate = await read();
        const branch = aggregate.units.find(u => u.id === 'C').summary;
        const filtered = (await read('?unit=C')).summary;
        assert.deepEqual(branch, filtered);
        assert.deepEqual([branch.target, branch.completed, branch.inProgress, branch.notStarted, branch.participation], [4,1,2,1,25]);
        assert.equal(branch.maturity, 0);
        assert(branch.knowledge.score > 0 && branch.knowledge.evaluated === 1);
        assert.deepEqual(branch.outside, {basic:1, intermediate:0, advanced:1});
        assert.equal((await read('?unit=C', 'resultados')).summary.completed, 0);
        const child = (await read('?unit=C&level=3')).units.find(u => u.id === 'C3').summary;
        assert.deepEqual(child, (await read('?unit=C3&level=3')).summary);
        assert.deepEqual([child.target, child.completed, child.inProgress, child.notStarted], [3,1,2,0]);
        const parent = page.getByRole('row', {name: /300 - Detalle sintético/});
        const score = branch.knowledge.score.toLocaleString('es-MX', {maximumFractionDigits:2}) + ' / 100';
        const cells = ['4','1','2','1','25 %','0 %',score,'2'];
        await page.goto(origin + base + '/avance-dependencia');
        await expect(parent.getByRole('cell')).toHaveText(cells);
        await verifyUnitDetailScroll(cells);
        await control('population-detail-unlocated');
        await page.reload();
        const withUnknown = await read();
        assert.equal(withUnknown.summary.target, aggregate.summary.target + 1);
        assert.deepEqual(withUnknown.units.find(u => u.id === 'C').summary, branch);
        await expect(page.getByRole('alert').filter({hasText:'falta de adscripción identificable'})).toContainText('1');
        await expect(parent.getByRole('cell')).toHaveText(cells);
        await expect(page.getByRole('row', { name: /400 - Puntaje cero/ }).getByRole('cell')).toHaveText(['1','1','0','0','100 %','0 %','0 / 100','0']);
        const empty = withUnknown.units.find(u => u.id === 'B');
        const emptyRow = page.getByRole('row').filter({has: page.getByRole('rowheader', {name: new RegExp(empty.code + ' - ' + empty.name)})});
        const emptyProgress = emptyRow.locator('[data-label="Porcentaje de avance"]');
        await expect(emptyProgress.locator('[aria-hidden="true"]')).toHaveText('—');
        await expect(emptyProgress).toHaveAccessibleName(/Sin población/);
        await expect(emptyRow.locator('[data-label="Madurez del puesto"]')).toHaveAccessibleName(/Sin encuestas finalizadas con puntaje del puesto/);
        await expect(emptyRow.locator('[data-label="Puntaje promedio de conocimientos digitales"]')).toHaveAccessibleName(/Sin encuestas finalizadas con puntaje de conocimientos digitales/);
        await page.goto(origin + base + '/avance-dependencia?unit=C');
        await expect(page.locator('.cd-kpis').first().locator('strong')).toHaveText(cells.slice(0,5));
        await expect(parent.getByRole('cell')).toHaveText(cells);
        await expect(page.getByRole('heading',{name:'Puntaje promedio de conocimientos digitales'}).locator('..').locator('strong')).toHaveText(score);
        await expect(page.getByRole('heading',{name:'Respuestas fuera de las funciones del puesto'}).locator('..').locator('strong')).toHaveText(['1','0','1']);
        report.unitDetail = { cells, institutionalBefore:aggregate.summary.target, institutionalAfter:withUnknown.summary.target };
        await shot('detalle-por-unidad');
        await page.setViewportSize({ width:390, height:844 });
        await expect(parent.locator('td')).toHaveText(cells);
        await page.setViewportSize({ width:1440, height:1000 });
        await control('population-detail-ambiguous');
        await page.goto(origin + base + '/avance-dependencia');
        await expect(parent.getByRole('rowheader')).toContainText('pendiente en esta rama');
        await expect(parent.locator('[data-label="Finalizadas"]')).toHaveText('1');
        await expect(parent.locator('[data-label="En curso"]')).toHaveText('2');
        await expect(parent.locator('[data-label="Porcentaje de avance"]')).toHaveText('Pendiente');
        await expect(emptyProgress).toHaveAccessibleName(/Sin población/);
        await control('population-source-down');
        try {
            await page.reload();
            await expect(page.getByRole('alert').filter({hasText:'No fue posible comprobar la población'})).toBeVisible();
            await expect(emptyRow.getByRole('cell')).toHaveText(Array(8).fill('No disponible'));
            assert.equal((await read()).summary.populationProblem, 'source');
        } finally {
            await control('population-source-up');
        }
    }, true);
    assert.deepEqual(report.errors, []);
} catch (error) { report.failure = error.message; await page.screenshot({ path: path.join(artifacts, 'population-failure.png') }).catch(() => {}); throw error; }
finally { await writeFile(path.join(artifacts, `digital-population-${mode}.json`), JSON.stringify(report, null, 2)); await browser.close(); }
