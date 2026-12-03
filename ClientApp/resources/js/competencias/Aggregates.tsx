import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Autocomplete, Button, MenuItem, TextField } from '@mui/material';
import { router } from '@/lib/navigation';
import { base, levels, percent } from './types';
import type { Aggregates, Distribution, KnowledgeMean, OutsideCounts, Recommendation, Summary, Unit, UnitSummary } from './types';

const unitName = (unit: Pick<Unit, 'code' | 'description'>) => unit.description ? `${unit.code} - ${unit.description}` : unit.code;

export function Recommendations({ values }: { values: Recommendation[] }) {
    return <div className="cd-recommendations">{values.map((r, i) => <Alert key={i} severity={r.kind}><strong>{r.title}</strong><p>{r.text}</p></Alert>)}</div>;
}
const knowledgeTitle = 'Conocimientos digitales generales';
const progressKnowledgeTitle = 'Puntaje promedio de conocimientos digitales';
const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
function progressScore(s: Summary) {
    if (s.knowledge?.score != null) return `${decimal.format(s.knowledge.score)} / 100`;
    return s.completed == null ? missingMetric(s) : <Dash reason="Sin encuestas finalizadas con puntaje de conocimientos digitales" />;
}
function missingMaturity(s: Summary) {
    return s.completed == null ? missingMetric(s) : <Dash reason="Sin encuestas finalizadas con puntaje del puesto" />;
}
function KnowledgeScore({ value }: { value?: KnowledgeMean | null }) {
    if (!value) return <>No disponible</>;
    return <>{value.score === null ? 'Sin puntuación' : percent(value.score)}
        {value.historical > 0 && <small className="cd-parent">Personas evaluadas: {value.evaluated}. Informes anteriores sin este cálculo: {value.historical}.</small>}</>;
}
const missingMetric = (s: Summary) => s.populationProblem === 'integrity' || s.populationProblem === 'correspondence' ? 'Pendiente' : 'No disponible';
function surveyCount(s: Summary, key: 'completed' | 'inProgress') {
    return s[key] ?? (key === 'completed' ? s.confirmedCompleted : s.confirmedInProgress) ?? missingMetric(s);
}
function Dash({ reason }: { reason: string }) {
    return <span title={reason}><span aria-hidden="true">—</span><span className="cd-sr-only">{reason}</span></span>;
}
const participation = (s: Summary) => s.target === 0 ? <Dash reason="Sin población" /> : s.participation != null ? `${decimal.format(s.participation)} %`
    : missingMetric(s);
function ProgressMetrics({ s }: { s: Summary }) {
    const outside = s.outside;
    return <>
        <td data-label="Madurez del puesto">{s.maturity != null ? <Score value={s.maturity} /> : missingMaturity(s)}</td>
        <td data-label={progressKnowledgeTitle}>{progressScore(s)}</td>
        <td data-label={outsideTitle}>{outside ? outside.basic + outside.intermediate + outside.advanced : missingMetric(s)}</td>
    </>;
}
export function Kpis({ value, results = false }: { value: Summary; results?: boolean }) {
    const items: [string, ReactNode][] = results ? [['Puntaje del puesto', value.maturity === null ? 'Sin puntuación' : percent(value.maturity)], ['Encuestas finalizadas', value.completed], ['Unidades participantes', value.participatingUnits]]
        : [['Personas que deben responder', value.target ?? missingMetric(value)], ['Encuestas finalizadas', surveyCount(value, 'completed')], ['Encuestas en curso', surveyCount(value, 'inProgress')], ['Personas sin iniciar', value.notStarted ?? missingMetric(value)], ['Porcentaje de avance', participation(value)]];
    return <><div className="cd-kpis">{items.map(([label, text]) => <section className="cd-card" key={label}><span>{label}</span><strong>{text}</strong></section>)}
        {results && <section className="cd-card"><span>{knowledgeTitle}</span><strong><KnowledgeScore value={value.knowledge} /></strong></section>}</div>
        {!results && <section className="cd-card"><h2>{progressKnowledgeTitle}</h2><strong>{progressScore(value)}</strong>
            {value.knowledge && <p>Calculado con {value.knowledge.evaluated} encuestas finalizadas con puntaje</p>}</section>}</>;
}
function outsideLevels(counts?: OutsideCounts | null) {
    if (!counts) return 'No disponible';
    return `Básico: ${counts.basic} · Intermedio: ${counts.intermediate} · Avanzado: ${counts.advanced}`;
}
const outsideTitle = 'Respuestas fuera de las funciones del puesto';
function OutsideDistribution({ counts }: { counts?: OutsideCounts | null }) {
    const values = counts && [counts.basic, counts.intermediate, counts.advanced];
    const total = values?.reduce((sum, value) => sum + value, 0) ?? 0;
    return <section className="cd-card"><h2>{outsideTitle}</h2>
        <p>Cada respuesta se incluye una vez en conocimientos digitales generales y queda fuera del puntaje del puesto. Una persona puede declarar varias habilidades.</p>
        {values ? <div className="cd-kpis">{values.map((n, i) => <div key={i}><span>{levels[i + 1]}</span><strong>{n}</strong>
            {total > 0 && <span className="cd-bar" aria-hidden="true"><i style={{ width: `${100 * n / total}%` }} /></span>}</div>)}</div> : <p>No disponible</p>}
    </section>;
}
export function DistributionTable({ rows, title, tools = false }: { rows: Distribution[]; title: string; tools?: boolean }) {
    return <section className="cd-card"><h2>{title}</h2><div className="cd-table-scroll" tabIndex={0} role="region" aria-label={title}><table><thead><tr><th scope="col">{title}</th><th scope="col">Puntaje del puesto</th><th scope="col">{knowledgeTitle}</th><th scope="col">{tools ? 'Respuestas evaluadas del puesto' : 'Personas evaluadas en el puesto'}</th>{levels.map(l => <th scope="col" key={l}>{l}</th>)}<th scope="col">{tools ? 'No aplica' : 'Sin índice aplicable'}</th>{tools && <th scope="col">No utiliza</th>}<th scope="col">{outsideTitle}</th></tr></thead><tbody>
        {rows.map(r => <tr key={r.id}><th scope="row">{r.name}</th><td><Score value={r.score} /></td><td><KnowledgeScore value={r.knowledge} /></td><td>{r.count}</td>{r.levels.map((n, i) => <td key={i}>{n}</td>)}<td>{tools ? r.notApplicable : r.withoutScore}</td>{tools && <td>{r.notUsed}</td>}<td>{outsideLevels(r.outside)}</td></tr>)}
    </tbody></table></div></section>;
}
export function Score({ value }: { value: number | null }) { return <div className="cd-score"><span>{value === null ? 'Sin índice' : percent(value)}</span>{value !== null && <span className="cd-bar" aria-hidden="true"><i style={{ width: `${Math.min(value, 100)}%` }} /></span>}</div>; }
export default function AggregateView({ initial, results }: { initial: Aggregates; results: boolean }) {
    const data = initial;
    const query = new URLSearchParams(window.location.search);
    const rootQuery = query.get('root');
    const contextRoot = (id: string) => data.options.some(u => u.id === id) || data.roots.some(u => u.id === id);
    const defaultRoot = rootQuery && contextRoot(rootQuery) ? rootQuery : !data.institutional && data.roots.length === 1 ? data.roots[0].id : data.selectedUnit;
    const [root, setRoot] = useState(defaultRoot || (!data.institutional && data.roots.length === 1 ? data.roots[0].id : ''));
    const [area, setArea] = useState(data.selectedUnit && data.selectedUnit !== defaultRoot ? data.selectedUnit : '');
    const [level, setLevel] = useState(data.selectedLevel?.toString() || '');
    const [search, setSearch] = useState('');
    const [position, setPosition] = useState(data.selectedPosition || '');
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set(data.units.map(u => u.id)));
    const within = (id: string, ancestor: string) => { const seen = new Set<string>(); let current = data.options.find(u => u.id === id); if (current?.ancestors?.includes(ancestor)) return true; while (current && !seen.has(current.id)) { if (current.id === ancestor) return true; seen.add(current.id); current = data.options.find(u => u.id === current!.parent); } return false; };
    const roots = data.institutional ? data.options.filter(u => !level || u.level === Number(level)) : data.roots.filter(r => data.options.some(u => u.id === r.id));
    const descendants = root ? data.options.filter(u => u.id !== root && within(u.id, root)) : !data.institutional ? data.options : [];
    const apply = () => { const params = new URLSearchParams(); if (data.options.some(u => u.id === (area || root))) params.set('unit', area || root); if (root && area && contextRoot(root)) params.set('root', root); if (level) params.set('level', level); if (results && position) params.set('position', position); router.visit(`${base}/${results ? 'resultados-generales' : 'avance-dependencia'}?${params}`); };
    const exportQuery = new URLSearchParams(); if (data.selectedUnit) exportQuery.set('unit', data.selectedUnit); if (data.selectedLevel !== null) exportQuery.set('level', String(data.selectedLevel)); if (data.selectedPosition) exportQuery.set('position', data.selectedPosition);
    const tree = useMemo(() => {
        const list: { row: UnitSummary; depth: number }[] = []; const seen = new Set<string>();
        const visit = (row: UnitSummary, depth: number) => { if (seen.has(row.id)) return; seen.add(row.id); list.push({ row, depth }); if (expanded.has(row.id) || search) data.units.filter(c => c.parent === row.id).forEach(c => visit(c, depth + 1)); };
        data.units.filter(r => !data.units.some(p => p.id === r.parent)).forEach(r => visit(r, 0));
        return list.filter(({ row }) => !search || `${row.code} ${row.name}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    }, [data, expanded, search]);
    const parentName = (id: string | null, fallback = 'Área no disponible') => { const parent = data.options.find(u => u.id === id); return parent ? unitName(parent) : fallback; };
    const context = data.selectedUnit ? data.options.find(u => u.id === data.selectedUnit) : null;
    return <>
        <section className="cd-card">{!data.institutional && <span className="cd-eyebrow">Unidades autorizadas por responsabilidad vigente</span>}<h2>{context ? unitName(context) : data.institutional ? 'Todas las unidades autorizadas' : data.roots.map(unitName).join(' · ')}</h2>
            {!data.institutional && data.roots.length === 1 && <p>Contexto principal: <strong>{unitName(data.roots[0])}</strong></p>}
            <div className="cd-filters">
                {data.institutional && <TextField className="cd-level-filter" select label="Nivel de UR" value={level} onChange={e => { setLevel(e.target.value); setRoot(''); setArea(''); }}>{data.levels.map(l => <MenuItem value={l} key={l}>{l}</MenuItem>)}</TextField>}
                {(data.institutional || roots.length > 1) && <Autocomplete options={roots} value={roots.find(u => u.id === root) || null} getOptionLabel={unitName} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, u) => { setRoot(u?.id || ''); setArea(''); }} renderInput={p => <TextField {...p} label={data.institutional ? 'Unidad responsable' : 'Contexto de responsabilidad'} placeholder="Buscar por clave o nombre" />} />}
                {descendants.length > 0 && <Autocomplete options={descendants} value={descendants.find(u => u.id === area) || null} getOptionLabel={unitName} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, u) => { setArea(u?.id || ''); if (u && data.institutional) setLevel(String(u.level)); }} renderOption={(props, u) => <li {...props} key={u.id}><span>{unitName(u)}<small className="cd-parent">Depende de {u.parentName || parentName(u.parent)}</small></span></li>} renderInput={p => <TextField {...p} label="Unidad dependiente" placeholder="Toda la dependencia" />} />}
                {results && <TextField select label="Perfil laboral" value={position} onChange={e => setPosition(e.target.value)}><MenuItem value="">Todos los perfiles</MenuItem>{data.positionOptions.map(p => <MenuItem value={p} key={p}>{p}</MenuItem>)}</TextField>}<Button variant="contained" onClick={apply}>Aplicar filtros</Button><Button onClick={() => router.visit(`${base}/${results ? 'resultados-generales' : 'avance-dependencia'}`)}>Restablecer filtros</Button>
            </div>
            {data.selectedPosition && <p>Perfil laboral: <strong>{data.selectedPosition}</strong>.</p>}
        </section>
        <Kpis value={data.summary} results={results} />
        {!!data.summary.unlocatedPeople && <Alert severity="info">Personas incluidas únicamente en el total institucional por falta de adscripción identificable: {data.summary.unlocatedPeople}.</Alert>}
        {data.summary.populationProblem === 'correspondence' && <Alert severity="warning">El total de usuarios con acceso está comprobado. Algunos estados de encuesta están pendientes de correspondencia.</Alert>}
        {data.summary.registered && <section className="cd-card"><h2>Encuestas registradas</h2><p>{data.summary.registered.stored} encuestas almacenadas en las unidades consultadas. Hay {data.summary.registered.completed} finalizadas, {data.summary.registered.inProgress} en curso y {data.summary.registered.withoutCapture} sin captura. Se agrupan por la unidad guardada en la encuesta. Su pertenencia a la población vigente todavía no está certificada; estos conteos no determinan el porcentaje de avance.</p></section>}
        {!results && (data.summary.populationAvailable === false ? <Alert severity="warning">{data.summary.populationProblem === 'integrity' ? 'Las cifras comprobadas siguen visibles. El porcentaje está pendiente porque hay una incidencia que puede cambiar la población de esta rama.' : 'No fue posible comprobar la población y su adscripción. Inténtalo de nuevo más tarde.'}</Alert> : <section className="cd-card"><h2>Porcentaje de avance y madurez</h2><p>La población incluye a las personas con acceso vigente a Competencias digitales, aunque todavía no hayan ingresado. «En curso» requiere datos capturados; aceptar el aviso por sí solo no cuenta como inicio.</p>{data.summary.target === 0 && <p>No hay personas que deban responder dentro del conjunto consultado.</p>}<p>Madurez correspondiente a las funciones del puesto: <strong>{data.summary.maturity === null ? missingMaturity(data.summary) : percent(data.summary.maturity)}</strong>. El porcentaje de avance mide envíos cerrados; la madurez mide competencias.</p></section>)}
        <OutsideDistribution counts={data.summary.outside} />
        {data.summary.completed === 0 && <Alert severity="info">No hay encuestas finalizadas en el conjunto consultado. Los resultados se mostrarán cuando existan respuestas definitivas.</Alert>}
        {results && <><section className="cd-card"><h2>Personas por nivel de competencia del puesto</h2><div className="cd-kpis">{levels.map((l, i) => <div key={l}><strong>{data.competenceLevels[i]}</strong><span>{l}</span></div>)}</div><Button href={`${base}/api/resultados/descarga?${exportQuery}`} variant="outlined">Descargar resultados agregados</Button></section><DistributionTable rows={data.blocks} title="Resultados por bloque" /></>}
        <section className="cd-card"><div className="cd-section-title"><h2>{results ? 'Comparación entre unidades' : 'Detalle por unidad'}</h2><TextField size="small" label="Buscar área por clave o nombre" value={search} onChange={e => setSearch(e.target.value)} /></div><p>Las cifras incluyen a las personas de esta unidad y de sus áreas dependientes.</p><p className="cd-muted">El total cuenta personas únicas; no suma filas de unidades superiores y dependientes.</p>
            <div className={results ? 'cd-participation-table' : 'cd-participation-table cd-unit-detail'} tabIndex={0} role="region" aria-label="Detalle jerárquico de unidades"><table><thead><tr><th scope="col">Unidad responsable</th>{!results && <th scope="col">Personas que deben responder</th>}<th scope="col">Finalizadas</th>{!results && <><th scope="col">En curso</th><th scope="col">Sin iniciar</th><th scope="col">Porcentaje de avance</th></>}<th scope="col">Madurez del puesto</th><th scope="col">{results ? knowledgeTitle : progressKnowledgeTitle}</th><th scope="col">{outsideTitle}</th></tr></thead><tbody>{tree.map(({ row: r, depth }) => <tr key={r.id}><th scope="row" style={{ paddingLeft: 12 + Math.min(depth, 4) * 12 }}>
                {data.units.some(c => c.parent === r.id) && <button className="cd-expand" aria-expanded={expanded.has(r.id)} aria-label={`${expanded.has(r.id) ? 'Contraer' : 'Expandir'} ${r.name}`} onClick={() => setExpanded(prev => { const next = new Set(prev); if (next.has(r.id)) next.delete(r.id); else next.add(r.id); return next; })}>{expanded.has(r.id) ? '−' : '+'}</button>}{unitName({ code: r.code, description: r.name })}{r.parentName && <small className="cd-parent">Depende de {r.parentName}</small>}
                {!results && r.summary.populationProblem === 'integrity' && <small className="cd-parent">Adscripción o identidad pendiente en esta rama. Los conteos visibles de encuestas incluyen los casos confirmados.</small>}
                {!results && r.summary.populationProblem === 'correspondence' && <small className="cd-parent">Hay encuestas pendientes de identificar en esta rama. Las cifras visibles incluyen los casos confirmados.</small>}
                </th>
                {!results && <td data-label="Personas que deben responder">{r.summary.target ?? missingMetric(r.summary)}</td>}
                <td data-label="Finalizadas">{surveyCount(r.summary, 'completed')}</td>
                {results ? <>
                    <td data-label="Madurez del puesto">{r.summary.maturity === null ? 'Sin datos evaluables' : <Score value={r.summary.maturity} />}</td>
                    <td data-label={knowledgeTitle}><KnowledgeScore value={r.summary.knowledge} /></td>
                    <td data-label={outsideTitle}>{outsideLevels(r.summary.outside)}</td>
                </> : <>
                    <td data-label="En curso">{surveyCount(r.summary, 'inProgress')}</td>
                    <td data-label="Sin iniciar">{r.summary.notStarted ?? missingMetric(r.summary)}</td>
                    <td data-label="Porcentaje de avance">{participation(r.summary)}</td>
                    <ProgressMetrics s={r.summary} />
                </>}
            </tr>)}</tbody></table></div>{tree.length === 0 && <p>No hay unidades que coincidan con la búsqueda.</p>}
        </section>
        {results && <><DistributionTable rows={data.positions} title="Resultados por perfil laboral" /><DistributionTable rows={data.tools} tools title="Resultados por herramienta o tema" /><section className="cd-card"><h2>Recomendaciones del conjunto consultado</h2><Recommendations values={data.recommendations} /></section></>}
    </>;
}
