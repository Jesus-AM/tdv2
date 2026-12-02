import { useState } from 'react';
import { Button, MenuItem, TextField } from '@mui/material';

type Metric = { k: string; n: string; u: string; ratio?: unknown };
type Section = { n: string; campos: Metric[] };

export default function InstrumentSections({ value, change }: { value: string; change: (s: string) => void }) {
    const [advanced, setAdvanced] = useState(false);
    const [originalKeys] = useState(() => new Set((JSON.parse(value) as Section[]).flatMap((s) => s.campos.map((f) => f.k))));
    let sections: Section[] | undefined;
    try {
        const parsed: unknown = JSON.parse(value);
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
        /* El servidor valida la estructura al guardar. */
    }
    const write = (data: Section[]) => change(JSON.stringify(data, null, 2));
    return (
        <fieldset className="mide-metrics">
            <legend>Secciones y campos de resultados</legend>
            {sections && !advanced ? (
                <>
                    {sections.map((s, i) => (
                        <div key={i}>
                            <TextField
                                size="small"
                                label="Sección"
                                value={s.n}
                                onChange={(e) => {
                                    s.n = e.target.value;
                                    write(sections);
                                }}
                            />
                            {s.campos.map((f, j) => (
                                <div className="mide-metric" key={j}>
                                    <TextField
                                        size="small"
                                        label="Clave del campo"
                                        disabled={originalKeys.has(f.k)}
                                        value={f.k}
                                        onChange={(e) => {
                                            f.k = e.target.value;
                                            write(sections);
                                        }}
                                    />
                                    <TextField
                                        size="small"
                                        label="Nombre del campo"
                                        value={f.n}
                                        onChange={(e) => {
                                            f.n = e.target.value;
                                            write(sections);
                                        }}
                                    />
                                    <TextField
                                        size="small"
                                        label="Unidad"
                                        select
                                        value={f.u}
                                        disabled={!!f.ratio}
                                        onChange={(e) => {
                                            f.u = e.target.value;
                                            write(sections);
                                        }}
                                    >
                                        <MenuItem value="num">Número</MenuItem>
                                        <MenuItem value="pct">Porcentaje</MenuItem>
                                        <MenuItem value="esc">Escala 1–5</MenuItem>
                                    </TextField>
                                </div>
                            ))}
                            <Button
                                onClick={() => {
                                    s.campos.push({ k: '', n: '', u: 'num' });
                                    write(sections);
                                }}
                            >
                                Agregar campo
                            </Button>
                        </div>
                    ))}
                    <Button onClick={() => write([...sections, { n: 'Resultados', campos: [] }])}>Agregar sección</Button>
                </>
            ) : (
                <TextField
                    fullWidth
                    multiline
                    minRows={4}
                    maxRows={12}
                    label="JSON de secciones"
                    value={value}
                    onChange={(e) => change(e.target.value)}
                />
            )}
            <Button onClick={() => setAdvanced(!advanced)}>{advanced ? 'Ver campos' : 'Edición avanzada'}</Button>
        </fieldset>
    );
}
