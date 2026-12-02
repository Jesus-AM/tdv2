import type { ReactNode } from 'react';
import type { Row, Rows, Schema } from './catalog';
import InstrumentSections from './InstrumentSections';
import { years } from './CatalogTable';

type Props = {
    planParent?: ReactNode;
    name: string;
    row: Row;
    rows: Rows;
    schema: Schema;
    creating: boolean;
    design: boolean;
    canEdit: boolean;
    update: (k: string, v: string) => void;
};
export default function RecordFields({ planParent, name, row, rows, schema, creating, design, canEdit, update }: Props) {
    const fields = schema[name].fields,
        policy = name.endsWith('Politica');
    function input(k: string, label?: string, full = false, height = 0) {
        const field = fields.find((f) => f.key === k);
        if (!field && k !== 'id') return null;
        const text = label || field?.label || 'Clave',
            value = row[k] || '';
        const locked =
            (k === 'id' && (!creating || name === 'indicadoresPolitica')) ||
            (k === 'pillar' && schema[name].originalIds.includes(row.id)) ||
            (k === 'direction' && row.unit?.startsWith('Entregable'));
        const props = {
            value,
            'aria-label': text,
            required: field?.required,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => update(k, e.target.value),
        };
        let options: [string, string][] | undefined = field?.ref
            ? rows[field.ref].map((r) => [r.id, r.id + ' · ' + (r.name || r.text || '')])
            : field?.choices?.map((v) => [v, v]);
        if (k === 'parent' && creating && name === 'indicadoresPolitica')
            options = options?.filter(([id]) => !rows[name].some((r) => r.parent === id && r.archived === 'Activo'));
        if (k === 'shared' && value && !options?.some(([id]) => id === value)) options?.push([value, value]);
        let control: ReactNode;
        if (!canEdit) control = <span className="admin-value">{value || '—'}</span>;
        else if (field?.kind === 'multi' && options) {
            const active = value.split(',').filter(Boolean);
            control = (
                <div className="admin-checks">
                    {options.map(([id, label]) => (
                        <label key={id} title={label}>
                            <input
                                type="checkbox"
                                checked={active.includes(id)}
                                onChange={(e) =>
                                    update(k, e.target.checked ? [...active, id].join(',') : active.filter((a) => a !== id).join(','))
                                }
                            />
                            {id}
                        </label>
                    ))}
                </div>
            );
        } else if (options)
            control = (
                <select {...props} disabled={locked}>
                    {(!field?.required || !value) && <option value="">Seleccionar</option>}
                    {options.map(([id, title]) => (
                        <option value={id} key={id}>
                            {title}
                        </option>
                    ))}
                </select>
            );
        else if (height || field?.kind === 'memo')
            control = <textarea {...props} readOnly={locked} rows={height || 2} maxLength={field?.maxLength} />;
        else
            control = (
                <input
                    {...props}
                    type={field?.kind === 'number' ? 'number' : 'text'}
                    readOnly={locked}
                    min={field?.min}
                    max={field?.max}
                    step={field?.step || 'any'}
                    maxLength={field?.maxLength}
                />
            );
        return (
            <div key={k} className={'admin-field' + (full ? ' full' : '')}>
                <span>{text}</span>
                {control}
            </div>
        );
    }
    const section = (children: ReactNode, title?: string) => (
        <>
            {title && <h3>{title}</h3>}
            <div className="admin-form-grid">{children}</div>
        </>
    );
    const mml = () =>
        section(
            <>
                {!name.startsWith('indicadores') && input('level', 'Nivel en la cadena de resultados')}
                {input('ocde', 'Dimensión de gobierno digital (OCDE)')}
                {input('formula', 'Fórmula', true)}
                {input('frequency', 'Frecuencia de medición')}
                {input('evidence', 'Medio de verificación', true)}
                {input('assumptions', 'Supuestos', true)}
            </>,
        );
    if (design)
        return section(
            <>
                {name.startsWith('acciones') && input('level', 'Nivel en la cadena de resultados')}
                {input('ocde', 'Dimensión OCDE')}
                {input('evidence', 'Medio de verificación', true, 3)}
                <small className="full">
                    Evidencia que permite auditar el dato: registro del sistema, reporte del instrumento, acta, encuesta.
                </small>
                {input('assumptions', 'Supuestos', true, 3)}
                <small className="full">
                    Condiciones que deben cumplirse para lograrlo (presupuesto, participación, interoperabilidad, adopción).
                </small>
            </>,
        );
    if (name === 'lineamientos')
        return section(
            <>
                {input('id', 'Referencia de numeración')}
                {input('pillar')}
                {input('name', 'Temática', true)}
                {input('action', 'Acción (síntesis)', true, 2)}
                {input('description', 'Lineamiento general de origen', true, 5)}
            </>,
        );
    if (name === 'instrumentos')
        return (
            <>
                {section(
                    <>
                        {input('id')}
                        {input('state')}
                        {input('name', 'Nombre', true)}
                        {input('dimension', 'Dimensión del diagnóstico')}
                        {input('owner')}
                        {input('period', 'Periodicidad', true)}
                        {input('purpose', 'Qué mide', true, 2)}
                        {input('kpis', 'Cifras destacadas en el tablero (claves de campo separadas por coma)', true)}
                    </>,
                )}
                <InstrumentSections value={row.sections} change={(v) => update('sections', v)} canEdit={canEdit} />
            </>
        );
    if (name === 'indicadoresPolitica' && creating)
        return !row.parent ? (
            <p>Todos los lineamientos tienen indicador activo.</p>
        ) : (
            <>
                {section(
                    <>
                        {input('parent', 'Lineamiento que medirá', true)}
                        <small className="full">
                            Solo aparecen lineamientos sin indicador activo. Para un lineamiento nuevo, dalo de alta primero en la
                            pestaña Lineamientos.
                        </small>
                        <label className="admin-field full">
                            Nombre del indicador (opcional)
                            <textarea rows={2} maxLength={500} value={row.name} onChange={(e) => update('name', e.target.value)} />
                        </label>
                    </>,
                )}
                <p className="admin-sub">
                    Se crea con metas de cumplimiento 25 % (2026), 50 % (2027), 75 % (2028) y 100 % (2030), y estatus Propuesto.
                    Después agrega sus acciones y pesos con «Editar · pesos y acciones».
                </p>
            </>
        );
    if (name.startsWith('indicadores'))
        return (
            <>
                {section(
                    <>
                        {input('parent', policy ? 'Lineamiento' : 'Meta del Plan', true)}
                        {input('id')}
                        {input('state', 'Estatus de ratificación')}
                        {!policy && input('dimension', 'Dimensión del modelo')}
                        {input('name', 'Nombre del indicador', true, 3)}
                        {!policy && input('objectives', 'Objetivos específicos del PITD que atiende', true)}
                    </>,
                )}
                {!creating && (
                    <label className="admin-checks">
                        {canEdit ? (
                            <input
                                type="checkbox"
                                checked={row.archived === 'Archivado'}
                                onChange={(e) => update('archived', e.target.checked ? 'Archivado' : 'Activo')}
                            />
                        ) : (
                            row.archived
                        )}{' '}
                        Archivar indicador (sus acciones dejan de sumar)
                    </label>
                )}
                {!policy && (
                    <details>
                        <summary>Diseño del indicador</summary>
                        {mml()}
                    </details>
                )}
            </>
        );
    const indicators = rows[policy ? 'indicadoresPolitica' : 'indicadoresPlan'];
    const sections = (id: string): { n: string; campos: { k: string; n: string }[] }[] =>
        JSON.parse(rows.instrumentos.find((i) => i.id === id)?.sections || '[]');
    return (
        <>
            {section(
                <>
                    {input('id')}
                    <div className="admin-field">
                        <span>Nivel</span>
                        <span>{policy ? 'Política' : 'Plan de Transformación Digital'}</span>
                    </div>
                    {input('state', 'Estatus de ratificación')}
                    <label className="admin-field">
                        Se obtiene de un instrumento
                        {canEdit ? (
                            <select
                                value={row.instrument ? row.instrument + '|' + row.metric : ''}
                                onChange={(e) => update('sourceField', e.target.value)}
                            >
                                <option value="">No: se captura o se calcula</option>
                                {rows.instrumentos.flatMap((i) =>
                                    sections(i.id).flatMap((s) =>
                                        s.campos.map((f) => (
                                            <option value={i.id + '|' + f.k} key={i.id + '|' + f.k}>
                                                {i.id} · {s.n} · {f.n}
                                            </option>
                                        )),
                                    ),
                                )}
                            </select>
                        ) : (
                            <span>{row.metric || 'Se captura o se calcula'}</span>
                        )}
                    </label>
                    <label>
                        {canEdit ? (
                            <input
                                type="checkbox"
                                checked={row.committed === 'Sí'}
                                onChange={(e) => update('committed', e.target.checked ? 'Sí' : 'No')}
                            />
                        ) : (
                            row.committed
                        )}{' '}
                        Meta comprometida del ejercicio 2026
                    </label>
                    {input('weight', 'Peso en el indicador (puntos)')}
                    {input('name', 'Acción', true, 2)}
                    {input('formula', 'Fórmula de cálculo', true)}
                    {input('unit')}
                    {input('direction', 'Sentido')}
                </>,
                'Identificación',
            )}
            {section(
                <>
                    {policy ? (
                        <label className="admin-field full">
                            Indicador al que aporta
                            {canEdit ? (
                                <select
                                    aria-label="Indicador al que aporta"
                                    value={row.parent}
                                    onChange={(e) => update('parent', e.target.value)}
                                >
                                    {indicators
                                        .filter((i) => i.archived === 'Activo' || i.id === row.parent)
                                        .map((i) => (
                                            <option key={i.id} value={i.id}>
                                                {i.id} · {i.name}
                                            </option>
                                        ))}
                                </select>
                            ) : (
                                <span>{row.parent}</span>
                            )}
                        </label>
                    ) : (
                        planParent
                    )}
                    {input(policy ? 'axis' : 'monitoring')}
                    {input('type')}
                    {policy && input('shared', 'Medición compartida con una acción del Plan', true)}
                </>,
                policy ? 'Indicador de la Política' : 'Ubicación en el Plan',
            )}
            {section(
                <>
                    <label className="admin-field full">
                        Lineamiento principal
                        {canEdit ? (
                            <select
                                value={row.lines.split(',')[0] || ''}
                                onChange={(e) =>
                                    update(
                                        'lines',
                                        [
                                            e.target.value,
                                            ...row.lines
                                                .split(',')
                                                .slice(1)
                                                .filter((l) => l && l !== e.target.value),
                                        ].join(','),
                                    )
                                }
                            >
                                {rows.lineamientos.map((l) => (
                                    <option key={l.id} value={l.id}>
                                        {l.id} · {l.pillar} · {l.name}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <span>{row.lines.split(',')[0]}</span>
                        )}
                    </label>
                    <div className="admin-field full">
                        Otros lineamientos
                        <div className="admin-checks">
                            {rows.lineamientos
                                .filter((l) => l.id !== row.lines.split(',')[0] && (canEdit || row.lines.split(',').includes(l.id)))
                                .map((l) => (
                                    <label key={l.id} title={l.name}>
                                        {canEdit && (
                                            <input
                                                type="checkbox"
                                                checked={row.lines.split(',').includes(l.id)}
                                                onChange={(e) =>
                                                    update(
                                                        'lines',
                                                        e.target.checked
                                                            ? [row.lines, l.id].filter(Boolean).join(',')
                                                            : row.lines
                                                                  .split(',')
                                                                  .filter((k) => k !== l.id)
                                                                  .join(','),
                                                    )
                                                }
                                            />
                                        )}{' '}
                                        {l.id}
                                    </label>
                                ))}
                        </div>
                    </div>
                    {input('origin', 'Origen', true)}
                </>,
                policy ? 'Lineamientos que mide' : 'Lineamientos de la Política a los que contribuye',
            )}
            {section(
                <>
                    {input('source', 'Fuente de información')}
                    {input('frequency')}
                    {input('owner', 'Responsable de la medición (RGA)', true)}
                    {input('coOwner', 'Áreas corresponsables', true, 2)}
                    {input('document', 'Fundamento (RGA / Anexo 3)', true, 2)}
                    {input('notes', 'Observaciones', true, 2)}
                </>,
                'Medición y responsabilidad',
            )}
            <h3>Línea base y metas</h3>
            <p className="admin-sub">{row.unit === '%' && 'Valores en porcentaje (0 a 100). '}Deja vacío un año sin meta.</p>
            {section(
                <>
                    {input('baseline')}
                    {years.map((y) => input('y' + y, 'Meta ' + y))}
                </>,
            )}
            <details>
                <summary>Diseño del indicador</summary>
                {mml()}
            </details>
        </>
    );
}
