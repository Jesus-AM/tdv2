import { useState } from 'react';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import type { Commit, Row, Rows, Schema } from './catalog';
import { sameField, states, validField } from './catalog';
import SaveButton from './SaveButton';
import { years } from './CatalogTable';

export type EditorAccess = {
    canEdit: boolean;
    busy: boolean;
    error: string;
    commit: Commit;
};
export function StatusField({
    value,
    label,
    change,
    disabled,
}: {
    value: string;
    label: string;
    change: (s: string) => void;
    disabled?: boolean;
}) {
    return (
        <select aria-label={label} data-state={value} value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
            {states.map((s) => (
                <option key={s}>{s}</option>
            ))}
        </select>
    );
}
export default function Indicator({
    indicator,
    actions: existing,
    rows,
    schema,
    table,
    canEdit,
    busy,
    error,
    commit,
    close,
}: EditorAccess & {
    indicator: Row;
    actions: Row[];
    rows: Rows;
    schema: Schema;
    table: string;
    close: () => void;
}) {
    const [draft, setDraft] = useState({ ...indicator });
    const [pending, setPending] = useState<Row[]>([]);
    const actions = [...existing, ...pending];
    const [newName, setNewName] = useState(''),
        [newUnit, setNewUnit] = useState('%'),
        [newWeight, setNewWeight] = useState('0'),
        [newOwner, setNewOwner] = useState('');
    const status = Object.fromEntries(actions.map((a) => [a.id, a.state]));
    const [weightEdits, setWeights] = useState<Record<string, string>>({});
    const weights = Object.fromEntries(actions.map((a) => [a.id, weightEdits[a.id] ?? a.weight]));
    const active = actions.filter((a) => status[a.id] !== 'En validación');
    const tenths = (id: string) => Math.round(Number(weights[id]) * 10);
    const sum = active.reduce((n, a) => n + tenths(a.id), 0) / 10;
    const available = (id: string) => Math.max(0, (1000 - Math.round(sum * 10) + tenths(id)) / 10);
    const weightChanged = active.some((a) => Number(weights[a.id]) !== Number(a.weight));
    const policy = table === 'indicadoresPolitica',
        phase = rows.metas.find((m) => m.id === indicator.parent)?.phase;
    const period =
        (rows.fases.find((f) => f.id === phase)?.period || '')
            .match(/20\d\d/g)
            ?.map(Number)
            .filter((n) => n <= 2030) || [];
    const allYears = years.filter(
        (y) =>
            indicator['y' + y] ||
            (policy
                ? ['2026', '2027', '2028', '2030'].includes(y)
                : period.length
                  ? Number(y) >= period[0] && Number(y) <= period[period.length - 1]
                  : y === 'F4'),
    );
    const editable = schema[table].fields.filter((f) => f.key === 'name' || allYears.some((y) => f.key === 'y' + y));
    const fields = Object.fromEntries(
        editable.filter((f) => !sameField(f, draft[f.key], indicator[f.key])).map((f) => [f.key, draft[f.key]]),
    );
    const dirty = pending.length > 0 || weightChanged || draft.state !== indicator.state || Object.keys(fields).length > 0;
    const actionTable = policy ? 'accionesPolitica' : 'accionesPlan';
    const weightField = schema[actionTable].fields.find((f) => f.key === 'weight')!;
    const nameField = schema[actionTable].fields.find((f) => f.key === 'name')!;
    const valid =
        editable.every((f) => validField(f, draft[f.key])) &&
        active.every((a) => validField(weightField, weights[a.id])) &&
        (policy ? sum === 100 && !newName.trim() : !weightChanged || Math.abs(sum - 100) <= 0.5);
    async function addAction() {
        const prefix = policy ? 'AP' + indicator.parent + '-' : 'A' + indicator.id.replace(/^I/, '') + '.';
        const used = new Set([...rows.accionesPlan, ...rows.accionesPolitica, ...pending].map((a) => a.id));
        let n = 1;
        while (used.has(prefix + n)) n++;
        const id = prefix + n,
            row: Row = { id };
        for (const f of schema[actionTable].fields) row[f.key] = '';
        const lines = [...new Set(existing.flatMap((a) => a.lines.split(',')).filter((l) => l && l !== 'GP'))].join(',');
        Object.assign(row, {
            name: newName.trim(),
            parent: indicator.id,
            state: 'Propuesto',
            archived: 'Activo',
            committed: 'No',
            weight: newWeight,
            owner: newOwner.trim(),
            lines: policy ? indicator.parent : lines || 'GP',
            unit: newUnit,
            direction: newUnit === '%' ? 'Ascendente' : 'Entregable',
            frequency: 'Trimestral',
            formula: newUnit === '%' ? 'Porcentaje de avance de la acción' : 'Cumplido = 1; no cumplido = 0',
            source: 'Evidencia de la acción',
            origin: 'Agregada en la herramienta',
            ['y' + allYears[allYears.length - 1]]: newUnit === '%' ? '100' : '1',
        });
        if (policy) setPending([...pending, row]);
        else if (!(await commit({ operation: 'create', table: actionTable, id, row }))) return;
        setNewName('');
        setNewWeight('0');
        setNewOwner('');
    }
    async function save() {
        if (!dirty || !valid || !canEdit || busy) return;
        if (
            await commit({
                operation: 'review',
                table,
                id: indicator.id,
                review: {
                    state: draft.state,
                    actions: status,
                    fields,
                    ...(pending.length ? { newActions: pending } : {}),
                    ...(policy || weightChanged
                        ? {
                              weights: Object.fromEntries(active.map((a) => [a.id, Number(weights[a.id])])),
                          }
                        : {}),
                },
            })
        )
            close();
    }
    return (
        <Dialog
            open
            fullWidth
            maxWidth={false}
            className="mide-dialog admin-weight-dialog"
            onClose={busy ? undefined : close}
            aria-labelledby="mide-indicator-title"
        >
            <DialogTitle id="mide-indicator-title">
                <small>
                    {indicator.id} · {canEdit ? 'Ajustar indicador' : 'Consulta'}
                </small>
                Pesos y acciones
                <button onClick={close} disabled={busy} aria-label="Cerrar">
                    ×
                </button>
            </DialogTitle>
            <DialogContent inert={busy}>
                <div className="mide-ind-fields">
                    <label>
                        Nombre del indicador
                        {canEdit ? (
                            <textarea rows={2} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                        ) : (
                            <span>{draft.name}</span>
                        )}
                    </label>
                    <label>
                        Estatus
                        {canEdit ? (
                            <StatusField
                                label="Estado del indicador"
                                value={draft.state}
                                change={(state) => setDraft({ ...draft, state })}
                            />
                        ) : (
                            <span>{draft.state}</span>
                        )}
                    </label>
                </div>
                <h3>Meta de cumplimiento por año</h3>
                <div className="mide-targets">
                    {allYears.map((y) => (
                        <label key={y}>
                            <span>{y === 'F4' ? 'Fase 4' : y}</span>
                            {canEdit ? (
                                <input
                                    aria-label={'Meta ' + y}
                                    type="number"
                                    step="any"
                                    min="0"
                                    max="100"
                                    value={draft['y' + y]}
                                    onChange={(e) => setDraft({ ...draft, ['y' + y]: e.target.value })}
                                />
                            ) : (
                                <span>{draft['y' + y]}</span>
                            )}{' '}
                            %
                        </label>
                    ))}
                </div>
                <h3>Peso de cada acción</h3>
                <p>Asigna a cada acción el porcentaje del indicador que aporta según su importancia. La suma debe ser 100 %.</p>
                <div className="mide-table-scroll" tabIndex={0} role="region" aria-label="Acciones del indicador">
                    <table>
                        <thead>
                            <tr>
                                <th>Clave</th>
                                <th>Acción</th>
                                <th>Peso</th>
                            </tr>
                        </thead>
                        <tbody>
                            {actions.map((a) => (
                                <tr key={a.id}>
                                    <td>{a.id}</td>
                                    <td>
                                        {a.name}
                                        {pending.includes(a) && (
                                            <button
                                                onClick={() => {
                                                    setPending(pending.filter((row) => row.id !== a.id));
                                                    setWeights((previous) => {
                                                        const next = { ...previous };
                                                        delete next[a.id];
                                                        return next;
                                                    });
                                                }}
                                            >
                                                Quitar
                                            </button>
                                        )}
                                        {status[a.id] === 'En validación' && <small>En validación</small>}
                                    </td>
                                    <td className="admin-num">
                                        {status[a.id] === 'En validación' ? (
                                            'no cuenta'
                                        ) : canEdit ? (
                                            <input
                                                aria-label={'Peso de ' + a.id}
                                                type="number"
                                                min="0"
                                                max={policy ? available(a.id) : 100}
                                                step="0.1"
                                                value={weights[a.id]}
                                                onChange={(e) => setWeights({ ...weightEdits, [a.id]: e.target.value })}
                                            />
                                        ) : (
                                            weights[a.id] + ' %'
                                        )}{' '}
                                        {canEdit && status[a.id] !== 'En validación' && '%'}
                                        {policy && Number(weights[a.id]) > available(a.id) && (
                                            <small role="alert">Máximo disponible: {available(a.id)} %</small>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th colSpan={2}>
                                    Suma{' '}
                                    {canEdit && active.length > 0 && (
                                        <button
                                            onClick={() => {
                                                const each = Math.floor(1000 / active.length);
                                                setWeights({
                                                    ...weightEdits,
                                                    ...Object.fromEntries(
                                                        active.map((a, i) => [
                                                            a.id,
                                                            String((each + (i < 1000 % active.length ? 1 : 0)) / 10),
                                                        ]),
                                                    ),
                                                });
                                            }}
                                        >
                                            Repartir en partes iguales
                                        </button>
                                    )}
                                </th>
                                <td aria-live="polite">
                                    {sum} %
                                    {policy && sum < 100 && <small>Falta asignar {(1000 - Math.round(sum * 10)) / 10} %</small>}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
                {canEdit && (
                    <div className="mide-add-action">
                        <h3>Agregar una acción</h3>
                        <div className="mide-ind-fields">
                            <label>
                                Acción
                                <input
                                    placeholder="Qué se va a hacer"
                                    value={newName}
                                    maxLength={nameField.maxLength}
                                    onChange={(e) => setNewName(e.target.value)}
                                />
                            </label>
                            <label>
                                Cómo se mide
                                <select value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                                    <option value="%">Porcentaje de avance (0 a 100 %)</option>
                                    <option value="Entregable">Entregable (cumplido o no cumplido)</option>
                                </select>
                            </label>
                            <label>
                                Peso (%)
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.1"
                                    value={newWeight}
                                    onChange={(e) => setNewWeight(e.target.value)}
                                />
                            </label>
                            <label className="full">
                                Responsable
                                <input
                                    value={newOwner}
                                    placeholder="Área responsable"
                                    maxLength={200}
                                    onChange={(e) => setNewOwner(e.target.value)}
                                />
                            </label>
                        </div>
                        {policy && Number(newWeight) > Math.max(0, 1000 - Math.round(sum * 10)) / 10 && (
                            <small role="alert">Máximo disponible: {Math.max(0, 1000 - Math.round(sum * 10)) / 10} %</small>
                        )}
                        <SaveButton
                            busy={busy}
                            enabled={
                                validField(nameField, newName.trim()) &&
                                validField(weightField, newWeight) &&
                                (!policy || Math.round(Number(newWeight) * 10) + Math.round(sum * 10) <= 1000)
                            }
                            save={addAction}
                        >
                            Agregar acción
                        </SaveButton>{' '}
                        <small>Después puedes completar sus atributos con «Editar» en su ficha.</small>
                    </div>
                )}
                {error && <Alert severity="error">{error}</Alert>}
            </DialogContent>
            <DialogActions>
                <button onClick={close} disabled={busy}>
                    {canEdit ? 'Cancelar' : 'Cerrar'}
                </button>
                {canEdit && (
                    <SaveButton busy={busy} enabled={dirty && valid} save={save}>
                        Guardar
                    </SaveButton>
                )}
            </DialogActions>
        </Dialog>
    );
}
