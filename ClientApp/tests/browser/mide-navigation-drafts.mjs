import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyModuleNavigationAndDrafts(page, origin) {
    const menu = page.locator('#mide-menu nav');
    const tabs = page.getByRole('navigation', { name: 'Pestañas de Administración' });
    const toggle = page.getByRole('button', { name: 'Menú', exact: true });
    const admin = '/mide/administracion',
        api = origin + '/mide/api/administracion';
    const button = (name) => page.getByRole('button', { name, exact: true });
    const dialog = page.getByRole('dialog');
    let documents = 0,
        posts = 0;
    function count(request) {
        if (request.resourceType() === 'document') documents++;
        if (request.url() === api && request.method() === 'POST') posts++;
    }
    page.on('request', count);
    async function choose(name) {
        if (await menu.isHidden()) await toggle.click();
        await menu.getByRole('link', { name, exact: true }).click();
    }
    async function rendered(path, label) {
        await expect(page).toHaveURL(origin + path);
        await expect(page.getByRole('heading', { name: label, exact: true }).first()).toBeVisible();
        await expect(menu.locator('[aria-current=page]')).toHaveText(label);
    }
    async function committed(save) {
        const response = page.waitForResponse((r) => r.url() === api && r.request().method() === 'POST');
        await save.click();
        assert.equal((await response).status(), 200);
    }
    try {
        for (const [width, height] of [
            [1280, 640],
            [390, 844],
        ]) {
            await page.setViewportSize({ width, height });
            const side = await page.locator('aside.mide-side').elementHandle();
            const logo = await side.$('.mide-brand img');
            const account = await side.$('.mide-account button');
            const docs = documents;
            if (width > 390) {
                await side.evaluate((el) => (el.scrollTop = 40));
                assert((await side.evaluate((el) => el.scrollTop)) > 0);
            }
            const position = await side.evaluate((el) => el.scrollTop);
            await choose('Glosario');
            await rendered('/mide/glosario', 'Glosario');
            if (width === 390) await expect(toggle).toHaveAttribute('aria-expanded', 'false');
            else assert.equal(await side.evaluate((el) => el.scrollTop), position);
            await page.goBack();
            await rendered(admin, 'Administración');
            await page.goForward();
            await rendered('/mide/glosario', 'Glosario');
            await choose('Guía de uso');
            await rendered('/mide/guia', 'Guía de uso');
            if (width === 1280) {
                // Edge abre Ctrl+clic en una pestaña sin opener. Dejar que el navegador
                // cargue ese documento sin la interceptación del login sintético.
                const native = await page
                    .context()
                    .browser()
                    .newContext({
                        ignoreHTTPSErrors: true,
                        storageState: await page.context().storageState(),
                    });
                try {
                    const guide = await native.newPage();
                    await guide.goto(origin + '/mide/guia');
                    const otherTab = native.waitForEvent('page');
                    await guide
                        .getByRole('navigation', { name: 'Módulos de MIDE' })
                        .getByRole('link', { name: 'Glosario', exact: true })
                        .click({ modifiers: ['Control'] });
                    const other = await otherTab;
                    await expect(other).toHaveURL(origin + '/mide/glosario');
                    await expect(other.locator('h1')).toHaveText('Glosario');
                    await expect(guide).toHaveURL(origin + '/mide/guia');
                } finally {
                    await native.close();
                }
            }
            await choose('Glosario');
            await expect(dialog).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(menu.getByRole('link', { name: 'Glosario', exact: true })).toBeFocused();
            await choose('Administración');
            await rendered(admin, 'Administración');
            assert(await side.evaluate((el) => el === document.querySelector('aside.mide-side')));
            assert(await logo.evaluate((el) => el === document.querySelector('.mide-brand img')));
            assert(await account.evaluate((el) => el === document.querySelector('.mide-account button')));
            assert.equal(documents, docs, 'La navegación de módulos solicitó otro documento');
            await side.dispose();
            await logo.dispose();
            await account.dispose();

            await tabs.getByRole('button', { name: 'Glosario', exact: true }).click();
            const field = page.getByRole('textbox', { name: 'Definición · G1', exact: true });
            const original = await field.inputValue(),
                changed = 'Definición sintética a ' + width + ' px';
            const save = button('Guardar glosario'),
                before = posts;
            await expect(save).toBeDisabled();
            for (const name of ['Término · G1', 'Grupo · G1', 'Definición · G1']) {
                const input = page.getByLabel(name, { exact: true }),
                    value = await input.inputValue();
                await input.fill('Prueba de reversión');
                await expect(save).toBeEnabled();
                await input.fill(value);
                await expect(save).toBeDisabled();
            }
            await page.getByLabel('Nuevo término', { exact: true }).fill('Temporal');
            await page.getByLabel('Nueva definición').fill('Fila temporal');
            await button('Agregar').click();
            await expect(save).toBeEnabled();
            await button('Quitar').last().click();
            await expect(save).toBeDisabled();
            assert.equal(posts, before);
            await field.fill(changed);
            const search = page.getByLabel('Buscar en Glosario');
            await search.fill('sin coincidencia temporal');
            await expect(save).toBeEnabled();
            await search.fill('');
            await expect(field).toHaveValue(changed);

            const gate = Promise.withResolvers();
            await page.route(
                api,
                async (route) => {
                    await gate.promise;
                    await route.fulfill({
                        status: 503,
                        contentType: 'application/json',
                        body: '{"message":"Fallo temporal de ensayo"}',
                    });
                },
                { times: 1 },
            );
            try {
                await save.click();
                const pending = button('Guardando…');
                await expect(pending).toBeDisabled();
                await pending.evaluate((b) => b.click());
                assert.equal(posts, before + 1);
            } finally {
                gate.resolve();
            }
            await expect(page.getByRole('alert').filter({ hasText: 'Fallo temporal de ensayo' })).toBeVisible();
            await expect(field).toHaveValue(changed);
            await committed(save);
            await expect(save).toBeDisabled();
            await page.reload();
            await tabs.getByRole('button', { name: 'Glosario', exact: true }).click();
            await expect(field).toHaveValue(changed);
            await expect(save).toBeDisabled();
            await field.fill(original);
            await committed(save);
            await expect(save).toBeDisabled();

            await tabs.getByRole('button', { name: 'Ratificación' }).click();
            await page.locator('[data-indicator="I1"]').getByRole('button', { name: 'Pesos y acciones' }).click();
            const indicatorSave = dialog.getByRole('button', { name: 'Guardar', exact: true });
            const indicator = dialog.getByLabel('Nombre del indicador'),
                title = await indicator.inputValue();
            await expect(indicatorSave).toBeDisabled();
            const snapshot = await indicatorSave.evaluate((b) => [
                getComputedStyle(b).color,
                getComputedStyle(b).backgroundColor,
            ]);
            await indicatorSave.hover({ force: true });
            assert.deepEqual(
                await indicatorSave.evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]),
                snapshot,
            );
            const countBeforeEdit = posts;
            await indicator.fill(title + ' · prueba');
            await expect(indicatorSave).toBeEnabled();
            assert.notEqual(await indicatorSave.evaluate((b) => getComputedStyle(b).backgroundColor), snapshot[1]);
            await indicator.fill(title);
            await expect(indicatorSave).toBeDisabled();
            assert.equal(posts, countBeforeEdit);
            await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
        }
    } finally {
        page.off('request', count);
        await page.setViewportSize({ width: 1280, height: 800 });
    }
    console.log('PASS MIDE: mismo menú, historial, foco y navegación sin documentos; Glosario y ficha I1 a 1280 y 390 px.');
}
