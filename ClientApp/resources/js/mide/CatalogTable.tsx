import type { Row, Rows, Table } from './catalog';

const columns: Record<string, string[]> = {
    pilares: ['id', 'name', 'description', 'objective', 'areas'],
    lineamientos: ['id', 'pillar', 'name', 'indicators', 'actions'],
    indicadoresPolitica: ['id', 'parent', 'name', 'areas', 'actions', 'targets', 'state'],
    indicadoresPlan: ['parent', 'id', 'name', 'areas', 'dimension', 'objectives', 'actions', 'state'],
    accionesPolitica: ['id', 'origin', 'name', 'areas', 'parentWeight', 'lines', 'unitDirection', 'state'],
    accionesPlan: ['id', 'origin', 'name', 'areas', 'parentWeight', 'lines', 'unitDirection', 'state'],
    metas: ['id', 'order', 'name', 'phase', 'archived'],
    instrumentos: ['id', 'name', 'owner', 'state', 'fields', 'linked'],
    glosario: ['name', 'definition', 'group'],
    priorizacion: ['name', 'question', 'weight'],
};
const titles: Record<string, string> = {
    id: 'Clave',
    actions: 'Acciones',
    indicators: 'Indicador',
    targets: 'Meta por año',
    parentWeight: 'Indicador · peso',
    unitDirection: 'Unidad · sentido',
    fields: 'Campos',
    linked: 'Indicadores ligados',
};
export const years = ['2026', '2027', '2028', '2029', '2030', 'F4'];
export function targets(row: Row) {
    return years
        .filter((y) => row['y' + y] !== '' && row['y' + y] !== undefined)
        .map((y) => y + ': ' + row['y' + y] + ' ' + (row.unit || '%'))
        .join(' · ');
}
function value(name: string, key: string, r: Row, rows: Rows) {
    switch (key) {
        case 'targets':
            return targets(r);
        case 'parentWeight':
            return r.parent + ' · ' + r.weight + ' %';
        case 'unitDirection':
            return [r.unit, r.direction].filter(Boolean).join(' · ');
        case 'fields':
            return (JSON.parse(r.sections) as { campos: unknown[] }[]).reduce((n, s) => n + s.campos.length, 0);
        case 'linked':
            return [...rows.accionesPlan, ...rows.accionesPolitica].filter((a) => a.instrument === r.id).length;
        case 'indicators':
            return rows.indicadoresPolitica
                .filter((i) => i.parent === r.id)
                .map((i) => i.id)
                .join(', ');
        case 'actions': {
            if (name === 'lineamientos')
                return [...rows.accionesPlan, ...rows.accionesPolitica]
                    .filter((a) => a.lines.split(',').includes(r.id) && a.archived === 'Activo')
                    .map((a) => a.id)
                    .join(', ');
            return rows[name === 'indicadoresPlan' ? 'accionesPlan' : 'accionesPolitica'].filter(
                (a) => a.parent === r.id && a.archived === 'Activo',
            ).length;
        }
        default:
            return r[key];
    }
}
type Props = {
    name: string;
    table: Table;
    rows: Rows;
    items: Row[];
    canEdit: boolean;
    busy: boolean;
    edit: (r: Row) => void;
    archive: (r: Row) => void;
    weights?: (r: Row) => void;
};
export default function CatalogTable({ name, table, rows, items, canEdit, busy, edit, archive, weights }: Props) {
    const fields = columns[name] || ['id', ...table.fields.map((f) => f.key)];
    const groups = new Map<string, Row[]>();
    for (const r of items) {
        let heading = '';
        if (name === 'indicadoresPolitica') {
            const p = rows.pilares.find((p) => p.id === rows.lineamientos.find((l) => l.id === r.parent)?.pillar);
            if (p) heading = p.id + ' · ' + p.name;
        }
        if (name === 'metas' || name === 'indicadoresPlan') {
            const f = rows.fases.find((f) => f.id === (r.phase || rows.metas.find((m) => m.id === r.parent)?.phase));
            if (f) heading = 'Fase ' + f.id + ' · ' + f.name;
        }
        const group = groups.get(heading) || [];
        group.push(r);
        groups.set(heading, group);
    }
    return (
        <>
            {[...groups].map(([title, group]) => (
                <div key={title}>
                    {title && <h3>{title}</h3>}
                    <div className="mide-table-scroll" role="region" tabIndex={0} aria-label={title || table.title}>
                        <table>
                            <thead>
                                <tr>
                                    {fields.map((k) => (
                                        <th key={k}>{titles[k] || table.fields.find((f) => f.key === k)?.label || k}</th>
                                    ))}
                                    <th aria-label="Operaciones"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {group.map((r) => (
                                    <tr key={r.id}>
                                        {fields.map((k) => (
                                            <td key={k}>{value(name, k, r, rows) ?? '—'}</td>
                                        ))}
                                        <td>
                                            <div className="mide-row-actions">
                                                <button onClick={() => edit(r)}>{canEdit ? 'Editar' : 'Consultar'}</button>
                                                {weights && <button onClick={() => weights(r)}>Pesos y acciones</button>}
                                                {canEdit && r.archived && (
                                                    <button disabled={busy} onClick={() => archive(r)}>
                                                        {r.archived === 'Activo' ? 'Dar de baja' : 'Reactivar'}
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ))}
        </>
    );
}
