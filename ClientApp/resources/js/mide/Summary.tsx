import type { Rows, Row } from './catalog';

export function counted(row: Row) {
    return (!row.archived || row.archived === 'Activo') && row.state !== 'En validación';
}
function breakdown(rows: Rows, policy: boolean) {
    const suffix = policy ? 'Politica' : 'Plan';
    return (policy ? rows.pilares : rows.fases).map((group) => {
        const parents = policy
            ? rows.lineamientos.filter((x) => x.pillar === group.id)
            : rows.metas.filter((x) => x.phase === group.id && counted(x));
        const indicators = rows['indicadores' + suffix].filter(
            (i) => i.archived === 'Activo' && parents.some((p) => p.id === i.parent),
        );
        const actions = rows['acciones' + suffix].filter((a) => counted(a) && indicators.some((i) => i.id === a.parent));
        return {
            name: policy
                ? group.id === 'T'
                    ? 'Gestión de la Política'
                    : group.id + ' · ' + group.name
                : 'Fase ' + group.id + ' · ' + group.name,
            counts: [
                parents.length,
                indicators.length,
                actions.length,
                [...indicators, ...actions].filter((x) => x.state === 'Ratificado').length,
            ],
        };
    });
}
function sum(rows: ReturnType<typeof breakdown>) {
    return rows.reduce((totals, row) => totals.map((n, i) => n + row.counts[i]), [0, 0, 0, 0]);
}
export default function Summary({ rows }: { rows: Rows }) {
    const policy = breakdown(rows, true),
        plan = breakdown(rows, false);
    const a = sum(policy),
        b = sum(plan);
    return (
        <section className="mide-panel mide-summary">
            <h2>Resumen general</h2>
            <p>
                Política: <b>{a[1]}</b> indicadores · <b>{a[2]}</b> acciones · {a[0]} lineamientos (incluida la gestión de la
                Política). Plan: <b>{b[0]}</b> metas · <b>{b[1]}</b> indicadores · <b>{b[2]}</b> acciones · en {plan.length} fases.
            </p>
            <div className="mide-summary-grid">
                {[policy, plan].map((items, i) => {
                    const name = i ? 'Plan · por fase' : 'Política · por pilar';
                    return (
                        <div key={name}>
                            <h3>{name}</h3>
                            <div className="mide-table-scroll" tabIndex={0} role="region" aria-label={name}>
                                <table aria-label={name}>
                                    <thead>
                                        <tr>
                                            {[
                                                i ? 'Fase' : 'Pilar',
                                                i ? 'Metas' : 'Lineamientos',
                                                'Indicadores',
                                                'Acciones',
                                                'Ratificados',
                                            ].map((h) => (
                                                <th key={h}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map((item) => (
                                            <tr key={item.name}>
                                                <td>{item.name}</td>
                                                {item.counts.map((n, j) => (
                                                    <td key={j}>{n}</td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr>
                                            <th>Total {i ? 'del Plan' : 'de la Política'}</th>
                                            {sum(items).map((n, j) => (
                                                <td key={j}>{n}</td>
                                            ))}
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
