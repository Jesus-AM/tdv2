import { useRef, useState } from 'react';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { changedRow, validRow, matches, type Commit, type Row, type Rows, type Schema } from './catalog';
import CatalogTable from './CatalogTable';
import Indicator from './Indicator';
import RecordFields from './RecordFields';
import RecordDetail from './RecordDetail';
import ActionParent, { blankRecord, nextCode, type NewParents } from './ActionParent';

const titles: Record<string, string> = {
    lineamientos: 'Nuevo lineamiento',
    indicadoresPolitica: 'Nuevo indicador de la Política',
    indicadoresPlan: 'Nuevo indicador',
    accionesPolitica: 'Nueva acción de la Política',
    accionesPlan: 'Nueva acción del Plan',
    instrumentos: 'Nueva herramienta',
};
const notes: Record<string, string> = {
    lineamientos:
        'Edita la temática, la acción y el texto de cada lineamiento, o da de alta uno nuevo. La referencia y el pilar de los lineamientos originales no cambian, porque de ellos dependen los indicadores.',
    indicadoresPolitica:
        'Cada lineamiento de la Política se mide con un indicador; el indicador avanza con sus acciones, según el peso de cada una. Aquí se da de alta un indicador para un lineamiento que no lo tiene, se modifica (nombre, metas por año, estatus, pesos y acciones) o se da de baja. Las acciones se administran en la pestaña Acciones.',
    indicadoresPlan:
        'Cada meta del Plan tiene un indicador, cuyo cumplimiento es la suma ponderada del avance de sus acciones. Cada indicador tiene una dimensión del modelo y los objetivos específicos que atiende. Para ajustar los pesos de sus acciones usa «Pesos».',
    instrumentos:
        'Estructura de cada herramienta de diagnóstico: secciones y campos tal como la herramienta presenta sus resultados. Los indicadores se ligan a un campo desde su editor («Se obtiene de»). Cuando una herramienta en revisión se valide, cambia su estado a «En producción» y registra sus campos.',
};
type Props = {
    name: string;
    record?: Row;
    designMode?: boolean;
    onClose?: () => void;
    canEdit: boolean;
    schema: Schema;
    rows: Rows;
    commit: Commit;
    busy: boolean;
    error: string;
    clear: () => void;
    modified: Record<string, string[]>;
    initialQuery?: string;
};
export default function CatalogEditor(p: Props) {
    const { name, rows, schema, canEdit, busy, modified } = p,
        table = schema[name],
        action = name.startsWith('acciones'),
        policy = name.endsWith('Politica');
    const [parents, setParents] = useState<NewParents>({});
    const [query, setQuery] = useState(p.initialQuery || ''),
        [draft, setDraft] = useState<Row | null>(p.record ? { ...p.record } : null),
        [creating, setCreating] = useState(false),
        [design, setDesign] = useState(!!p.designMode);
    const [weights, setWeights] = useState<{ table: string; row: Row } | null>(null),
        [related, setRelated] = useState<{ table: string; row: Row; design?: boolean } | null>(null);
    const opener = useRef<HTMLElement | null>(null);
    function returnToRow() {
        const el = opener.current;
        opener.current = null;
        if (el?.isConnected) requestAnimationFrame(() => el.focus({ preventScroll: true }));
    }
    const [selection, setSelection] = useState<{ table: string; id: string } | null>(null);
    const currentRow = selection && rows[selection.table].find((r) => r.id === selection.id);
    const detail = selection && currentRow && { table: selection.table, row: currentRow };
    const list = rows[name].filter(
        (r) =>
            matches(r, query) ||
            (action &&
                rows[name.replace('acciones', 'indicadores')].some(
                    (i) => i.id === r.parent && i.parent.toLowerCase() === query.trim().toLowerCase(),
                )),
    );
    const active = rows[name].filter((r) => r.archived === 'Activo'),
        newCount = rows[name].filter((r) => !table.originalIds.includes(r.id)).length;
    const confirmed = draft && rows[name].find((r) => r.id === draft.id);
    const canSave =
        !!draft &&
        (creating || !!parents.indicator || changedRow(draft, confirmed ?? undefined, table)) &&
        (creating && name === 'indicadoresPolitica' ? !!draft.parent : validRow(draft, table)) &&
        (!parents.indicator || validRow(parents.indicator, schema.indicadoresPlan)) &&
        (!parents.goal || validRow(parents.goal, schema.metas));
    function close() {
        setDraft(null);
        p.onClose?.();
    }
    function open(row?: Row, design = false) {
        p.clear();
        setParents({});
        setCreating(!row);
        setDesign(design);
        if (row) {
            setDraft({ ...row });
            return;
        }
        const next = blankRecord(name, rows, schema);
        function nextKey(prefix: string) {
            let i = 1;
            while (rows[name].some((r) => r.id === prefix + i)) i++;
            return prefix + i;
        }
        if (name === 'indicadoresPolitica') {
            next.parent =
                rows.lineamientos.find((l) => !rows[name].some((r) => r.parent === l.id && r.archived === 'Activo'))?.id || '';
            Object.assign(next, {
                id: next.parent ? 'IP' + next.parent : '',
                y2026: '25',
                y2027: '50',
                y2028: '75',
                y2030: '100',
            });
        }
        if (name === 'indicadoresPlan') next.id = nextKey('I');
        if (action)
            Object.assign(next, {
                id: nextKey(
                    policy ? 'AP' + (next.parent || 'IP1.1.1').slice(2) + '-' : 'A' + (next.parent || 'I1').slice(1) + '.',
                ),
                weight: '0',
                state: 'Propuesto',
                archived: 'Activo',
                committed: 'No',
            });
        setDraft(next);
    }
    function update(key: string, value: string) {
        setDraft((old) => {
            if (!old) return null;
            const r = { ...old, [key]: value };
            if (key === 'sourceField') {
                delete r.sourceField;
                [r.instrument, r.metric] = value ? value.split('|') : ['', ''];
            }
            if (key === 'parent' && name === 'indicadoresPolitica') r.id = 'IP' + value;
            if (key === 'parent' && creating && action && old.parent !== value)
                r.id = nextCode(rows[name], policy ? 'AP' + value.slice(2) + '-' : 'A' + value.slice(1) + '.');
            if (key === 'unit') {
                if (value.startsWith('Entregable')) r.direction = 'Entregable';
                else if (r.direction === 'Entregable') r.direction = 'Ascendente';
            }
            return r;
        });
    }
    async function persist(operation: string) {
        if (!draft || busy || !canEdit) return;
        if ((operation === 'save' || operation === 'create') && !canSave) return;
        if (['delete', 'reset'].includes(operation) && !window.confirm('¿Confirmar el cambio en ' + draft.id + '?')) return;
        let saved = draft;
        if (creating && name === 'indicadoresPolitica') {
            const prior = rows[name].find((i) => i.id === draft.id),
                line = rows.lineamientos.find((l) => l.id === draft.parent);
            if (!line) return;
            saved = prior
                ? { ...prior, archived: 'Activo', name: draft.name.trim() || prior.name }
                : {
                      ...draft,
                      name: draft.name.trim() || 'Cumplimiento del lineamiento ' + line.id + ': ' + line.action,
                      state: 'Propuesto',
                      formula: 'Σ (peso de cada acción × su avance) × 100',
                      frequency: 'Trimestral',
                      ocde: 'Diseño digital',
                      evidence:
                          'Fichas de avance y evidencias de las acciones del lineamiento registradas en la plataforma de seguimiento.',
                      assumptions: 'Las áreas responsables del lineamiento participan en el seguimiento.',
                  };
            if (prior) operation = 'save';
        }
        if (
            await p.commit({
                operation:
                    parents.indicator && ['create', 'save'].includes(operation)
                        ? creating
                            ? 'createPlanAction'
                            : 'editPlanAction'
                        : operation,
                table: name,
                id: draft.id,
                row: saved,
                newGoal: parents.goal,
                newIndicator: parents.indicator,
            })
        )
            close();
    }
    function archive(r: Row) {
        const archived = r.archived === 'Activo' ? 'Archivado' : 'Activo';
        if (window.confirm((archived === 'Activo' ? '¿Reactivar ' : '¿Dar de baja ') + r.id + '?'))
            void p.commit({ operation: 'save', table: name, id: r.id, row: { ...r, archived } });
    }
    return (
        <div className="admin-catalog">
            {!p.record && (
                <>
                    <p className="mide-note">
                        {notes[name] ||
                            'Las acciones hacen avanzar los indicadores: cada una aporta un porcentaje (peso) del indicador del que depende. Editarlas guarda una versión modificada que puedes restablecer. Archivar retira una acción de los cálculos sin borrar su historial. Los pesos se ajustan por indicador con «Pesos».'}
                    </p>
                    <div className="mide-filters">
                        {(action || !canEdit) && (
                            <input
                                aria-label={'Buscar en ' + table.title}
                                type="search"
                                placeholder={
                                    action
                                        ? 'Buscar por clave, acción, responsable, meta, indicador o lineamiento'
                                        : 'Buscar en ' + table.title
                                }
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                        )}
                        {canEdit && (
                            <button className="mide-primary" onClick={() => open()}>
                                {titles[name]}
                            </button>
                        )}
                        {name === 'indicadoresPolitica' && (
                            <small>
                                {active.length} indicadores activos · {rows[name].length - active.length} dados de baja ·{' '}
                                {rows.lineamientos.filter((l) => !active.some((r) => r.parent === l.id)).length} lineamientos sin
                                indicador
                            </small>
                        )}
                        {name === 'instrumentos' && canEdit && (newCount > 0 || modified[name].length > 0) && (
                            <button
                                disabled={busy}
                                onClick={() => {
                                    if (window.confirm('¿Restablecer las herramientas originales?'))
                                        void p.commit({ operation: 'resetTable', table: name });
                                }}
                            >
                                Restablecer originales
                            </button>
                        )}
                    </div>
                    {action && (
                        <p className="admin-sub">
                            {active.length} acciones activas {policy ? 'de la Política' : 'del Plan'} · {modified[name].length}{' '}
                            modificadas · {newCount} nuevas · {rows[name].length - active.length} dadas de baja
                        </p>
                    )}
                    <CatalogTable
                        {...p}
                        items={list}
                        edit={open}
                        archive={archive}
                        weights={(table, row) => {
                            p.clear();
                            setWeights({ table, row });
                        }}
                        related={(table, row) => {
                            p.clear();
                            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                            setSelection({ table, id: row.id });
                        }}
                    />
                </>
            )}
            {weights && (
                <Indicator
                    {...p}
                    table={weights.table}
                    indicator={weights.row}
                    actions={rows[weights.table.replace('indicadores', 'acciones')].filter(
                        (a) => a.parent === weights.row.id && a.archived === 'Activo',
                    )}
                    close={() => {
                        setWeights(null);
                        returnToRow();
                    }}
                />
            )}
            {detail && (
                <RecordDetail
                    key={detail.table + detail.row.id}
                    name={detail.table}
                    row={detail.row}
                    busy={busy}
                    commit={p.commit}
                    error={p.error}
                    rows={rows}
                    canEdit={canEdit}
                    close={() => {
                        setSelection(null);
                        returnToRow();
                    }}
                    follow={(table, row) => setSelection({ table, id: row.id })}
                    edit={(design = false) => {
                        setSelection(null);
                        if (design) {
                            setRelated({ ...detail, design: true });
                            return;
                        }
                        if (detail.table.startsWith('indicadores')) setWeights(detail);
                        else setRelated(detail);
                    }}
                />
            )}
            {related && (
                <CatalogEditor
                    {...p}
                    key={related.table + related.row.id}
                    name={related.table}
                    record={related.row}
                    designMode={related.design}
                    onClose={() => {
                        setRelated(null);
                        returnToRow();
                    }}
                />
            )}
            {draft && (
                <Dialog
                    open
                    fullWidth
                    maxWidth={false}
                    className="mide-dialog admin-record-dialog"
                    aria-labelledby="mide-record-title"
                    onClose={busy ? undefined : close}
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void persist(creating ? 'create' : 'save');
                        }}
                    >
                        <DialogTitle id="mide-record-title">
                            <small>
                                {creating ? 'Alta' : draft.id} · {design ? 'Diseño del indicador' : table.title}
                            </small>
                            {creating ? titles[name] : draft.name}
                            <button type="button" onClick={close} aria-label="Cerrar" disabled={busy}>
                                ×
                            </button>
                        </DialogTitle>
                        <DialogContent inert={busy}>
                            <RecordFields
                                planParent={
                                    name === 'accionesPlan' ? (
                                        <ActionParent
                                            row={draft}
                                            rows={rows}
                                            schema={schema}
                                            canEdit={canEdit}
                                            parents={parents}
                                            change={(id, v) => {
                                                update('parent', id);
                                                setParents(v);
                                            }}
                                        />
                                    ) : undefined
                                }
                                name={name}
                                row={draft}
                                rows={rows}
                                schema={schema}
                                creating={creating}
                                design={design}
                                canEdit={canEdit}
                                update={update}
                            />
                            {p.error && <Alert severity="error">{p.error}</Alert>}
                        </DialogContent>
                        <DialogActions>
                            {canEdit && !creating && table.remove && !table.originalIds.includes(draft.id) && (
                                <button type="button" onClick={() => void persist('delete')}>
                                    Eliminar
                                </button>
                            )}
                            {canEdit && !creating && modified[name].includes(draft.id) && (
                                <button type="button" onClick={() => void persist('reset')}>
                                    Restablecer original
                                </button>
                            )}
                            <button type="button" disabled={busy} onClick={close}>
                                {canEdit ? 'Cancelar' : 'Cerrar'}
                            </button>
                            {canEdit && !(creating && name === 'indicadoresPolitica' && !draft.parent) && (
                                <button type="submit" className="mide-primary" disabled={busy || !canSave}>
                                    {busy ? 'Guardando…' : creating ? 'Dar de alta' : 'Guardar cambios'}
                                </button>
                            )}
                        </DialogActions>
                    </form>
                </Dialog>
            )}
        </div>
    );
}
