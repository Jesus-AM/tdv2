import { useEffect, useState } from 'react';
import { Responsible, RecordStatus, Tag } from './AdminFields';
import { useCatalogDraft, Field, type CatalogProps } from './useCatalogDraft';
import { matches, type Row } from './catalog';
import { ConfigurationPanel, AccountabilityPanel } from './InstitutionalCatalogs';

export const inlineCatalogs = ['pilares', 'metas', 'glosario', 'priorizacion', 'rendicion', 'configuracion'];
export default function InlineCatalog(props: CatalogProps) {
    switch (props.name) {
        case 'configuracion':
            return <ConfigurationPanel {...props} />;
        case 'rendicion':
            return <AccountabilityPanel {...props} />;
        case 'glosario':
            return <GlossaryEditor {...props} />;
        case 'priorizacion':
            return <Priority {...props} />;
        case 'pilares':
            return <Pillars {...props} />;
        default:
            return <Goals {...props} />;
    }
}
function GlossaryEditor({ name, rows, commit, canEdit, busy, modified, schema }: CatalogProps) {
    const d = useCatalogDraft(name, rows, commit),
        [q, setQ] = useState(''),
        empty = { name: '', definition: '', group: '' },
        [entry, setEntry] = useState(empty);
    const groups = [...new Set(d.list.map((r) => r.group).filter(Boolean))],
        edit = canEdit ? d.set : undefined;
    const filtered = d.list.filter((r) => matches(r, q) || rows.glosario.some((o) => o.id === r.id && matches(o, q)));
    function add() {
        if (!entry.name.trim() || !entry.definition.trim()) return;
        const id = 'G' + (1 + Math.max(0, ...d.all.map((r) => Number(r.id.slice(1)) || 0)));
        d.set(id, { name: entry.name.trim(), definition: entry.definition.trim(), group: entry.group.trim() || 'Otros términos' });
        setEntry(empty);
    }
    const changed =
        modified.glosario?.length ||
        rows.glosario.length !== schema.glosario.originalIds.length ||
        rows.glosario.some((r) => !schema.glosario.originalIds.includes(r.id));
    return (
        <div>
            <p className="mide-note">
                El glosario se muestra en el botón «Glosario» de cada pantalla y en la Guía de uso.
                {canEdit && ' Edita los términos, agrega nuevos o quita los que no se usen, y pulsa «Guardar glosario».'}
            </p>
            <div className="mide-filters">
                <input
                    type="search"
                    placeholder="Buscar término"
                    aria-label="Buscar en Glosario"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                />
                <small>
                    {d.list.length} términos · {groups.length} grupos
                </small>
            </div>
            {canEdit && (
                <div className="admin-tools">
                    <button className="mide-primary" disabled={busy || !d.dirty} onClick={() => void d.save()}>
                        Guardar glosario
                    </button>
                    {!!changed && (
                        <button onClick={() => void d.reset()} disabled={busy}>
                            Restablecer original
                        </button>
                    )}
                    {d.dirty && <Tag>Cambios sin guardar</Tag>}
                </div>
            )}
            <datalist id="admin-gl-groups">
                {groups.map((g) => (
                    <option key={g}>{g}</option>
                ))}
            </datalist>
            <div className="mide-table-scroll">
                <table className="admin-gl-table" aria-label="Glosario administrativo">
                    <colgroup>
                        <col style={{ width: 190 }} />
                        <col />
                        <col style={{ width: 170 }} />
                        {canEdit && <col style={{ width: 75 }} />}
                    </colgroup>
                    <thead>
                        <tr>
                            <th>Sigla o término</th>
                            <th>Definición</th>
                            <th>Grupo</th>
                            {canEdit && <th aria-label="Operaciones" />}
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((r) => (
                            <tr key={r.id}>
                                <td>
                                    <Field row={r} field="name" label="Término" maxLength={80} edit={edit} />
                                </td>
                                <td>
                                    <Field row={r} field="definition" label="Definición" lines={2} maxLength={800} edit={edit} />
                                </td>
                                <td>
                                    <Field row={r} field="group" label="Grupo" maxLength={60} list="admin-gl-groups" edit={edit} />
                                </td>
                                {canEdit && (
                                    <td>
                                        <button className="admin-danger" disabled={busy} onClick={() => d.remove(r.id)}>
                                            Quitar
                                        </button>
                                    </td>
                                )}
                            </tr>
                        ))}
                        {canEdit && (
                            <tr className="admin-new-row">
                                <td>
                                    <input
                                        aria-label="Nuevo término"
                                        placeholder="Nuevo término"
                                        maxLength={80}
                                        value={entry.name}
                                        onChange={(e) => setEntry({ ...entry, name: e.target.value })}
                                    />
                                </td>
                                <td>
                                    <textarea
                                        aria-label="Nueva definición"
                                        placeholder="Definición"
                                        rows={2}
                                        maxLength={800}
                                        value={entry.definition}
                                        onChange={(e) => setEntry({ ...entry, definition: e.target.value })}
                                    />
                                </td>
                                <td>
                                    <input
                                        aria-label="Grupo del nuevo término"
                                        placeholder="Grupo"
                                        list="admin-gl-groups"
                                        maxLength={60}
                                        value={entry.group}
                                        onChange={(e) => setEntry({ ...entry, group: e.target.value })}
                                    />
                                </td>
                                <td>
                                    <button disabled={busy || !entry.name.trim() || !entry.definition.trim()} onClick={add}>
                                        Agregar
                                    </button>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
function Priority({ name, rows, commit, canEdit, busy }: CatalogProps) {
    const d = useCatalogDraft(name, rows, commit);
    return (
        <div>
            <p className="mide-note">
                El PITD evalúa cada iniciativa con ocho criterios en escala de 1 a 5. La puntuación ponderada es orientativa y la
                aprueba el Comité Ejecutivo. Ajusta aquí el peso relativo de cada criterio (1 = peso normal).
            </p>
            <section className="mide-panel">
                <div className="mide-table-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Criterio</th>
                                <th>Pregunta de evaluación</th>
                                <th className="admin-num">Peso</th>
                            </tr>
                        </thead>
                        <tbody>
                            {d.list.map((r) => (
                                <tr key={r.id}>
                                    <td>
                                        <b>{r.name}</b>
                                    </td>
                                    <td>{r.question}</td>
                                    <td className="admin-num">
                                        <Field
                                            row={r}
                                            field="weight"
                                            label="Peso"
                                            type="number"
                                            min={0.5}
                                            max={5}
                                            step={0.5}
                                            edit={canEdit ? d.set : undefined}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {canEdit && (
                    <div className="admin-tools below">
                        <button className="mide-primary" disabled={busy || !d.dirty} onClick={() => void d.save()}>
                            Guardar pesos
                        </button>
                        <button disabled={busy} onClick={() => void d.reset()}>
                            Pesos iguales
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
}
function Pillars(p: CatalogProps) {
    const d = useCatalogDraft(p.name, p.rows, p.commit),
        edit = p.canEdit ? d.set : undefined;
    const options = p.schema.pilares.fields.find((f) => f.key === 'areas')!.choices!;
    return (
        <div>
            <p className="mide-note">Edita el nombre, la descripción y la vinculación con objetivos de cada pilar.</p>
            <div className="admin-two">
                {d.list.map((r) => (
                    <section className="mide-panel" key={r.id}>
                        <div className="admin-wh">
                            <b className="admin-key-tag">{r.id}</b>
                            {p.modified.pilares.includes(r.id) && <Tag>Modificado</Tag>}
                            <small>
                                Coordina <Responsible {...p} table="pilares" row={p.rows.pilares.find((o) => o.id === r.id)!} />
                            </small>
                        </div>
                        {(
                            [
                                ['name', 'Nombre', 0],
                                ['description', 'Descripción', 3],
                                ['objective', 'Vinculación con objetivos', 0],
                            ] as const
                        ).map(([k, label, lines]) => (
                            <label className="admin-field" key={k}>
                                {label}
                                <Field row={r} field={k} label={label} lines={lines} edit={edit} />
                            </label>
                        ))}
                        {r.id !== 'T' && (
                            <div className="admin-field">
                                Áreas corresponsables
                                <div className="admin-checks">
                                    {['SID', 'STE', 'SOR', 'SDS', 'DGTI']
                                        .filter((a) => options.includes(a) && (p.canEdit || r.areas.split(',').includes(a)))
                                        .map((a) => (
                                            <label key={a}>
                                                {p.canEdit && (
                                                    <input
                                                        type="checkbox"
                                                        checked={r.areas.split(',').includes(a)}
                                                        onChange={(e) =>
                                                            d.set(r.id, {
                                                                areas: options
                                                                    .filter((x) =>
                                                                        x === a ? e.target.checked : r.areas.split(',').includes(x),
                                                                    )
                                                                    .join(','),
                                                            })
                                                        }
                                                    />
                                                )}{' '}
                                                {a}
                                            </label>
                                        ))}
                                </div>
                            </div>
                        )}
                    </section>
                ))}
            </div>
            {p.canEdit && (
                <div className="admin-tools below">
                    <button className="mide-primary" disabled={p.busy || !d.dirty} onClick={() => void d.save()}>
                        Guardar pilares
                    </button>
                    <button disabled={p.busy} onClick={() => void d.reset()}>
                        Restablecer pilares originales
                    </button>
                </div>
            )}
        </div>
    );
}
function Goals(p: CatalogProps) {
    const d = useCatalogDraft(p.name, p.rows, p.commit),
        rows = p.rows;
    useEffect(() => {
        p.onDirtyGoals(d.dirty);
        return () => p.onDirtyGoals(false);
    }, [d.dirty, p.onDirtyGoals]);
    function add(phase: string, group: Row[]) {
        const id = 'M' + (Math.max(0, ...d.all.map((r) => Number(r.id.slice(1)) || 0)) + 1);
        d.set(id, {
            name: '',
            phase,
            order: String(Math.max(0, ...group.map((r) => Number(r.order))) + 1),
            archived: 'Activo',
            assigned: '',
        });
    }
    return (
        <div>
            <p className="mide-note">
                Administra las metas del Plan (M1…): cambia su nombre, muévelas de fase, ordénalas, agrega metas nuevas o archiva las
                que ya no apliquen. Una meta con acciones no se puede archivar: primero reasigna sus acciones desde la pestaña
                Acciones. Los cambios se aplican al elegir «Guardar cambios».
            </p>
            {d.dirty && <p className="mide-note">Hay cambios sin guardar. Guárdalos o descártalos antes de salir de esta pestaña.</p>}
            {rows.fases.map((f) => {
                const group = d.list.filter((r) => r.phase === f.id).sort((a, b) => +a.order - +b.order);
                return (
                    <section className="mide-panel admin-block" key={f.id}>
                        <h2>
                            Fase {f.id} · {f.name}{' '}
                            <small>
                                {f.period} · {group.filter((r) => r.archived === 'Activo').length} metas
                            </small>
                        </h2>
                        {group.map((r, i) => {
                            const old = rows.metas.find((m) => m.id === r.id),
                                ids = rows.indicadoresPlan.filter((m) => m.parent === r.id).map((m) => m.id),
                                n = rows.accionesPlan.filter((a) => ids.includes(a.parent)).length;
                            return (
                                <div className="admin-goal" key={r.id}>
                                    <b className="admin-key-tag">{r.id}</b>
                                    <div>
                                        <Field
                                            row={r}
                                            field="name"
                                            label="Nombre de la meta"
                                            lines={2}
                                            edit={p.canEdit && r.archived === 'Activo' ? d.set : undefined}
                                        />
                                        <div className="admin-meta">
                                            <Tag>{RecordStatus(r, p.schema.metas.originalIds, p.modified.metas)}</Tag>
                                            {old && (
                                                <>
                                                    Responsable <Responsible {...p} table="metas" row={old} />
                                                </>
                                            )}
                                            {n} acciones{' '}
                                            {n > 0 && (
                                                <button className="admin-link" onClick={() => p.showActions(r.id)}>
                                                    Ver acciones
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <label className="admin-field">
                                        Fase
                                        <Field
                                            row={r}
                                            field="phase"
                                            label="Fase"
                                            choices={rows.fases.map((f) => [f.id, 'Fase ' + f.id])}
                                            edit={p.canEdit && r.archived === 'Activo' ? d.set : undefined}
                                        />
                                    </label>
                                    {p.canEdit && (
                                        <div className="admin-tools">
                                            <button disabled={!i} onClick={() => d.move(group, i, i - 1)}>
                                                Subir
                                            </button>
                                            <button disabled={i === group.length - 1} onClick={() => d.move(group, i, i + 1)}>
                                                Bajar
                                            </button>
                                            <button
                                                className="admin-danger"
                                                onClick={() =>
                                                    !old
                                                        ? d.remove(r.id)
                                                        : d.set(r.id, { archived: r.archived === 'Activo' ? 'Archivado' : 'Activo' })
                                                }
                                            >
                                                {!old ? 'Quitar' : r.archived === 'Activo' ? 'Archivar' : 'Reactivar'}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {p.canEdit && <button onClick={() => add(f.id, group)}>Agregar meta a la fase {f.id}</button>}
                    </section>
                );
            })}
            {p.canEdit && (
                <div className="admin-tools admin-sticky">
                    <button className="mide-primary" disabled={p.busy || !d.dirty} onClick={() => void d.save()}>
                        Guardar cambios
                    </button>
                    <button disabled={!d.dirty} onClick={d.discard}>
                        Descartar cambios
                    </button>
                    <button disabled={p.busy} onClick={() => void d.reset()}>
                        Restablecer metas originales
                    </button>
                </div>
            )}
        </div>
    );
}
