import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../../resources/js/mide/traceability.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { buildGraph, connected } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('Una meta reúne las contribuciones de ambos indicadores del lineamiento y conserva la propiedad de cada acción', () => {
    const rows = {
        fases: [{ id: '1' }],
        metas: [{ id: 'M1', phase: '1' }],
        indicadoresPlan: [{ id: 'I1', parent: 'M1' }],
        lineamientos: [{ id: '1.1.1', pillar: 'P1' }],
        indicadoresPolitica: [
            { id: 'IP1.1.1', parent: '1.1.1' },
            { id: 'IP1.1.1-2', parent: '1.1.1' },
        ],
        accionesPlan: [{ id: 'A1', parent: 'I1', lines: '1.1.1' }],
        accionesPolitica: [
            { id: 'AP1', parent: 'IP1.1.1' },
            { id: 'AP2', parent: 'IP1.1.1-2' },
        ],
    };
    const graph = buildGraph({ rows }, 'plan', { query: '', phase: '', area: '', pillar: '', state: '', decision: '', policy: true });
    const goal = connected(graph, ['metas/M1']);
    for (const id of ['IP1.1.1', 'IP1.1.1-2']) assert(goal.has('indicadoresPolitica/' + id));
    const first = connected(graph, ['indicadoresPolitica/IP1.1.1']);
    assert(first.has('accionesPolitica/AP1'));
    assert(!first.has('accionesPolitica/AP2'));
    assert(!first.has('indicadoresPolitica/IP1.1.1-2'));
    assert(first.has('metas/M1'));
});
