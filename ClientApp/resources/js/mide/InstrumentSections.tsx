import { useState } from 'react';
type Metric = { k: string; n: string; u: string; ratio?: unknown };
type Section = { n: string; campos: Metric[] };
export default function InstrumentSections({
    value,
    change,
    canEdit,
}: {
    value: string;
    change: (s: string) => void;
    canEdit: boolean;
}) {
    const [error, setError] = useState('');
    const blank = { section: '', k: '', n: '', u: 'num' },
        [entry, setEntry] = useState(blank);
    let sections: Section[] = [];
    try {
        const parsed = JSON.parse(value);
        if (
            Array.isArray(parsed) &&
            parsed.every(
                (s) =>
                    s &&
                    typeof s.n === 'string' &&
                    Array.isArray(s.campos) &&
                    s.campos.every((f: Metric) => f && typeof f.k === 'string' && typeof f.n === 'string' && typeof f.u === 'string'),
            )
        )
            sections = parsed;
    } catch {
        /* Allow editing an incomplete advanced JSON draft. */
    }
    const units: Record<string, string> = { num: 'Número', pct: 'Porcentaje', esc: 'Escala 1–5' };
    const choices = Object.entries(units).map(([k, v]) => (
        <option key={k} value={k}>
            {v}
        </option>
    ));
    function write() {
        change(JSON.stringify(sections, null, 2));
    }
    function add() {
        const key = entry.k.trim();
        if (!/^[a-z0-9_]{1,24}$/i.test(key)) {
            setError('La clave admite letras, números y guion bajo.');
            return;
        }
        if (sections.some((s) => s.campos.some((f) => f.k === key))) {
            setError('Esa clave ya existe.');
            return;
        }
        if (!entry.n.trim()) {
            setError('Escribe el nombre del campo.');
            return;
        }
        setError('');
        const sectionName = entry.section.trim() || 'Resultados';
        let section = sections.find((s) => s.n === sectionName);
        if (!section) {
            section = { n: sectionName, campos: [] };
            sections.push(section);
        }
        section.campos.push({ k: entry.k.trim(), n: entry.n.trim(), u: entry.u });
        write();
        setEntry(blank);
    }
    return (
        <>
            <h3>Campos de resultados</h3>
            <p className="admin-sub">
                Edita el nombre visible y la sección. La clave no cambia porque los cortes la usan. Los campos calculados se definen
                en la edición avanzada.
            </p>
            <div className="mide-table-scroll">
                <table>
                    <thead>
                        <tr>
                            {['Sección', 'Clave', 'Nombre', 'Unidad'].map((h) => (
                                <th key={h}>{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {sections.flatMap((s, si) =>
                            s.campos.map((f, fi) => (
                                <tr key={si + '-' + fi}>
                                    <td>
                                        {canEdit ? (
                                            <input
                                                aria-label="Sección"
                                                value={s.n}
                                                onChange={(e) => {
                                                    s.n = e.target.value;
                                                    write();
                                                }}
                                            />
                                        ) : (
                                            s.n
                                        )}
                                    </td>
                                    <td>{f.k}</td>
                                    <td>
                                        {canEdit ? (
                                            <input
                                                aria-label="Nombre del campo"
                                                value={f.n}
                                                onChange={(e) => {
                                                    f.n = e.target.value;
                                                    write();
                                                }}
                                            />
                                        ) : (
                                            f.n
                                        )}
                                    </td>
                                    <td>
                                        {f.ratio ? (
                                            'calculado'
                                        ) : canEdit ? (
                                            <select
                                                aria-label="Unidad"
                                                value={f.u}
                                                onChange={(e) => {
                                                    f.u = e.target.value;
                                                    write();
                                                }}
                                            >
                                                {choices}
                                            </select>
                                        ) : (
                                            units[f.u]
                                        )}
                                    </td>
                                </tr>
                            )),
                        )}
                    </tbody>
                </table>
            </div>
            {canEdit && (
                <div className="admin-auto">
                    {(
                        [
                            ['section', 'Sección del campo nuevo'],
                            ['k', 'Clave del campo nuevo'],
                            ['n', 'Nombre del campo nuevo'],
                        ] as const
                    ).map(([k, l]) => (
                        <label className="admin-field" key={k}>
                            {l}
                            <input
                                value={entry[k]}
                                list={k === 'section' ? 'mide-instrument-sections' : undefined}
                                maxLength={k === 'k' ? 24 : k === 'n' ? 120 : undefined}
                                placeholder={k === 'section' ? 'Sección' : k === 'k' ? 'ej. b_red' : undefined}
                                onChange={(e) => setEntry({ ...entry, [k]: e.target.value })}
                            />
                        </label>
                    ))}
                    <datalist id="mide-instrument-sections">
                        {sections.map((s, i) => (
                            <option key={i} value={s.n} />
                        ))}
                    </datalist>
                    <label className="admin-field">
                        Unidad
                        <select value={entry.u} onChange={(e) => setEntry({ ...entry, u: e.target.value })}>
                            {choices}
                        </select>
                    </label>
                    <button type="button" onClick={add}>
                        Agregar
                    </button>
                    {error && <p role="alert">{error}</p>}
                </div>
            )}
            <details>
                <summary>Edición avanzada (JSON de secciones)</summary>
                {canEdit ? (
                    <textarea aria-label="JSON de secciones" rows={10} value={value} onChange={(e) => change(e.target.value)} />
                ) : (
                    <pre>{value}</pre>
                )}
                <p className="admin-sub">
                    Si modificas este texto, reemplaza la tabla anterior al guardar. Un campo calculado lleva «ratio»: [[numerador],
                    [denominador]].
                </p>
            </details>
        </>
    );
}
