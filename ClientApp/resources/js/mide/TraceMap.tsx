import { useMemo, useRef, useState } from 'react';
import { router } from '@/lib/navigation';
import {
    buildGraph,
    connected,
    mapLayout,
    subset,
    type Filters,
    type Graph,
    type Item,
    type MapData,
    type MapView,
} from './traceability';
import './trace-map.css';

const palette = ['#543985', '#327265', '#9c641d', '#24578a', '#426d92'];
const decisions: Record<string, string> = { '-': '#8b98a6', 'Se queda igual': '#368058', Modificar: '#bd861d', Eliminar: '#b74949' };
const kinds = { propio: 'Pertenece al indicador o meta', directo: 'Vínculo directo', lineamiento: 'Contribución por lineamiento' };
const editTables = [
    'indicadoresPolitica',
    'accionesPolitica',
    'metas',
    'indicadoresPlan',
    'accionesPlan',
    'lineamientos',
    'lineas',
    'activities',
    'poa',
    'pide',
];
function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob),
        a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function csv(g: Graph) {
    const rows = [['Tipo', 'Clave', 'Nombre', 'Peso (%)', 'Relación', 'Elemento relacionado']];
    for (const n of g.items) {
        const edges = g.edges.filter((e) => e.from === n.key || e.to === n.key);
        const fields = [g.columns[n.column], n.row.id, n.row.name, n.row.weight || ''];
        if (!edges.length) rows.push([...fields, '', '']);
        for (const e of edges) rows.push([...fields, kinds[e.kind], (e.from === n.key ? e.to : e.from).split('/')[1]]);
    }
    const quote = (cell: string) => '"' + (/^\s*[=+@-]/.test(cell) ? "'" : '') + cell.replaceAll('"', '""') + '"';
    return new Blob(['\uFEFF', rows.map((r) => r.map(quote).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
    });
}
async function exportImage(svg: SVGSVGElement, png: boolean, name: string) {
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    if (!png) return download(blob, name + '.svg');
    const url = URL.createObjectURL(blob);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 32000 / image.naturalHeight, Math.sqrt(16000000 / (image.naturalWidth * image.naturalHeight)));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
        const output = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
        if (!output) throw new Error();
        download(output, name + '.png');
    } finally {
        URL.revokeObjectURL(url);
    }
}
export default function TraceMap({ data, adminPath }: { data: MapData; adminPath?: string }) {
    const [view, setView] = useState<MapView>('plan');
    return (
        <section className="mide-map">
            <nav aria-label="Vistas del mapa">
                {(['plan', 'rendicion'] as const).map((v, i) => (
                    <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
                        {['Política y Plan', 'Rendición de cuentas'][i]}
                    </button>
                ))}
            </nav>
            <Diagram key={view} view={view} data={data} adminPath={adminPath} />
        </section>
    );
}
function Diagram({ data, view, adminPath }: { data: MapData; view: MapView; adminPath?: string }) {
    const years = [...new Set([...data.reporting.activities, ...data.reporting.poa].map((r) => r.year || '').filter(Boolean))]
        .sort()
        .reverse();
    const defaults = useMemo<Filters>(
        () => ({
            query: '',
            pillar: '',
            phase: '',
            area: '',
            state: '',
            decision: '',
            year: years[0] || '',
            policy: true,
        }),
        [years[0]],
    );
    const [f, set] = useState(defaults);
    const [selected, select] = useState(''),
        [type, setType] = useState(''),
        [finder, find] = useState(''),
        [solo, setSolo] = useState(false);
    const [error, setError] = useState('');
    const svg = useRef<SVGSVGElement>(null);
    const graph = useMemo(() => buildGraph(data, view, f), [data, view, f]);
    const current = graph.items.find((i) => i.key === selected);
    const related = useMemo(() => (current ? connected(graph, [current.key]) : new Set<string>()), [graph, current]);
    const visible = solo && current ? subset(graph, related) : graph;
    const cols = visible.columns.map((_, i) => visible.items.filter((item) => item.column === i));
    const width = 1220;
    const { points, headers, height: h } = mapLayout(cols, data, view);
    const reports = useMemo(() => {
        const counts = new Map<string, number>();
        for (const r of [...data.reporting.activities, ...data.reporting.poa, ...data.reporting.pide])
            for (const id of new Set(r.links)) counts.set(id, (counts.get(id) || 0) + 1);
        return counts;
    }, [data.reporting]);
    const gaps = visible.items.filter((n) =>
        n.table.startsWith('indicadores')
            ? !data.rows[n.table.replace('indicadores', 'acciones')].some((a) => a.parent === n.row.id)
            : !graph.edges.some((e) => e.from === n.key || e.to === n.key),
    );
    const card = useRef<HTMLElement>(null);
    function choose(item: Item) {
        select(item.key);
        find('');
        requestAnimationFrame(() => card.current?.focus());
    }
    function filter(key: keyof Filters, value: string | boolean) {
        set({ ...f, [key]: value });
    }
    function dropdown(label: string, key: keyof Filters, all: string, options: string[][]) {
        return (
            <select aria-label={label} value={String(f[key])} onChange={(e) => filter(key, e.target.value)}>
                {all && <option value="">{all}</option>}
                {options.map(([k, v]) => (
                    <option key={k} value={k}>
                        {v || k}
                    </option>
                ))}
            </select>
        );
    }
    const universe = useMemo(() => buildGraph(data, view, { ...defaults, year: f.year }), [data, view, defaults, f.year]);
    const lookup = universe.items.filter(
        (n) =>
            (!type || n.column === Number(type) - 1) &&
            (n.row.id + ' ' + n.row.name).toLowerCase().includes(finder.trim().toLowerCase()),
    );
    const links = current ? visible.edges.filter((e) => e.from === current.key || e.to === current.key) : [];
    const file = 'MIDE-mapa-' + view + (view === 'rendicion' ? '-' + f.year : '');
    return (
        <>
            <div className="map-tools">
                <select aria-label="Tipo de elemento" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">Buscar en todo</option>
                    {graph.columns.map((label, i) => (
                        <option key={label} value={i + 1}>
                            {label}
                        </option>
                    ))}
                </select>
                <label className="map-finder">
                    <input
                        type="search"
                        aria-label="Buscar un elemento por clave o nombre"
                        placeholder="Buscar por clave o nombre"
                        value={finder}
                        onChange={(e) => find(e.target.value)}
                    />
                </label>
                <label>
                    <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} /> Mostrar solo lo conectado
                </label>
            </div>
            {(selected ||
                solo ||
                finder ||
                type ||
                Object.keys(defaults).some((k) => f[k as keyof Filters] !== defaults[k as keyof Filters])) && (
                <button
                    onClick={() => {
                        set(defaults);
                        select('');
                        setSolo(false);
                        find('');
                        setType('');
                    }}
                >
                    Limpiar filtros
                </button>
            )}
            {finder && (
                <div className="map-matches">
                    {lookup.length
                        ? lookup.map((n) => (
                              <button
                                  key={n.key}
                                  onClick={() => {
                                      if (!graph.items.some((i) => i.key === n.key)) set({ ...defaults, year: f.year });
                                      choose(n);
                                  }}
                              >
                                  {n.row.id} · {n.row.name}
                              </button>
                          ))
                        : 'Sin coincidencias'}
                </div>
            )}
            <div className="map-tools">
                {view === 'plan'
                    ? dropdown('Fases', 'phase', 'Todas las fases', [
                          ['focus', 'Fases en foco'],
                          ...data.rows.fases.map((r) => [r.id, 'Fase ' + r.id + ' · ' + r.name]),
                      ])
                    : dropdown(
                          'Ejercicio',
                          'year',
                          '',
                          years.map((y) => [y, y]),
                      )}
                {dropdown(
                    'Pilar',
                    'pillar',
                    'Todos los pilares',
                    data.rows.pilares.map((r) => [r.id, r.id + ' · ' + r.name]),
                )}
                {dropdown(
                    view === 'plan' ? 'Área' : 'Unidad POA',
                    'area',
                    'Todas las unidades',
                    data.rows.unidades.map((r) => [r.id, r.id + ' · ' + r.name]),
                )}
                {view === 'plan' && (
                    <>
                        {dropdown(
                            'Estatus',
                            'state',
                            'Todos los estatus',
                            [
                                ...new Set(
                                    [...data.rows.accionesPolitica, ...data.rows.accionesPlan, ...data.rows.indicadoresPolitica].map(
                                        (a) => a.state,
                                    ),
                                ),
                            ].map((s) => [s, s]),
                        )}
                        {dropdown('Decisión', 'decision', 'Todas las decisiones', [
                            ['-', 'Sin decidir'],
                            ['Se queda igual', 'Se queda igual'],
                            ['Modificar', 'Modificar'],
                            ['Eliminar', 'Eliminar'],
                        ])}
                        <label>
                            <input type="checkbox" checked={f.policy} onChange={(e) => filter('policy', e.target.checked)} /> Mostrar
                            la Política
                        </label>
                    </>
                )}
                <input
                    type="search"
                    aria-label="Buscar en el mapa"
                    placeholder="Filtrar por clave o nombre"
                    value={f.query}
                    onChange={(e) => filter('query', e.target.value)}
                />
            </div>
            <div className="map-counts">
                {cols.map((c, i) => (
                    <div key={i}>
                        {graph.columns[i]}
                        <strong>{c.length}</strong>
                    </div>
                ))}
            </div>
            <details className="mide-panel">
                <summary>Huecos y puntos de atención ({gaps.length})</summary>
                {gaps.length ? (
                    <ul>
                        {gaps.map((n) => (
                            <li key={n.key}>
                                <button onClick={() => choose(n)}>
                                    {n.row.id} · {n.table.startsWith('indicadores') ? 'Sin acciones' : 'Sin vínculo'}
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p>Sin huecos en la selección.</p>
                )}
            </details>
            <section tabIndex={-1} ref={card} className="mide-panel map-ficha" aria-label="Ficha del elemento">
                {current ? (
                    <>
                        <h2>
                            {current.row.id} · {current.row.name}
                        </h2>
                        <p>
                            {[
                                current.row.state,
                                current.row.decision,
                                current.row.parent,
                                current.row.weight && current.row.weight + ' %',
                                current.row.period,
                                current.row.unit,
                                current.row.description,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        {current.table.startsWith('indicadores') && (
                            <p>
                                {['2026', '2027', '2028', '2029', '2030', 'F4']
                                    .filter((year) => current.row['y' + year])
                                    .map((year) => 'Meta ' + year + ' · ' + current.row['y' + year] + ' %')
                                    .join(' / ')}
                            </p>
                        )}
                        {(['propio', 'directo', 'lineamiento'] as const).map((kind) => {
                            const neighbors = links
                                .filter((e) => e.kind === kind)
                                .map((e) => graph.items.find((n) => n.key === (e.from === current.key ? e.to : e.from))!);
                            if (!neighbors.length) return null;
                            return (
                                <div key={kind}>
                                    <b>
                                        {kind === 'propio' && current.table.startsWith('indicadores')
                                            ? 'Acciones propias'
                                            : kinds[kind]}
                                    </b>
                                    {neighbors.map((n) => (
                                        <button key={n.key} title={n.row.name} onClick={() => choose(n)}>
                                            {n.row.id}
                                            {kind === 'propio' && n.row.weight && ' · ' + n.row.weight + ' %'}
                                        </button>
                                    ))}
                                </div>
                            );
                        })}
                        {adminPath && editTables.includes(current.table) && (
                            <a
                                onClick={(e) => {
                                    if (!e.ctrlKey && !e.shiftKey && !e.metaKey && !e.altKey) {
                                        e.preventDefault();
                                        router.visit(e.currentTarget.pathname + e.currentTarget.search);
                                    }
                                }}
                                href={
                                    adminPath +
                                    '?' +
                                    new URLSearchParams({
                                        pestana: ['lineas', 'activities', 'poa', 'pide'].includes(current.table)
                                            ? 'rendicion'
                                            : current.table,
                                        catalogo: current.table,
                                        registro: current.row.id,
                                    })
                                }
                            >
                                Modificar en Administración
                            </a>
                        )}
                        <button onClick={() => select('')}>Quitar selección</button>
                    </>
                ) : (
                    <p>Selecciona un elemento del mapa para ver su ficha y sus vínculos.</p>
                )}
            </section>
            <section className="mide-panel">
                <div className="map-legend">
                    {(view === 'plan' ? [] : ['Reporte (DGESUI, POA)', 'PIDE']).map((label, i) => (
                        <span key={label}>
                            <i style={{ background: palette[i ? 4 : 0] }} /> {label}
                        </span>
                    ))}
                    {['Sin decidir', 'Se queda igual', 'Modificar', 'Eliminar'].map((label, i) => (
                        <span key={label}>
                            <i style={{ background: Object.values(decisions)[i] }} /> {label}
                        </span>
                    ))}
                    <span>
                        <b>Ratificado</b>
                    </span>
                    <span className="map-validating">En validación</span>
                    <span>━━━━ Vínculo directo</span>
                    <span>┄┄┄ Contribución por lineamiento</span>
                    <span>□ Hueco por revisar</span>
                    {view === 'plan' && <span>● Reportes donde se usa</span>}
                </div>
                <div role="region" aria-label="Diagrama de trazabilidad" tabIndex={0} className="map-scroll">
                    <svg
                        ref={svg}
                        xmlns="http://www.w3.org/2000/svg"
                        width={width}
                        height={h}
                        viewBox={'0 0 ' + width + ' ' + h}
                        role="group"
                        aria-label={view === 'plan' ? 'Política y Plan' : 'Rendición de cuentas'}
                        fontFamily="Arial, sans-serif"
                    >
                        <rect width="100%" height="100%" fill="white" />
                        {graph.columns.map((label, c) => (
                            <text key={label} x={8 + c * 244} y="23" fontSize="15" fontWeight="bold" fill={palette[c]}>
                                {label}
                            </text>
                        ))}
                        {headers.map((p) => (
                            <text key={p.text} x={8} y={p.y + 7} fill="#543985" fontSize={11} fontWeight="bold">
                                {p.text.length > 57 ? p.text.slice(0, 56) + '…' : p.text}
                            </text>
                        ))}
                        {visible.edges.map((e) => {
                            const a = points.get(e.from)!,
                                b = points.get(e.to)!,
                                forward = a.x <= b.x;
                            const x1 = a.x + (forward ? 203 : 0),
                                x2 = b.x + (forward ? 0 : 203),
                                mid = (x1 + x2) / 2;
                            const highlighted = current && related.has(e.from) && related.has(e.to);
                            return (
                                <path
                                    key={[e.from, e.to, e.kind].join('|')}
                                    d={`M${x1} ${a.y + 12} C${mid} ${a.y + 12},${mid} ${b.y + 12},${x2} ${b.y + 12}`}
                                    fill="none"
                                    stroke={highlighted ? '#254c82' : '#8193a6'}
                                    opacity={current && !highlighted ? 0.09 : 0.7}
                                    strokeWidth={highlighted ? 2 : 1}
                                    strokeDasharray={e.kind === 'lineamiento' ? '4 3' : undefined}
                                />
                            );
                        })}
                        {visible.items.map((n) => {
                            const count = view === 'plan' && n.table.startsWith('acciones') ? reports.get(n.row.id) || 0 : 0;
                            const { x, y } = points.get(n.key)!,
                                label = n.row.id + ' · ' + n.row.name;
                            return (
                                <g
                                    key={n.key}
                                    transform={`translate(${x} ${y})`}
                                    role="button"
                                    tabIndex={0}
                                    aria-label={label}
                                    aria-pressed={selected === n.key}
                                    opacity={current && !related.has(n.key) ? 0.38 : 1}
                                    onClick={() => choose(n)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            choose(n);
                                        }
                                    }}
                                >
                                    <title>
                                        {label}
                                        {count ? ' · Reportes donde se usa: ' + count : ''}
                                    </title>
                                    <rect
                                        width="203"
                                        height="25"
                                        rx="5"
                                        fill={selected === n.key ? '#213455' : '#f6f8fb'}
                                        stroke={gaps.some((i) => i.key === n.key) ? '#ae4444' : palette[n.column]}
                                        strokeDasharray={n.row.state === 'En validación' ? '3 2' : undefined}
                                        strokeWidth={selected === n.key ? 3 : 1}
                                    />
                                    <rect
                                        width="4"
                                        height="25"
                                        rx="2"
                                        fill={n.row.state ? decisions[n.row.decision || '-'] : palette[n.column]}
                                    />
                                    <text
                                        fontWeight={n.row.state === 'Ratificado' ? 700 : 400}
                                        x="9"
                                        y="17"
                                        fontSize="11"
                                        fill={selected === n.key ? 'white' : '#213455'}
                                    >
                                        {label.length > (count ? 27 : 31) ? label.slice(0, count ? 26 : 30) + '…' : label}
                                    </text>
                                    {count > 0 && (
                                        <>
                                            <circle cx="192" cy="12" r="8" fill="#24578a" />
                                            <text x="192" y="16" fill="white" textAnchor="middle" fontSize="10">
                                                {count}
                                            </text>
                                        </>
                                    )}
                                </g>
                            );
                        })}
                    </svg>
                </div>
                {!visible.items.length && <p>Nada coincide con los filtros.</p>}
            </section>
            <div className="map-tools map-export">
                {['Imagen SVG', 'Imagen PNG', 'Tabla CSV', 'Versión para imprimir o PDF'].map((label, i) => (
                    <button
                        key={label}
                        onClick={() => {
                            setError('');
                            if (i === 3) window.print();
                            else if (i === 2) download(csv(visible), file + '.csv');
                            else if (svg.current)
                                void exportImage(svg.current, i === 1, file).catch(() =>
                                    setError('No fue posible generar la imagen.'),
                                );
                        }}
                    >
                        {label}
                    </button>
                ))}
                {error && <span role="alert">{error}</span>}
            </div>
        </>
    );
}
