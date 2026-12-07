import { useState } from 'react';
import type { ReactNode } from 'react';
import { AreaButtons } from './AdminFields';
import AdvancedCatalog from './AdvancedCatalog';
import { Field, useCatalogDraft, type CatalogProps } from './useCatalogDraft';
import { changedRow, sameDocument, type Row } from './catalog';
import SaveButton from './SaveButton';

function Panel({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
    return (
        <section className="mide-panel admin-block">
            <div className="admin-wh">
                <h2>{title}</h2>
                {tools}
            </div>
            {children}
        </section>
    );
}
function Save({
    p,
    dirty,
    save,
    reset,
    children,
}: {
    p: CatalogProps;
    dirty: boolean;
    save: () => unknown;
    reset?: [string, string[], () => void];
    children: ReactNode;
}) {
    const changed = reset?.[1].some(
        (k) =>
            p.modified[k].length ||
            p.rows[k].length !== p.schema[k].originalIds.length ||
            p.rows[k].some((r) => !p.schema[k].originalIds.includes(r.id)),
    );
    async function restore() {
        if (
            reset &&
            window.confirm('¿Restablecer los valores originales?') &&
            (await p.commit({ operation: 'resetSettings', table: reset[0] }))
        )
            reset[2]();
    }

    return p.canEdit ? (
        <span className="admin-tools">
            {changed && (
                <button disabled={p.busy} onClick={() => void restore()}>
                    Restablecer
                </button>
            )}
            <SaveButton busy={p.busy} enabled={dirty} save={save}>
                {children}
            </SaveButton>
        </span>
    ) : null;
}
export function AccountabilityPanel(p: CatalogProps) {
    const u = useCatalogDraft('unidades', p),
        axes = useCatalogDraft('ejes', p),
        lines = useCatalogDraft('lineas', p),
        texts = useCatalogDraft('dgesui', p);
    const [entry, setEntry] = useState({ id: '', name: '' }),
        [removed, setRemoved] = useState<string[]>([]);
    const [keys, setKeys] = useState<Record<string, string>>({});
    const adding = Boolean(entry.id.trim() || entry.name.trim());
    const retained = u.list.filter((r) => !removed.includes(r.id));
    const keyOf = (id: string) => (keys[id] ?? id).trim();
    const renamed = retained.filter((r) => keyOf(r.id) !== r.id);
    const ids = retained.map((r) => keyOf(r.id).toLowerCase());
    if (adding) ids.push(entry.id.trim().toLowerCase());
    const keysValid = ids.every(Boolean) && new Set(ids).size === ids.length;
    async function units() {
        if (
            await u.save({
                operation: 'catalog',
                table: 'unidades',
                updated: [
                    ...retained
                        .filter((r) => keyOf(r.id) !== r.id || u.updated.some((row) => row.id === r.id))
                        .map((r) => ({ ...r, id: keyOf(r.id) })),
                    ...(adding ? [{ id: entry.id.trim(), name: entry.name.trim() }] : []),
                ],
                removed: [...removed, ...renamed.map((r) => r.id)],
            })
        ) {
            setEntry({ id: '', name: '' });
            setRemoved([]);
            setKeys({});
        }
    }
    const updatedLines = lines.updated
        .map<Row>((r) => ({
            ...r,
            lines: r.lines
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean)
                .join(','),
        }))
        .filter((r) =>
            changedRow(
                r,
                p.rows.lineas.find((original) => original.id === r.id),
                p.schema.lineas,
            ),
        );
    async function pide() {
        if (
            await lines.save({
                operation: 'pide',
                axes: axes.updated,
                updated: updatedLines,
            })
        )
            axes.discard();
    }
    return (
        <div>
            <p className="mide-note">
                Catálogos de la rendición de cuentas. Las metas POA, las actividades DGESUI y los reportes del PIDE se capturan en
                Rendición de cuentas; aquí se modifican sus estructuras.
            </p>
            <Panel
                title="Unidades del POA"
                tools={
                    <Save
                        p={p}
                        dirty={
                            (u.dirty || adding || !!removed.length || !!renamed.length) &&
                            keysValid &&
                            retained.every((r) => r.name.trim()) &&
                            (!adding || !!entry.name.trim())
                        }
                        save={units}
                        reset={[
                            'poaUR',
                            ['unidades'],
                            () => {
                                u.discard();
                                setEntry({ id: '', name: '' });
                                setRemoved([]);
                                setKeys({});
                            },
                        ]}
                    >
                        Guardar unidades
                    </Save>
                }
            >
                <div className="mide-table-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th style={{ width: 130 }}>Clave</th>
                                <th>Nombre</th>
                                {p.canEdit && <th />}
                            </tr>
                        </thead>
                        <tbody>
                            {u.list.map((r) => (
                                <tr key={r.id}>
                                    <td>
                                        {p.canEdit ? (
                                            <input
                                                aria-label={'Clave · ' + r.id}
                                                value={keys[r.id] ?? r.id}
                                                onChange={(e) => setKeys({ ...keys, [r.id]: e.target.value })}
                                            />
                                        ) : (
                                            r.id
                                        )}
                                    </td>
                                    <td>
                                        <Field row={r} field="name" label="Nombre" edit={p.canEdit ? u.set : undefined} />
                                    </td>
                                    {p.canEdit && (
                                        <td>
                                            <label>
                                                <input
                                                    type="checkbox"
                                                    checked={removed.includes(r.id)}
                                                    onChange={(e) =>
                                                        setRemoved(
                                                            e.target.checked
                                                                ? [...removed, r.id]
                                                                : removed.filter((k) => k !== r.id),
                                                        )
                                                    }
                                                />{' '}
                                                quitar
                                            </label>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {p.canEdit && (
                                <tr>
                                    <td>
                                        <input
                                            aria-label="Clave nueva"
                                            placeholder="Nueva"
                                            value={entry.id}
                                            onChange={(e) => setEntry({ ...entry, id: e.target.value })}
                                        />
                                    </td>
                                    <td>
                                        <input
                                            aria-label="Nombre nuevo"
                                            placeholder="Nombre de la unidad nueva"
                                            value={entry.name}
                                            onChange={(e) => setEntry({ ...entry, name: e.target.value })}
                                        />
                                    </td>
                                    <td />
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </Panel>
            <Panel
                title="PIDE 2024–2030 · líneas de acción"
                tools={
                    <Save
                        p={p}
                        dirty={(axes.dirty || updatedLines.length > 0) && axes.valid && lines.valid}
                        save={pide}
                        reset={[
                            'pide',
                            ['ejes', 'lineas'],
                            () => {
                                axes.discard();
                                lines.discard();
                            },
                        ]}
                    >
                        Guardar PIDE
                    </Save>
                }
            >
                <p className="admin-sub">
                    Los lineamientos ligados definen qué indicadores de la Política y del Plan respaldan cada línea.
                </p>
                {axes.list.map((a) => (
                    <div key={a.id}>
                        <h3 className="admin-mini">Eje {a.id}</h3>
                        <Field row={a} field="name" label="Nombre del eje" edit={p.canEdit ? axes.set : undefined} />
                        <div className="mide-table-scroll">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Línea</th>
                                        <th>Texto</th>
                                        <th style={{ width: 200 }}>Lineamientos ligados</th>
                                        <th>Responsable</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {lines.list
                                        .filter((l) => l.axis === a.id)
                                        .map((l) => (
                                            <tr key={l.id} id={'mide-registro-' + l.id} tabIndex={-1}>
                                                <td>{l.id}</td>
                                                <td>
                                                    <Field
                                                        row={l}
                                                        field="name"
                                                        label="Texto de la línea"
                                                        lines={2}
                                                        edit={p.canEdit ? lines.set : undefined}
                                                    />
                                                </td>
                                                <td>
                                                    <Field
                                                        row={l}
                                                        field="lines"
                                                        label="Lineamientos"
                                                        edit={p.canEdit ? lines.set : undefined}
                                                    />
                                                </td>
                                                <td>
                                                    <AreaButtons
                                                        value={l.areas}
                                                        disabled={p.busy}
                                                        onChange={
                                                            p.canEdit
                                                                ? (v) =>
                                                                      void p.commit({
                                                                          operation: 'save',
                                                                          table: 'lineas',
                                                                          id: l.id,
                                                                          row: {
                                                                              ...p.rows.lineas.find((x) => x.id === l.id)!,
                                                                              areas: v,
                                                                          },
                                                                      })
                                                                : undefined
                                                        }
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}
            </Panel>
            <Panel
                title="Informe DGESUI · textos del formato"
                tools={
                    <Save
                        p={p}
                        dirty={texts.dirty && texts.valid}
                        save={() => texts.save()}
                        reset={['dgesui', ['dgesui'], texts.discard]}
                    >
                        Guardar textos
                    </Save>
                }
            >
                {texts.list.map((r) => (
                    <label className="admin-field" key={r.id}>
                        {r.name}
                        <Field
                            row={r}
                            field="text"
                            label={r.name}
                            lines={r.text.length > 300 ? 6 : 2}
                            edit={p.canEdit ? texts.set : undefined}
                        />
                    </label>
                ))}
            </Panel>
        </div>
    );
}
function TextPanel({ p, semaphore }: { p: CatalogProps; semaphore: boolean }) {
    const d = useCatalogDraft('textos', p),
        t = p.rows.umbrales[0],
        labels: Record<string, string> = {
            v: 'Desde ' + t.green + ' %',
            a: 'De ' + t.yellow + ' % a menos de ' + t.green + ' %',
            r: 'Menos de ' + t.yellow + ' %',
            n: 'Sin valor registrado',
            s: 'Con valor pero sin meta',
        };
    return (
        <Panel
            title={semaphore ? 'Nombres de la clasificación del semáforo' : 'Textos institucionales'}
            tools={
                <Save p={p} dirty={d.dirty && d.valid} save={() => d.save()}>
                    {semaphore ? 'Guardar nombres' : 'Guardar textos'}
                </Save>
            }
        >
            {semaphore && (
                <p className="admin-sub">
                    Sustituyen a «verde, amarillo y rojo» en toda la herramienta. Los colores se conservan como apoyo visual.
                </p>
            )}
            <div className={semaphore ? 'admin-auto' : ''}>
                {d.list
                    .filter((r) => Boolean(labels[r.id]) === semaphore)
                    .map((r) => (
                        <label className="admin-field" key={r.id}>
                            {labels[r.id] || r.name}
                            <Field row={r} field="text" label={r.name} edit={p.canEdit ? d.set : undefined} />
                        </label>
                    ))}
            </div>
        </Panel>
    );
}
type Management = Record<string, string[]> & { med?: Record<string, string[][]> };
function ManagementPanel({ p, row }: { p: CatalogProps; row: Row }) {
    const doc = JSON.parse(row.document),
        g = (doc.gestion ?? {}) as Management;
    const [changes, setChanges] = useState<Record<string, string>>({});
    const sections = [
        ['roles', '1. Roles y responsabilidades'],
        ['mec', '2. Mecanismos de implementación'],
        ['seg', '3. Seguimiento y evaluación'],
    ];
    function codes(key: string, index: number): string[] {
        const value = g.med?.[key]?.[index];
        return Array.isArray(value) ? value.filter((code): code is string => typeof code === 'string') : [];
    }
    const parsedCodes = (s: string) => s.split(/[,;\s]+/).filter(Boolean);
    const dirty = sections.some(([key]) =>
        (g[key] ?? []).some((_, i) => {
            const text = changes[key + i];
            return text !== undefined && !sameDocument(parsedCodes(text), codes(key, i));
        }),
    );
    async function save() {
        if (!dirty) return;
        const med = { ...g.med };
        for (const [key] of sections)
            med[key] = (Array.isArray(g[key]) ? g[key] : []).map((_, i) => {
                const s = changes[key + i];
                return s === undefined ? codes(key, i) : parsedCodes(s);
            });
        if (
            await p.commit({
                operation: 'save',
                table: 'marcos',
                id: row.id,
                row: { ...row, document: JSON.stringify({ ...doc, gestion: { ...g, med } }, null, 2) },
            })
        )
            setChanges({});
    }
    return (
        <Panel
            title="Gestión de la Política · indicadores que la miden"
            tools={
                <Save p={p} dirty={dirty} save={save}>
                    Guardar asignación
                </Save>
            }
        >
            <p className="admin-sub">
                Escribe las claves de los indicadores separadas por coma. Se muestran en Política › Gestión.
            </p>
            {sections.map(([key, title]) => (
                <div key={key}>
                    <h3 className="admin-mini">{title}</h3>
                    {(Array.isArray(g[key]) ? g[key] : []).map((label, i) => (
                        <label className="admin-field" key={i}>
                            {String(label)}
                            {p.canEdit ? (
                                <input
                                    value={changes[key + i] ?? codes(key, i).join(', ')}
                                    onChange={(e) => setChanges({ ...changes, [key + i]: e.target.value })}
                                />
                            ) : (
                                <span>{codes(key, i).join(', ') || '—'}</span>
                            )}
                        </label>
                    ))}
                </div>
            ))}
        </Panel>
    );
}
export function ConfigurationPanel(p: CatalogProps) {
    const f = useCatalogDraft('fases', p),
        b = useCatalogDraft('tablero', p),
        u = useCatalogDraft('umbrales', p);
    const names: Record<string, string> = {
        general: 'General',
        plan: 'Plan de Transformación Digital',
        politica: 'Política',
        diag: 'Diagnóstico',
        rc: 'Rendición de cuentas',
    };
    const policy = p.rows.marcos.find((r) => r.id === 'politica')!,
        t = u.list[0];
    return (
        <div>
            <Panel
                title="Fases del Plan"
                tools={
                    <Save p={p} dirty={f.dirty && f.valid} save={() => f.save()} reset={['fasesCfg', ['fases'], f.discard]}>
                        Guardar fases
                    </Save>
                }
            >
                <p className="admin-sub">«En foco» define qué fases se muestran con detalle en el Plan y en el Tablero.</p>
                {f.list.map((r) => (
                    <div className="admin-phase" key={r.id}>
                        <div className="admin-phase-head">
                            <label className="admin-field">
                                Fase<span>{r.id}</span>
                            </label>
                            {[
                                ['name', 'Nombre'],
                                ['period', 'Periodo'],
                            ].map(([k, t]) => (
                                <label key={k} className="admin-field">
                                    {t}
                                    <Field row={r} field={k} label={t} edit={p.canEdit ? f.set : undefined} />
                                </label>
                            ))}
                            <label>
                                {p.canEdit ? (
                                    <input
                                        type="checkbox"
                                        checked={r.focus === 'Sí'}
                                        onChange={(e) => f.set(r.id, { focus: e.target.checked ? 'Sí' : 'No' })}
                                    />
                                ) : (
                                    r.focus
                                )}{' '}
                                En foco
                            </label>
                        </div>
                        {[
                            ['description', 'Descripción'],
                            ['notes', 'Consideraciones (una por línea)'],
                        ].map(([k, t]) => (
                            <label className="admin-field" key={k}>
                                {t}
                                <Field
                                    row={r}
                                    field={k}
                                    label={t}
                                    lines={k === 'notes' ? 3 : 2}
                                    edit={p.canEdit ? f.set : undefined}
                                />
                            </label>
                        ))}
                    </div>
                ))}
            </Panel>
            <Panel
                title="Elementos del tablero"
                tools={
                    <Save p={p} dirty={b.dirty && b.valid} save={() => b.save()} reset={['tablero', ['tablero'], b.discard]}>
                        Guardar tablero
                    </Save>
                }
            >
                <p className="admin-sub">Título, visibilidad y orden de cada elemento por pestaña.</p>
                {Object.entries(names).map(([tab, title]) => {
                    const group = b.list.filter((r) => r.tab === tab).sort((a, b) => +a.order - +b.order);
                    return (
                        group.length > 0 && (
                            <div key={tab}>
                                <h3 className="admin-mini">{title}</h3>
                                {group.map((r, i) => (
                                    <div className="admin-widget" key={r.id}>
                                        <label>
                                            {p.canEdit ? (
                                                <input
                                                    type="checkbox"
                                                    checked={r.visible === 'Sí'}
                                                    onChange={(e) => b.set(r.id, { visible: e.target.checked ? 'Sí' : 'No' })}
                                                />
                                            ) : (
                                                r.visible
                                            )}{' '}
                                            ver
                                        </label>
                                        <Field row={r} field="name" label="Título" edit={p.canEdit ? b.set : undefined} />
                                        {p.canEdit && (
                                            <div>
                                                <button aria-label="Subir" disabled={!i} onClick={() => b.move(group, i, i - 1)}>
                                                    ↑
                                                </button>
                                                <button
                                                    aria-label="Bajar"
                                                    disabled={i === group.length - 1}
                                                    onClick={() => b.move(group, i, i + 1)}
                                                >
                                                    ↓
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )
                    );
                })}
            </Panel>
            <div className="admin-two">
                <TextPanel p={p} semaphore={false} />
                <Panel title="Umbrales del semáforo">
                    <p className="admin-sub">Se aplican a toda la herramienta.</p>
                    {[
                        ['green', 'v'],
                        ['yellow', 'a'],
                    ].map(([k, id]) => (
                        <label className="admin-field" key={k}>
                            {p.rows.textos.find((r) => r.id === id)?.text} desde (%)
                            <Field row={t} field={k} type="number" min={0} max={100} edit={p.canEdit ? u.set : undefined} />
                        </label>
                    ))}
                    <Save p={p} dirty={u.dirty && u.valid} save={() => u.save()}>
                        Guardar umbrales
                    </Save>
                </Panel>
            </div>
            <TextPanel p={p} semaphore />
            <ManagementPanel p={p} row={policy} key={policy.document} />
            <AdvancedCatalog {...p} />
        </div>
    );
}
