import type { FocusEvent, ReactNode } from 'react';
import type { Row, Rows, Schema, Commit } from './catalog';
import { Responsible, Tag, RecordStatus } from './AdminFields';

export const years = ['2026', '2027', '2028', '2029', '2030', 'F4'];
export function targets(row: Row) {
    return years
        .filter((y) => row['y' + y] !== '' && row['y' + y] !== undefined)
        .map((y) => (y === 'F4' ? 'Fase 4' : y) + ': ' + row['y' + y] + ' ' + (row.unit || '%'))
        .join(' · ');
}
type Props = {
    name: string;
    schema: Schema;
    modified: Record<string, string[]>;
    rows: Rows;
    items: Row[];
    canEdit: boolean;
    busy: boolean;
    commit: Commit;
    edit: (r: Row, design?: boolean) => void;
    archive: (r: Row) => void;
    weights: (table: string, r: Row) => void;
    related: (table: string, r: Row) => void;
};

function revealFocusedAction(event: FocusEvent<HTMLDivElement>) {
    const button = event.target;
    if (button.matches('.mide-row-actions button:focus-visible')) {
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
}

export default function CatalogTable(p: Props) {
    const { name, rows, items, canEdit, busy, schema, modified } = p,
        action = name.startsWith('acciones'),
        policy = name.endsWith('Politica'),
        suffix = policy ? 'Politica' : 'Plan',
        indicatorTable = 'indicadores' + suffix;
    const owner = (r: Row) => <Responsible {...p} table={name} row={r} />,
        status = (r: Row) => <Tag>{RecordStatus(r, schema[name].originalIds, modified[name])}</Tag>,
        edit = (r: Row) => <button onClick={() => p.edit(r)}>{canEdit ? 'Editar' : 'Consultar'}</button>;
    const weights = (r: Row, table: string, label = 'Pesos') => <button onClick={() => p.weights(table, r)}>{label}</button>;
    const archive = (r: Row) =>
        canEdit && (
            <button disabled={busy} onClick={() => p.archive(r)}>
                {r.archived === 'Activo' ? 'Dar de baja' : 'Reactivar'}
            </button>
        );
    const table = (headers: string[], list: Row[], cells: (r: Row, i: number) => ReactNode, id: string) => (
        <div className="mide-table-scroll" role="region" tabIndex={0} aria-label={id} onFocus={revealFocusedAction}>
            <table className={'admin-table-' + name}>
                <thead>
                    <tr>
                        {headers.map((h, i) => (
                            <th key={i} scope="col">
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {list.map((r, i) => (
                        <tr key={r.id} data-record={r.id} className={r.archived === 'Archivado' ? 'admin-archived' : ''}>
                            {cells(r, i)}
                        </tr>
                    ))}
                    {!list.length && (
                        <tr>
                            <td colSpan={headers.length}>Sin registros.</td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
    if (name === 'instrumentos')
        return table(
            ['Clave', 'Herramienta', 'Responsable', 'Estado', 'Campos', 'Indicadores ligados', ''],
            items,
            (r) => (
                <>
                    <td>{r.id}</td>
                    <td>
                        {r.name}
                        <small>{r.dimension}</small>
                    </td>
                    <td>{owner(r)}</td>
                    <td>
                        <Tag>{r.state}</Tag>
                    </td>
                    <td className="admin-num">
                        {(JSON.parse(r.sections) as { campos: unknown[] }[]).reduce((n, s) => n + s.campos.length, 0)}
                    </td>
                    <td className="admin-num">
                        {[...rows.accionesPlan, ...rows.accionesPolitica].filter((a) => a.instrument === r.id).length}
                    </td>
                    <td>{edit(r)}</td>
                </>
            ),
            name,
        );
    if (name === 'lineamientos')
        return table(
            ['Ref.', 'Pilar', 'Lineamiento · Indicador', 'Acciones', 'Responsable', 'Estado', ''],
            items,
            (r) => {
                const indicators = rows.indicadoresPolitica.filter((i) => i.parent === r.id && i.archived === 'Activo'),
                    linked = (list: Row[], t: string) =>
                        list.map((a) => (
                            <button key={a.id} className="admin-chip" title={a.name} onClick={() => p.related(t, a)}>
                                {a.id}
                            </button>
                        )),
                    pa = rows.accionesPolitica.filter(
                        (a) => indicators.some((i) => i.id === a.parent) && a.archived === 'Activo' && a.state !== 'En validación',
                    ),
                    pl = rows.accionesPlan.filter(
                        (a) => a.lines.split(',').includes(r.id) && a.archived === 'Activo' && a.state !== 'En validación',
                    );
                return (
                    <>
                        <td>{r.id}</td>
                        <td>{r.pillar}</td>
                        <td>
                            <b>{r.name}</b>
                            <small>{r.action}</small>
                            {indicators.map((ind) => (
                                <button key={ind.id} className="admin-link" onClick={() => p.related('indicadoresPolitica', ind)}>
                                    Indicador {rows.indicadoresPolitica.indexOf(ind) + 1} · {ind.id}
                                </button>
                            ))}
                        </td>
                        <td>
                            {pa.length ? linked(pa, 'accionesPolitica') : 'Sin acciones'}
                            {pl.length > 0 && (
                                <>
                                    <small>Lo impulsan desde el Plan:</small>
                                    {linked(pl, 'accionesPlan')}
                                </>
                            )}
                        </td>
                        <td>{owner(r)}</td>
                        <td>{status(r)}</td>
                        <td>{edit(r)}</td>
                    </>
                );
            },
            name,
        );
    if (action)
        return table(
            ['Clave', 'Origen', 'Acción', 'Responsable', 'Indicador · peso', 'Lineamientos', 'Unidad · sentido', 'Estado', ''],
            items,
            (r) => {
                const ind = rows[indicatorTable].find((i) => i.id === r.parent);
                return (
                    <>
                        <td>{r.id}</td>
                        <td>
                            <Tag>{policy ? 'Política' : 'PITD'}</Tag>
                        </td>
                        <td>
                            {r.name}
                            <small>{r.owner}</small>
                        </td>
                        <td>{owner(r)}</td>
                        <td>
                            {ind && (
                                <>
                                    <button className="admin-link" onClick={() => p.related(indicatorTable, ind)}>
                                        {ind.id}
                                    </button>{' '}
                                    · <b>{r.weight} %</b> {weights(ind, indicatorTable)}
                                    {r.shared && <small>vía {r.shared}</small>}
                                </>
                            )}
                        </td>
                        <td>
                            {r.lines
                                .split(',')
                                .filter(Boolean)
                                .map((l) => (
                                    <span className="admin-chip" key={l}>
                                        {l}
                                    </span>
                                ))}
                        </td>
                        <td>
                            {r.unit}
                            <small>{r.direction}</small>
                        </td>
                        <td>
                            {status(r)} <Tag>{r.state}</Tag>
                        </td>
                        <td>
                            <div className="mide-row-actions">
                                {edit(r)} {archive(r)}
                            </div>
                        </td>
                    </>
                );
            },
            name,
        );
    const groups = policy ? rows.pilares : rows.fases,
        parents = policy ? rows.lineamientos : rows.metas;
    return (
        <>
            {groups.map((g) => {
                const list = items.filter((r) => parents.find((l) => l.id === r.parent)?.[policy ? 'pillar' : 'phase'] === g.id);
                if (!list.length && policy) return null;
                const active = list.filter((r) => r.archived === 'Activo'),
                    acts = (r: Row) =>
                        rows['acciones' + suffix].filter(
                            (a) => a.parent === r.id && (!policy || (a.archived === 'Activo' && a.state !== 'En validación')),
                        );
                return (
                    <section className="mide-panel admin-block" key={g.id}>
                        <h2>
                            {policy
                                ? g.id === 'T'
                                    ? 'Gestión de la Política'
                                    : g.id + ' · ' + g.name
                                : 'Fase ' + g.id + ' · ' + g.name}{' '}
                            {policy && (
                                <small>
                                    · {active.length} indicadores · {active.reduce((n, r) => n + acts(r).length, 0)} acciones
                                </small>
                            )}
                        </h2>
                        {table(
                            policy
                                ? [
                                      'Núm.',
                                      'Clave',
                                      'Lineamiento',
                                      'Indicador',
                                      'Responsables',
                                      'Acciones',
                                      'Meta por año',
                                      'Estatus',
                                      '',
                                  ]
                                : ['Meta', 'Clave', 'Indicador', 'Responsable', 'Dimensión', 'Objetivos', 'Acciones', 'Estado', ''],
                            list,
                            (r) => {
                                const parent = parents.find((x) => x.id === r.parent)!;
                                return policy ? (
                                    <>
                                        <td>
                                            <b>
                                                {r.archived === 'Activo'
                                                    ? 'Ind. ' + (rows[name].filter((i) => i.archived === 'Activo').indexOf(r) + 1)
                                                    : '—'}
                                            </b>
                                        </td>
                                        <td>{r.id}</td>
                                        <td>
                                            <b>{r.parent}</b> {parent.name}
                                        </td>
                                        <td>
                                            {r.name
                                                .replace(/^Cumplimiento del lineamiento [\d.]+:\s*/, '')
                                                .replace(/^Cumplimiento de la gestión de la Política:\s*/, 'Gestión: ')}
                                        </td>
                                        <td>{owner(r)}</td>
                                        <td>{acts(r).length}</td>
                                        <td>{targets(r) || '—'}</td>
                                        <td>
                                            <Tag>{r.state}</Tag>
                                        </td>
                                        <td>
                                            <div className="mide-row-actions">
                                                {weights(r, name, canEdit ? 'Editar · pesos y acciones' : 'Pesos y acciones')}
                                                <button onClick={() => p.edit(r, true)}>Diseño</button>
                                                {archive(r)}
                                            </div>
                                        </td>
                                    </>
                                ) : (
                                    <>
                                        <td>
                                            <b>{r.parent}</b>
                                            <small>{parent.name}</small>
                                        </td>
                                        <td>{r.id}</td>
                                        <td>{r.name}</td>
                                        <td>{owner(r)}</td>
                                        <td>{r.dimension}</td>
                                        <td>
                                            {r.objectives
                                                .split(',')
                                                .filter(Boolean)
                                                .map((k) => (
                                                    <span className="admin-chip" key={k}>
                                                        {k}
                                                    </span>
                                                ))}
                                        </td>
                                        <td>{acts(r).length}</td>
                                        <td>{status(r)}</td>
                                        <td>
                                            <div className="mide-row-actions">
                                                {edit(r)}
                                                {weights(r, name)}
                                                {archive(r)}
                                            </div>
                                        </td>
                                    </>
                                );
                            },
                            g.name,
                        )}
                    </section>
                );
            })}
        </>
    );
}
