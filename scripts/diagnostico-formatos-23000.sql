BEGIN TRANSACTION READ ONLY;

-- pgAdmin y psql. El cursor permite elegir la fuente disponible sin DDL ni tablas temporales.
DO $consulta$
DECLARE
    salida refcursor := 'rama_procedimientos_23000';
    catalogo regclass := coalesce(to_regclass('public.procedimientos_ur_por_ejercicio'),
                                  'public.unidades_responsables_poa'::regclass);
BEGIN
OPEN salida FOR EXECUTE format($sql$
WITH RECURSIVE catalogo AS (
    SELECT ejercicio, id_ur, cve_ur, id_ur_pertenece
    FROM %s
), rama(ejercicio,id_ur) AS (
    SELECT ejercicio,id_ur FROM catalogo WHERE cve_ur = '23000'
    UNION
    SELECT hija.ejercicio,hija.id_ur
    FROM rama r JOIN catalogo hija
      ON hija.ejercicio = r.ejercicio AND hija.id_ur_pertenece = r.id_ur
), envios AS (
    SELECT id_ur,etapa,enviado_en FROM public.formato_envios_etapas
    UNION ALL
    SELECT id_ur,NULL,enviado_en FROM public.formatos_ur WHERE enviado_en IS NOT NULL
)
SELECT DISTINCT u.cve_ur, r.ejercicio, r.id_ur,
       f.id AS formato_id, f.ejercicio AS formato_ejercicio, f.porcentaje AS avance_guardado,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('etapa',coalesce(e.etapa::text,'histórico'),
                                 'fecha',e.enviado_en) ORDER BY e.enviado_en,e.etapa)
                 FROM envios e WHERE e.id_ur = f.id_ur),'[]'::jsonb) AS envios
FROM rama r JOIN catalogo u USING(ejercicio,id_ur)
LEFT JOIN public.formatos_ur f ON f.id_ur = r.id_ur
ORDER BY u.cve_ur,r.ejercicio,r.id_ur
$sql$, catalogo);
END $consulta$;

FETCH ALL FROM rama_procedimientos_23000;
COMMIT;
