import { useState } from 'react';
import { changedRow, validRow, type Change, type Commit, type Row, type Rows, type Schema } from './catalog';
export type CatalogProps = {
    name: string;
    rows: Rows;
    schema: Schema;
    canEdit: boolean;
    busy: boolean;
    commit: Commit;
    modified: Record<string, string[]>;
    onDirtyGoals: (dirty: boolean) => void;
    showActions: (query: string) => void;
};
export function useCatalogDraft(name: string, { rows, schema, commit, modified }: CatalogProps) {
    const [patch, setPatch] = useState<Record<string, Row>>({});
    const [removed, setRemoved] = useState<string[]>([]);
    const original = rows[name];
    const byId = new Map(original.map((r) => [r.id, r]));
    const all = [...original.map((r) => ({ ...r, ...patch[r.id] })), ...Object.values(patch).filter((r) => !byId.has(r.id))];
    const list = all.filter((r) => !removed.includes(r.id));
    const updated = list.filter((r) => patch[r.id] && changedRow(r, byId.get(r.id), schema[name]));
    const dirty = updated.length > 0 || removed.length > 0;
    const valid = updated.every((r) => validRow(r, schema[name]));
    const originalIds = schema[name].originalIds;
    const changedFromOriginal =
        modified[name].length > 0 || original.length !== originalIds.length || originalIds.some((id) => !byId.has(id));
    function set(id: string, fields: Row) {
        setPatch((p) => ({ ...p, [id]: { ...p[id], id, ...fields } }));
    }
    function remove(id: string) {
        if (byId.has(id)) setRemoved((v) => [...v, id]);
        else setPatch((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== id)));
    }
    function discard() {
        setPatch({});
        setRemoved([]);
    }
    async function save(change?: Change) {
        if (!change && (!dirty || !valid)) return false;
        if (await commit(change ?? { operation: 'catalog', table: name, updated, removed })) {
            discard();
            return true;
        }
        return false;
    }
    async function reset() {
        if ((!dirty && !changedFromOriginal) || !window.confirm('¿Restablecer los valores originales de este catálogo?')) return;
        if (!changedFromOriginal || (await commit({ operation: 'resetTable', table: name }))) discard();
    }
    function move(group: Row[], from: number, to: number) {
        if (!group[to]) return;
        const next = [...group];
        next.splice(to, 0, ...next.splice(from, 1));
        setPatch((p) => ({
            ...p,
            ...Object.fromEntries(next.map((r, i) => [r.id, { ...p[r.id], id: r.id, order: String(i + 1) }])),
        }));
    }
    return { list, all, updated, removed, dirty, valid, changedFromOriginal, set, remove, discard, save, reset, move };
}
export type Batch = ReturnType<typeof useCatalogDraft>;
export function Field({
    row,
    field,
    label,
    edit,
    lines = 0,
    type = 'text',
    choices,
    maxLength,
    list,
    min,
    max,
    step,
}: {
    row: Row;
    field: string;
    label?: string;
    edit?: Batch['set'];
    lines?: number;
    type?: string;
    choices?: [string, string][];
    maxLength?: number;
    list?: string;
    min?: number;
    max?: number;
    step?: number;
}) {
    const val = row[field] ?? '';
    if (!edit) return <span className="admin-value">{choices?.find(([k]) => k === val)?.[1] || val || '—'}</span>;
    const props = {
        'aria-label': (label || field) + ' · ' + row.id,
        value: val,
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
            edit(row.id, { [field]: e.target.value }),
    };
    if (choices)
        return (
            <select {...props}>
                {choices.map(([k, t]) => (
                    <option value={k} key={k}>
                        {t}
                    </option>
                ))}
            </select>
        );
    if (lines) return <textarea {...props} rows={lines} maxLength={maxLength} />;
    return <input {...props} type={type} maxLength={maxLength} list={list} min={min} max={max} step={step} />;
}
