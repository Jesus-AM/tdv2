import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyMideSession(newContext, origin) {
    const entry = '/mide', admin = entry + '/administracion', deep = admin + '?pestana=glosario';
    const logins = [];
    const hops = [];
    const context = await newContext(destination => logins.push(destination),
        (path, status, location) => hops.push({ path, status, location }));
    const page = await context.newPage();
    const documents = [];
    page.on('framenavigated', frame => {
        if (frame === page.mainFrame()) documents.push(new URL(frame.url()).pathname);
    });
    async function control(path) {
        const response = await context.request.post(origin + path, { headers: { 'X-Fixture-Key': process.env.TDV2_BROWSER_KEY } });
        assert.equal(response.status(), 200);
    }
    const minutes = n => control('/__fixture/photo-control?minutes=' + n);
    async function session() {
        const response = await context.request.get(origin + '/session/status');
        assert.equal(response.status(), 200);
        return response.json();
    }
    async function sameSession(original) {
        const current = await session();
        assert.equal(current.id, original.id);
        assert.equal(current.expires_at, original.expires_at);
        assert.equal(current.expires_at - current.started_at, 7200000);
    }
    const administration = () => expect(page.getByRole('heading', { name: 'Administración', exact: true })).toBeVisible();
    async function reenter(path) {
        const firstHop = hops.length, firstLogin = logins.length, firstDocument = documents.length;
        await page.goto(origin + path);
        assert.deepEqual(hops[firstHop], { path, status: 302, location: '/connect?returnUrl=' + encodeURIComponent(path) });
        assert.deepEqual(logins.slice(firstLogin), [path]);
        await expect(page).toHaveURL(origin + (path === deep ? deep : admin));
        await administration();
        if (path === deep) await expect(page.getByRole('searchbox', { name: 'Buscar en Glosario' })).toBeVisible();
        assert(!documents.slice(firstDocument).includes('/'), 'La reentrada pasó por la portada pública');
        console.log(`PASS Edge GET ${path} → 302 ${hops[firstHop].location} → ${page.url().slice(origin.length)}`);
    }
    async function firstRequestAfterExpiry(path, previous) {
        await control('/__fixture/session-advance');
        await reenter(path);
        const current = await session();
        assert.notEqual(current.id, previous.id);
        assert.equal(current.expires_at - current.started_at, 7200000);
        return current;
    }
    const expiryCheck = () => page.waitForResponse(r => new URL(r.url()).pathname === '/session/expire');
    const deferred = Promise.withResolvers();
    try {
        await page.clock.install();
        await page.goto(origin + entry);
        await administration();
        assert.deepEqual(logins, [entry]);
        const first = await session();
        await minutes(119);
        await page.goto(origin + entry);
        await administration();
        await page.reload();
        await administration();
        await sameSession(first);

        // El reloj del navegador llega primero. Un fallo de transporte tampoco acredita el vencimiento.
        await page.route('**/session/expire', route => route.fulfill({ status: 503, body: '' }), { times: 1 });
        let check = expiryCheck();
        await page.clock.fastForward(61000);
        assert.equal((await check).status(), 503);
        await expect(page.getByRole('dialog', { name: /Comprobando la vigencia/ })).toBeVisible();
        check = expiryCheck();
        await page.clock.fastForward(6000);
        assert.equal((await check).status(), 200);
        await administration();
        await sameSession(first);
        await minutes(120);
        check = expiryCheck();
        await page.clock.fastForward(61000);
        assert.equal((await check).status(), 401);
        await expect(page).toHaveURL(origin + '/');
        await page.clock.fastForward(7200000);
        assert.equal(documents.filter(p => p === '/').length, 1);
        assert.deepEqual(logins, [entry]);
        for (const [url, headers] of [[entry + '/api/glosario', { Accept: 'text/html' }], [deep, { Accept: 'text/html', 'X-TDV2-Page': '1' }]]) {
            const response = await context.request.get(origin + url, { headers, maxRedirects: 0 });
            assert.equal(response.status(), 401);
            assert.equal((await response.json()).sessionExpired, true);
        }

        await reenter(deep);
        const second = await session();
        assert.notEqual(first.id, second.id);
        assert.deepEqual(logins, [entry, deep]);

        // Esta pestaña recibió la sesión anterior. Se despierta tras la reentrada directa a /mide.
        const old = await context.newPage();
        await old.clock.install();
        const pending = Promise.withResolvers();
        await old.route('**/mide/administracion', async route => {
            if (!route.request().headers()['x-tdv2-page']) return route.fallback();
            const response = await route.fetch();
            pending.resolve();
            await deferred.promise;
            await route.fulfill({ response });
        });
        await old.goto(origin + admin);
        await pending.promise;
        const third = await firstRequestAfterExpiry(entry, second);
        const currentChecked = page.waitForResponse(r => new URL(r.url()).pathname === '/session/status');
        deferred.resolve();
        assert.equal((await currentChecked).status(), 200);
        // La pestaña obsoleta usa su propio identificador al despertarse con la nueva cookie.
        const staleCheck = old.waitForResponse(r => ['/session/expire', '/session/status'].includes(new URL(r.url()).pathname)
            && r.status() === 409);
        await old.clock.fastForward(7200000);
        await staleCheck;
        await expect(old).toHaveURL(origin + '/');
        await expect(page).toHaveURL(origin + admin);
        await sameSession(third);

        for (const [scenario, code, message] of [
            ['suspended', 403, /Tu cuenta no tiene acceso a MIDE/],
            ['unavailable', 503, /No fue posible comprobar tu acceso a MIDE/],
        ]) {
            await control('/__digitalfixture/mide-access?scenario=' + scenario);
            assert.equal((await page.goto(origin + entry)).status(), code);
            await expect(page.getByText(message).first()).toBeVisible();
            await expect(page.getByRole('link', { name: 'Mi espacio' })).toBeVisible();
            await sameSession(third);
            await control('/__digitalfixture/mide-access?scenario=active');
        }
        const fourth = await firstRequestAfterExpiry(entry + '/', third);
        await firstRequestAfterExpiry(deep, fourth);
        await control('/__fixture/session-advance');
        const api = await context.request.get(origin + entry + '/api/glosario', { headers: { Accept: 'text/html' }, maxRedirects: 0 });
        assert.equal(api.status(), 401);
        assert.equal((await api.json()).sessionExpired, true);
        console.log('PASS Edge MIDE: primera navegación vencida a /mide, /mide/ y Glosario por /connect; marca previa, plazo original, portada en reposo, API 401, pestaña antigua 409 y avisos 403/503.');
    } finally {
        deferred.resolve();
        await minutes(0);
        await context.close();
    }
}
