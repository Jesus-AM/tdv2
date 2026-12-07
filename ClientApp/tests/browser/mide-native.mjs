import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { verifyAdministration } from './mide-admin-guardados.mjs';
import { captureAdministration } from './mide-admin-capturas.mjs';
import { verifyIndicatorsAndMap, readMap } from './mide-mapa.mjs';
import { verifyMideSession } from './mide-session.mjs';
import { verifyModuleNavigationAndDrafts } from './mide-navigation-drafts.mjs';

const origin = process.env.TDV2_BROWSER_ORIGIN;
if (!origin?.startsWith('https://127.0.0.1:') || !process.env.TDV2_BROWSER_KEY) throw Error('Se requiere el host sintético aislado.');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
    async function newContext(onLogin, onMideDocument) {
        const context = await browser.newContext({
            ignoreHTTPSErrors: true,
            viewport: { width: 1280, height: 800 },
        });
        await context.route('**/*', async (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname !== '/connect' && !(onLogin && route.request().isNavigationRequest() && url.pathname.startsWith('/mide')))
                return route.continue();
            let response = await route.fetch({ maxRedirects: 0 });
            if (url.pathname !== '/connect') onMideDocument?.(url.pathname + url.search, response.status(), response.headers().location);
            // Playwright sólo intercepta el primer salto. Solicitar el /connect real en loopback.
            const next = new URL(response.headers().location || url.href, origin);
            let login = url;
            if (url.pathname !== '/connect' && next.origin === origin && next.pathname === '/connect') {
                assert.equal(response.status(), 302);
                login = next;
                response = await route.fetch({ url: next.href, maxRedirects: 0 });
            }
            const headers = response.headers();
            if (headers.location?.startsWith('https://login.microsoftonline.com/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/')) {
                onLogin?.(login.searchParams.get('returnUrl'));
                headers.location =
                    origin +
                    '/connect?code=synthetic-code&state=' +
                    encodeURIComponent(new URL(headers.location).searchParams.get('state'));
            }
            return route.fulfill({ response, headers });
        });
        return context;
    }
    await verifyMideSession(newContext, origin);
    const context = await newContext();
    const page = await context.newPage(),
        errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin + '/connect?returnUrl=/mide');
    await expect(page.getByRole('heading', { name: 'Administración', exact: true })).toBeVisible();
    const tab = page.getByRole('navigation', {
        name: 'Pestañas de Administración',
    });
    const menu = page.getByRole('navigation', { name: 'Módulos de MIDE' });
    const dialog = page.getByRole('dialog'),
        first = page.locator('[data-indicator="I1"]');
    const review = first.getByRole('button', { name: 'Pesos y acciones' });
    const imageDir = join(process.env.TDV2_BROWSER_ARTIFACTS, 'mide');
    await mkdir(imageDir, { recursive: true });
    const shot = async (name, target = page) => {
        await target.evaluate(() => document.fonts.ready);
        await target.screenshot({
            path: join(imageDir, name + '.png'),
            animations: 'disabled',
        });
    };
    const top = () => page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await verifyIndicatorsAndMap(page, origin);
    if (process.env.TDV2_MIDE_CAPTURE_TABS === '1') await captureAdministration(page, join(imageDir, 'pestanas'));
    await verifyModuleNavigationAndDrafts(page, origin);
    await verifyAdministration(page, origin);
    await expect(menu.locator('button:disabled')).toHaveCount(8);
    await expect(menu.locator('[aria-current=page]')).toHaveText('Administración');
    await expect(page.locator('header').getByRole('button', { name: 'Glosario' })).toBeEnabled();
    await page.locator('.mide-brand a').focus();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: 'Mapa de trazabilidad' })).toBeFocused();
    await page.locator('#mide-main').focus();
    const matrix = menu.getByRole('button', { name: 'Matriz de indicadores' });
    await expect(matrix).toHaveAttribute('data-path', '/mide/matriz');
    await matrix.click({ force: true });
    await expect(page).toHaveURL(origin + '/mide/administracion');
    await expect(tab.getByRole('button')).toHaveCount(14);
    await expect(page.getByRole('table', { name: 'Política · por pilar' })).toBeVisible();
    await shot('tdv2-escritorio');
    await page.getByLabel('Alcance', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await shot('tdv2-ratificacion-escritorio');
    await page.setViewportSize({ width: 390, height: 844 });
    await top();
    await shot('tdv2-movil');
    await page.getByLabel('Alcance', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await shot('tdv2-ratificacion-movil');
    await top();
    const logo = page.getByAltText('Transformación Digital UACJ'),
        toggle = page.getByRole('button', { name: 'Menú', exact: true });
    await expect(logo).toBeVisible();
    await expect(menu).toBeHidden();
    await toggle.click();
    await expect(menu).toBeVisible();
    await expect(logo).toBeVisible();
    await shot('tdv2-menu-movil');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();
    async function tabs(page, readOnly) {
        const tab = page.getByRole('navigation', { name: 'Pestañas de Administración' }),
            dialog = page.getByRole('dialog');
        for (const t of await tab.getByRole('button').all()) {
            await t.click();
            await expect(t).toHaveAttribute('aria-current', 'page');
            assert((await page.locator('.mide-content').innerText()).trim().length > 20);
            for (const save of await page.locator('.mide-content').getByRole('button', { name: /^Guardar/ }).all())
                await expect(save).toBeDisabled();
            assert(
                await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
                'Desbordamiento en ' + (await t.textContent()),
            );
            if (readOnly) {
                await expect(
                    page.getByRole('button', {
                        name: /^(Editar|Agregar|Eliminar|Restaurar|Descargar respaldo|Pesos iguales|Restablecer|Guardar|Dar de baja|Ratificar indicador)/,
                    }),
                ).toHaveCount(0);
                if (await page.getByRole('button', { name: 'Consultar', exact: true }).count()) {
                    await page.getByRole('button', { name: 'Consultar', exact: true }).first().click();
                    await expect(dialog).toBeVisible();
                    await expect(dialog.locator('input,select,textarea')).toHaveCount(0);
                    await page.keyboard.press('Escape');
                }
            }
        }
    }
    await tabs(page, false);
    await page.setViewportSize({ width: 1280, height: 800 });
    await tab.getByRole('button', { name: 'Ratificación' }).click();
    await review.click();
    await expect(dialog.getByText('A1.1', { exact: true })).toBeVisible();
    const original = await dialog.getByLabel('Estado del indicador').inputValue(),
        next = original === 'Ratificado' ? 'En validación' : 'Ratificado';
    await dialog.getByLabel('Estado del indicador').selectOption(next);
    await dialog.getByLabel('Acción', { exact: true }).fill('Acción agregada al indicador');
    await dialog.getByRole('button', { name: 'Agregar acción', exact: true }).click();
    await expect(dialog.getByRole('row').filter({ hasText: 'Acción agregada al indicador' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(review).toBeFocused();
    await page.reload();
    await review.click();
    await expect(dialog.getByLabel('Estado del indicador')).toHaveValue(original);
    await expect(dialog.getByRole('row').filter({ hasText: 'Acción agregada al indicador' })).toHaveCount(1);
    await dialog.getByLabel('Estado del indicador').selectOption(next);
    await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();
    await page.reload();
    await review.click();
    await expect(dialog.getByLabel('Estado del indicador')).toHaveValue(next);
    await shot('ficha-administrador');
    await page.keyboard.press('Escape');
    await tab.getByRole('button', { name: 'Respaldo y bitácora' }).click();
    await expect(page.getByRole('table', { name: 'Bitácora de cambios' }).locator('tbody tr').first()).toContainText(
        'I1 (' + original + ' → ' + next + ')',
    );
    const term = 'MIDE-E2E',
        oldDefinition = 'Definición inicial del ensayo.',
        newDefinition = 'Definición actualizada del ensayo.';
    const adminGlossary = async () => {
        await page.goto(origin + '/mide/administracion');
        await tab.getByRole('button', { name: 'Glosario', exact: true }).click();
    };
    const findTerm = async (reader, definition) => {
        await reader.getByRole('searchbox', { name: 'Buscar en el glosario' }).fill(term);
        await expect(reader.locator('dt')).toHaveText(term);
        await expect(reader.locator('dd')).toHaveText(definition);
    };
    const saved = () => expect(page.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();
    await tab.getByRole('button', { name: 'Glosario', exact: true }).click();
    await page.getByLabel('Nuevo término', { exact: true }).fill(term);
    await page.getByLabel('Nueva definición').fill(oldDefinition);
    await page.getByLabel('Grupo del nuevo término').fill('Pruebas');
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    const field = page.getByRole('textbox', { name: /^Término ·/ }).last();
    const id = (await field.getAttribute('aria-label')).split(' · ')[1];
    await expect(field).toHaveValue(term);
    const edited = page.getByRole('textbox', { name: 'Definición · G1', exact: true });
    await edited.fill('Universidad sintética: edición en lote');
    await page.getByRole('textbox', { name: 'Definición · G2', exact: true }).fill('Dirección sintética: edición en lote');

    await page.getByRole('button', { name: 'Guardar glosario' }).click();
    await saved();
    await menu.getByRole('link', { name: 'Glosario', exact: true }).click();
    await expect(page).toHaveURL(origin + '/mide/glosario');
    await findTerm(page, oldDefinition);

    await adminGlossary();
    await expect(edited).toHaveValue('Universidad sintética: edición en lote');
    await expect(page.getByRole('textbox', { name: 'Definición · G2', exact: true })).toHaveValue(
        'Dirección sintética: edición en lote',
    );
    await page.getByRole('searchbox', { name: 'Buscar en Glosario' }).fill(term);
    await page.getByLabel('Definición · ' + id, { exact: true }).fill(newDefinition);
    await page.getByRole('button', { name: 'Guardar glosario' }).click();
    await saved();
    await menu.getByRole('link', { name: 'Glosario', exact: true }).click();
    await expect(page).toHaveURL(origin + '/mide/glosario');
    await page.reload();
    await findTerm(page, newDefinition);

    for (const [size, width, height] of [
        ['escritorio', 1280, 800],
        ['movil', 390, 844],
    ]) {
        await page.setViewportSize({ width, height });
        await page.goto(origin + '/mide/glosario');
        await expect(page.getByRole('searchbox')).toBeVisible();
        await shot('glosario-directo-' + size);
        await page.getByLabel('Grupo', { exact: true }).selectOption('Pruebas');
        await expect(page.locator('dt')).toHaveText(term);
        await page.goto(origin + '/mide/guia');
        await expect(page.getByRole('heading', { name: 'Cómo se organiza' })).toBeVisible();
        await top();
        await shot('guia-' + size);
        await expect(page.getByRole('heading', { name: 'Medir una sola vez' })).toHaveCount(1);
        await expect(page.getByRole('heading', { name: 'Identidad', exact: true })).toHaveCount(1);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await expect(page.getByRole('link', { name: 'Matriz de indicadores', exact: true })).toHaveAttribute('aria-disabled', 'true');
        await page.getByRole('searchbox', { name: 'Buscar en el glosario' }).fill(term);
        await expect(page.locator('.mide-guide-prose dd')).toHaveText(newDefinition);
        const opener = page.getByRole('button', { name: 'Abrir glosario' });
        await opener.evaluate((el) => {
            el.scrollIntoView({ block: 'center' });
            el.focus({ preventScroll: true });
        });
        const y = await page.evaluate(() => scrollY);
        await opener.press('Enter');
        await expect(dialog.locator('dt').first()).toHaveText('UACJ');
        await expect(logo).toBeInViewport();
        await shot('glosario-dialogo-' + size);
        await findTerm(dialog, newDefinition);
        await dialog.getByRole('searchbox').fill('sin-coincidencias-temporales');
        await expect(dialog.getByText('Ningún término coincide.')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(opener).toBeFocused();
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
        await expect(page.locator('.mide-guide-prose dd')).toHaveText(newDefinition);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Abrir glosario' }).click();
    await dialog.getByRole('link', { name: 'Editar glosario' }).click();
    await expect(tab.getByRole('button', { name: 'Glosario', exact: true })).toHaveAttribute('aria-current', 'page');

    async function account(scenario) {
        const c = await newContext();
        assert.equal(
            (
                await c.request.post(origin + '/__digitalfixture/mide-' + scenario, {
                    headers: { 'X-Fixture-Key': process.env.TDV2_BROWSER_KEY },
                })
            ).status(),
            200,
        );
        const p = await c.newPage();
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(origin + '/connect?returnUrl=/mide');
        return p;
    }
    const mapOnly = await account('mapa');
    await readMap(mapOnly, origin, true);
    assert.equal((await mapOnly.goto(origin+'/mide/administracion')).status(),403);
    await mapOnly.context().close();
    const supervisor = await account('supervisor');
    await readMap(supervisor, origin, false);
    await supervisor.goto(origin+'/mide/administracion');
    await expect(supervisor).toHaveURL(origin + '/mide/administracion');
    await supervisor.locator('[data-indicator="I1"]').getByRole('button', { name: 'Pesos y acciones' }).click();
    const detail = supervisor.getByRole('dialog');
    await expect(detail.getByText(next, { exact: true }).first()).toBeVisible();
    await expect(detail.locator('select,input,textarea')).toHaveCount(0);
    await shot('ficha-supervisor', supervisor);
    await supervisor.keyboard.press('Escape');
    await tabs(supervisor, true);
    await supervisor
        .getByRole('navigation', { name: 'Pestañas de Administración' })
        .getByRole('button', { name: /^Lineamientos/ })
        .click();
    await supervisor
        .locator('[data-record="1.1.1"]')
        .getByRole('button', { name: /^Indicador .*IP1\.1\.1$/ })
        .click();
    await detail.locator('summary').filter({ hasText: 'Evaluación anual' }).click();
    await expect(detail.getByText('Revisión anual de ensayo', { exact: true })).toBeVisible();
    await expect(detail.locator('input,textarea,select')).toHaveCount(0);
    await supervisor.keyboard.press('Escape');
    await supervisor
        .getByRole('navigation', { name: 'Pestañas de Administración' })
        .getByRole('button', { name: 'Glosario', exact: true })
        .click();
    await supervisor.getByRole('searchbox', { name: 'Buscar en Glosario' }).fill(term);
    await expect(supervisor.locator('tbody tr')).toHaveCount(1);
    await expect(supervisor.locator('tbody tr')).toContainText(newDefinition);
    const write = await supervisor.evaluate(
        async ({ term, id }) => {
            const res = await fetch('/mide/administracion', { headers: { 'X-TDV2-Page': '1', Accept: 'application/json' } });
            const { props } = await res.json();
            const { version, rows } = props.mide.content.view;
            const row = rows.glosario.find((r) => r.name === term && r.id === id);
            const denied = await fetch('/mide/api/administracion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-TDV2-Context': 'own', 'X-CSRF-TOKEN': props.csrfToken },
                body: JSON.stringify({
                    version,
                    operation: 'catalog',
                    table: 'glosario',
                    updated: [{ ...row, definition: 'Cambio directo no autorizado' }],
                }),
            });
            return denied.status;
        },
        { term, id },
    );
    assert.equal(write, 403);
    await supervisor
        .getByRole('navigation', { name: 'Módulos de MIDE' })
        .getByRole('link', { name: 'Glosario', exact: true })
        .click();
    await findTerm(supervisor, newDefinition);
    await supervisor.goto(origin + '/mide/guia');
    const help = supervisor.getByRole('button', { name: 'Abrir glosario' });
    await help.click();
    await findTerm(detail, newDefinition);
    await supervisor.keyboard.press('Escape');

    await page.getByRole('searchbox', { name: 'Buscar en Glosario' }).fill(term);
    await page.getByRole('button', { name: 'Quitar', exact: true }).click();
    await page.getByRole('button', { name: 'Guardar glosario' }).click();
    await saved();
    await tab.getByRole('button', { name: 'Respaldo y bitácora' }).click();
    await expect(page.getByRole('table', { name: 'Bitácora de cambios' }).locator('tbody tr').first()).toContainText(term);
    await help.click();
    await detail.getByRole('searchbox').fill(term);
    await expect(detail.getByText('Ningún término coincide.')).toBeVisible();
    await supervisor.keyboard.press('Escape');
    await supervisor.getByRole('searchbox').fill(term);
    await expect(supervisor.getByText('Ningún término coincide.')).toBeVisible();
    await supervisor.goto(origin + '/mide/glosario');
    await supervisor.reload();
    await supervisor.getByRole('searchbox', { name: 'Buscar en el glosario' }).fill(term);
    await expect(supervisor.getByText('Ningún término coincide.')).toBeVisible();
    await supervisor.context().close();

    const disabled = menu.locator('button:disabled');
    const paths = await disabled.evaluateAll((buttons) => buttons.map((b) => b.dataset.path));
    assert.equal(paths.length, 8);
    assert(paths.includes('/mide/matriz'));
    for (const path of paths) {
        await page.goto(origin + '/mide/administracion');
        await menu.locator('[data-path="' + path + '"]').click({ force: true });
        await expect(page).toHaveURL(origin + '/mide/administracion');
        const response = await page.goto(origin + path);
        assert.equal(response.status(), 403);
        await expect(page.getByRole('link', { name: 'Mi espacio' })).toBeVisible();
    }
    for (const key of ['guia', 'glosario']) {
        const reader = await account(key);
        await expect(reader).toHaveURL(origin + '/mide/' + key);
        const published = reader.getByRole('navigation', { name: 'Módulos de MIDE' });
        await expect(published.locator('a,button')).toHaveCount(1);
        if (key === 'guia') {
            await expect(reader.getByRole('heading', { name: 'Cómo registrar un avance' })).toBeVisible();
            await expect(reader.getByRole('heading', { name: 'Identidad', exact: true })).toBeVisible();
            await expect(reader.getByRole('button', { name: 'Abrir glosario' })).toHaveCount(0);
            assert.equal((await reader.context().request.get(origin + '/mide/api/glosario')).status(), 403);
            const guide = await reader.context().request.get(origin + '/mide/guia', { headers: { 'X-TDV2-Page': '1' } });
            assert.equal((await guide.json()).props.mide.content.terms, null);
        } else {
            await reader.getByRole('searchbox', { name: 'Buscar en el glosario' }).fill('UACJ');
            await expect(reader.locator('dt').filter({ hasText: 'UACJ' }).first()).toBeVisible();
            await expect(reader.getByRole('link', { name: 'Editar glosario' })).toHaveCount(0);
        }
        for (const width of [1280,390]) {
            await reader.setViewportSize({width,height:width===390 ? 844 : 800});
            assert.equal((await reader.goto(origin+'/mide/mapa')).status(),403);
            await expect(reader.getByRole('link',{name:'Mi espacio'})).toBeVisible();
        }
        for (const path of ['/mide/administracion', key === 'guia' ? '/mide/glosario' : '/mide/guia']) {
            assert.equal((await reader.goto(origin + path)).status(), 403);
            await expect(reader.getByRole('link', { name: 'Mi espacio' })).toBeVisible();
        }
        await reader.context().close();
    }
    assert.deepEqual(errors, []);
    console.log(
        'PASS Edge MIDE: cinco cuentas, Mapa en escritorio y móvil, 14 pestañas por rol, alta/edición/baja y bitácora, escritura 403, ocho módulos bloqueados, búsqueda y retorno por teclado en ambos anchos. Capturas en ' +
            imageDir,
    );
} finally {
    await browser.close();
}
