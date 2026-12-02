import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export const adminViews = [
    'ratif',
    'pilares',
    'lineamientos',
    'indpol',
    'accpol',
    'hitos',
    'metas',
    'accplan',
    'diag',
    'rc',
    'glos',
    'config',
    'priorizacion',
    'respaldo',
];
export const adminSizes = [
    ['desktop', 1280, 800],
    ['mobile', 390, 844],
];

export async function captureAdministration(page, directory) {
    const nav = page.getByRole('navigation', { name: 'Pestañas de Administración' });
    await mkdir(directory, { recursive: true });
    const shot = async (name) => {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' });
    };
    for (const [size, width, height] of adminSizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        const aligned = await nav.locator(':scope > div').evaluateAll(
            (rows, mobile) =>
                rows.every((row) => {
                    const title = row.querySelector('h2').getBoundingClientRect();
                    const buttons = [...row.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
                    return mobile
                        ? title.bottom <= buttons[0].top
                        : buttons.every((b) => b.top === buttons[0].top && b.left >= title.right);
                }),
            size === 'mobile',
        );
        if (!aligned) throw Error('La distribución de los cuatro grupos cambió en ' + size);
        for (const [index, key] of adminViews.entries()) {
            await nav.getByRole('button').nth(index).click();
            const content = page.locator('.mide-content');
            if (key === 'ratif') {
                await page.evaluate(() => scrollTo(0, 0));
                await shot('menu-' + size);
            }
            if (key === 'glos') {
                const definitions = content.getByLabel(/^Definición ·/);
                await definitions.nth(0).fill('Definición de prueba A');
                await definitions.nth(1).fill('Definición de prueba B');
            }
            await content.evaluate(
                (el, offset) => scrollTo(0, el.getBoundingClientRect().top + scrollY - offset),
                size === 'mobile' ? 72 : 20,
            );
            await shot(key + '-' + size);
            if (key === 'ratif') {
                await page
                    .getByLabel('Alcance', { exact: true })
                    .evaluate((el, y) => scrollTo(0, el.getBoundingClientRect().top + scrollY - y), size === 'mobile' ? 72 : 20);
                await shot('alcance-' + size);
                await page.locator('[data-indicator="I1"]').getByRole('button', { name: 'Pesos y acciones' }).click();
                await page.getByRole('dialog').waitFor();
                await shot('ficha-' + size);
                await page.keyboard.press('Escape');
            }
        }
    }
    await nav.getByRole('button').nth(12).click();
    await page.getByRole('spinbutton', { name: 'Peso · 1', exact: true }).fill('2');
    const saved = page.waitForResponse((r) => r.url().endsWith('/mide/api/administracion') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Guardar pesos', exact: true }).click();
    if ((await saved).status() !== 200) throw Error('No se guardó el peso del ensayo.');
    await nav.getByRole('button').nth(13).click();
    await page.getByRole('table', { name: 'Bitácora de cambios' }).waitFor();
    // Abrir una lectura nueva deja el encuadre libre de mensajes transitorios.
    await page.reload();
    await nav.getByRole('button').nth(13).click();
    for (const [size, width, height] of adminSizes) {
        await page.setViewportSize({ width, height });
        await page
            .locator('.mide-content')
            .evaluate((el, y) => scrollTo(0, el.getBoundingClientRect().top + scrollY - y), size === 'mobile' ? 72 : 20);
        await shot('bitacora-' + size);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
}
