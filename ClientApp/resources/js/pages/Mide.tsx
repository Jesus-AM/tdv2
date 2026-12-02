import { Fragment, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import Guide, { type GuideData } from '@/mide/Guide';
import { Glossary, GlossaryDialog } from '@/mide/Glossary';
import {
    DashboardOutlined,
    Timeline,
    LayersOutlined,
    ShareOutlined,
    TableChartOutlined,
    AssignmentOutlined,
    AccountBalanceOutlined,
    EditNote,
    DescriptionOutlined,
    HelpOutlined,
    MenuBookOutlined,
    SettingsOutlined,
} from '@mui/icons-material';
import AccountMenu from '@/Components/AccountMenu';
import { Head, usePage } from '@/lib/navigation';
import Administration from '@/mide/Administration';
import type { Row, Schema, View } from '@/mide/catalog';
import '../../css/mide.css';
import '../../css/mide-administration.css';

type Module = { key: string; name: string; path: string; enabled: boolean };
type MidePage = {
    canEdit: boolean;
    name: string;
    navigation: Module[];
} & (
    | { module: 'administracion'; content: { schema: Schema; view: View } }
    | { module: 'guia'; content: GuideData }
    | { module: 'glosario'; content: Row[] }
);

const icons = {
    tablero: DashboardOutlined,
    plan: Timeline,
    politica: LayersOutlined,
    mapa: ShareOutlined,
    matriz: TableChartOutlined,
    diagnostico: AssignmentOutlined,
    rendicion: AccountBalanceOutlined,
    seguimiento: EditNote,
    informes: DescriptionOutlined,
    guia: HelpOutlined,
    glosario: MenuBookOutlined,
    administracion: SettingsOutlined,
};
function group(key: string) {
    if (['plan', 'politica', 'mapa', 'matriz', 'diagnostico'].includes(key)) return 'Marco y ejecución';
    if (['rendicion', 'seguimiento', 'informes'].includes(key)) return 'Reporte';
    return key === 'tablero' ? '' : 'Apoyo';
}
export default function Mide() {
    const { props } = usePage();
    const page = props.mide as MidePage;
    return <ModulePage key={page.module} page={page} />;
}
function ModulePage({ page }: { page: MidePage }) {
    const [open, setOpen] = useState(false);
    const toggle = useRef<HTMLButtonElement>(null);
    const glossary = page.navigation.find((m) => m.key === 'glosario');
    const editPath = page.canEdit ? page.navigation.find((m) => m.key === 'administracion')!.path + '?pestana=glosario' : undefined;
    const [guideTerms, setGuideTerms] = useState<Row[] | null>(page.module === 'guia' ? page.content.terms : null);
    const [showGlossary, setShowGlossary] = useState(false);
    const trigger = useRef<{ element: HTMLElement; top: number } | null>(null);
    function openGlossary(e: MouseEvent<HTMLElement>) {
        trigger.current = { element: e.currentTarget, top: window.scrollY };
        setShowGlossary(true);
    }
    function closeGlossary() {
        setShowGlossary(false);
        const origin = trigger.current;
        requestAnimationFrame(() => {
            if (origin?.element.isConnected) {
                origin.element.focus({ preventScroll: true });
                window.scrollTo({ top: origin.top, behavior: 'instant' });
            }
        });
    }
    return (
        <div className="mide-site">
            <Head title={page.name + ' · MIDE'} />
            <a href="#mide-main" className="mide-skip">
                Ir al contenido
            </a>
            <aside
                className="mide-side"
                data-open={open}
                onKeyDown={(e) => {
                    if (e.key === 'Escape' && open) {
                        setOpen(false);
                        toggle.current?.focus();
                    }
                }}
            >
                <div className="mide-brand">
                    <a href="/" aria-label="Portada de Transformación Digital">
                        <img src="/images/logos/transformacion-digital-blanco.svg" alt="Transformación Digital UACJ" />
                    </a>
                    <button
                        ref={toggle}
                        className="mide-menu-toggle"
                        aria-controls="mide-menu"
                        aria-expanded={open}
                        onClick={() => setOpen(!open)}
                    >
                        Menú
                    </button>
                </div>
                <div id="mide-menu">
                    <nav aria-label="Módulos de MIDE">
                        {page.navigation.map((m, index, modules) => {
                            const heading = group(m.key),
                                Icon = icons[m.key as keyof typeof icons];
                            return (
                                <Fragment key={m.key}>
                                    {heading && (!index || heading !== group(modules[index - 1].key)) && <h2>{heading}</h2>}
                                    {m.enabled ? (
                                        <a
                                            href={m.path}
                                            aria-haspopup={page.module === 'guia' && m.key === 'glosario' ? 'dialog' : undefined}
                                            aria-current={page.module === m.key ? 'page' : undefined}
                                            onClick={(e) => {
                                                if (
                                                    page.module === 'guia' &&
                                                    m.key === 'glosario' &&
                                                    !e.ctrlKey &&
                                                    !e.metaKey &&
                                                    !e.shiftKey &&
                                                    !e.altKey
                                                ) {
                                                    e.preventDefault();
                                                    openGlossary(e);
                                                }
                                            }}
                                        >
                                            <Icon />
                                            {m.name}
                                        </a>
                                    ) : (
                                        <button disabled data-path={m.path}>
                                            <Icon />
                                            {m.name}
                                        </button>
                                    )}
                                </Fragment>
                            );
                        })}
                    </nav>
                    <div className="mide-account">
                        <a href="/accesos">Mi espacio</a>
                        <AccountMenu includeNameInLabel />
                    </div>
                </div>
            </aside>
            <main id="mide-main" tabIndex={-1}>
                <header className="mide-heading">
                    <div>
                        <h1>{page.name}</h1>
                        <p>
                            {page.module === 'guia'
                                ? 'Cómo está organizada la herramienta y cómo se calcula el avance.'
                                : page.module === 'glosario'
                                  ? 'Siglas y términos de la Política y del Plan de Transformación Digital.'
                                  : page.canEdit
                                    ? 'Aquí se hacen todas las altas, bajas y cambios: indicadores y acciones de la Política; metas, indicadores y acciones del Plan; pesos, responsables, estatus de ratificación y catálogos.'
                                    : 'Consulta de la Política y del Plan de Transformación Digital. Puedes revisar sus indicadores, acciones, pesos, responsables, estatus de ratificación y catálogos.'}
                        </p>
                    </div>
                    {glossary && page.module !== 'glosario' && (
                        <button className="mide-support-button" aria-haspopup="dialog" onClick={openGlossary}>
                            Glosario
                        </button>
                    )}
                </header>
                {page.module === 'administracion' && (
                    <Administration schema={page.content.schema} initial={page.content.view} canEdit={page.canEdit} />
                )}
                {page.module === 'guia' && <Guide data={page.content} terms={guideTerms} openGlossary={openGlossary} />}
                {page.module === 'glosario' && (
                    <section className="mide-panel">
                        <Glossary terms={page.content} groupFilter />
                    </section>
                )}
                {showGlossary && <GlossaryDialog close={closeGlossary} editPath={editPath} onRead={setGuideTerms} />}
            </main>
        </div>
    );
}
