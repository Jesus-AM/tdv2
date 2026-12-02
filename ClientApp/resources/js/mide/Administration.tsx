import { useState } from 'react';
import axios from 'axios';
import { Alert, Button, Snackbar } from '@mui/material';
import InlineCatalog, { inlineCatalogs } from './InlineCatalog';
import CatalogEditor from './CatalogEditor';
import Review from './Review';
import { groups, sources, type Change, type Schema, type View } from './catalog';

export default function Administration({ schema, initial, canEdit }: { schema: Schema; initial: View; canEdit: boolean }) {
    const [view, setView] = useState(initial);
    const [tab, setTab] = useState(() =>
        new URLSearchParams(window.location.search).get('pestana') === 'glosario' ? 'glosario' : 'ratificacion',
    );
    const [busy, setBusy] = useState(false),
        [error, setError] = useState(''),
        [notice, setNotice] = useState('');
    function clear() {
        setError('');
        setNotice('');
    }
    function select(key: string) {
        setTab(key);
        clear();
    }
    async function commit(input: Change) {
        if (busy || !canEdit) return false;
        clear();
        setBusy(true);
        try {
            const { data } = await axios.post<View>('/mide/api/administracion', {
                ...input,
                version: view.version,
            });
            setView(data);
            setNotice('Guardado. El cambio quedó registrado en la bitácora.');
            return true;
        } catch (e) {
            setError(
                axios.isAxiosError(e) && typeof e.response?.data?.message === 'string'
                    ? e.response.data.message
                    : 'No fue posible guardar el cambio.',
            );
            return false;
        } finally {
            setBusy(false);
        }
    }
    async function download() {
        clear();
        try {
            const response = await axios.get('/mide/api/administracion/respaldo', {
                responseType: 'blob',
            });
            const url = URL.createObjectURL(response.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'MIDE-configuracion.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            setError('No fue posible descargar el respaldo. Comprueba tu acceso.');
        }
    }
    async function restore(file?: File) {
        if (!file) return;
        clear();
        if (file.size > 6000000) {
            setError('El respaldo supera el tamaño permitido.');
            return;
        }
        try {
            const backup: unknown = JSON.parse(await file.text());
            if (window.confirm('¿Restaurar el respaldo y reemplazar los catálogos actuales?'))
                await commit({ operation: 'restore', backup });
        } catch {
            setError('El archivo no contiene JSON válido.');
        }
    }
    const catalogs = sources[tab] || [tab];
    return (
        <div className="mide-admin">
            <nav aria-label="Pestañas de Administración" className="mide-tabs">
                {groups.map((group) => (
                    <div key={group.name}>
                        <h2>{group.name}</h2>
                        <div className="mide-tab-buttons">
                            {group.tabs.map(([key, label]) => (
                                <button
                                    type="button"
                                    key={key}
                                    disabled={busy}
                                    aria-current={tab === key ? 'page' : undefined}
                                    onClick={() => select(key)}
                                >
                                    {label}
                                    {(group.name === 'Política' || group.name.startsWith('Plan')) &&
                                        ' ' +
                                            view.rows[key].filter(
                                                (r) =>
                                                    r.id !== 'T' &&
                                                    r.id !== 'GP' &&
                                                    (!r.archived || r.archived === 'Activo') &&
                                                    (!key.startsWith('acciones') || r.state !== 'En validación'),
                                            ).length}
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
            </nav>
            <div className="mide-content">
                <Snackbar
                    open={!!notice}
                    autoHideDuration={5000}
                    onClose={() => setNotice('')}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                >
                    <Alert severity="success" role="status">
                        {notice}
                    </Alert>
                </Snackbar>
                {error && <Alert severity="error">{error}</Alert>}
                {tab === 'ratificacion' ? (
                    <Review
                        schema={schema}
                        canEdit={canEdit}
                        rows={view.rows}
                        busy={busy}
                        error={error}
                        commit={commit}
                        clear={clear}
                    />
                ) : tab === 'respaldo' ? (
                    <section>
                        <h2>Respaldo y bitácora</h2>
                        {canEdit && (
                            <>
                                <p>El respaldo incluye los catálogos, la configuración y los estados de ratificación guardados.</p>
                                <div className="mide-filters">
                                    <Button variant="outlined" onClick={download}>
                                        Descargar respaldo
                                    </Button>
                                    <Button component="label" variant="outlined" disabled={busy}>
                                        Restaurar respaldo
                                        <input
                                            type="file"
                                            hidden
                                            accept=".json,application/json"
                                            onChange={(e) => {
                                                void restore(e.target.files?.[0]);
                                                e.target.value = '';
                                            }}
                                        />
                                    </Button>
                                </div>
                            </>
                        )}
                        <h3>Bitácora de cambios</h3>
                        {!view.events.length && <p>Aún no hay cambios registrados.</p>}
                        <ol className="mide-list">
                            {view.events.map((e) => (
                                <li key={e.version}>
                                    <div>
                                        <small>
                                            {new Date(e.at).toLocaleString('es-MX')} · {e.actor}
                                        </small>
                                        <strong>{e.detail}</strong>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </section>
                ) : (
                    catalogs.map((name) =>
                        inlineCatalogs.includes(name) ? (
                            <InlineCatalog
                                key={name}
                                name={name}
                                schema={schema}
                                rows={view.rows}
                                canEdit={canEdit}
                                busy={busy}
                                commit={commit}
                            />
                        ) : (
                            <CatalogEditor
                                key={name}
                                name={name}
                                schema={schema}
                                rows={view.rows}
                                canEdit={canEdit}
                                busy={busy}
                                error={error}
                                clear={clear}
                                commit={commit}
                            />
                        ),
                    )
                )}
            </div>
        </div>
    );
}
