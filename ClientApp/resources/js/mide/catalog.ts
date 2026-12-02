export type Row = Record<string, string>;
export type Rows = Record<string, Row[]>;
export type Field = {
    key: string;
    label: string;
    kind?: string;
    choices?: string[];
    ref?: string;
    required?: boolean;
    readOnly?: boolean;
    min?: number;
    max?: number;
    step?: number;
    maxLength?: number;
};
export type Table = {
    title: string;
    fields: Field[];
    create: boolean;
    remove: boolean;
    originalIds: string[];
};
export type Schema = Record<string, Table>;
export type View = {
    version: number;
    rows: Rows;
    events: { version: number; at: string; actor: string; detail: string }[];
};
export type Change = {
    operation: string;
    table?: string;
    id?: string;
    area?: string;
    row?: Row;
    backup?: unknown;
    updated?: Row[];
    removed?: string[];
    review?: {
        state: string;
        actions: Record<string, string>;
        fields?: Record<string, string>;
        newActions?: Row[];
        weights?: Record<string, number>;
    };
};
export type Commit = (input: Change) => Promise<boolean>;

export const groups = [
    { name: 'Revisión', tabs: [['ratificacion', 'Ratificación']] },
    {
        name: 'Política',
        tabs: [
            ['pilares', 'Pilares'],
            ['lineamientos', 'Lineamientos'],
            ['indicadoresPolitica', 'Indicadores'],
            ['accionesPolitica', 'Acciones'],
        ],
    },
    {
        name: 'Plan de Transformación Digital',
        tabs: [
            ['metas', 'Metas'],
            ['indicadoresPlan', 'Indicadores'],
            ['accionesPlan', 'Acciones'],
        ],
    },
    {
        name: 'Otros catálogos',
        tabs: [
            ['instrumentos', 'Instrumentos'],
            ['rendicion', 'Rendición de cuentas'],
            ['glosario', 'Glosario'],
            ['configuracion', 'Tablero y configuración'],
            ['priorizacion', 'Priorización'],
            ['respaldo', 'Respaldo y bitácora'],
        ],
    },
];
export const states = ['Propuesto', 'Ratificado', 'En validación'];
export const sources: Record<string, string[]> = {
    rendicion: ['unidades', 'ejes', 'lineas', 'dgesui'],
    configuracion: ['fases', 'tablero', 'textos', 'umbrales', 'marcos'],
};
export const matches = (row: Row, text: string) =>
    Object.values(row).some((v) => v?.toLocaleLowerCase('es').includes(text.trim().toLocaleLowerCase('es')));
