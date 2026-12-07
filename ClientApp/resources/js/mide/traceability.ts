import type { Row, Rows } from './catalog';

export type Report = {
    id: string;
    name: string;
    links: string[];
    year?: string;
    unit?: string;
    period?: string;
    description?: string;
    lines?: string[];
    pide?: string[];
};
export type MapData = { rows: Rows; reporting: { activities: Report[]; poa: Report[]; pide: Report[] } };
export type MapView = 'plan' | 'rendicion';
export type Filters = {
    query: string;
    pillar: string;
    phase: string;
    area: string;
    state: string;
    decision: string;
    year: string;
    policy: boolean;
};
export type Item = { key: string; row: Row; column: number; table: string };
export type Edge = { from: string; to: string; kind: 'propio' | 'directo' | 'lineamiento' };
export type Graph = { view: MapView; items: Item[]; edges: Edge[]; columns: string[] };
export const columnNames = {
    plan: ['Indicadores de la Política', 'Acciones de la Política', 'Metas del Plan', 'Indicadores del Plan', 'Acciones del Plan'],
    rendicion: ['Actividades DGESUI', 'Metas POA', 'Acciones de Política y Plan', 'Lineamientos', 'PIDE'],
};
export const split = (s?: string) => (s || '').split(',').filter(Boolean);
const key = (table: string, id: string) => table + '/' + id;
export function buildGraph(data: MapData, view: MapView, f: Filters): Graph {
    const { rows, reporting } = data;
    const items: Item[] = [],
        edges: Edge[] = [];
    function add(table: string, row: Row, column: number) {
        items.push({ key: key(table, row.id), table, row, column });
    }
    function link(a: string, id: string, b: string, other: string, kind: Edge['kind'] = 'directo') {
        edges.push({ from: key(a, id), to: key(b, other), kind });
    }
    const lines = rows.lineamientos.filter((l) => !f.pillar || l.pillar === f.pillar);
    const allowedLines = new Set(lines.map((l) => l.id));
    const goalPhases = rows.fases.filter((p) => !f.phase || (f.phase === 'focus' ? p.focus === 'Sí' : p.id === f.phase));
    const goals = rows.metas.filter((g) => goalPhases.some((p) => p.id === g.phase));
    const plan = rows.indicadoresPlan.filter((i) => goals.some((g) => g.id === i.parent));
    const policy = rows.indicadoresPolitica.filter((i) => allowedLines.has(i.parent));
    const actionTable = (id: string) => (rows.accionesPolitica.some((a) => a.id === id) ? 'accionesPolitica' : 'accionesPlan');
    const actionFilter = (a: Row) =>
        (!f.area || split(a.areas).includes(f.area)) &&
        (!f.state || a.state === f.state) &&
        (!f.decision || (a.decision || '-') === f.decision);
    if (view === 'plan') {
        const pa = rows.accionesPolitica.filter((a) => policy.some((i) => i.id === a.parent) && actionFilter(a));
        const pl = rows.accionesPlan.filter(
            (a) =>
                plan.some((i) => i.id === a.parent) &&
                actionFilter(a) &&
                (!f.pillar || split(a.lines).some((l) => allowedLines.has(l))),
        );
        if (f.policy) {
            for (const i of policy) {
                if (
                    (!f.area && (!f.state || i.state === f.state) && (!f.decision || (i.decision || '-') === f.decision)) ||
                    pa.some((a) => a.parent === i.id)
                )
                    add('indicadoresPolitica', i, 0);
            }
            for (const a of pa) {
                add('accionesPolitica', a, 1);
                link('indicadoresPolitica', a.parent, 'accionesPolitica', a.id, 'propio');
                if (a.shared) link('accionesPolitica', a.id, actionTable(a.shared), a.shared);
            }
        }
        const filtered = !!(f.area || f.pillar || f.state || f.decision);
        const indicators = plan.filter(
            (i) =>
                !filtered ||
                pl.some((a) => a.parent === i.id) ||
                (!f.area && !f.pillar && (!f.state || i.state === f.state) && (!f.decision || (i.decision || '-') === f.decision)),
        );
        for (const g of goals.filter((g) => !filtered || indicators.some((i) => i.parent === g.id))) add('metas', g, 2);
        for (const i of indicators) {
            add('indicadoresPlan', i, 3);
            link('metas', i.parent, 'indicadoresPlan', i.id, 'propio');
        }
        for (const a of pl) {
            add('accionesPlan', a, 4);
            link('indicadoresPlan', a.parent, 'accionesPlan', a.id, 'propio');
            for (const i of policy.filter((i) => split(a.lines).includes(i.parent)))
                link('indicadoresPolitica', i.id, 'accionesPlan', a.id, 'lineamiento');
        }
    } else {
        function report(table: string, r: Report, col: number) {
            const { id, name, period, description, unit, year } = r;
            add(table, { id, name, period: period || '', description: description || '', unit: unit || '', year: year || '' }, col);
            for (const a of r.links) link(table, id, actionTable(a), a);
        }
        const reports = reporting.poa.filter((r) => r.year === f.year && (!f.area || r.unit === f.area));
        const activities = reporting.activities.filter((r) => r.year === f.year);
        const allowedActions = new Set(
            [...rows.accionesPlan, ...rows.accionesPolitica]
                .filter((a) => !f.pillar || split(a.lines).some((l) => allowedLines.has(l)))
                .map((a) => a.id),
        );
        const matchesPillar = (r: Report) => !f.pillar || r.links.some((id) => allowedActions.has(id));
        const reportActions = new Set([...reports, ...activities, ...reporting.pide].flatMap((r) => r.links));
        const usedLines = new Set([...rows.lineas.flatMap((p) => split(p.lines)), ...reporting.pide.flatMap((p) => p.lines || [])]);
        for (const r of activities.filter(matchesPillar)) report('activities', r, 0);
        for (const r of reports.filter(matchesPillar)) {
            report('poa', r, 1);
            for (const id of r.pide || []) link('poa', r.id, 'pide', id);
        }
        for (const table of ['accionesPolitica', 'accionesPlan']) {
            for (const a of rows[table]) {
                const related = split(a.lines);
                if (!allowedActions.has(a.id) || !reportActions.has(a.id)) continue;
                add(table, a, 2);
                related.forEach((l, i) => {
                    usedLines.add(l);
                    link(table, a.id, 'lineamientos', l, i ? 'lineamiento' : 'directo');
                });
            }
        }
        for (const l of lines.filter((l) => usedLines.has(l.id))) add('lineamientos', l, 3);
        for (const p of rows.lineas.filter((p) => !f.pillar || split(p.lines).some((l) => allowedLines.has(l)))) {
            add('lineas', p, 4);
            for (const l of split(p.lines)) link('lineamientos', l, 'lineas', p.id, 'lineamiento');
        }
        for (const p of reporting.pide.filter((p) => !f.pillar || p.lines?.some((l) => allowedLines.has(l)))) {
            report('pide', p, 4);
            for (const l of p.lines || []) link('lineamientos', l, 'pide', p.id, 'lineamiento');
        }
    }
    const keys = new Set(items.map((i) => i.key));
    const graph = { view, items, edges: edges.filter((e) => keys.has(e.from) && keys.has(e.to)), columns: columnNames[view] };
    const q = f.query.trim().toLocaleLowerCase();
    if (!q) return graph;
    const matches = graph.items.filter(({ row }) =>
        [row.id, row.name, row.parent].filter(Boolean).join(' ').toLocaleLowerCase().includes(q),
    );
    return subset(
        graph,
        connected(
            graph,
            matches.map((n) => n.key),
        ),
    );
}
export function subset(g: Graph, keys: Set<string>): Graph {
    return { ...g, items: g.items.filter((n) => keys.has(n.key)), edges: g.edges.filter((e) => keys.has(e.from) && keys.has(e.to)) };
}
// Walk ownership up and down separately. Crossing a line never makes sibling indicators owners of an action.
export function connected(g: Graph, seeds: string[]) {
    function walk(start: Iterable<string>, forward: boolean, ownersOnly = false) {
        const neighbors = new Map<string, string[]>();
        for (const e of g.edges) {
            if (ownersOnly && e.kind !== 'propio') continue;
            const [a, b] = forward ? [e.from, e.to] : [e.to, e.from];
            const adjacent = neighbors.get(a);
            if (adjacent) adjacent.push(b);
            else neighbors.set(a, [b]);
        }
        const queue = [...start],
            found = new Set(queue);
        for (let i = 0; i < queue.length; i++) {
            for (const next of neighbors.get(queue[i]) || []) {
                if (!found.has(next)) {
                    found.add(next);
                    queue.push(next);
                }
            }
        }
        return found;
    }
    if (g.view === 'rendicion') return new Set([...walk(seeds, true), ...walk(seeds, false)]);
    const descendants = walk(seeds, true, true);
    const linked = new Set(descendants);
    for (const edge of g.edges) {
        if (edge.kind === 'propio') continue;
        if (descendants.has(edge.from)) linked.add(edge.to);
        if (descendants.has(edge.to)) linked.add(edge.from);
    }
    return walk(linked, false, true);
}

export function mapLayout(columns: Item[][], data: MapData, view: MapView) {
    const points = new Map<string, { x: number; y: number }>();
    const headers: { text: string; y: number }[] = [];
    const put = (n: Item, y: number) => points.set(n.key, { x: 8 + 244 * n.column, y });
    if (view === 'plan') {
        const pillarOf = new Map(data.rows.lineamientos.map((l) => [l.id, l.pillar]));
        const namedPillars = new Map(data.rows.pilares.map((p) => [p.id, p.name]));
        const policies = new Map<string, Item[]>();
        for (const n of columns[0]) {
            const id = pillarOf.get(n.row.parent) || '';
            const group = policies.get(id);
            if (group) group.push(n);
            else policies.set(id, [n]);
        }
        let y = 45;
        for (const [pillar, indicators] of policies) {
            headers.push({ text: pillar + ' · ' + (namedPillars.get(pillar) || ''), y });
            y += 20;
            for (const indicator of indicators) {
                put(indicator, y);
                const children = columns[1].filter((a) => a.row.parent === indicator.row.id);
                children.forEach((a, i) => put(a, y + i * 30));
                y += Math.max(1, children.length) * 30 + 6;
            }
        }
        y = 45;
        for (const goal of columns[2]) {
            put(goal, y);
            const indicators = columns[3].filter((i) => i.row.parent === goal.row.id);
            for (const indicator of indicators) {
                put(indicator, y);
                const children = columns[4].filter((a) => a.row.parent === indicator.row.id);
                children.forEach((a, i) => put(a, y + i * 30));
                y += Math.max(1, children.length) * 30;
            }
            if (!indicators.length) y += 30;
            y += 8;
        }
    }
    for (const col of columns) {
        let y = 45;
        for (const n of col) if (points.has(n.key)) y = Math.max(y, points.get(n.key)!.y + 30);
        for (const n of col)
            if (!points.has(n.key)) {
                put(n, y);
                y += 30;
            }
    }
    return { points, headers, height: Math.max(100, ...Array.from(points.values(), (p) => p.y + 40)) };
}
