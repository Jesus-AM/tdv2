import { useState } from 'react';
import type { Row, Rows, Schema } from './catalog';

export type NewParents = { goal?: Row; indicator?: Row };
export function nextCode(items: Row[], prefix: string) {
    return (
        prefix + (1 + Math.max(0, ...items.filter((r) => r.id.startsWith(prefix)).map((r) => Number(r.id.slice(prefix.length)) || 0)))
    );
}
export function blankRecord(table: string, rows: Rows, schema: Schema): Row {
    const r: Row = { id: '' };
    for (const f of schema[table].fields)
        r[f.key] =
            f.kind === 'sections'
                ? '[]'
                : f.required
                  ? (f.choices?.[0] ??
                    (f.ref ? rows[f.ref].find((r) => r.archived !== 'Archivado')?.id : undefined) ??
                    (f.kind === 'number' ? String(f.min ?? 0) : ''))
                  : '';
    return r;
}
export default function ActionParent({
    row,
    rows,
    schema,
    canEdit,
    parents,
    change,
}: {
    row: Row;
    rows: Rows;
    schema: Schema;
    canEdit: boolean;
    parents: NewParents;
    change: (id: string, v: NewParents) => void;
}) {
    const current = rows.indicadoresPlan.find((i) => i.id === row.parent);
    const [goalId, setGoalId] = useState(current?.parent || rows.metas.find((m) => m.archived === 'Activo')?.id || '');
    function newIndicator(goal: string): Row {
        return {
            ...blankRecord('indicadoresPlan', rows, schema),
            id: nextCode(rows.indicadoresPlan, 'I'),
            parent: goal,
            name: '',
            archived: 'Activo',
            state: 'Propuesto',
            dimension: 'Gobernanza',
        };
    }
    function selectGoal(value: string) {
        if (value === 'new') {
            const goal = {
                ...blankRecord('metas', rows, schema),
                id: nextCode(rows.metas, 'M'),
                name: '',
                phase: '1',
                order: String(Math.max(0, ...rows.metas.filter((m) => m.phase === '1').map((m) => +m.order)) + 1),
                archived: 'Activo',
            };
            const indicator = newIndicator(goal.id);
            setGoalId(goal.id);
            change(indicator.id, { goal, indicator });
            return;
        }
        setGoalId(value);
        const first = rows.indicadoresPlan.find((i) => i.parent === value && i.archived === 'Activo');
        if (first) change(first.id, {});
        else {
            const indicator = newIndicator(value);
            change(indicator.id, { indicator });
        }
    }
    function selectIndicator(value: string) {
        if (value !== 'new') {
            change(value, {});
            return;
        }
        const indicator = newIndicator(goalId);
        change(indicator.id, { ...parents, indicator });
    }
    return (
        <>
            <label className="admin-field full">
                Meta del Plan
                {canEdit ? (
                    <select
                        aria-label="Meta del Plan"
                        value={parents.goal ? 'new' : goalId}
                        onChange={(e) => selectGoal(e.target.value)}
                    >
                        {rows.metas
                            .filter((m) => m.archived === 'Activo' || m.id === goalId)
                            .map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.id} · {m.name}
                                </option>
                            ))}
                        <option value="new">+ Crear meta nueva…</option>
                    </select>
                ) : (
                    <span>{current?.parent}</span>
                )}
            </label>
            {parents.goal && (
                <>
                    <label className="admin-field full">
                        Nombre de la meta nueva
                        <textarea
                            required
                            rows={2}
                            value={parents.goal.name}
                            onChange={(e) => change(row.parent, { ...parents, goal: { ...parents.goal!, name: e.target.value } })}
                        />
                    </label>
                    <label className="admin-field">
                        Fase
                        <select
                            value={parents.goal.phase}
                            onChange={(e) =>
                                change(row.parent, {
                                    ...parents,
                                    goal: {
                                        ...parents.goal!,
                                        phase: e.target.value,
                                        order: String(
                                            Math.max(
                                                0,
                                                ...rows.metas.filter((m) => m.phase === e.target.value).map((m) => +m.order),
                                            ) + 1,
                                        ),
                                    },
                                })
                            }
                        >
                            {rows.fases.map((f) => (
                                <option key={f.id} value={f.id}>
                                    Fase {f.id} · {f.name}
                                </option>
                            ))}
                        </select>
                    </label>
                </>
            )}
            <label className="admin-field full">
                Indicador al que aporta
                {canEdit ? (
                    <select
                        aria-label="Indicador al que aporta"
                        value={parents.indicator ? 'new' : row.parent}
                        onChange={(e) => selectIndicator(e.target.value)}
                    >
                        {rows.indicadoresPlan
                            .filter((i) => i.parent === goalId && (i.archived === 'Activo' || i.id === row.parent))
                            .map((i) => (
                                <option key={i.id} value={i.id}>
                                    {i.id} · {i.name}
                                </option>
                            ))}
                        <option value="new">+ Crear indicador nuevo…</option>
                    </select>
                ) : (
                    <span>{row.parent}</span>
                )}
            </label>
            {parents.indicator && (
                <>
                    <label className="admin-field full">
                        Nombre del indicador nuevo
                        <textarea
                            required
                            rows={2}
                            value={parents.indicator.name}
                            onChange={(e) =>
                                change(row.parent, { ...parents, indicator: { ...parents.indicator!, name: e.target.value } })
                            }
                        />
                    </label>
                    <label className="admin-field">
                        Dimensión
                        <select
                            value={parents.indicator.dimension}
                            onChange={(e) =>
                                change(row.parent, { ...parents, indicator: { ...parents.indicator!, dimension: e.target.value } })
                            }
                        >
                            {schema.indicadoresPlan.fields
                                .find((f) => f.key === 'dimension')
                                ?.choices?.map((v) => (
                                    <option key={v}>{v}</option>
                                ))}
                        </select>
                    </label>
                </>
            )}
        </>
    );
}
