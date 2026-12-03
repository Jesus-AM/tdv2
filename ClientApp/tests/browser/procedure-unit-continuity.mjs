import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

const origin = process.env.TDV2_BROWSER_ORIGIN, key = process.env.TDV2_BROWSER_KEY;
if (!origin?.startsWith('https://127.0.0.1:') || !key) throw Error('Se requiere el entorno PostgreSQL aislado.');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
async function login() {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname !== '/connect') return route.continue();
        const response = await route.fetch({ maxRedirects: 0 }), headers = response.headers();
        if (headers.location?.startsWith('https://login.microsoftonline.com/')) {
            headers.location = origin + '/connect?code=synthetic-code&state=' + encodeURIComponent(new URL(headers.location).searchParams.get('state'));
        }
        return route.fulfill({ response, headers });
    });
    const page = await context.newPage();
    await page.goto(origin + '/connect?returnUrl=/inicio');
    await expect(page).toHaveURL(origin + '/inicio');
    return page;
}
try {
    const page = await login();
    const api = page.context().request;
    const control = async step => assert.equal((await api.post(origin + '/__fixture/ur-' + step, { headers: { 'X-Fixture-Key': key } })).status(),200);
    const data = async url => {
        const response = await api.get(origin + url,{ headers: { 'X-TDV2-Page': '1', Accept: 'application/json' } });
        assert.equal(response.status(),200);
        return (await response.json()).props;
    };
    const field = page.getByLabel('¿Qué entrega? 1',{ exact:true });
    const open = async route => {
        await page.goto(origin + route);
        await page.getByRole('tab',{ name:'Identificación general',exact:true }).click();
        await expect(page.getByLabel('Cargando estado de colaboración')).toHaveCount(0);
    };
    const edit = async (route,value) => {
        await field.click();
        await expect(page.locator('[data-edit-block="identificacion:inicial"]')).toHaveAttribute('data-edit-state','owned');
        const save = page.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname === route + '/bloques');
        await field.fill(value);
        assert.equal((await save).status(),200);
        await page.getByRole('button',{name:'Guardar',exact:true}).click();
        await expect(page.locator('[data-edit-state="owned"]')).toHaveCount(0);
    };
    async function send() {
        await page.getByRole('tab',{ name:'Revisar y enviar' }).click();
        await page.getByRole('button',{ name:'Enviar formato',exact:true }).click();
        const done = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/enviar') && r.request().method() === 'POST');
        await page.getByRole('dialog').getByRole('button',{ name:'Confirmar envío',exact:true }).click();
        assert.equal((await done).status(),200);
    }
    await open('/formatos/A3');
    await edit('/formatos/A3','Borrador de la dependencia directa en 2026');
    await open('/formatos/A4'); await send();
    const original = await data('/formatos/A4');
    await page.goto(origin + '/inicio');
    await control('2027');
    await page.reload();
    await expect(page.getByRole('heading',{ name:'Área sintética A3',exact:true })).toBeVisible();
    await open('/formatos/A3b');
    await expect(field).toHaveValue('Borrador de la dependencia directa en 2026');
    await edit('/formatos/A3b','Continuación del borrador en 2027');
    await open('/formatos/A3b');
    await expect(field).toHaveValue('Continuación del borrador en 2027');
    await send();
    const continued = await data('/formatos/A3b');
    assert.equal(continued.entrega.etapa.ejercicio,2026);
    assert(continued.enviadoEn);
    assert.equal(continued.unidad.id_ur, 'A3');
    assert.equal(continued.unidad.ejercicio, 2026);
    await open('/formatos/A4b');
    await expect(field).toHaveValue(original.contenido.identificacion[0].resultado);
    const assertDelivery = async route => {
        const current = await data(route);
        assert.deepEqual([current.enviadoEn,current.entrega,current.contenido,current.porcentaje],
            [original.enviadoEn,original.entrega,original.contenido,original.porcentaje]);
        assert.equal(current.editable,false);
    };
    await assertDelivery('/formatos/A4b');
    await control('retiro');
    await page.goto(origin + '/inicio');
    await expect(page.getByText('UR no existe en el catálogo vigente',{exact:false})).toBeVisible();
    const row = (await data('/inicio')).formatos.find(r => r.cve_ur === '02311');
    await open(row.url);
    await expect(page.getByText('UR no existe en el catálogo vigente',{exact:false})).toBeVisible();
    await expect(field).toHaveValue(original.contenido.identificacion[0].resultado);
    await assertDelivery(row.url);
    await control('otra-cuenta');
    const other = await login();
    await expect(other.getByRole('heading',{name:'Área sintética B',exact:true})).toBeVisible();
    await expect(other.getByText('UR no existe en el catálogo vigente',{exact:false})).toHaveCount(0);
    assert.equal((await other.goto(origin + row.url)).status(),403);
    assert.equal((await other.context().request.get(origin + row.url + '/estado?tab=' + crypto.randomUUID())).status(),403);
    await control('regreso'); await open('/formatos/A4b'); await assertDelivery('/formatos/A4b');
    await expect(page.getByText('UR no existe en el catálogo vigente',{exact:false})).toHaveCount(0);
    console.log('PASS Edge · rama 23000: borrador 2026, autoguardado y envío en 2027; envío indirecto, retiro, regreso y cuenta de otra rama 403.');
} finally { await browser.close(); }
