import { useState } from 'react';
import type { View } from './catalog';

function columns(detail: string) {
    const parts = detail.split(' · '),
        [action, element, ...rest] = parts;
    if (!element) return [action.startsWith('Restauración') ? 'Restauración' : action, 'Configuración', detail];
    if (['Alta', 'Baja', 'Edición', 'Restablecimiento'].includes(action) && rest.length > 1)
        return [action, element + ' · ' + rest[0], rest.slice(1).join(' · ')];
    return [action, element, rest.join(' · ') || '—'];
}
export default function BackupPanel({
    view,
    canEdit,
    busy,
    download,
    restore,
}: {
    view: View;
    canEdit: boolean;
    busy: boolean;
    download: () => void;
    restore: (file?: File) => Promise<void>;
}) {
    const [file, setFile] = useState<File>();
    return (
        <>
            <div className="admin-two">
                <section className="mide-panel">
                    <h2>Respaldo de la configuración</h2>
                    <p className="admin-sub">
                        Descarga en un archivo JSON los indicadores, estatus de ratificación, catálogos, configuración del tablero y
                        umbrales. Úsalo como respaldo o para trasladar la configuración a otra copia de la herramienta.
                    </p>
                    {canEdit && <button onClick={download}>Descargar configuración (JSON)</button>}
                </section>
                <section className="mide-panel">
                    <h2>Restaurar configuración</h2>
                    <p className="admin-sub">Carga un archivo JSON descargado de esta herramienta. Reemplaza los ajustes actuales.</p>
                    {canEdit && (
                        <>
                            <label className="admin-field">
                                Archivo de configuración
                                <input type="file" accept=".json,application/json" onChange={(e) => setFile(e.target.files?.[0])} />
                            </label>
                            <button className="mide-primary" disabled={!file || busy} onClick={() => void restore(file)}>
                                Restaurar configuración
                            </button>
                        </>
                    )}
                </section>
            </div>
            <section className="mide-panel">
                <h2>Bitácora de cambios</h2>
                <p className="admin-sub">Últimos {view.events.length} cambios de administración.</p>
                {view.events.length ? (
                    <div className="mide-table-scroll" tabIndex={0}>
                        <table aria-label="Bitácora de cambios">
                            <thead>
                                <tr>
                                    {['Fecha', 'Persona', 'Acción', 'Elemento', 'Detalle'].map((n) => (
                                        <th key={n}>{n}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {view.events.map((e) => {
                                    const [action, object, detail] = columns(e.detail);
                                    return (
                                        <tr key={e.version}>
                                            <td>
                                                {new Date(e.at).toLocaleString('es-MX', {
                                                    day: 'numeric',
                                                    month: 'short',
                                                    year: 'numeric',
                                                    hour: 'numeric',
                                                    minute: '2-digit',
                                                })}
                                            </td>
                                            <td>{e.actor}</td>
                                            <td>{action}</td>
                                            <td>{object || '—'}</td>
                                            <td>{detail}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="admin-empty">
                        <b>Sin cambios registrados</b>Cada ajuste que hagas en esta sección aparecerá aquí.
                    </div>
                )}
            </section>
        </>
    );
}
