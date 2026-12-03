import { useState } from 'react';
import { Tag } from './AdminFields';
import type { CatalogProps } from './useCatalogDraft';
import { sameDocument } from './catalog';
import SaveButton from './SaveButton';
const parts: Record<string, string[]> = {
    asig: [
        'pilares',
        'lineamientos',
        'metas',
        'indicadoresPlan',
        'indicadoresPolitica',
        'accionesPlan',
        'accionesPolitica',
        'lineas',
        'instrumentos',
    ],
    fasesCfg: ['fases'],
    tablero: ['tablero'],
    textos: ['textos'],
    glosario: ['glosario'],
    instrumentos: ['instrumentos'],
    pide: ['ejes', 'lineas'],
    poaUR: ['unidades'],
    dgesui: ['dgesui'],
    politica: ['marcos'],
    pitd: ['marcos'],
    dgti: ['marcos'],
};
export default function AdvancedCatalog(p: CatalogProps) {
    const [name, setName] = useState('politica'),
        [draft, setDraft] = useState<string | null>(null);
    const tables = parts[name],
        framework = tables[0] === 'marcos';
    function source() {
        if (framework) return JSON.parse(p.rows.marcos.find((r) => r.id === name)!.document);
        if (name === 'asig') {
            const prefixes = ['p', 'l', 'h', 'm', 'm', 'a', 'a', 'x', 'n'];
            return Object.fromEntries(
                tables.flatMap((key, i) =>
                    p.rows[key].map((r) => [prefixes[i] + ':' + r.id, (r.assigned ?? r.areas ?? '').split(',').filter(Boolean)]),
                ),
            );
        }
        return tables.length === 1 ? p.rows[tables[0]] : Object.fromEntries(tables.map((k) => [k, p.rows[k]]));
    }
    const confirmed = source();
    let document: unknown,
        invalid = false;
    if (draft !== null) {
        try {
            document = JSON.parse(draft);
        } catch {
            invalid = true;
        }
    }
    const dirty = draft !== null && !invalid && !sameDocument(document, confirmed);
    async function save(reset = false) {
        if (reset ? !window.confirm('¿Restablecer el catálogo ' + name + '?') : !dirty) return;
        if (await p.commit({ operation: reset ? 'resetSettings' : 'settings', table: name, document })) {
            setDraft(null);
        }
    }
    const changed = framework
        ? p.modified.marcos.includes(name)
        : tables.some(
              (k) =>
                  p.modified[k].length ||
                  p.rows[k].some((r) => !p.schema[k].originalIds.includes(r.id)) ||
                  p.rows[k].length !== p.schema[k].originalIds.length,
          );
    return (
        <section className="mide-panel admin-block">
            <h2>Edición avanzada de catálogos</h2>
            <p className="admin-sub">
                Cualquier catálogo de la herramienta, en formato JSON: textos de la Política y del Plan, comités, objetivos, áreas
                de la DGTI, PIDE, DGESUI, instrumentos, tablero o fases. Se valida antes de guardar y siempre puedes restablecer
                el original.
            </p>
            <div className="mide-filters">
                <select
                    aria-label="Catálogo"
                    value={name}
                    onChange={(e) => {
                        setName(e.target.value);
                        setDraft(null);
                    }}
                >
                    {Object.keys(parts).map((k) => (
                        <option key={k}>{k}</option>
                    ))}
                </select>
                <Tag>{changed ? 'Modificado' : 'Original'}</Tag>
            </div>
            {p.canEdit ? (
                <textarea
                    className="admin-code"
                    aria-label="Catálogo JSON"
                    value={draft ?? JSON.stringify(confirmed, null, 2)}
                    rows={14}
                    onChange={(e) => setDraft(e.target.value)}
                />
            ) : (
                <pre className="admin-code">{JSON.stringify(confirmed, null, 2)}</pre>
            )}
            {invalid && <p role="alert">Escribe un documento JSON válido.</p>}
            {p.canEdit && (
                <div className="admin-tools below">
                    <SaveButton busy={p.busy} enabled={dirty} save={() => save()}>
                        Guardar {name}
                    </SaveButton>
                    {changed && (
                        <button disabled={p.busy} onClick={() => void save(true)}>
                            Restablecer original
                        </button>
                    )}
                </div>
            )}
        </section>
    );
}
