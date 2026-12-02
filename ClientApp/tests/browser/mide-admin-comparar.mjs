import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { adminViews, adminSizes } from './mide-admin-capturas.mjs';

const [file, captureDirectory, output, baseline] = process.argv.slice(2);
if (!file || !captureDirectory || !output)
    throw Error('Uso: node mide-admin-comparar.mjs <HTML original> <carpeta mide del ensayo> <salida> [carpeta mide anterior]');
const work = resolve('.artifacts');
await mkdir(work, { recursive: true });
const original = await mkdtemp(join(work, 'mide-html-'));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
try {
    const p = await browser.newPage({ locale: 'es-MX' });
    await p.route(/^https?:/, (route) => route.abort());
    await p.goto(pathToFileURL(resolve(file)).href + '#administracion');
    const tab = (key) => p.locator('[data-act="admTab"][data-t="' + key + '"]');
    const content = p.locator('.admg + *').first();
    const align = (el, size) =>
        el.evaluate((node, y) => scrollTo(0, node.getBoundingClientRect().top + scrollY - y), size === 'mobile' ? 72 : 20);
    const shot = (key, size) => p.screenshot({ path: join(original, key + '-' + size + '.png'), animations: 'disabled' });
    for (const [size, width, height] of adminSizes) {
        await p.setViewportSize({ width, height });
        for (const key of adminViews) {
            await tab(key).click();
            if (key === 'ratif') {
                await p.evaluate(() => scrollTo(0, 0));
                await shot('menu', size);
            }
            if (key === 'glos') {
                await p.locator('[data-gl="0"][data-f="1"]').fill('Definición de prueba A');
                await p.locator('[data-gl="1"][data-f="1"]').fill('Definición de prueba B');
            }
            await align(content, size);
            await shot(key, size);
            if (key === 'ratif') {
                await align(p.locator('#admRf'), size);
                await shot('alcance', size);
                await p.locator('[data-act="pesos"][data-i="I1"]').first().click();
                await p.locator('dialog[open]').waitFor();
                await shot('ficha', size);
                await p.keyboard.press('Escape');
            }
        }
    }
    await tab('priorizacion').click();
    await p.locator('#w1').fill('2');
    await p.locator('[data-act=admSavePrio]').click();
    await tab('respaldo').click();
    await p.getByRole('cell', { name: 'Pesos de priorización', exact: true }).waitFor();
    await p.locator('#toast.show').waitFor({ state: 'hidden' });
    for (const [size, width, height] of adminSizes) {
        await p.setViewportSize({ width, height });
        await align(content, size);
        await shot('bitacora', size);
    }
    await p.close();
    const pair = await browser.newPage();
    const sheet = join(original, 'comparacion.html');
    async function compose(filename, left, right, labels, width, height) {
        const panels = [left, right].map(
            (path, i) => '<section><header>' + labels[i] + '</header><img src="' + pathToFileURL(resolve(path)).href + '"></section>',
        );
        await writeFile(
            sheet,
            '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;display:flex;font:600 16px system-ui;color:#213455}section{width:50%}header{height:34px;padding:5px 14px;background:#edf0f4}img{display:block;width:100%}</style>' +
                panels.join(''),
        );
        await pair.setViewportSize({ width: width * 2, height: height + 34 });
        await pair.goto(pathToFileURL(sheet).href);
        await pair.locator('img').evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
        await pair.screenshot({ path: join(output, filename) });
    }
    for (const [size, width, height] of adminSizes) {
        if (baseline) {
            const filename = 'pilares-' + size + '.png';
            await compose(
                'pilares-antes-' + size + '.png',
                join(original, filename),
                join(baseline, 'pestanas', filename),
                ['HTML original', 'TDV2 antes de la corrección'],
                width,
                height,
            );
        }
        for (const key of [...adminViews, 'menu', 'alcance', 'ficha', 'bitacora']) {
            const filename = key + '-' + size + '.png';
            await compose(
                filename,
                join(original, filename),
                join(captureDirectory, 'pestanas', filename),
                ['HTML original', 'TDV2'],
                width,
                height,
            );
        }
    }
    await compose(
        'roles.png',
        join(captureDirectory, 'ficha-administrador.png'),
        join(captureDirectory, 'ficha-supervisor.png'),
        ['TDV2 · Administrador', 'TDV2 · Supervisor'],
        1280,
        800,
    );
} finally {
    await browser.close();
}
