import { useEffect, useRef, useState } from 'react';
import { router } from '@/lib/navigation';
import { sessionIsEnding } from '@/lib/session-lifetime-client';
import axios from 'axios';
import { Alert, Portal, Snackbar } from '@mui/material';
import InlineCatalog, { inlineCatalogs } from './InlineCatalog';
import CatalogEditor from './CatalogEditor';
import ReportCatalog from './ReportCatalog';
import Review from './Review';
import BackupPanel from './BackupPanel';
import { SectionTotals } from './Summary';
import { groups, type Change, type Schema, type View } from './catalog';

export default function Administration({ schema, initial, canEdit }: { schema: Schema; initial: View; canEdit: boolean }) {
    const [view, setView] = useState(initial);
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('pestana') || '';
    const record = params.get('registro') || '';
    const [tab, setTab] = useState(groups.some(g => g.tabs.some(([key]) => key === requested)) ? requested : 'ratificacion');
    useEffect(() => { setView(initial); }, [initial]);
    useEffect(() => {
        if (tab !== requested || !record) return;
        const target = document.getElementById('mide-registro-' + record);
        if (target) { target.scrollIntoView({block:'center'}); target.focus({preventScroll:true}); }
    }, [tab, requested, record]);
    const [busy, setBusy] = useState(false),
        [error, setError] = useState(''),
        [notice, setNotice] = useState('');
    function clear() {
        setError('');
        setNotice('');
    }
    const [dirtyGoals, setDirtyGoals] = useState(false);
    const sending = useRef(false);
    useEffect(() => {
        if (!dirtyGoals && !busy) return;
        const stop = router.on('before', (e) => {
            if (
                sending.current ||
                (dirtyGoals && !window.confirm('Tienes cambios sin guardar en Metas del Plan. ¿Descartarlos?'))
            )
                e.preventDefault();
        });
        const unload = (e: BeforeUnloadEvent) => {
            if (!sessionIsEnding()) e.preventDefault();
        };
        window.addEventListener('beforeunload', unload);
        return () => {
            stop();
            window.removeEventListener('beforeunload', unload);
        };
    }, [dirtyGoals, busy]);
    function select(key: string) {
        if (key !== tab && dirtyGoals && !window.confirm('Tienes cambios sin guardar en Metas del Plan. ¿Descartarlos?'))
            return false;
        setTab(key);
        setActionQuery('');
        clear();
        return true;
    }
    async function commit(input: Change) {
        if (sending.current || !canEdit) return false;
        sending.current = true;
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
            sending.current = false;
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
    const [actionQuery, setActionQuery] = useState('');
    const group = groups.find((g) => g.tabs.some(([key]) => key === tab))!;
    function showActions(query: string) {
        if (!select('accionesPlan')) return;
        setActionQuery(query);
        document.getElementById('mide-main')?.scrollIntoView();
    }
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
            <fieldset className="mide-content" disabled={busy}>
                <Portal>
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
                </Portal>
                {error && <Alert severity="error">{error}</Alert>}
                {(group.name === 'Política' || group.name.startsWith('Plan')) && (
                    <p className="admin-totals">
                        <SectionTotals rows={view.rows} policy={group.name === 'Política'} />
                    </p>
                )}
                {tab === 'ratificacion' ? (
                    <Review
                        modified={view.modified}
                        schema={schema}
                        canEdit={canEdit}
                        rows={view.rows}
                        busy={busy}
                        error={error}
                        commit={commit}
                        clear={clear}
                    />
                ) : tab === 'respaldo' ? (
                    <BackupPanel view={view} canEdit={canEdit} busy={busy} download={download} restore={restore} />
                ) : inlineCatalogs.includes(tab) ? (
                    <InlineCatalog
                        key={tab}
                        name={tab}
                        schema={schema}
                        rows={view.rows}
                        modified={view.modified}
                        canEdit={canEdit}
                        busy={busy}
                        commit={commit}
                        onDirtyGoals={setDirtyGoals}
                        showActions={showActions}
                    />
                ) : (
                    <CatalogEditor
                        key={tab}
                        name={tab}
                        schema={schema}
                        rows={view.rows}
                        modified={view.modified}
                        initialQuery={actionQuery}
                        initialId={requested === tab ? record : undefined}
                        canEdit={canEdit}
                        busy={busy}
                        error={error}
                        clear={clear}
                        commit={commit}
                    />
                )}
                {tab === 'rendicion' && <ReportCatalog view={view} canEdit={canEdit} busy={busy} commit={commit} error={error} initialTable={params.get('catalogo') || ''} initialId={record}/>}
            </fieldset>
        </div>
    );
}
