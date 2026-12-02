import { useState } from 'react';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import type { Commit, Row, Rows, Schema } from './catalog';
import { states } from './catalog';
import { targets, years } from './CatalogTable';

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
    const [added, setAdded] = useState<Row[]>([]);
    const actions = [...existing, ...added];
    const [newName, setNewName] = useState(''),
        [newUnit, setNewUnit] = useState('%'),
        [newWeight, setNewWeight] = useState('0'),
        [newOwner, setNewOwner] = useState('');
    const [status, setStatus] = useState(Object.fromEntries(actions.map((a) => [a.id, a.state])));
    const [weights, setWeights] = useState(() => {
        const sum = existing.filter((a) => a.state !== 'En validación').reduce((n, a) => n + Number(a.weight), 0);
        return Object.fromEntries(
            existing.map((a) => [
                a.id,
                sum > 0 && Math.abs(sum - 100) > 0.01 ? String(Math.round((Number(a.weight) * 1000) / sum) / 10) : a.weight,
            ]),
        );
    });
    const active = actions.filter((a) => status[a.id] !== 'En validación');
    const sum = active.reduce((n, a) => n + Number(weights[a.id]), 0);
    const changed = added.length > 0 || active.some((a) => weights[a.id] !== a.weight);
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
    function addAction() {
        const actionTable = policy ? 'accionesPolitica' : 'accionesPlan';
        const prefix = policy ? 'AP-' + indicator.parent + '.' : 'A' + indicator.id.replace(/^I/, '') + '.';
        const used = new Set([...rows.accionesPlan, ...rows.accionesPolitica, ...added].map((a) => a.id));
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
        setAdded([...added, row]);
        setWeights({ ...weights, [id]: newWeight });
        setStatus({ ...status, [id]: 'Propuesto' });
        setNewName('');
        setNewWeight('0');
        setNewOwner('');
    }
    async function save() {
        const fields = Object.fromEntries(
            ['name', ...allYears.map((y) => 'y' + y)].filter((k) => draft[k] !== indicator[k]).map((k) => [k, draft[k]]),
        );
        if (
            await commit({
                operation: 'review',
                table,
                id: indicator.id,
                review: {
                    state: draft.state,
                    actions: status,
                    fields,
                    newActions: added,
                    ...(changed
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
            className="mide-dialog"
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
            <DialogContent>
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
                            {y}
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
                <p>Los pesos de las acciones disponibles deben sumar 100 %.</p>
                <div className="mide-table-scroll" tabIndex={0} role="region" aria-label="Acciones del indicador">
                    <table>
                        <thead>
                            <tr>
                                <th>Clave</th>
                                <th>Acción</th>
                                <th>Estado</th>
                                <th>Peso</th>
                            </tr>
                        </thead>
                        <tbody>
                            {actions.map((a) => (
                                <tr key={a.id}>
                                    <td>{a.id}</td>
                                    <td>
                                        {a.name}
                                        <small>{[a.areas, targets(a)].filter(Boolean).join(' · ')}</small>
                                    </td>
                                    <td>
                                        {canEdit ? (
                                            <StatusField
                                                label={'Estado de ' + a.id}
                                                value={status[a.id]}
                                                change={(v) => setStatus({ ...status, [a.id]: v })}
                                            />
                                        ) : (
                                            status[a.id]
                                        )}
                                    </td>
                                    <td>
                                        {status[a.id] === 'En validación' ? (
                                            '—'
                                        ) : canEdit ? (
                                            <input
                                                aria-label={'Peso de ' + a.id}
                                                type="number"
                                                min="0"
                                                max="100"
                                                step="0.1"
                                                value={weights[a.id]}
                                                onChange={(e) => setWeights({ ...weights, [a.id]: e.target.value })}
                                            />
                                        ) : (
                                            weights[a.id] + ' %'
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th colSpan={3}>
                                    Suma{' '}
                                    {canEdit && active.length > 0 && (
                                        <button
                                            onClick={() => {
                                                const each = Math.floor(1000 / active.length);
                                                setWeights({
                                                    ...weights,
                                                    ...Object.fromEntries(
                                                        active.map((a, i) => [
                                                            a.id,
                                                            String((i === active.length - 1 ? 1000 - each * i : each) / 10),
                                                        ]),
                                                    ),
                                                });
                                            }}
                                        >
                                            Repartir en partes iguales
                                        </button>
                                    )}
                                </th>
                                <td>{Number(sum.toFixed(1))} %</td>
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
                                <input value={newName} maxLength={300} onChange={(e) => setNewName(e.target.value)} />
                            </label>
                            <label>
                                Cómo se mide
                                <select value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                                    <option value="%">Porcentaje de avance (0 a 100 %)</option>
                                    <option value="Entregable">Entregable (cumplido o no cumplido)</option>
                                </select>
                            </label>
                            <label>
                                Responsable
                                <input value={newOwner} maxLength={200} onChange={(e) => setNewOwner(e.target.value)} />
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
                        </div>
                        <button
                            disabled={busy || !newName.trim() || !newWeight || Number(newWeight) < 0 || Number(newWeight) > 100}
                            onClick={addAction}
                        >
                            Agregar acción
                        </button>
                    </div>
                )}
                {error && <Alert severity="error">{error}</Alert>}
            </DialogContent>
            <DialogActions>
                <button onClick={close} disabled={busy}>
                    {canEdit ? 'Cancelar' : 'Cerrar'}
                </button>
                {canEdit && (
                    <button
                        className="mide-primary"
                        onClick={() => void save()}
                        disabled={busy || !draft.name.trim() || (changed && active.length > 0 && Math.abs(sum - 100) > 0.5)}
                    >
                        Guardar
                    </button>
                )}
            </DialogActions>
        </Dialog>
    );
}
