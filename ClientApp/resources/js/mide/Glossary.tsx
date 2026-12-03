import { Fragment, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import type { Row } from './catalog';
import { router } from '@/lib/navigation';

export function Glossary({ terms, groupFilter = false }: { terms: Row[]; groupFilter?: boolean }) {
    const [query, setQuery] = useState(''),
        [group, setGroup] = useState('');
    const search = query.trim().toLocaleLowerCase('es');
    const groups = [...new Set(terms.map((r) => r.group))];
    const list = terms.filter(
        (r) => (!group || r.group === group) && (r.name + ' ' + r.definition).toLocaleLowerCase('es').includes(search),
    );
    return (
        <div className="mide-glossary">
            <div className="mide-glossary-search">
                <input
                    type="search"
                    aria-label="Buscar en el glosario"
                    placeholder="Buscar sigla o término"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                {groupFilter && (
                    <select aria-label="Grupo" value={group} onChange={(e) => setGroup(e.target.value)}>
                        <option value="">Todos los grupos</option>
                        {groups.filter(Boolean).map((g) => (
                            <option key={g}>{g}</option>
                        ))}
                    </select>
                )}
            </div>
            {list.length === 0 && <p role="status">Ningún término coincide.</p>}
            {groups.map((g) => {
                const items = list.filter((r) => r.group === g);
                return (
                    items.length > 0 && (
                        <section key={g}>
                            <h3>{g || 'Sin grupo'}</h3>
                            <dl>
                                {items.map((r) => (
                                    <Fragment key={r.id}>
                                        <dt>{r.name}</dt>
                                        <dd>{r.definition}</dd>
                                    </Fragment>
                                ))}
                            </dl>
                        </section>
                    )
                );
            })}
        </div>
    );
}

export function GlossaryDialog({
    close,
    editPath,
    onRead,
}: {
    close: () => void;
    editPath?: string;
    onRead: (terms: Row[] | null) => void;
}) {
    const [terms, setTerms] = useState<Row[] | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        axios
            .get<Row[]>('/mide/api/glosario', { signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) {
                    setTerms(data);
                    onRead(data);
                }
            })
            .catch((e) => {
                if (controller.signal.aborted) return;
                const denied = axios.isAxiosError(e) && e.response?.status === 403;
                if (denied) onRead(null);
                setError(
                    denied
                        ? 'Tu cuenta no tiene acceso al Glosario de MIDE.'
                        : 'No fue posible consultar el glosario en este momento.',
                );
            });
        return () => controller.abort();
    }, [onRead]);
    return (
        <Dialog
            open
            onClose={close}
            maxWidth={false}
            className="mide-dialog mide-glossary-dialog"
            aria-labelledby="mide-glossary-title"
        >
            <DialogTitle id="mide-glossary-title">
                <small>Ayuda</small>Glosario de siglas y términos
                <button aria-label="Cerrar" onClick={close}>
                    ×
                </button>
            </DialogTitle>
            <DialogContent>
                {error ? (
                    <Alert severity="warning">{error}</Alert>
                ) : terms ? (
                    <Glossary terms={terms} />
                ) : (
                    <p role="status">Cargando glosario…</p>
                )}
            </DialogContent>
            <DialogActions>
                {editPath && terms && (
                    <a
                        className="mide-support-button"
                        href={editPath}
                        onClick={(e) => {
                            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                            e.preventDefault();
                            close();
                            router.visit(editPath);
                        }}
                    >
                        Editar glosario
                    </a>
                )}
                <button className="mide-primary" onClick={close}>
                    Cerrar
                </button>
            </DialogActions>
        </Dialog>
    );
}
