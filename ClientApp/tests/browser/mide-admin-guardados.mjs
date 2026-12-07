import { expect } from '@playwright/test';

export async function verifyAdministration(page, origin) {
    const nav = page.getByRole('navigation', { name: 'Pestañas de Administración' }),
        dialog = page.getByRole('dialog');
    const open = async (index) => {
        await nav.getByRole('button').nth(index).click();
    };
    const reload = async (index) => {
        await page.reload();
        await open(index);
    };
    const save = async (button) => {
        const response = page.waitForResponse(
            (r) => r.url() === origin + '/mide/api/administracion' && r.request().method() === 'POST',
        );
        await button.click();
        expect((await response).status()).toBe(200);
        await expect(page.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();
    };
    await open(1);
    const objective = page.getByRole('textbox', { name: 'Vinculación con objetivos · P1', exact: true });
    const originalObjective = await objective.inputValue();
    const savePillars = page.getByRole('button', { name: 'Guardar pilares' });
    await objective.fill('Edición temporal');
    await expect(savePillars).toBeEnabled();
    await objective.fill(originalObjective);
    await expect(savePillars).toBeDisabled();
    await objective.fill('Objetivos de la edición sintética');
    await save(savePillars);
    await reload(1);
    await expect(objective).toHaveValue('Objetivos de la edición sintética');
    await open(2);
    const edit = page.locator('[data-record="1.1.1"]').getByRole('button', { name: 'Editar', exact: true });
    await edit.click();
    const field = dialog.getByRole('textbox', { name: 'Temática', exact: true });
    const old = await field.inputValue();
    const recordSave = dialog.getByRole('button', { name: 'Guardar cambios', exact: true });
    await expect(recordSave).toBeDisabled();
    await field.fill('Borrador local');
    await expect(recordSave).toBeEnabled();
    await field.fill(old);
    await expect(recordSave).toBeDisabled();
    const state = async () => {
        const res = await page.context().request.get(origin + '/mide/administracion', { headers: { 'X-TDV2-Page': '1' } });
        return (await res.json()).props.mide.content.view;
    };
    const beforeSubmit = await state();
    let writes = 0;
    const count = (r) => {
        if (r.method() === 'POST' && r.url().endsWith('/mide/api/administracion')) writes++;
    };
    page.on('request', count);
    try {
        await dialog.locator('form').evaluate((form) => form.requestSubmit());
        const afterSubmit = await state();
        expect(afterSubmit.version).toBe(beforeSubmit.version);
        expect(afterSubmit.events).toEqual(beforeSubmit.events);
        expect(writes).toBe(0);
    } finally {
        page.off('request', count);
    }
    await field.fill('Borrador local');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(edit).toBeFocused();
    await edit.click();
    await expect(field).toHaveValue(old);
    await page.keyboard.press('Escape');
    const linked = page.locator('[data-record="1.1.1"]').getByRole('button', { name: /^Indicador .*IP1\.1\.1$/ });
    await linked.click();
    await expect(dialog.getByRole('heading', { name: 'Verificación SMART' })).toBeVisible();
    await dialog.locator('summary').filter({ hasText: 'Evaluación anual' }).click();
    const annual = dialog.getByRole('button', { name: /^Guardar evaluación/ });
    await expect(annual).toBeDisabled();
    await dialog.getByLabel('Pertinencia', { exact: true }).selectOption('3');
    await expect(annual).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(annual).toBeDisabled();
    await dialog.getByLabel('Pertinencia', { exact: true }).selectOption('3');
    await dialog.getByLabel('Hallazgos y recomendación', { exact: true }).fill('Revisión anual de ensayo');
    await save(dialog.getByRole('button', { name: /^Guardar evaluación/ }));
    await expect(annual).toBeDisabled();
    await dialog.getByRole('button', { name: 'Modificar', exact: true }).click();
    await expect(recordSave).toBeDisabled();
    await page.keyboard.press('Escape');
    await reload(2);
    await linked.click();
    await dialog.locator('summary').filter({ hasText: 'Evaluación anual' }).click();
    await expect(dialog.getByLabel('Pertinencia', { exact: true })).toHaveValue('3');
    await expect(annual).toBeDisabled();
    await dialog.getByRole('button', { name: 'Modificar', exact: true }).click();
    await expect(dialog.getByLabel('Medio de verificación', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(linked).toBeFocused();
    await open(3);
    await page.getByRole('button', { name: 'Nuevo indicador de la Política' }).click();
    await dialog.getByRole('combobox', { name: 'Lineamiento que medirá' }).selectOption('GP');
    await dialog.getByLabel('Nombre del indicador').fill('Gestión de la Política');
    await save(dialog.getByRole('button', { name: 'Dar de alta' }));
    await page.getByRole('button', { name: 'Nuevo indicador de la Política' }).click();
    await dialog.getByRole('combobox', { name: 'Lineamiento que medirá' }).selectOption('GP');
    await expect(dialog.getByRole('button',{name:'Dar de alta'})).toBeDisabled();
    await page.keyboard.press('Escape');
    for (const [index, label] of [
        [4, 'Indicador al que aporta'],
        [7, 'Meta del Plan'],
    ]) {
        await open(index);
        const control = page.locator('[data-record]').first().getByRole('button', { name: 'Editar', exact: true });
        await control.click();
        await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
        const action = dialog.getByRole('textbox', { name: 'Acción', exact: true });
        const old = await action.inputValue();
        await action.fill('Borrador de acción');
        await page.keyboard.press('Escape');
        await expect(control).toBeFocused();
        await control.click();
        await expect(action).toHaveValue(old);
        await page.keyboard.press('Escape');
    }
    await open(6);
    await page.locator('[data-record="I1"]').getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(dialog.getByLabel('Dimensión del modelo', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await open(8);
    const tool = page.locator('[data-record]').first().getByRole('button', { name: 'Editar', exact: true });
    await tool.click();
    await dialog.getByLabel('Clave del campo nuevo', { exact: true }).fill('dato_ensayo');
    await dialog.getByLabel('Nombre del campo nuevo', { exact: true }).fill('Dato de ensayo');
    await dialog.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(
        dialog.getByRole('row').filter({ hasText: 'dato_ensayo' }).getByRole('textbox', { name: 'Sección', exact: true }),
    ).toHaveValue('Resultados');
    await save(dialog.getByRole('button', { name: 'Guardar cambios', exact: true }));
    await reload(8);
    await tool.click();
    await expect(
        dialog.getByRole('row').filter({ hasText: 'dato_ensayo' }).getByLabel('Nombre del campo', { exact: true }),
    ).toHaveValue('Dato de ensayo');
    await page.keyboard.press('Escape');
    await open(5);
    const goal = page.getByRole('textbox', { name: 'Nombre de la meta · M1', exact: true });
    const before = await goal.inputValue();
    await goal.fill('Cambio a descartar');
    const saveGoals = page.getByRole('button', { name: 'Guardar cambios', exact: true });
    await expect(saveGoals).toBeEnabled();
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('navigation', { name: 'Módulos de MIDE' }).getByRole('link', { name: 'Guía de uso' }).click();
    await expect(page).toHaveURL(origin + '/mide/administracion');
    await expect(goal).toHaveValue('Cambio a descartar');
    page.once('dialog', (d) => d.dismiss());
    await open(6);
    await expect(goal).toBeVisible();
    await page.getByRole('button', { name: 'Descartar cambios' }).click();
    await expect(goal).toHaveValue(before);
    await expect(saveGoals).toBeDisabled();
    await open(9);
    const axis = page.getByRole('textbox', { name: 'Nombre del eje · 1', exact: true }),
        line = page.getByRole('textbox', { name: 'Texto de la línea · 1.2-a', exact: true });
    await axis.fill('Eje sintético');
    await line.fill('Línea sintética');
    await save(page.getByRole('button', { name: 'Guardar PIDE' }));
    await reload(9);
    await expect(axis).toHaveValue('Eje sintético');
    await expect(line).toHaveValue('Línea sintética');
    const unitKey = page.getByRole('textbox', { name: 'Clave nueva', exact: true }),
        unitName = page.getByRole('textbox', { name: 'Nombre nuevo', exact: true });
    await unitKey.fill('ENSAYO');
    await unitName.fill('Unidad del ensayo');
    await save(page.getByRole('button', { name: 'Guardar unidades', exact: true }));
    await page.getByRole('textbox', { name: 'Clave · ENSAYO', exact: true }).fill('ENSAYO2');
    await save(page.getByRole('button', { name: 'Guardar unidades', exact: true }));
    await reload(9);
    await expect(page.getByRole('textbox', { name: 'Nombre · ENSAYO2', exact: true })).toHaveValue('Unidad del ensayo');
    await expect(page.getByRole('textbox', { name: 'Clave · ENSAYO', exact: true })).toHaveCount(0);
    await open(11);
    const management = page
        .locator('section.mide-panel')
        .filter({ has: page.getByRole('heading', { name: 'Gestión de la Política · indicadores que la miden', exact: true }) })
        .getByRole('textbox')
        .first();
    await management.fill('A1.1; A1.2');
    await save(page.getByRole('button', { name: 'Guardar asignación', exact: true }));
    await reload(11);
    await expect(management).toHaveValue('A1.1, A1.2');
    const advanced = page.getByRole('combobox', { name: 'Catálogo', exact: true });
    await expect(advanced.locator('option')).toHaveCount(12);
    await advanced.selectOption('poaUR');
    const json = page.getByLabel('Catálogo JSON');
    await json.fill('{');
    await expect(page.getByRole('button', { name: 'Guardar poaUR' })).toBeDisabled();
    await expect(page.getByRole('alert').filter({ hasText: 'JSON válido' })).toBeVisible();
    await reload(11);
    await advanced.selectOption('poaUR');
    const doc = JSON.parse(await json.inputValue());
    await json.fill(JSON.stringify(doc));
    await expect(page.getByRole('button', { name: 'Guardar poaUR' })).toBeDisabled();
    doc[0].name = 'Unidad sintética';
    await json.fill(JSON.stringify(doc));
    await save(page.getByRole('button', { name: 'Guardar poaUR' }));
    await reload(9);
    await expect(page.getByRole('textbox', { name: 'Nombre · ' + doc[0].id, exact: true })).toHaveValue('Unidad sintética');
    await open(12);
    const weight = page.getByRole('spinbutton', { name: 'Peso · 1', exact: true });
    await weight.fill('2.5');
    await save(page.getByRole('button', { name: 'Guardar pesos' }));
    await reload(12);
    await expect(weight).toHaveValue('2.5');
    await open(13);
    const audit = page.getByRole('table', { name: 'Bitácora de cambios' });
    await expect(audit.getByRole('columnheader')).toHaveCount(5);
    const pendingDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar configuración (JSON)' }).click();
    const dl = await pendingDownload;
    const response = await page.context().request.get(origin + '/mide/api/administracion/respaldo');
    expect(response.status()).toBe(200);
    const beforeRestore = await audit.locator('tbody tr').count();
    await page
        .getByLabel('Archivo de configuración')
        .setInputFiles({ name: dl.suggestedFilename(), mimeType: 'application/json', buffer: await response.body() });
    await expect(audit.locator('tbody tr')).toHaveCount(beforeRestore);
    page.once('dialog', (d) => d.accept());
    await save(page.getByRole('button', { name: 'Restaurar configuración', exact: true }));
    await expect(audit.locator('tbody tr').first()).toContainText('Restauración');
    await page.reload();
}
