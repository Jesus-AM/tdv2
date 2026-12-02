import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material';
import type { Commit, Field, Row, Rows, Schema } from './catalog';
import { matches } from './catalog';
import CatalogTable from './CatalogTable';
import Indicator from './Indicator';
import InstrumentSections from './InstrumentSections';

const createLabels: Record<string, string> = {
    lineamientos: 'Nuevo lineamiento',
    indicadoresPolitica: 'Nuevo indicador de la Política',
    indicadoresPlan: 'Nuevo indicador',
    accionesPolitica: 'Nueva acción de la Política',
    accionesPlan: 'Nueva acción del Plan',
    instrumentos: 'Nueva herramienta',
};

function Input({
    field,
    value,
    rows,
    change,
    locked,
}: {
    field: Field;
    value: string;
    rows: Rows;
    change: (v: string) => void;
    locked: boolean;
}) {
    const options = field.ref
        ? rows[field.ref].map((r) => ({
              key: r.id,
              label: r.id + ' · ' + (r.name || r.id),
          }))
        : field.choices?.map((key) => ({ key, label: key }));
    const multi = field.kind === 'multi';
    if (field.kind === 'sections') return <InstrumentSections value={value} change={change} />;
    if (field.key === 'shared' && value && options && !options.some((o) => o.key === value))
        options.push({
            key: value,
            label: value + ' · Medición compartida de origen',
        });
    if (options)
        return (
            <TextField
                select
                size="small"
                label={field.label}
                value={multi ? (value ? value.split(',') : []) : value}
                disabled={locked || field.readOnly}
                required={field.required}
                slotProps={{ select: { multiple: multi } }}
                onChange={(e) => change(String(e.target.value))}
            >
                {!field.required && !multi && <MenuItem value="">Sin asignar</MenuItem>}
                {options.map((o) => (
                    <MenuItem key={o.key} value={o.key}>
                        {o.label}
                    </MenuItem>
                ))}
            </TextField>
        );
    const long = ['memo', 'sections', 'object'].includes(field.kind || '');
    return (
        <TextField
            label={field.label}
            size="small"
            required={field.required}
            disabled={locked || field.readOnly}
            multiline={long}
            minRows={long ? 2 : undefined}
            maxRows={long ? 10 : undefined}
            type={field.kind === 'number' ? 'number' : 'text'}
            slotProps={{
                htmlInput: {
                    min: field.min,
                    max: field.max,
                    step: field.step,
                    maxLength: field.maxLength,
                },
            }}
            value={value}
            onChange={(e) => change(e.target.value)}
        />
    );
}

export default function CatalogEditor({
    name,
    canEdit,
    record,
    onClose,
    schema,
    rows,
    commit,
    busy,
    error,
    clear,
}: {
    name: string;
    canEdit: boolean;
    record?: Row;
    onClose?: () => void;
    schema: Schema;
    rows: Rows;
    commit: Commit;
    busy: boolean;
    error: string;
    clear: () => void;
}) {
    const [query, setQuery] = useState('');
    const [draft, setDraft] = useState<Row | null>(record ? { ...record } : null);
    const [indicator, setIndicator] = useState<Row | null>(null);
    function close() {
        setDraft(null);
        onClose?.();
    }
    const [creating, setCreating] = useState(false);
    const [limit, setLimit] = useState(30);
    const table = schema[name];
    const list = rows[name].filter((r) => matches(r, query)).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    function edit(row?: Row) {
        clear();
        setCreating(!row);
        if (row) {
            setDraft({ ...row });
            return;
        }
        const next: Row = { id: '' };
        for (const field of table.fields) {
            let value = '';
            if (field.kind === 'sections') value = '[]';
            else if (field.required && field.ref) value = rows[field.ref].find((r) => r.archived !== 'Archivado')?.id || '';
            else if (field.required && field.choices) value = field.choices[0];
            else if (field.kind === 'number' && field.required) value = String(field.min ?? 0);
            next[field.key] = value;
        }
        if (name === 'indicadoresPolitica') {
            next.parent = rows.lineamientos.find((r) => !rows[name].some((i) => i.parent === r.id))?.id || '';
            Object.assign(next, {
                id: 'IP' + next.parent,
                y2026: '25',
                y2027: '50',
                y2028: '75',
                y2030: '100',
            });
        }
        setDraft(next);
    }
    function update(field: string, value: string) {
        if (!draft) return;
        const changes = { ...draft, [field]: value };
        if (field === 'unit' && value.startsWith('Entregable')) changes.direction = 'Entregable';
        if (field === 'instrument') changes.metric = '';
        if (name === 'indicadoresPolitica' && field === 'parent') changes.id = 'IP' + value;
        setDraft(changes);
    }
    async function save(operation: string) {
        if (!canEdit || !draft) return;
        if (
            ['delete', 'reset'].includes(operation) &&
            !window.confirm(
                operation === 'delete' ? '¿Eliminar este registro?' : '¿Restablecer los valores originales de este registro?',
            )
        )
            return;
        if (await commit({ operation, table: name, id: draft.id, row: draft })) close();
    }
    return (
        <section className={record ? undefined : 'mide-panel mide-catalog'}>
            {!record && (
                <>
                    <h2>{table.title}</h2>
                    <div className="mide-filters">
                        <TextField
                            size="small"
                            label={'Buscar en ' + table.title}
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setLimit(30);
                            }}
                        />
                        {canEdit && table.create && (
                            <Button variant="contained" onClick={() => edit()}>
                                {createLabels[name]}
                            </Button>
                        )}
                        {canEdit && name === 'instrumentos' && (
                            <Button
                                disabled={busy}
                                onClick={() => {
                                    if (window.confirm('¿Restablecer todos los registros originales de ' + table.title + '?'))
                                        void commit({ operation: 'resetTable', table: name });
                                }}
                            >
                                Restablecer catálogo original
                            </Button>
                        )}
                    </div>
                    <p>{list.length} registros</p>
                    <CatalogTable
                        table={table}
                        name={name}
                        rows={rows}
                        items={list.slice(0, limit)}
                        canEdit={canEdit}
                        busy={busy}
                        edit={edit}
                        weights={
                            name.startsWith('indicadores') || name.startsWith('acciones')
                                ? (r) => {
                                      clear();
                                      const target = name.startsWith('indicadores')
                                          ? r
                                          : rows[name.replace('acciones', 'indicadores')].find((i) => i.id === r.parent);
                                      if (target) setIndicator(target);
                                  }
                                : undefined
                        }
                        archive={(r) => {
                            const archived = r.archived === 'Activo' ? 'Archivado' : 'Activo';
                            if (window.confirm((archived === 'Activo' ? '¿Reactivar ' : '¿Dar de baja ') + r.id + '?'))
                                void commit({
                                    operation: 'save',
                                    table: name,
                                    id: r.id,
                                    row: { ...r, archived },
                                });
                        }}
                    />
                    {limit < list.length && <Button onClick={() => setLimit(limit + 30)}>Mostrar más</Button>}
                </>
            )}
            {indicator && (
                <Indicator
                    rows={rows}
                    schema={schema}
                    indicator={indicator}
                    actions={rows[name.replace('indicadores', 'acciones')].filter(
                        (a) => a.parent === indicator.id && a.archived === 'Activo',
                    )}
                    table={name.replace('acciones', 'indicadores')}
                    canEdit={canEdit}
                    busy={busy}
                    error={error}
                    commit={commit}
                    close={() => setIndicator(null)}
                />
            )}
            {draft && (
                <Dialog
                    open
                    fullWidth
                    maxWidth={false}
                    className="mide-dialog"
                    aria-labelledby="mide-record-title"
                    onClose={busy ? undefined : close}
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void save(creating ? 'create' : 'save');
                        }}
                    >
                        <DialogTitle id="mide-record-title">
                            <small>{canEdit ? 'Edición' : 'Consulta'}</small>
                            {table.title} · {creating ? 'Alta' : draft.id}
                            <button type="button" aria-label="Cerrar" onClick={close} disabled={busy}>
                                ×
                            </button>
                        </DialogTitle>
                        <DialogContent dividers className="mide-form">
                            {canEdit ? (
                                <>
                                    <TextField
                                        size="small"
                                        label="Clave"
                                        value={draft.id}
                                        disabled={!creating || name === 'indicadoresPolitica'}
                                        required
                                        onChange={(e) => update('id', e.target.value)}
                                    />
                                    {table.fields.map((field) => (
                                        <Input
                                            key={field.key}
                                            field={
                                                field.key === 'metric'
                                                    ? {
                                                          ...field,
                                                          choices: metricKeys(rows, draft.instrument),
                                                      }
                                                    : field
                                            }
                                            rows={rows}
                                            locked={
                                                busy ||
                                                (name === 'lineamientos' &&
                                                    field.key === 'pillar' &&
                                                    table.originalIds.includes(draft.id)) ||
                                                (field.key === 'direction' && draft.unit.startsWith('Entregable')) ||
                                                (!creating && name === 'indicadoresPolitica' && field.key === 'parent')
                                            }
                                            value={draft[field.key] || ''}
                                            change={(v) => update(field.key, v)}
                                        />
                                    ))}
                                </>
                            ) : (
                                <dl className="mide-read-fields">
                                    {table.fields.map((f) => (
                                        <div key={f.key}>
                                            <dt>{f.label}</dt>
                                            <dd>
                                                {f.kind === 'sections'
                                                    ? (
                                                          JSON.parse(draft[f.key]) as {
                                                              n: string;
                                                              campos: { k: string; n: string; u: string }[];
                                                          }[]
                                                      ).map((section) => (
                                                          <div key={section.n}>
                                                              <b>{section.n}</b>
                                                              <ul>
                                                                  {section.campos.map((field) => (
                                                                      <li key={field.k}>
                                                                          {field.n} · {field.u}
                                                                      </li>
                                                                  ))}
                                                              </ul>
                                                          </div>
                                                      ))
                                                    : draft[f.key] || '—'}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                            {error && <Alert severity="error">{error}</Alert>}
                        </DialogContent>
                        <DialogActions sx={{ flexWrap: 'wrap' }}>
                            {canEdit &&
                                !creating &&
                                table.remove &&
                                !(name === 'lineamientos' && table.originalIds.includes(draft.id)) && (
                                    <Button color="error" disabled={busy} onClick={() => void save('delete')}>
                                        Eliminar
                                    </Button>
                                )}
                            {canEdit && !creating && table.originalIds.includes(draft.id) && (
                                <Button disabled={busy} onClick={() => void save('reset')}>
                                    Restablecer original
                                </Button>
                            )}
                            <Button disabled={busy} onClick={close}>
                                {canEdit ? 'Cancelar' : 'Cerrar'}
                            </Button>
                            {canEdit && (
                                <Button type="submit" variant="contained" disabled={busy}>
                                    Guardar cambios
                                </Button>
                            )}
                        </DialogActions>
                    </form>
                </Dialog>
            )}
        </section>
    );
}

function metricKeys(rows: Rows, instrument: string): string[] {
    const sections = rows.instrumentos.find((r) => r.id === instrument)?.sections;
    if (!sections) return [];
    return (JSON.parse(sections) as { campos: { k: string }[] }[]).flatMap((s) => s.campos.map((f) => f.k));
}
