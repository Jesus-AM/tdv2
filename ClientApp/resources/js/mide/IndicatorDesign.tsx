import { useState } from 'react';
import type { Commit, Row } from './catalog';
import { years } from './CatalogTable';
import { Tag } from './AdminFields';
import SaveButton from './SaveButton';

const criteria = [
    ['per', 'Pertinencia', '¿El indicador y sus acciones responden a las necesidades de la UACJ y a lo que establece el Anexo 3?'],
    ['coh', 'Coherencia', '¿Es compatible con el PIDE, el POA y el informe DGESUI, y no duplica otra medición?'],
    ['efc', 'Eficacia', '¿Se alcanzó la meta del año? ¿Las acciones produjeron lo previsto?'],
    ['efi', 'Eficiencia', '¿El tiempo y los recursos empleados fueron razonables para lo logrado?'],
    ['imp', 'Impacto', '¿Produjo un cambio que importa a la comunidad universitaria, más allá del entregable?'],
    ['sos', 'Sostenibilidad', '¿Los beneficios se mantendrán: presupuesto, responsables y capacidades?'],
];
const scale = ['Sin evaluar', '1 · Insuficiente', '2 · En desarrollo', '3 · Satisfactorio', '4 · Sobresaliente'];
export function AnnualEvaluation({
    row,
    table,
    canEdit,
    busy,
    commit,
}: {
    row: Row;
    table: string;
    canEdit: boolean;
    busy: boolean;
    commit: Commit;
}) {
    const year = Math.min(2030, Math.max(2026, new Date().getUTCFullYear()));
    type Rating = { scores: Record<string, number>; note: string };
    const persisted: Rating = JSON.parse(row.evaluation || '{}')[year] ?? {
        scores: Object.fromEntries(criteria.map(([k]) => [k, 0])),
        note: '',
    };
    const [draft, setDraft] = useState<Rating | null>(null);
    const value = draft ?? persisted,
        scores = Object.values(persisted.scores).filter((s) => s > 0);
    const summary = scores.length ? (scores.reduce((n, s) => n + s, 0) / scores.length).toFixed(1) + ' de 4' : 'sin evaluar';
    const dirty = value.note.trim() !== persisted.note || criteria.some(([k]) => value.scores[k] !== persisted.scores[k]);
    async function save() {
        if (
            dirty &&
            (await commit({
                operation: 'evaluation',
                table,
                id: row.id,
                document: { scores: value.scores, note: value.note.trim() },
            }))
        )
            setDraft(null);
    }
    return (
        <details>
            <summary>
                Evaluación anual (criterios OCDE-CAD) <Tag>{year + ': ' + summary}</Tag>
            </summary>
            <p className="admin-sub">
                Se llena al cierre de cada año, en la sesión de evaluación del Comité Ejecutivo. Escala: 1 insuficiente · 2 en
                desarrollo · 3 satisfactorio · 4 sobresaliente.
            </p>
            <div className="mide-table-scroll">
                <table>
                    <thead>
                        <tr>
                            <th>Criterio</th>
                            <th>Pregunta guía</th>
                            <th>Valoración {year}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {criteria.map(([k, n, q]) => (
                            <tr key={k}>
                                <td>
                                    <b>{n}</b>
                                </td>
                                <td>{q}</td>
                                <td>
                                    {canEdit ? (
                                        <select
                                            aria-label={n}
                                            value={value.scores[k]}
                                            disabled={busy}
                                            onChange={(e) =>
                                                setDraft({ ...value, scores: { ...value.scores, [k]: Number(e.target.value) } })
                                            }
                                        >
                                            {scale.map((s, i) => (
                                                <option key={i} value={i}>
                                                    {s}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        scale[value.scores[k]]
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {canEdit ? (
                <>
                    <label className="admin-field">
                        Hallazgos y recomendación
                        <textarea
                            disabled={busy}
                            maxLength={800}
                            rows={2}
                            value={value.note}
                            onChange={(e) => setDraft({ ...value, note: e.target.value })}
                        />
                    </label>
                    <div className="mide-row-actions">
                        <button type="button" disabled={busy || !draft} onClick={() => setDraft(null)}>
                            Cancelar
                        </button>
                        <SaveButton busy={busy} enabled={dirty} save={save}>
                            Guardar evaluación {year}
                        </SaveButton>
                    </div>
                </>
            ) : (
                persisted.note && <p>{persisted.note}</p>
            )}
        </details>
    );
}

export function smartChecks(
    row: Row,
    indicator: boolean,
    policy: boolean,
    actions: Row[],
    related: boolean,
): [string, string, boolean][] {
    const due = years.some((y) => !!row['y' + y]),
        words = row.name.trim().split(/\s+/).length;
    return indicator
        ? [
              ['E · Específico', 'Nombre del indicador', words >= 3],
              ['M · Medible', 'Tiene acciones que lo hacen avanzar (suma ponderada)', actions.length > 0],
              [
                  'A · Alcanzable',
                  'Pesos de sus acciones suman 100 %; parte de 0 % al inicio del Plan',
                  actions.length > 0 &&
                      (policy
                          ? actions.reduce((n, a) => n + Math.round(Number(a.weight) * 10), 0) === 1000
                          : Math.abs(actions.reduce((n, a) => n + Number(a.weight), 0) - 100) < 0.5),
              ],
              [
                  'R · Relevante',
                  policy ? 'Vínculo con su lineamiento' : 'Objetivos específicos del Plan que atiende',
                  policy ? related : !!row.objectives,
              ],
              ['T · Temporal', 'Meta de cumplimiento por año', due],
              ['V · Verificable', 'Medio de verificación', !!row.evidence],
          ]
        : [
              ['E · Específico', 'Nombre que dice qué se mide, con unidad de medida', words >= 3 && !!row.unit],
              ['M · Medible', 'Fórmula de cálculo y unidad', row.formula.trim().length > 8 && !!row.unit],
              ['A · Alcanzable', 'Línea base registrada para calibrar la meta', !!row.baseline || row.unit.startsWith('Entregable')],
              ['R · Relevante', 'Vínculo con un lineamiento de la Política y con su indicador', !!row.lines && related],
              ['T · Temporal', 'Meta por año y periodicidad de medición', due && !!row.frequency],
              ['V · Verificable', 'Medio de verificación y responsable', !!row.evidence && !!row.owner],
          ];
}
export default function IndicatorDesign({
    row,
    indicator,
    policy,
    actions,
    related,
    modify,
}: {
    row: Row;
    indicator: boolean;
    policy: boolean;
    actions: Row[];
    related: boolean;
    modify?: () => void;
}) {
    const checks = smartChecks(row, indicator, policy, actions, related),
        results = actions.filter((a) => a.level === 'Resultado');
    return (
        <details open>
            <summary>
                Diseño del indicador (MML · SMART) <Tag>{'SMART ' + checks.filter((c) => c[2]).length + '/6'}</Tag>
            </summary>
            <div className="admin-wh">
                <small>
                    <b>De dónde sale:</b>{' '}
                    {indicator
                        ? 'el nivel de la MIR y el resumen narrativo vienen del Anexo 3; dimensión OCDE, medio de verificación y supuestos son una propuesta para revisión.'
                        : 'nivel, dimensión, medio de verificación y supuestos los propuso la herramienta a partir del Anexo 3 y de la fuente de la acción, para revisión de la subdirección responsable.'}
                </small>
                {modify && <button onClick={modify}>Modificar</button>}
            </div>
            <dl className="admin-detail-fields">
                {[
                    [
                        indicator ? 'Nivel en la MIR' : 'Nivel en la cadena de resultados',
                        indicator ? (policy ? 'Componente · lineamiento ' : 'Componente · meta ') + row.parent : row.level,
                    ],
                    ['Dimensión OCDE', row.ocde],
                    ['Medio de verificación', row.evidence],
                    ['Supuestos', row.assumptions],
                    ...(indicator
                        ? [
                              [
                                  'Producto o resultado',
                                  results.length +
                                      ' de ' +
                                      actions.length +
                                      ' acciones miden resultados (' +
                                      results.reduce((sum, a) => sum + Number(a.weight), 0) +
                                      ' % del peso).',
                              ],
                          ]
                        : []),
                ].map(([k, v]) => (
                    <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v || 'Por definir'}</dd>
                    </div>
                ))}
            </dl>
            <h3>Verificación SMART</h3>
            <ul className="admin-smart-list">
                {checks.map(([label, hint, ok]) => (
                    <li key={label}>
                        <b>
                            {ok ? '✓' : '✗'} {label}
                        </b>{' '}
                        — {hint}
                        {!ok && <em> (pendiente)</em>}
                    </li>
                ))}
            </ul>
        </details>
    );
}
