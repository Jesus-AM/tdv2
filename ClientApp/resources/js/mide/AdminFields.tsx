import type { Row, Rows, Commit } from './catalog';

export const areas = ['DGTI', 'SOR', 'STE', 'SDS', 'SID'];
export function AreaButtons({
    value,
    onChange,
    disabled = false,
    label = 'Responsables',
}: {
    value: string;
    onChange?: (v: string) => void;
    disabled?: boolean;
    label?: string;
}) {
    const selected = (value || 'DGTI').split(',');
    return (
        <span className="mide-areas admin-areas" role="group" aria-label={label}>
            {areas
                .filter((a) => onChange || selected.includes(a))
                .map((a) =>
                    onChange ? (
                        <button
                            key={a}
                            type="button"
                            title={a === 'DGTI' ? 'Dirección General' : a}
                            aria-label={label + ' · ' + a}
                            aria-pressed={selected.includes(a)}
                            disabled={disabled || (selected.length === 1 && selected[0] === a)}
                            onClick={() =>
                                onChange(areas.filter((k) => (k === a ? !selected.includes(k) : selected.includes(k))).join(','))
                            }
                        >
                            {a === 'DGTI' ? 'Dir.' : a}
                        </button>
                    ) : (
                        <b key={a}>{a === 'DGTI' ? 'Dirección' : a}</b>
                    ),
                )}
        </span>
    );
}
export function assigned(row: Row, table: string, rows: Rows) {
    if (table === 'lineamientos') {
        const areas = rows.indicadoresPolitica.filter(i => i.parent === row.id && i.archived === 'Activo').flatMap(i => i.areas.split(',').filter(Boolean));
        return row.assigned || [...new Set(areas)].join(',') || 'DGTI';
    }
    if (table === 'metas') return row.assigned || rows.indicadoresPlan.find((i) => i.parent === row.id)?.areas || 'DGTI';
    if (table === 'pilares' || table === 'instrumentos') return row.assigned || 'DGTI';
    return row.areas || 'DGTI';
}
export function Responsible({
    row,
    table,
    rows,
    canEdit,
    busy,
    commit,
}: {
    row: Row;
    table: string;
    rows: Rows;
    canEdit: boolean;
    busy: boolean;
    commit: Commit;
}) {
    const key = ['pilares', 'metas', 'lineamientos', 'instrumentos'].includes(table) ? 'assigned' : 'areas';
    return (
        <AreaButtons
            label={'Responsable de ' + row.id}
            disabled={busy}
            value={assigned(row, table, rows)}
            onChange={
                canEdit ? (value) => void commit({ operation: 'save', table, id: row.id, row: { ...row, [key]: value } }) : undefined
            }
        />
    );
}
export function Tag({ children }: { children: string }) {
    return (
        <span className="admin-tag" data-value={children}>
            {children}
        </span>
    );
}
export function RecordStatus(row: Row, original: string[], modified: string[]) {
    if (row.archived === 'Archivado') return 'Dado de baja';
    if (!original.includes(row.id)) return 'Nuevo';
    return modified.includes(row.id) ? 'Modificado' : 'Original';
}
