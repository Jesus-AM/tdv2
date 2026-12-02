import { useState } from 'react';
import { matches, type Commit, type Field, type Row, type Rows, type Schema } from './catalog';

const saveLabels: Record<string, string> = {
    pilares: 'Guardar pilares',
    metas: 'Guardar cambios',
    unidades: 'Guardar unidades',
    ejes: 'Guardar ejes',
    lineas: 'Guardar PIDE',
    dgesui: 'Guardar textos',
    glosario: 'Guardar glosario',
    fases: 'Guardar fases',
    tablero: 'Guardar tablero',
    textos: 'Guardar textos',
    umbrales: 'Guardar umbrales',
    marcos: 'Guardar catálogo',
    priorizacion: 'Guardar pesos',
};
const reset = ['pilares', 'metas', 'unidades', 'lineas', 'dgesui', 'glosario', 'fases', 'tablero', 'textos', 'priorizacion'];
export const inlineCatalogs = Object.keys(saveLabels);
function InlineField({ field, row, rows, edit }: { field: Field; row: Row; rows: Rows; edit?: (v: string) => void }) {
    const value = row[field.key] || '',
        label = field.label + ' · ' + row.id;
    if (!edit || field.readOnly) return <span className="mide-field-value">{value || '—'}</span>;
    const choices = field.ref
        ? rows[field.ref].map((r) => [r.id, r.id + ' · ' + (r.name || r.text || '')])
        : field.choices?.map((v) => [v, v]);
    if (choices)
        return (
            <select
                aria-label={label}
                multiple={field.kind === 'multi'}
                value={field.kind === 'multi' ? value.split(',') : value}
                onChange={(e) =>
                    edit(field.kind === 'multi' ? [...e.target.selectedOptions].map((o) => o.value).join(',') : e.target.value)
                }
            >
                {!field.required && field.kind !== 'multi' && <option value="">Sin asignar</option>}
                {choices.map(([v, t]) => (
                    <option key={v} value={v}>
                        {t}
                    </option>
                ))}
            </select>
        );
    if (field.kind === 'number')
        return (
            <input
                aria-label={label}
                type="number"
                min={field.min}
                max={field.max}
                step={field.step || 'any'}
                value={value}
                onChange={(e) => edit(e.target.value)}
            />
        );
    if (field.kind === 'memo' || field.kind === 'object')
        return (
            <textarea
                aria-label={label}
                rows={field.kind === 'object' ? 6 : 2}
                value={value}
                maxLength={field.maxLength}
                onChange={(e) => edit(e.target.value)}
            />
        );
    return <input aria-label={label} value={value} maxLength={field.maxLength} onChange={(e) => edit(e.target.value)} />;
}
export default function InlineCatalog({
    name,
    rows,
    schema,
    canEdit,
    busy,
    commit,
}: {
    name: string;
    rows: Rows;
    schema: Schema;
    canEdit: boolean;
    busy: boolean;
    commit: Commit;
}) {
    const table = schema[name],
        original = rows[name];
    const [query, setQuery] = useState(''),
        [updated, setUpdated] = useState<Record<string, Row>>({}),
        [removed, setRemoved] = useState<string[]>([]);
    const dirty = Object.keys(updated).length > 0 || removed.length > 0;
    const live = [
        ...original.map((r) => updated[r.id] || r),
        ...Object.values(updated).filter((r) => !original.some((o) => o.id === r.id)),
    ].filter((r) => !removed.includes(r.id));
    const list = live.filter((r) => matches(r, query));
    if (name === 'tablero') list.sort((a, b) => Number(a.order) - Number(b.order));
    const [newKey, setNewKey] = useState('');
    function change(row: Row, key: string, value: string) {
        setUpdated((old) => ({
            ...old,
            [row.id]: { ...(old[row.id] || row), [key]: value },
        }));
    }
    function discard() {
        setUpdated({});
        setRemoved([]);
    }
    async function save() {
        if (
            await commit({
                operation: 'catalog',
                table: name,
                updated: Object.values(updated),
                removed,
            })
        )
            discard();
    }
    function add(phase = '') {
        const prefix = name === 'metas' ? 'M' : 'G';
        const id =
            name === 'unidades'
                ? newKey.trim()
                : prefix + (Math.max(0, ...[...original, ...live].map((r) => Number(r.id.slice(1)) || 0)) + 1);
        if (!id || [...original, ...live].some((r) => r.id === id)) return;
        const row: Row = { id };
        for (const f of table.fields)
            row[f.key] = f.required
                ? f.choices?.[0] || (f.ref ? rows[f.ref][0]?.id : '') || (f.kind === 'number' ? String(f.min ?? 0) : '')
                : '';
        if (name === 'metas')
            Object.assign(row, {
                phase,
                order: String(Math.max(0, ...live.filter((m) => m.phase === phase).map((m) => Number(m.order))) + 1),
                archived: 'Activo',
            });
        setQuery('');
        setNewKey('');
        setUpdated((old) => ({ ...old, [id]: row }));
    }
    function remove(id: string) {
        if (original.some((r) => r.id === id)) setRemoved((v) => [...v, id]);
        setUpdated((old) => {
            const next = { ...old };
            delete next[id];
            return next;
        });
    }
    const field = (r: Row, f: Field) => (
        <InlineField field={f} row={r} rows={rows} edit={canEdit ? (v) => change(r, f.key, v) : undefined} />
    );
    const groups =
        name === 'metas'
            ? rows.fases.map((f) => ({
                  id: f.id,
                  title: 'Fase ' + f.id + ' · ' + f.name,
                  items: list.filter((r) => r.phase === f.id).sort((a, b) => Number(a.order) - Number(b.order)),
              }))
            : [{ id: '', title: '', items: list }];
    function move(r: Row, other: Row) {
        const sorted = live.filter((x) => name !== 'metas' || x.phase === r.phase).sort((a, b) => Number(a.order) - Number(b.order));
        const from = sorted.findIndex((x) => x.id === r.id),
            to = sorted.findIndex((x) => x.id === other.id);
        sorted.splice(to, 0, ...sorted.splice(from, 1));
        setUpdated((old) => ({
            ...old,
            ...Object.fromEntries(sorted.map((x, i) => [x.id, { ...x, order: String(i + 1) }])),
        }));
    }
    return (
        <section className="mide-panel mide-inline">
            <h2>{table.title}</h2>
            <div className="mide-filters">
                <input
                    type="search"
                    aria-label={'Buscar en ' + table.title}
                    placeholder={'Buscar en ' + table.title}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                {canEdit && (
                    <>
                        <button className="mide-primary" disabled={!dirty || busy} onClick={() => void save()}>
                            {saveLabels[name]}
                        </button>
                        {dirty && (
                            <button disabled={busy} onClick={discard}>
                                Descartar cambios
                            </button>
                        )}
                        {reset.includes(name) && (
                            <button
                                disabled={busy}
                                onClick={async () => {
                                    if (
                                        window.confirm('¿Restablecer ' + table.title + ' a sus valores originales?') &&
                                        (await commit({ operation: 'resetTable', table: name }))
                                    )
                                        discard();
                                }}
                            >
                                {name === 'priorizacion' ? 'Pesos iguales' : 'Restablecer originales'}
                            </button>
                        )}
                    </>
                )}
            </div>
            <fieldset disabled={busy} className="mide-inline-rows">
                {groups.map((group) => (
                    <div key={group.id}>
                        {group.title && (
                            <h3>
                                {group.title} · {group.items.length} metas
                            </h3>
                        )}
                        {name === 'pilares' ? (
                            <div className="mide-pillar-grid">
                                {group.items.map((r) => (
                                    <section className="mide-pillar" key={r.id}>
                                        <h3>{r.id}</h3>
                                        {table.fields.map((f) => (
                                            <label key={f.key}>
                                                {f.label}
                                                {field(r, f)}
                                            </label>
                                        ))}
                                    </section>
                                ))}
                            </div>
                        ) : (
                            <div className="mide-table-scroll" role="region" tabIndex={0} aria-label={group.title || table.title}>
                                <table>
                                    <thead>
                                        <tr>
                                            {!['glosario', 'priorizacion'].includes(name) && <th>Clave</th>}
                                            {table.fields.map((f) => (
                                                <th key={f.key}>{f.label}</th>
                                            ))}
                                            {canEdit && (table.remove || name === 'metas' || name === 'tablero') && (
                                                <th aria-label="Operaciones"></th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {group.items.map((r, i) => (
                                            <tr key={r.id}>
                                                {!['glosario', 'priorizacion'].includes(name) && <th scope="row">{r.id}</th>}
                                                {table.fields.map((f) => (
                                                    <td key={f.key}>{field(r, f)}</td>
                                                ))}
                                                {canEdit && (table.remove || name === 'metas' || name === 'tablero') && (
                                                    <td>
                                                        <div className="mide-row-actions">
                                                            {table.remove && <button onClick={() => remove(r.id)}>Quitar</button>}
                                                            {(name === 'metas' || name === 'tablero') && (
                                                                <>
                                                                    {[-1, 1].map((dir) => (
                                                                        <button
                                                                            key={dir}
                                                                            disabled={!!query || !group.items[i + dir]}
                                                                            onClick={() => move(r, group.items[i + dir])}
                                                                        >
                                                                            {dir < 0 ? 'Subir' : 'Bajar'}
                                                                        </button>
                                                                    ))}
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {canEdit && table.create && (
                            <div className="mide-filters">
                                {name === 'unidades' && (
                                    <input
                                        aria-label="Clave de la unidad nueva"
                                        value={newKey}
                                        onChange={(e) => setNewKey(e.target.value)}
                                    />
                                )}
                                <button
                                    disabled={name === 'unidades' && (!newKey.trim() || live.some((r) => r.id === newKey.trim()))}
                                    onClick={() => add(group.id)}
                                >
                                    {name === 'metas' ? 'Agregar meta a la fase ' + group.id : 'Agregar'}
                                </button>
                            </div>
                        )}
                    </div>
                ))}
            </fieldset>
        </section>
    );
}
