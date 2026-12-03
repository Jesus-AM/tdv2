using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdv2.Infrastructure;

namespace Tdv2.Migrations;

[DbContext(typeof(Tdv2DbContext))]
[Migration("20261203190000_ProcedureUnitHistory")]
public sealed class ProcedureUnitHistory : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE public.procedimientos_ur_historial AS
        SELECT id_ur,ejercicio,cve_ur,desc_ur,id_ur_pertenece,nivel_ur,tipo_ur
        FROM public.unidades_responsables_poa WITH NO DATA;
        CREATE INDEX procedimientos_ur_historial_id ON public.procedimientos_ur_historial(id_ur,ejercicio);
        CREATE FUNCTION public.procedimientos_conservar_ur() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            INSERT INTO public.procedimientos_ur_historial VALUES
                (OLD.id_ur,OLD.ejercicio,OLD.cve_ur,OLD.desc_ur,OLD.id_ur_pertenece,OLD.nivel_ur,OLD.tipo_ur);
            RETURN NEW;
        END $$;
        CREATE TRIGGER procedimientos_conservar_ur BEFORE UPDATE ON public.unidades_responsables_poa
        FOR EACH ROW WHEN ((OLD.ejercicio,OLD.cve_ur,OLD.desc_ur,OLD.id_ur_pertenece,OLD.nivel_ur,OLD.tipo_ur)
            IS DISTINCT FROM (NEW.ejercicio,NEW.cve_ur,NEW.desc_ur,NEW.id_ur_pertenece,NEW.nivel_ur,NEW.tipo_ur))
        EXECUTE FUNCTION public.procedimientos_conservar_ur();
        CREATE VIEW public.procedimientos_ur_por_ejercicio AS
        SELECT id_ur,ejercicio,cve_ur,desc_ur,id_ur_pertenece,nivel_ur,tipo_ur,true AS es_ultima FROM public.unidades_responsables_poa
        UNION SELECT id_ur,ejercicio,cve_ur,desc_ur,id_ur_pertenece,nivel_ur,tipo_ur,false FROM public.procedimientos_ur_historial;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DO $historial$ BEGIN
            IF EXISTS (SELECT 1 FROM public.procedimientos_ur_historial) THEN
                RAISE EXCEPTION 'La reversión descartaría versiones históricas de UR.';
            END IF;
        END $historial$;
        DROP VIEW public.procedimientos_ur_por_ejercicio;
        DROP TRIGGER procedimientos_conservar_ur ON public.unidades_responsables_poa;
        DROP FUNCTION public.procedimientos_conservar_ur();
        DROP TABLE public.procedimientos_ur_historial;
        """);
}
