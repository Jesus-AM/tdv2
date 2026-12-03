import { Dialog, DialogContent, DialogActions, DialogTitle } from '@mui/material';
import { usePage } from '@/lib/navigation';
import { years, targets } from './CatalogTable';
import IndicatorDesign, { AnnualEvaluation, smartChecks } from './IndicatorDesign';
import type { Commit, Row, Rows } from './catalog';
type Props = {
    name: string;
    row: Row;
    rows: Rows;
    canEdit: boolean;
    close: () => void;
    edit: (design?: boolean) => void;
    busy: boolean;
    commit: Commit;
    error: string;
    follow: (table: string, row: Row) => void;
};
export default function RecordDetail({ row, name, rows, canEdit, close, edit, follow, busy, commit, error }: Props) {
    const { navigation } = usePage().props.mide as { navigation: { key: string }[] };
    const indicator = name.startsWith('indicadores'),
        policy = name.endsWith('Politica'),
        suffix = policy ? 'Politica' : 'Plan';
    const parent = (indicator ? (policy ? rows.lineamientos : rows.metas) : rows['indicadores' + suffix]).find(
        (r) => r.id === row.parent,
    );
    const actions = rows['acciones' + suffix].filter(
        (a) => a.parent === row.id && a.archived === 'Activo' && a.state !== 'En validación',
    );
    const line = rows.lineamientos.find((l) => l.id === row.lines?.split(',')[0]),
        pillar = rows.pilares.find((p) => p.id === line?.pillar);
    const goal =
        row['y' + new Date().getFullYear()] ||
        years
            .map((y) => row['y' + y])
            .filter(Boolean)
            .at(-1);
    function info(list: [string, string | undefined][]) {
        return (
            <dl className="admin-detail-fields">
                {list
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                        <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                        </div>
                    ))}
            </dl>
        );
    }
    return (
        <Dialog
            open
            fullWidth
            maxWidth={false}
            className="mide-dialog admin-record-dialog"
            aria-labelledby="mide-detail-title"
            onClose={busy ? undefined : close}
        >
            <DialogTitle id="mide-detail-title">
                <small>
                    {row.id} · {indicator ? 'Indicador' : 'Acción'} {policy ? 'de la Política' : 'del Plan'} · {row.state}
                </small>
                {row.name}
                <button aria-label="Cerrar" onClick={close} disabled={busy}>
                    ×
                </button>
            </DialogTitle>
            <DialogContent inert={busy}>
                {indicator ? (
                    <>
                        <p>
                            {policy ? 'Lineamiento' : 'Meta'} {parent?.id} · {parent?.name} · Responsables: {row.areas || 'Dirección'}
                        </p>
                        <div className="admin-auto">
                            {['Cumplimiento', 'Meta aplicable', 'Avance contra la meta'].map((t, i) => (
                                <div key={t}>
                                    <small>{t}</small>
                                    <b className="admin-fact">{i === 1 && goal ? goal + ' %' : '—'}</b>
                                </div>
                            ))}
                        </div>
                        <p className="admin-sub">
                            Aún no hay avance registrado en sus acciones. Cumplimiento = suma de (peso de la acción × avance de la
                            acción). Una acción sin avance aporta 0.
                        </p>
                        <h3>Acciones y pesos</h3>
                        <div className="mide-table-scroll">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Clave</th>
                                        <th>Acción</th>
                                        <th>Peso</th>
                                        <th>Meta</th>
                                        <th>Último valor</th>
                                        <th>Avance de la acción</th>
                                        <th>Aporta</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {actions.map((a) => (
                                        <tr key={a.id}>
                                            <td>
                                                <button className="admin-link" onClick={() => follow('acciones' + suffix, a)}>
                                                    {a.id}
                                                </button>
                                            </td>
                                            <td>
                                                {a.name}
                                                <small>
                                                    {a.state} · {a.level} · SMART{' '}
                                                    {smartChecks(a, false, policy, [], true).filter((c) => c[2]).length}/6
                                                </small>
                                            </td>
                                            <td>{a.weight} %</td>
                                            <td>{targets(a) || '—'}</td>
                                            <td>—</td>
                                            <td>—</td>
                                            <td>0 %</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td />
                                        <th>Cumplimiento del indicador (suma de lo que aporta cada acción)</th>
                                        <td>{actions.reduce((n, a) => n + Number(a.weight), 0)} %</td>
                                        <td colSpan={3} />
                                        <td>0 %</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        <h3>Metas por año</h3>
                        <div className="mide-table-scroll">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Año</th>
                                        <th>Meta de cumplimiento</th>
                                        <th>Cumplimiento alcanzado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {years
                                        .filter((y) => row['y' + y])
                                        .map((y) => (
                                            <tr key={y}>
                                                <td>{y === 'F4' ? '2031 en adelante' : y}</td>
                                                <td>{row['y' + y]} %</td>
                                                <td>—</td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                ) : (
                    <>
                        <h3>Definición</h3>
                        {info([
                            ['Indicador', parent && parent.id + ' · ' + parent.name],
                            ['Eje de resultado', row.axis],
                            ['Medición compartida', row.shared],
                            ['Fórmula', row.formula],
                            ['Unidad · sentido', row.unit + ' · ' + row.direction],
                            ['Línea base', row.baseline],
                            ['Metas', targets(row)],
                        ])}
                        <h3>{policy ? 'Lineamiento que mide' : 'Lineamientos de la Política a los que contribuye'}</h3>
                        {info([
                            ['Pilar', pillar && pillar.id + ' · ' + pillar.name],
                            ['Lineamiento principal', line && line.id + ' · ' + line.name],
                            ['Texto', line?.description],
                            ['Lineamientos', row.lines],
                            ['Tipo', row.type],
                        ])}
                        <h3>Dónde se reporta</h3>
                        <p>
                            {row.instrument
                                ? row.instrument + ' · ' + row.metric
                                : row.shared
                                  ? 'Medición compartida con ' + row.shared
                                  : row.parent + ' · ' + (parent?.name || '')}
                        </p>
                    </>
                )}
                <IndicatorDesign
                    row={row}
                    indicator={indicator}
                    policy={policy}
                    actions={actions}
                    related={!!parent}
                    modify={canEdit ? () => edit(true) : undefined}
                />
                {indicator && <AnnualEvaluation row={row} table={name} canEdit={canEdit} busy={busy} commit={commit} />}
                {error && <p role="alert">{error}</p>}
                <details>
                    <summary>{indicator ? 'Definición' : 'Medición y responsabilidad'}</summary>
                    {info([
                        ['Fórmula', row.formula],
                        ['Unidad', indicator ? 'Porcentaje de cumplimiento' : row.unit],
                        ['Periodicidad', row.frequency],
                        ['Fuente de información', row.source],
                        ['Responsable', row.owner],
                        ['Áreas corresponsables', row.coOwner],
                        ['Fundamento', row.document],
                        ['Observaciones', row.notes],
                    ])}
                </details>
            </DialogContent>
            <DialogActions>
                {canEdit && <button disabled={busy} onClick={() => edit()}>{indicator ? 'Ajustar pesos y acciones' : 'Editar acción'}</button>}
                {navigation.some((module) => module.key === (policy ? 'politica' : 'plan')) && (
                    <button disabled>{policy ? 'Ver en la Política' : 'Ver en el Plan'}</button>
                )}
                <button className="mide-primary" disabled={busy} onClick={close}>
                    Cerrar
                </button>
            </DialogActions>
        </Dialog>
    );
}
