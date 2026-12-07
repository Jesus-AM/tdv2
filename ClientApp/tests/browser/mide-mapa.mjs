import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const headers = { 'X-TDV2-Page': '1', Accept: 'application/json' };
async function verifyExports(page, included, excluded) {
    for (const [name, ext] of [
        ['Imagen SVG', 'svg'],
        ['Imagen PNG', 'png'],
        ['Tabla CSV', 'csv'],
    ]) {
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
        assert(file.suggestedFilename().endsWith('.' + ext));
        const bytes = await readFile(await file.path());
        assert(bytes.length > 100);
        if (ext === 'png') assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
        if (ext === 'csv' || ext === 'svg') {
            assert(bytes.toString().includes(included));
            assert(!bytes.toString().includes(excluded));
        }
    }
    await page.evaluate(() => {
        window.print = () => {
            document.body.dataset.printed = 'yes';
        };
    });
    await page.getByRole('button', { name: 'Versión para imprimir o PDF' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
    await page.emulateMedia({ media: 'print' });
    try {
        await expect(page.locator('.map-scroll')).toHaveCSS('overflow', 'visible');
        const pdf = await page.pdf({ format: 'A4', landscape: true, printBackground: true });
        assert.equal(pdf.toString('ascii', 0, 4), '%PDF');
    } finally {
        await page.emulateMedia({ media: 'screen' });
    }
}
export async function verifyIndicatorsAndMap(page, origin) {
    const api = page.request;
    async function props() {
        return (await (await api.get(origin + '/mide/administracion', { headers })).json()).props;
    }
    async function change(body) {
        const p = await props();
        return api.post(origin + '/mide/api/administracion', {
            headers: { 'X-CSRF-TOKEN': p.csrfToken, 'X-TDV2-Context': 'own' },
            data: { ...body, version: p.mide.content.view.version },
        });
    }
    const original = await (await api.get(origin + '/mide/api/administracion/respaldo')).json();
    await page.goto(origin + '/mide/administracion?pestana=indicadoresPolitica');
    const dialog = page.getByRole('dialog'),
        line = '1.1.1';
    const parent = (id) => page.locator('[data-record="' + id + '"]');
    async function create(name) {
        await page.getByRole('button', { name: 'Nuevo indicador de la Política', exact: true }).click();
        await dialog.getByLabel('Lineamiento que medirá').selectOption(line);
        await expect(dialog.getByRole('button', { name: 'Dar de alta' })).toBeDisabled();
        await dialog.getByLabel('Nombre del indicador').fill(name);
        await dialog.getByRole('button', { name: 'Dar de alta' }).click();
        await expect(dialog).toHaveCount(0);
        return (await props()).mide.content.view.rows.indicadoresPolitica.find((i) => i.name === name).id;
    }
    const first = await create('Indicador sintético uno'),
        second = await create('Indicador sintético dos');
    assert.equal(first, 'IP1.1.1-2');
    assert.equal(second, 'IP1.1.1-3');
    const sidebar = await page.locator('.mide-side').elementHandle();
    await page.getByRole('navigation', { name: 'Módulos de MIDE' }).getByRole('link', { name: 'Mapa de trazabilidad' }).click();
    await expect(page.getByRole('heading', { name: 'Mapa de trazabilidad', exact: true })).toBeVisible();
    assert(await sidebar.evaluate((el) => el === document.querySelector('.mide-side')));
    await sidebar.dispose();
    const gaps = page.locator('.mide-map details').filter({ hasText: 'Huecos y puntos de atención' });
    await gaps.locator('summary').click();
    await expect(gaps.getByRole('button', { name: first + ' · Sin acciones', exact: true })).toBeVisible();
    await page.goto(origin + '/mide/administracion?pestana=indicadoresPolitica');
    async function open(id) {
        await parent(id).getByRole('button', { name: 'Editar · pesos y acciones' }).click();
    }
    async function add(name, weight) {
        await dialog.getByPlaceholder('Qué se va a hacer').fill(name);
        await dialog.getByLabel('Peso (%)', { exact: true }).fill(weight);
        await dialog.getByRole('button', { name: 'Agregar acción', exact: true }).click();
    }
    await open(first);
    await add('Borrador cancelado', '60');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await open(first);
    await expect(dialog.getByText('Borrador cancelado')).toHaveCount(0);
    await add('Acción sintética A', '60');
    await add('Acción sintética B', '30');
    const weights = dialog.getByRole('spinbutton', { name: /^Peso de / });
    const save = dialog.getByRole('button', { name: 'Guardar', exact: true });
    await expect(dialog.getByText('Falta asignar 10 %')).toBeVisible();
    await expect(save).toBeDisabled();
    await weights.nth(1).fill('41');
    await expect(dialog.getByText('Máximo disponible: 40 %')).toBeVisible();
    await expect(weights.first()).toHaveValue('60');
    await expect(save).toBeDisabled();
    await weights.nth(1).fill('40');
    await add('Tercera temporal', '0');
    await dialog.getByRole('button', { name: 'Repartir en partes iguales' }).click();
    assert.equal(await weights.evaluateAll((inputs) => inputs.reduce((n, i) => n + Math.round(i.valueAsNumber * 10), 0)), 1000);
    await dialog.getByRole('row').filter({ hasText: 'Tercera temporal' }).getByRole('button', { name: 'Quitar' }).click();
    await weights.first().fill('60');
    await weights.nth(1).fill('40');
    await save.click();
    await expect(dialog).toHaveCount(0);
    await open(second);
    await add('Acción sintética C', '100');
    await save.click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    assert.equal(
        (
            await change({
                operation: 'evaluation',
                table: 'indicadoresPolitica',
                id: first,
                document: {
                    scores: { per: 2, coh: 3, efc: 2, efi: 3, imp: 2, sos: 3 },
                    note: 'Evaluación exclusiva del primero',
                },
            })
        ).status(),
        200,
    );
    const rows = (await props()).mide.content.view.rows;
    const evaluations = JSON.parse(rows.indicadoresPolitica.find((i) => i.id === first).evaluation);
    assert(Object.values(evaluations).some((rating) => rating.note === 'Evaluación exclusiva del primero'));
    assert.equal(rows.indicadoresPolitica.find((i) => i.id === second).evaluation, '');
    const own = (id) => rows.accionesPolitica.filter((a) => a.parent === id);
    assert.deepEqual(
        own(first).map((a) => +a.weight),
        [60, 40],
    );
    assert.deepEqual(
        own(second).map((a) => +a.weight),
        [100],
    );
    const weightsInvalid = Object.fromEntries(own(first).map((a, i) => [a.id, i === 0 ? 60 : 39.9]));
    assert.equal(
        (
            await change({
                operation: 'review',
                table: 'indicadoresPolitica',
                id: first,
                review: { state: 'Propuesto', actions: {}, weights: weightsInvalid },
            })
        ).status(),
        422,
    );
    await page.reload();
    await parent(first).getByRole('button', { name: 'Diseño', exact: true }).click();
    await dialog.getByLabel('Decisión de revisión').selectOption('Modificar');
    await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const planAction = rows.accionesPlan.find(a => a.id === 'A1.1');
    assert.equal((await change({operation:'save',table:'accionesPlan',id:planAction.id,row:{...planAction,lines:line}})).status(),200);
    await page.goto(origin + '/mide/administracion?pestana=lineamientos');
    for (const id of [first, second]) {
        await parent(line)
            .getByRole('button', { name: new RegExp(id + '$') })
            .click();
        await expect(dialog).toContainText(own(id)[0].name);
        await expect(dialog).not.toContainText(own(id === first ? second : first)[0].name);
        await page.keyboard.press('Escape');
    }
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
        await page.goto(origin + '/mide/mapa');
        const region = page.getByRole('region', { name: 'Diagrama de trazabilidad' }),
            card = page.getByRole('region', { name: 'Ficha del elemento' });
        await region.getByRole('button',{name:/^M1 ·/}).click();
        await page.getByLabel('Mostrar solo lo conectado').check();
        for (const id of [first,second]) await expect(region.getByRole('button',{name:new RegExp('^'+id+' ·')})).toHaveCount(1);
        await page.getByLabel('Mostrar solo lo conectado').uncheck();
        await page.getByLabel('Decisión', { exact: true }).selectOption('Modificar');
        await expect(region.getByRole('button', { name: new RegExp('^' + first + ' ·') })).toHaveCount(1);
        await expect(region.getByRole('button', { name: new RegExp('^' + second + ' ·') })).toHaveCount(0);
        await page.getByLabel('Decisión', { exact: true }).selectOption('');
        for (const id of [first, second]) {
            const item = region.getByRole('button', { name: new RegExp('^' + id + ' ·') });
            await item.focus();
            await page.keyboard.press('Enter');
            await expect(card.getByText('Acciones propias')).toBeVisible();
            for (const a of own(id))
                await expect(card.getByRole('button', { name: a.id + ' · ' + a.weight + ' %', exact: true })).toBeVisible();
            await expect(card.getByRole('button', { name: new RegExp(own(id === first ? second : first)[0].id + ' ·') })).toHaveCount(
                0,
            );
        }
        await page.getByLabel('Mostrar solo lo conectado').check();
        await expect(region.getByRole('button', { name: new RegExp('^' + first + ' ·') })).toHaveCount(0);
        if (width === 390) {
            const touch = await page.context().newCDPSession(page);
            try {
                await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
                await region.evaluate((el) => {
                    el.scrollLeft = 0;
                    el.scrollIntoView({ block: 'center' });
                });
                const box = await region.boundingBox();
                const x = Math.round(box.x + box.width * 0.8),
                    y = Math.round(box.y + box.height / 2);
                await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
                for (let step = 1; step <= 5; step++)
                    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 20 * step, y }] });
                await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
            } finally {
                await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
                await touch.detach();
            }
        }
        await verifyExports(page, second, first);
        await card.getByRole('link', { name: 'Modificar en Administración' }).click();
        await expect(dialog).toContainText(second);
        await page.keyboard.press('Escape');
        await page.goBack();
        await page
            .getByRole('navigation', { name: 'Vistas del mapa' })
            .getByRole('button', { name: 'Rendición de cuentas', exact: true })
            .click();
        await page.getByLabel('Unidad POA').selectOption('SID');
        await page.getByRole('searchbox', { name: 'Buscar en el mapa' }).fill('2026-SID-1');
        await expect(region.getByRole('button', { name: /^2026-SID-1 ·/ })).toHaveCount(1);
        await expect(region.getByRole('button', { name: /^2026-SID-2 ·/ })).toHaveCount(0);
        await verifyExports(page, '2026-SID-1', '2026-SID-2');
        if (width === 390)
            assert(
                await region.evaluate(
                    (el) => el.scrollWidth > el.clientWidth && document.documentElement.scrollWidth <= innerWidth + 1,
                ),
            );
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page
        .getByRole('region', { name: 'Diagrama de trazabilidad' })
        .getByRole('button', { name: /^2026-SID-1 ·/ })
        .click();
    await page.getByRole('link', { name: 'Modificar en Administración' }).click();
    await expect(dialog).toContainText('2026-SID-1');
    await expect(dialog.getByRole('button', { name: 'Guardar', exact: true })).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Nombre del reporte', exact: true }).fill('Meta POA de comprobación');
    await dialog.getByLabel('Vincular acción').selectOption(own(second)[0].id);
    await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.goto(origin + '/mide/mapa');
    await page.locator('.mide-map nav').getByRole('button', { name: 'Rendición de cuentas' }).click();
    await page
        .getByRole('region', { name: 'Diagrama de trazabilidad' })
        .getByRole('button', { name: '2026-SID-1 · Meta POA de comprobación' })
        .click();
    await expect(
        page.getByRole('region', { name: 'Ficha del elemento' }).getByRole('button', { name: own(second)[0].id, exact: true }),
    ).toBeVisible();
    const archived = rows.indicadoresPolitica.find((i) => i.id === second);
    assert.equal(
        (
            await change({ operation: 'save', table: 'indicadoresPolitica', id: second, row: { ...archived, archived: 'Archivado' } })
        ).status(),
        200,
    );
    await page.goto(origin + '/mide/administracion?pestana=indicadoresPolitica');
    assert.equal(await create('Reserva de clave archivada'), 'IP1.1.1-4');
    assert.equal((await change({ operation: 'restore', backup: original })).status(), 200);
    await page.goto(origin + '/mide/administracion');
    console.log(
        'PASS Mapa MIDE: altas con claves reservadas, cancelación, 60/40 y 100 independientes, suma exacta y rechazo HTTP 422; dos vistas, teclado, descargas filtradas y versión de impresión a 1280 y 390 px.',
    );
}
export async function readMap(page, origin, only) {
    const modulePage = await (await page.request.get(origin + '/mide/mapa', { headers })).json();
    const denied = await page.request.post(origin + '/mide/api/administracion', {
        headers: { 'X-CSRF-TOKEN': modulePage.props.csrfToken, 'X-TDV2-Context': 'own' },
        data: { version: 0, operation: 'report', table: 'poa', id: '2026-SID-1', report: { name: 'Ensayo denegado', links: [] } },
    });
    assert.equal(denied.status(), 403);
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
        await page.goto(origin + (only ? '/mide' : '/mide/mapa'));
        await expect(page).toHaveURL(origin + '/mide/mapa');
        for (const [view, id] of [
            ['Política y Plan', 'IP1.1.1'],
            ['Rendición de cuentas', '2026-SID-1'],
        ]) {
            await page.locator('.mide-map nav').getByRole('button', { name: view }).click();
            await page
                .getByRole('region', { name: 'Diagrama de trazabilidad' })
                .getByRole('button', { name: new RegExp('^' + id + ' ·') })
                .click();
            await expect(page.getByRole('region', { name: 'Ficha del elemento' })).toContainText(id);
            await expect(page.getByText('Modificar en Administración', { exact: true })).toHaveCount(0);
        }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
}
