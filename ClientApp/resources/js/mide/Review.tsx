import { Fragment, useState } from 'react';
import { matches, states, type Rows, type Row, type Schema } from './catalog';
import Indicator, { StatusField, type EditorAccess } from './Indicator';
import Summary from './Summary';
import { Responsible } from './AdminFields';
import CatalogEditor from './CatalogEditor';
import { targets } from './CatalogTable';

export default function Review({
    rows,
    modified,
    schema,
    canEdit,
    busy,
    error,
    commit,
    clear,
}: EditorAccess & { rows: Rows; modified: Record<string, string[]>; schema: Schema; clear: () => void }) {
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
                Ratifica cada <b>indicador</b> y sus <b>acciones</b>. Revisa también los pesos: deben reflejar la importancia de
                cada acción y sumar 100 %. <b>En validación</b> retira el elemento de los avances sin borrarlo. Los cambios se
                guardan al momento y quedan en la bitácora.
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
                    {['DGTI', 'SOR', 'STE', 'SDS', 'SID']
                        .map((id) => ({ id, name: rows.unidades.find((u) => u.id === id)?.name || id }))
                        .map((u) => (
                            <option value={u.id} key={u.id}>
                                {u.id === 'DGTI' ? 'Dirección General (gestión transversal)' : u.id + ' · ' + u.name}
                            </option>
                        ))}
                </select>
                {!canEdit && (
                    <input
                        type="search"
                        aria-label="Buscar indicador o acción"
                        placeholder="Buscar indicador o acción"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                )}
            </div>
            <div className="mide-panel mide-counts">
                <div>
                    <b>{policy ? 'Política' : 'Fase ' + scope}</b>
                    <small>
                        Indicadores {indicators.filter((i) => i.state === 'Ratificado').length}/{indicators.length} · acciones{' '}
                        {actions.filter((a) => a.state === 'Ratificado').length}/{actions.length} ratificados
                    </small>
                </div>
                <div className="mide-status-bar" role="img" aria-label={states.map((s, i) => s + ': ' + totals[i]).join(', ')}>
                    {totals.map((n, i) => (
                        <i key={states[i]} title={states[i] + ': ' + n} data-state={states[i]} style={{ flexGrow: n }} />
                    ))}
                </div>
            </div>
            {filtered.map((i, index) => {
                const pillar = policy ? parents.find((r) => r.id === i.parent)?.pillar : null;
                const heading = pillar && (!index || pillar !== parents.find((r) => r.id === filtered[index - 1].parent)?.pillar);
                const children = actions.filter((a) => a.parent === i.id && (!area || a.areas.split(',').includes(area)));
                return (
                    <Fragment key={i.id}>
                        {heading && (
                            <h3 className="admin-mini">
                                {pillar} · {rows.pilares.find((r) => r.id === pillar)?.name}
                            </h3>
                        )}
                        <section className="mide-panel mide-indicator" data-indicator={i.id}>
                            <header>
                                <div>
                                    <small>
                                        {policy ? 'Lineamiento' : 'Meta'} {i.parent} ·{' '}
                                        {parents.find((p) => p.id === i.parent)?.name}
                                    </small>
                                    <h2>
                                        {i.id} {i.name}
                                    </h2>
                                    <div className="mide-areas">
                                        Responsable{' '}
                                        <Responsible
                                            table={table}
                                            row={i}
                                            rows={rows}
                                            canEdit={canEdit}
                                            busy={busy}
                                            commit={commit}
                                        />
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
                                        <button
                                            disabled={
                                                busy ||
                                                (i.state === 'Ratificado' && children.every((a) => a.state !== 'Propuesto'))
                                            }
                                            onClick={() => void commit({ operation: 'bulk', table, id: i.id, area })}
                                        >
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
                    </Fragment>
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
                    modified={modified}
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
