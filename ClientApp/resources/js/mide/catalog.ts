import type { MapData } from './traceability';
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
    reporting: MapData['reporting'];
    version: number;
    modified: Record<string, string[]>;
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
    report?: {name: string; links: string[]};
    axes?: Row[];
    document?: unknown;
    newGoal?: Row;
    newIndicator?: Row;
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

// El orden de claves de un objeto JSON no forma parte de los datos; el de una lista sí.
export function sameDocument(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const entries = Object.entries(a);
    return (
        entries.length === Object.keys(b).length &&
        entries.every(([key, value]) => Object.hasOwn(b, key) && sameDocument(value, (b as Record<string, unknown>)[key]))
    );
}

export function sameField(field: Field, a: string, b: string): boolean {
    if (a === b) return true;
    if (field.kind === 'number' && a && b) return Number(a) === Number(b);
    if (field.kind === 'multi') return sameDocument(a.split(',').sort(), b.split(',').sort());
    if (field.kind === 'sections' || field.kind === 'object') {
        try {
            return sameDocument(JSON.parse(a), JSON.parse(b));
        } catch {
            return false;
        }
    }
    return false;
}

export function changedRow(row: Row, original: Row | undefined, table: Table) {
    return (
        !original || row.id !== original.id || table.fields.some((f) => !sameField(f, row[f.key] ?? '', original[f.key] ?? ''))
    );
}

export function validField(f: Field, value: string) {
    if (!value.trim()) return !f.required;
    if (f.maxLength && value.length > f.maxLength) return false;
    if (f.kind !== 'number') return true;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return false;
    const n = Number(value);
    return (
        Number.isFinite(n) &&
        n >= (f.min ?? -Infinity) &&
        n <= (f.max ?? Infinity) &&
        (!f.step || Math.abs(n / f.step - Math.round(n / f.step)) < 1e-8)
    );
}

export function validRow(row: Row, table: Table) {
    return (
        !!row.id &&
        table.fields.every(
            (f) => validField(f, row[f.key] ?? '') && !(row.unit === '%' && f.key.startsWith('y') && Number(row[f.key]) > 100),
        )
    );
}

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
export const matches = (row: Row, text: string) =>
    Object.values(row).some((v) => v?.toLocaleLowerCase('es').includes(text.trim().toLocaleLowerCase('es')));
