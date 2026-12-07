import { useState } from 'react';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import type { Commit, View } from './catalog';
import SaveButton from './SaveButton';

const labels = { activities: 'Actividades DGESUI', poa: 'Metas POA', pide: 'Indicadores PIDE' };
type Table = keyof typeof labels;
type Props = { view: View; canEdit: boolean; busy: boolean; error: string; commit: Commit; initialTable: string; initialId: string };
export default function ReportCatalog({ view, canEdit, busy, error, commit, initialTable, initialId }: Props) {
    function open(table: Table, id: string) {
        const record = view.reporting[table]?.find((r) => r.id === id);
        return record ? { table, record, name: record.name, links: [...record.links] } : null;
    }
    const [draft, set] = useState(() => (Object.hasOwn(labels, initialTable) ? open(initialTable as Table, initialId) : null));
    const close = () => set(null);
    const actions = [...view.rows.accionesPolitica, ...view.rows.accionesPlan];
    const changed =
        !!draft &&
        (draft.name.trim() !== draft.record.name ||
            draft.links.length !== draft.record.links.length ||
            draft.links.some((id) => !draft.record.links.includes(id)));
    async function save() {
        if (!draft || !canEdit || !changed || !draft.name.trim() || busy) return;
        if (
            await commit({
                operation: 'report',
                table: draft.table,
                id: draft.record.id,
                report: { name: draft.name.trim(), links: draft.links },
            })
        )
            close();
    }
    return (
        <>
            <details className="mide-panel">
                <summary>Actividades DGESUI, metas POA e indicadores PIDE</summary>
                {(Object.keys(labels) as Table[]).map((table) => (
                    <section key={table}>
                        <h3>{labels[table]}</h3>
                        {view.reporting[table].map((r) => (
                            <p key={r.id}>
                                <button type="button" onClick={() => set(open(table, r.id))}>
                                    {r.id} · {r.name}
                                </button>
                            </p>
                        ))}
                    </section>
                ))}
            </details>
            {draft && (
                <Dialog
                    open
                    fullWidth
                    maxWidth="md"
                    className="mide-dialog"
                    onClose={busy ? undefined : close}
                    aria-labelledby="mide-report-title"
                >
                    <DialogTitle id="mide-report-title">
                        {draft.record.id} · {labels[draft.table]}
                    </DialogTitle>
                    <DialogContent inert={busy}>
                        <p>
                            {[draft.record.period, draft.record.year, draft.record.unit, draft.record.description]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        <label className="admin-field">
                            Nombre
                            {canEdit ? (
                                <textarea aria-label="Nombre del reporte"
                                    required
                                    maxLength={1000}
                                    rows={2}
                                    value={draft.name}
                                    onChange={(e) => set({ ...draft, name: e.target.value })}
                                />
                            ) : (
                                <span>{draft.name}</span>
                            )}
                        </label>
                        <h3>Acciones vinculadas</h3>
                        {draft.links.map((id) => (
                            <p key={id}>
                                {id} · {actions.find((a) => a.id === id)?.name || id}
                                {canEdit && (
                                    <button
                                        type="button"
                                        aria-label={'Quitar ' + id}
                                        onClick={() => set({ ...draft, links: draft.links.filter((a) => a !== id) })}
                                    >
                                        Quitar
                                    </button>
                                )}
                            </p>
                        ))}
                        {canEdit && (
                            <select
                                aria-label="Vincular acción"
                                value=""
                                onChange={(e) => set({ ...draft, links: [...draft.links, e.target.value] })}
                            >
                                <option value="">Vincular acción</option>
                                {actions
                                    .filter((a) => a.archived === 'Activo' && !draft.links.includes(a.id))
                                    .map((a) => (
                                        <option key={a.id} value={a.id}>
                                            {a.id} · {a.name}
                                        </option>
                                    ))}
                            </select>
                        )}
                        {error && <Alert severity="error">{error}</Alert>}
                    </DialogContent>
                    <DialogActions>
                        <button disabled={busy} onClick={close}>
                            {canEdit ? 'Cancelar' : 'Cerrar'}
                        </button>
                        {canEdit && (
                            <SaveButton busy={busy} enabled={changed && !!draft.name.trim()} save={save}>
                                Guardar
                            </SaveButton>
                        )}
                    </DialogActions>
                </Dialog>
            )}
        </>
    );
}
