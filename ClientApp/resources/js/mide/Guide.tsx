import type { MouseEventHandler } from 'react';
import { Glossary } from './Glossary';
import type { Row } from './catalog';

export type GuideData = {
    pillars: number;
    guidelines: number;
    phases: string[];
    green: string;
    yellow: string;
    labels: Record<string, string>;
    terms: Row[] | null;
};

export default function Guide({
    data,
    terms,
    openGlossary,
}: {
    data: GuideData;
    terms: Row[] | null;
    openGlossary: MouseEventHandler<HTMLButtonElement>;
}) {
    const { pillars, guidelines, phases, green, yellow, labels } = data;
    const levels = [
        ['v', 'Avance de ' + green + ' % o más'],
        ['a', 'De ' + yellow + ' % a menos de ' + green + ' %'],
        ['r', 'Menos de ' + yellow + ' %'],
        ['n', 'Aún no hay valor registrado'],
        ['s', 'Hay valor, pero no meta para ese año'],
    ];
    return (
        <div className="mide-guide">
            <article className="mide-panel mide-guide-prose">
                <h2>Cómo se organiza</h2>
                <ol className="mide-guide-steps">
                    <li>
                        <div>
                            <b>Política (qué se busca).</b> {pillars} pilares y {guidelines} lineamientos. Cada lineamiento puede tener{' '}
                            <b>varios indicadores</b> (clave IP + lineamiento y, si corresponde, un sufijo). Cada uno avanza con sus <b>acciones</b> (claves AP).
                        </div>
                    </li>
                    <li>
                        <div>
                            <b>Plan de Transformación Digital (cómo y cuándo).</b> Fases → <b>metas</b> (M1…M25) →{' '}
                            <b>un indicador por meta</b> (I1…I25) → <b>acciones</b> (A1.1…).{' '}
                            {phases.length === 1
                                ? 'La fase ' + phases[0] + ' está en foco y se muestra con detalle.'
                                : phases.length > 1 &&
                                  'Las fases ' +
                                      new Intl.ListFormat('es').format(phases) +
                                      ' están en foco y se muestran con detalle.'}
                        </div>
                    </li>
                    <li>
                        <div>
                            <b>Diagnóstico (de dónde salen los datos).</b> Los resultados de cada herramienta se registran una vez y
                            alimentan solos los indicadores ligados.
                        </div>
                    </li>
                    <li>
                        <div>
                            <b>Rendición de cuentas (a quién se reporta).</b> PIDE, POA y DGESUI toman los mismos indicadores; no se
                            vuelve a capturar.
                        </div>
                    </li>
                </ol>
                <h3>Ratificación</h3>
                <p>
                    Cada meta e indicador tiene un estatus: <span className="mide-guide-tag">Propuesto</span>,{' '}
                    <span className="mide-guide-tag ratified">Ratificado</span> o{' '}
                    <span className="mide-guide-tag">En validación</span>. Lo que está en validación no cuenta en los avances. La
                    acción A5.4 calcula sola el porcentaje ratificado de las fases en foco. El estatus se cambia en Administración ›
                    Ratificación.
                </p>
                <h3>Indicadores, acciones y pesos</h3>
                <p>
                    Cada acción tiene un <b>peso</b>: el porcentaje del indicador que aporta según su importancia. Los pesos de un
                    indicador suman 100 %. El cumplimiento del indicador es la suma de (peso × avance de cada acción); una acción sin
                    avance aporta 0. Los pesos se ajustan con «Pesos y acciones».
                </p>
                <h3>Fundamentación metodológica</h3>
                <p>La herramienta conserva los textos del Anexo 3 (Política y Plan) y ordena su medición con estos referentes:</p>
                <ul>
                    <li>
                        <b>Metodología de Marco Lógico y Matriz de Indicadores para Resultados (SHCP, CONEVAL).</b> Método rector:
                        cada acción (actividad) produce un componente (meta del Plan o lineamiento), los componentes logran el
                        propósito y este contribuye al fin. Cada nivel tiene indicador, línea base, meta, medio de verificación y
                        supuestos. Ver{' '}
                        <span role="link" aria-disabled="true" className="mide-guide-pending">
                            Matriz de indicadores
                        </span>
                        .
                    </li>
                    <li>
                        <b>Criterios SMART.</b> Cada indicador y cada acción se revisan: específico, medible, alcanzable (con línea
                        base), relevante, temporal y, además, verificable (medio de verificación y responsable).
                    </li>
                    <li>
                        <b>Marco de Políticas de Gobierno Digital de la OCDE (2020).</b> Taxonomía de seis dimensiones para no medir
                        solo proyectos entregados: diseño digital, sector basado en datos, gobierno como plataforma, apertura por
                        defecto, enfoque en las personas usuarias y proactividad.
                    </li>
                    <li>
                        <b>Criterios de evaluación OCDE-CAD (2019).</b> Rúbrica anual por indicador: pertinencia, coherencia,
                        eficacia, eficiencia, impacto y sostenibilidad.
                    </li>
                </ul>
                <p>
                    También se distingue el tipo de medición de cada acción: <b>actividad</b> (lo que se hace), <b>producto</b> (lo
                    que se entrega) y <b>resultado</b> (el cambio que produce). Lo deseable es que cada indicador tenga al menos una
                    acción de resultado.
                </p>
                <p className="mide-guide-references">
                    Referencias: SHCP,{' '}
                    <a href="https://www.gob.mx/cms/uploads/attachment/file/154437/Guia_MIR.pdf" target="_blank" rel="noopener">
                        Guía para el diseño de la Matriz de Indicadores para Resultados
                    </a>{' '}
                    · CONEVAL,{' '}
                    <a
                        href="https://www.coneval.org.mx/rw/resource/coneval/eval_mon/normatividad_matriz/10_Guia_para_la_construccion_MIR.pdf"
                        target="_blank"
                        rel="noopener"
                    >
                        Guía para la elaboración de la MIR
                    </a>{' '}
                    · OCDE,{' '}
                    <a
                        href="https://www.oecd.org/en/publications/the-oecd-digital-government-policy-framework_f64fed2a-en.html"
                        target="_blank"
                        rel="noopener"
                    >
                        The OECD Digital Government Policy Framework
                    </a>{' '}
                    (2020) · OCDE,{' '}
                    <a
                        href="https://www.oecd.org/en/publications/government-at-a-glance-2025_0efd0bcd-en/full-report/methodology-for-the-oecd-digital-government-index_e48d5180.html"
                        target="_blank"
                        rel="noopener"
                    >
                        Metodología del Digital Government Index
                    </a>{' '}
                    (2025) · OCDE-CAD,{' '}
                    <a
                        href="https://www.oecd.org/en/publications/applying-evaluation-criteria-thoughtfully_543e84ed-en.html"
                        target="_blank"
                        rel="noopener"
                    >
                        Applying Evaluation Criteria Thoughtfully
                    </a>{' '}
                    (2021).
                </p>
                <h3>Cómo registrar un avance</h3>
                <ol className="mide-guide-steps">
                    <li>
                        <div>
                            En <b>Seguimiento</b>, elige el nivel y la acción.
                        </div>
                    </li>
                    <li>
                        <div>Registra año, fecha, valor y evidencia (los porcentajes de 0 a 100).</div>
                    </li>
                    <li>
                        <div>Revisa la vista previa del semáforo y guarda.</div>
                    </li>
                </ol>
                <p>
                    Si la acción viene de un instrumento, registra el corte en <b>Diagnóstico › Registrar corte</b> con los valores
                    tal como aparecen en la herramienta.
                </p>
                <h3>Cómo se calcula</h3>
                <p>
                    <b>Meta aplicable:</b> la del año del corte; si no hay, la de cierre.
                </p>
                <div className="mide-guide-formula">
                    <b>Ascendente:</b> avance = valor ÷ meta
                </div>
                <div className="mide-guide-formula">
                    <b>Descendente:</b> avance = meta ÷ valor
                </div>
                <div className="mide-guide-formula">
                    <b>Entregable:</b> 1 si se cumplió, 0 si no
                </div>
                <p>El avance se acota entre 0 % y 100 %. Los promedios usan solo indicadores con medición.</p>
                <h3>Medir una sola vez</h3>
                <p>
                    Cuando una acción de la Política mide lo mismo que una del Plan, se captura en el Plan y la Política toma el valor
                    («vía A7.1»). Las acciones de un instrumento se leen del último corte. La ficha de cada acción muestra «Dónde se
                    reporta».
                </p>
                {terms && (
                    <>
                        <h3>Glosario de siglas y términos</h3>
                        <Glossary terms={terms} />
                    </>
                )}
            </article>
            <div className="mide-guide-aside">
                <section className="mide-panel">
                    <h2>Clasificación del avance</h2>
                    <p>El semáforo clasifica el avance (valor frente a meta). Los nombres y umbrales se ajustan en Administración.</p>
                    <div className="mide-table-scroll">
                        <table aria-label="Clasificación del avance">
                            <tbody>
                                {levels.map(([k, text]) => (
                                    <tr key={k}>
                                        <td>
                                            <span className="mide-guide-level" data-level={k}>
                                                {labels[k]}
                                            </span>
                                        </td>
                                        <td>{text}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
                <section className="mide-panel">
                    <h2>Quién puede hacer qué</h2>
                    <dl>
                        <dt>Consulta</dt>
                        <dd>Ve tableros, fichas e informes.</dd>
                        <dt>Colaboración</dt>
                        <dd>Registra avances, cortes de diagnóstico, actividades y metas POA; emite informes.</dd>
                        <dt>Administración</dt>
                        <dd>
                            Modifica metas, indicadores, acciones y pesos, ratificación, instrumentos, tablero, rendición de cuentas y
                            textos. Cada cambio queda en la bitácora.
                        </dd>
                    </dl>
                    <p>
                        En esta etapa, el Supervisor consulta los módulos que tiene asignados en MIDE. El Administrador con
                        Administración asignada puede guardar cambios.
                    </p>
                </section>
                <section className="mide-panel">
                    <h2>Exportar</h2>
                    <p>La exportación de la matriz y del historial en CSV está pendiente de habilitación.</p>
                </section>
                <section className="mide-panel">
                    <h2>Glosario</h2>
                    {terms ? (
                        <>
                            <p>{terms.length} siglas y términos explicados.</p>
                            <button className="mide-support-button" aria-haspopup="dialog" onClick={openGlossary}>
                                Abrir glosario
                            </button>
                        </>
                    ) : (
                        <p>La consulta de términos requiere el módulo Glosario.</p>
                    )}
                </section>
                <section className="mide-panel">
                    <h2>Identidad</h2>
                    <p>Manual Institucional de Identidad Gráfica 2026: Noto Sans, azul #213455, amarillo #F0BD10 y gris #DADADA.</p>
                </section>
            </div>
        </div>
    );
}
