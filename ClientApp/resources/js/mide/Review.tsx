import { useState } from 'react';
import { matches, states, type Rows, type Row, type Schema } from './catalog';
import Indicator, { StatusField, type EditorAccess } from './Indicator';
import Summary from './Summary';
import CatalogEditor from './CatalogEditor';
import { targets } from './CatalogTable';

export default function Review({
    rows,
    schema,
    canEdit,
    busy,
    error,
    commit,
    clear,
}: EditorAccess & { rows: Rows; schema: Schema; clear: () => void }) {
    const [scope, setScope] = useState(rows.fases.find((f) => f.focus === 'Sí')?.id || rows.fases[0].id);
    const [area, setArea] = useState(''),
        [query, setQuery] = useState('');
    const [opened, setOpened] = useState<Row | null>(null),
        [action, setAction] = useState<Row | null>(null);
    const policy = scope === 'POL',
        suffix = policy ? 'Politica' : 'Plan',
        table = 'indicadores' + suffix;
    const parents = policy ? rows.lineamientos : rows.metas.filter((m) => m.phase === scope && m.archived === 'Activo');
    const indicators = rows[table].filter((i) => i.archived === 'Activo' && parents.some((p) => p.id === i.parent));
    const actions = rows['acciones' + suffix].filter((a) => a.archived === 'Activo' && indicators.some((i) => i.id === a.parent));
    const all = [...indicators, ...actions],
        filtered = indicators.filter(
            (i) =>
                (!area || actions.some((a) => a.parent === i.id && a.areas.split(',').includes(area))) &&
                (matches(i, query) || actions.some((a) => a.parent === i.id && matches(a, query))),
        );
    const totals = states.map((s) => all.filter((x) => x.state === s).length);
    function update(i: Row, state: string, a?: Row) {
        void commit({
            operation: 'review',
            table,
            id: i.id,
            review: {
                state: a ? i.state : state,
                actions: a ? { [a.id]: state } : {},
            },
        });
    }
    return (
        <div className="mide-review">
            <Summary rows={rows} />
            <p className="mide-note">
                Revisa cada <b>indicador</b> y sus <b>acciones</b>. Los pesos reflejan la importancia de cada acción y deben sumar 100
                %. <b>En validación</b> retira el elemento de los avances sin borrarlo.
            </p>
            <div className="mide-filters">
                <select aria-label="Alcance" value={scope} onChange={(e) => setScope(e.target.value)}>
                    {rows.fases.map((f) => (
                        <option value={f.id} key={f.id}>
                            Fase {f.id} · {f.name}
                        </option>
                    ))}
                    <option value="POL">Política · indicadores por lineamiento</option>
                </select>
                <select aria-label="Área" value={area} onChange={(e) => setArea(e.target.value)}>
                    <option value="">Todas las áreas</option>
                    {rows.unidades.map((u) => (
                        <option value={u.id} key={u.id}>
                            {u.id} · {u.name}
                        </option>
                    ))}
                </select>
                <input
                    type="search"
                    aria-label="Buscar indicador o acción"
                    placeholder="Buscar indicador o acción"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </div>
            <div className="mide-panel mide-counts">
                <div>
                    <b>{policy ? 'Política' : 'Fase ' + scope}</b>
                    <small>
                        Indicadores {indicators.filter((i) => i.state === 'Ratificado').length}/{indicators.length} · acciones{' '}
                        {actions.filter((a) => a.state === 'Ratificado').length}/{actions.length} ratificados
                    </small>
                </div>
                <div className="mide-status-bar" aria-hidden="true">
                    {totals.map((n, i) => (
                        <i key={states[i]} data-state={states[i]} style={{ flexGrow: n }} />
                    ))}
                </div>
                <div className="mide-legend">
                    {states.map((s, i) => (
                        <span key={s}>
                            <i aria-hidden="true" data-state={s} />
                            {s} <b>{totals[i]}</b>
                        </span>
                    ))}
                </div>
            </div>
            {filtered.map((i) => {
                const children = actions.filter((a) => a.parent === i.id && (!area || a.areas.split(',').includes(area)));
                return (
                    <section className="mide-panel mide-indicator" key={i.id} data-indicator={i.id}>
                        <header>
                            <div>
                                <small>
                                    {policy ? 'Lineamiento' : 'Meta'} {i.parent} · {parents.find((p) => p.id === i.parent)?.name}
                                </small>
                                <h2>
                                    {i.id} {i.name}
                                </h2>
                                <div className="mide-areas">
                                    Responsable{' '}
                                    {['DGTI', 'SOR', 'STE', 'SDS', 'SID'].map((areaKey) => {
                                        const assigned = i.areas.split(',').filter(Boolean),
                                            selected = assigned.includes(areaKey);
                                        return canEdit ? (
                                            <button
                                                key={areaKey}
                                                disabled={busy}
                                                aria-label={'Responsable ' + areaKey + ' de ' + i.id}
                                                aria-pressed={selected}
                                                onClick={() => {
                                                    void commit({
                                                        operation: 'save',
                                                        table,
                                                        id: i.id,
                                                        row: {
                                                            ...i,
                                                            areas: (selected
                                                                ? assigned.filter((k) => k !== areaKey)
                                                                : [...assigned, areaKey]
                                                            ).join(','),
                                                        },
                                                    });
                                                }}
                                            >
                                                {areaKey === 'DGTI' ? 'Dir.' : areaKey}
                                            </button>
                                        ) : selected ? (
                                            <b key={areaKey}>{areaKey}</b>
                                        ) : null;
                                    })}
                                </div>
                            </div>
                            <div className="mide-row-actions">
                                {canEdit ? (
                                    <StatusField
                                        label={'Estado de ' + i.id}
                                        value={i.state}
                                        change={(s) => update(i, s)}
                                        disabled={busy}
                                    />
                                ) : (
                                    <span>{i.state}</span>
                                )}
                                {canEdit && (
                                    <button disabled={busy} onClick={() => void commit({ operation: 'bulk', table, id: i.id, area })}>
                                        Ratificar indicador y acciones
                                    </button>
                                )}
                                <button
                                    onClick={() => {
                                        clear();
                                        setOpened(i);
                                    }}
                                >
                                    Pesos y acciones
                                </button>
                            </div>
                        </header>
                        {children.length ? (
                            <div className="mide-table-scroll" tabIndex={0} role="region" aria-label={'Acciones de ' + i.id}>
                                <table>
                                    <tbody>
                                        {children.map((a) => (
                                            <tr key={a.id}>
                                                <td>
                                                    <b>{a.id}</b>
                                                </td>
                                                <td>
                                                    {a.name}
                                                    <div className="mide-tags">
                                                        {a.areas
                                                            .split(',')
                                                            .filter(Boolean)
                                                            .map((k) => (
                                                                <span key={k}>{k === 'DGTI' ? 'Dirección' : k}</span>
                                                            ))}
                                                        {a.instrument && <span>Automático</span>}
                                                    </div>
                                                </td>
                                                <td>
                                                    {a.state === 'En validación' ? '—' : a.weight + ' %'}
                                                    <small>peso</small>
                                                </td>
                                                <td>
                                                    <div className="mide-years">
                                                        {targets(a)
                                                            ? targets(a)
                                                                  .split(' · ')
                                                                  .map((t) => <span key={t}>{t}</span>)
                                                            : 'Metas por definir'}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div className="mide-row-actions">
                                                        {canEdit ? (
                                                            <StatusField
                                                                label={'Estado de ' + a.id}
                                                                value={a.state}
                                                                change={(s) => update(i, s, a)}
                                                                disabled={busy}
                                                            />
                                                        ) : (
                                                            a.state
                                                        )}
                                                        <button
                                                            onClick={() => {
                                                                clear();
                                                                setAction(a);
                                                            }}
                                                        >
                                                            {canEdit ? 'Editar' : 'Consultar'}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p>Sin acciones.</p>
                        )}
                    </section>
                );
            })}
            {!filtered.length && <p>No se encontraron indicadores.</p>}
            {opened && (
                <Indicator
                    rows={rows}
                    schema={schema}
                    indicator={opened}
                    actions={actions.filter((a) => a.parent === opened.id)}
                    table={table}
                    canEdit={canEdit}
                    busy={busy}
                    error={error}
                    commit={commit}
                    close={() => setOpened(null)}
                />
            )}
            {action && (
                <CatalogEditor
                    record={action}
                    onClose={() => setAction(null)}
                    name={'acciones' + suffix}
                    rows={rows}
                    schema={schema}
                    canEdit={canEdit}
                    busy={busy}
                    error={error}
                    commit={commit}
                    clear={clear}
                />
            )}
        </div>
    );
}
