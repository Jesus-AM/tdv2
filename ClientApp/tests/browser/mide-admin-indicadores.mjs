import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '@playwright/test';

async function verifyTabGroups(nav, width) {
    const groups = await nav.locator(':scope > div').evaluateAll((rows) =>
        rows.map((row) => {
            const title = row.querySelector('h2').getBoundingClientRect();
            return [...row.querySelectorAll('button')].map((button) => {
                const box = button.getBoundingClientRect(),
                    text = document.createRange();
                text.selectNodeContents(button);
                return {
                    lines: new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size,
                    rightOfTitle: box.left >= title.right,
                    belowTitle: box.top >= title.bottom,
                    inside: box.right <= document.documentElement.clientWidth && box.left >= 0,
                };
            });
        }),
    );
    assert.deepEqual(
        groups.map((group) => group.length),
        [1, 4, 3, 6],
    );
    assert(
        groups.flat().every((b) => b.inside && b.lines === 1 && (width === 390 ? b.belowTitle : b.rightOfTitle)),
        'Pestañas cortadas o divididas a ' + width,
    );
}

async function reachLastAction(page, row) {
    const frame = row.locator('xpath=ancestor::div[@role="region"][1]');
    const last = row.getByRole('button', { name: 'Dar de baja', exact: true });
    const visible = () =>
        last.evaluate((button) => {
            const b = button.getBoundingClientRect(),
                f = button.closest('[role="region"]').getBoundingClientRect();
            return (
                b.left >= f.left &&
                b.right <= f.right &&
                b.right <= document.documentElement.clientWidth &&
                button.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))
            );
        });
    await frame.evaluate((el) => {
        el.scrollLeft = 0;
        window.scrollBy(0, el.getBoundingClientRect().top - 240);
    });
    assert.equal(await visible(), false);
    const box = await frame.boundingBox();
    const session = await page.context().newCDPSession(page);
    try {
        await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        const y = Math.round(box.y + 48);
        for (let swipe = 0; swipe < 8 && !(await visible()); swipe++) {
            const start = box.x + box.width - 20,
                distance = box.width - 40;
            for (let i = 0; i <= 8; i++) {
                await session.send('Input.dispatchTouchEvent', {
                    type: i ? 'touchMove' : 'touchStart',
                    touchPoints: [{ x: start - (distance * i) / 8, y }],
                });
            }
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
        }
        await expect.poll(visible, { message: 'Dar de baja visible después del gesto táctil' }).toBe(true);
    } finally {
        await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await session.detach();
    }
    await frame.focus();
    await frame.evaluate((el) => {
        el.scrollLeft = 0;
    });
    const controls = await row.locator('button:enabled').count();
    for (let i = 0; i < controls; i++) await page.keyboard.press('Tab');
    await expect(last).toBeFocused();
    await expect.poll(visible, { message: 'Dar de baja visible al recibir el foco con Tab' }).toBe(true);
    assert.equal(await page.evaluate(() => window.scrollX), 0);
}

export async function verifyIndicatorLayout(page, directory) {
    const nav = page.getByRole('navigation', { name: 'Pestañas de Administración' });
    for (const [width, height] of [
        [1920, 1080],
        [1280, 800],
        [768, 1024],
        [390, 844],
    ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        await verifyTabGroups(nav, width);
        for (const [group, tab] of [
            [1, 'Indicadores'],
            [1, 'Acciones'],
            [2, 'Acciones'],
            [2, 'Indicadores'],
        ]) {
            await nav
                .locator(':scope > div')
                .nth(group)
                .getByRole('button', { name: new RegExp('^' + tab) })
                .click();
            const actions = page.locator('.admin-catalog td .mide-row-actions');
            await actions.first().waitFor();
            const aligned = await actions.evaluateAll((groups) =>
                groups.every((group) => {
                    const buttons = [...group.querySelectorAll('button')];
                    let end = -1;
                    return buttons.every((button) => {
                        const box = button.getBoundingClientRect(),
                            text = document.createRange();
                        text.selectNodeContents(button);
                        const ok =
                            box.top === buttons[0].getBoundingClientRect().top &&
                            box.left > end &&
                            text.getClientRects().length === 1;
                        end = box.right;
                        return ok;
                    });
                }),
            );
            assert(aligned, tab + ' / grupo ' + group + ' a ' + width);
            assert(
                await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
                'Desbordamiento a ' + width,
            );
        }
        const row = page.locator('tr[data-record="I1"]');
        await expect(row.locator('.mide-row-actions button')).toHaveText(['Editar', 'Pesos', 'Dar de baja']);
        if (width === 1920) {
            const layout = await row.evaluate((el) => {
                const main = el.closest('main'),
                    frame = el.closest('[role="region"]'),
                    style = getComputedStyle(main);
                return {
                    outside: document.documentElement.clientWidth - main.getBoundingClientRect().right,
                    left: style.paddingLeft,
                    right: style.paddingRight,
                    tableOverflow: frame.scrollWidth - frame.clientWidth,
                };
            });
            assert(
                layout.outside <= 1 && layout.left === layout.right && layout.tableOverflow <= 1,
                'El contenido no aprovecha el escritorio',
            );
            await page.evaluate(() => scrollTo(0, 0));
        } else if (width === 390) await reachLastAction(page, row);
        if (width === 390 || width === 1920)
            await page.screenshot({ path: join(directory, 'plan-indicadores-' + width + '.png'), animations: 'disabled' });
    }
}
