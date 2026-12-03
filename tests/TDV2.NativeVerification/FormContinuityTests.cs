using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Npgsql;
using Microsoft.Extensions.DependencyInjection;
using Tdv2.Domain;
using Tdv2.Services;

namespace Tdv2.NativeVerification;

internal static partial class NativeTests
{
    internal static async Task ContinuityFixture(NativeDatabase db, string step)
    {
        switch (step)
        {
            case "2026":
                await db.Sql("""
                    UPDATE configuracion_procesos SET niveles=ARRAY[2,3,4];
                    UPDATE unidades_responsables_poa SET cve_ur=CASE id_ur WHEN 'A' THEN '23000' WHEN 'A3' THEN '02310' ELSE '02311' END
                    WHERE id_ur IN ('A','A3','A4');
                    TRUNCATE procedimientos_ur_historial;
                    """);
                break;
            case "2027":
                await db.Sql("""
                    UPDATE unidades_responsables_poa SET presente=false;
                    INSERT INTO unidades_responsables_poa(id_ur,ejercicio,cve_ur,desc_ur,num_empleado,id_ur_pertenece,nivel_ur,estatus_ur,presente)
                    SELECT id_ur||'b',2027,cve_ur,desc_ur,num_empleado,id_ur_pertenece||'b',nivel_ur,estatus_ur,true
                    FROM unidades_responsables_poa WHERE ejercicio=2026;
                    UPDATE fixture_users SET "ID_UR"='A4b' WHERE usuario_id=20;
                    """);
                break;
            case "retiro": await db.Sql("UPDATE unidades_responsables_poa SET presente=false WHERE cve_ur='02311' AND ejercicio=(SELECT max(ejercicio) FROM unidades_responsables_poa)"); break;
            case "regreso": await db.Sql("UPDATE unidades_responsables_poa SET presente=true WHERE cve_ur='02311' AND ejercicio=(SELECT max(ejercicio) FROM unidades_responsables_poa)"); break;
            case "otra": await db.Sql("UPDATE fixture_users SET num_empleado='0003', \"ID_UR\"='Bb' WHERE usuario_id=20"); break;
            default: throw new ArgumentException(nameof(step));
        }
        if (step != "otra")
            await db.Sql("""
                INSERT INTO sincronizaciones_institucionales(resumen,completada_en)
                SELECT jsonb_build_object('ejercicio',max(ejercicio),'unidades',count(*),'comprobacion',false),timezone('UTC',clock_timestamp())
                FROM unidades_responsables_poa WHERE presente;
                INSERT INTO sincronizacion_catalogos(fuente,registros,completada_en)
                SELECT 'sii',count(*),timezone('UTC',clock_timestamp()) FROM unidades_responsables_poa WHERE presente
                ON CONFLICT(fuente) DO UPDATE SET registros=excluded.registros,completada_en=excluded.completada_en;
                """);
    }

    private static void RegisterFormContinuityCases(NativeDatabase db, Action<string, Func<NativeApplication, HttpClient, Task>> Test)
    {
        Test("Edición/continuidad: borrador y envío de la rama 23000 al cambiar ID y ejercicio", async (app, client) =>
        {
            await ContinuityFixture(db, "2026"); await Login(app, client); await Csrf(client);
            var tab = Guid.NewGuid();
            var block = await Lease(client, tab, unit: "A3");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Captura original") }) with { Release = true }, "A3")).IsSuccessStatusCode);
            await db.Sql("""
                INSERT INTO formatos_ur(id_ur,ejercicio,contenido,version,porcentaje,actualizado_por,created_at,updated_at)
                VALUES('A4',2026,$1::json,1,100,'prueba',now(),now())
                """, CoveredFixture(app).ToJsonString());
            Check((await client.PostAsJsonAsync("/formatos/A4/enviar", new SubmitRequest(tab, Guid.NewGuid(), 1))).IsSuccessStatusCode);
            var draftBefore = (await Live(client, tab, "A3"))["contenido"]!;
            var original = await db.Scalar("SELECT row_to_json(e)::text FROM formato_envios_etapas e WHERE id_ur='A4'");
            await ContinuityFixture(db, "2027");
            await db.Sql("INSERT INTO sincronizacion_catalogos VALUES('ilda',1,now()); INSERT INTO ilda_informacion_area(id_origen,ur2,informacion_generada,datos,sincronizado_en) VALUES('17','02310','Inventario posterior','{}',now())");
            await CheckBranchQuery(db);
            // Comprobar también el SQL exacto contra el esquema anterior, en este clúster desechable.
            await db.Sql("ALTER VIEW public.procedimientos_ur_por_ejercicio RENAME TO fixture_historial_oculto");
            try { await CheckBranchQuery(db); }
            finally { await db.Sql("ALTER VIEW public.fixture_historial_oculto RENAME TO procedimientos_ur_por_ejercicio"); }
            var live = await Live(client, tab, "A3b");
            Check(live["contenido"]!["encabezado"]!["responsable"]!.ToString() == "Captura original", "El ID vigente abrió otro documento");
            Check(JsonNode.DeepEquals(draftBefore, live["contenido"]));
            Check(JsonNode.DeepEquals(draftBefore, (await Json(await client.GetAsync("/formatos/A3b")))["props"]!["contenido"]));
            Check(live["editable"]!.GetValue<bool>() && live["entrega"]!["etapa"]!["ejercicio"]!.GetValue<int>() == 2026);
            block = await Lease(client, tab, version: 1, unit: "A3b");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Captura continuada") }) with { Release = true }, "A3b")).IsSuccessStatusCode);
            Check(JsonNode.DeepEquals(draftBefore["identificacion"], (await Live(client, tab, "A3b"))["contenido"]!["identificacion"]));
            Check(Convert.ToInt32(await db.Scalar("SELECT count(*) FROM formatos_ur")) == 2);
            Check((await Live(client, tab, "A4b"))["enviadoEn"] is not null);
            await ContinuityFixture(db, "retiro");
            var rows = (await Json(await client.GetAsync("/inicio")))["props"]!["formatos"]!.AsArray();
            var retired = rows.Single(r => r!["cve_ur"]!.ToString() == "02311")!;
            Check(retired["avisoCatalogo"]!.ToString() == "UR no existe en el catálogo vigente");
            var url = retired["url"]!.ToString();
            Check((await Json(await client.GetAsync(url)))["props"]!["editable"]!.GetValue<bool>() == false);
            Check((await client.PostAsJsonAsync(url + "/reservas", Edit(tab, new BlockRequest("contexto", 0)))).StatusCode == HttpStatusCode.Forbidden);
            await ContinuityFixture(db, "otra");
            Check((await client.GetAsync(url)).StatusCode == HttpStatusCode.Forbidden);
            Check((await client.GetAsync(url + "/estado?tab=" + tab)).StatusCode == HttpStatusCode.Forbidden);
            await db.Sql("UPDATE fixture_users SET num_empleado='0001', \"ID_UR\"='A4b' WHERE usuario_id=20");
            await ContinuityFixture(db, "regreso");
            Check((await Live(client, tab, "A4b"))["enviadoEn"] is not null);
            Check(Equals(original, await db.Scalar("SELECT row_to_json(e)::text FROM formato_envios_etapas e WHERE id_ur='A4'")));
        });
        Test("Edición/continuidad: retiro confirmado, reaparición de borrador y carpeta institucional", async (app, client) =>
        {
            await ContinuityFixture(db, "2026"); await Login(app, client); await Csrf(client);
            var tab = Guid.NewGuid(); var block = await Lease(client, tab, unit: "A4");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Indirecta") }) with { Release = true }, "A4")).IsSuccessStatusCode);
            await ContinuityFixture(db, "2027");
            await ContinuityFixture(db, "retiro");
            await db.Sql("DELETE FROM sincronizacion_catalogos WHERE fuente='sii'");
            async Task<JsonArray> Rows() => (await Json(await client.GetAsync("/inicio")))["props"]!["formatos"]!.AsArray();
            Check(!(await Rows()).Any(r => r!["avisoCatalogo"]?.ToString() == ProcedureNotice));
            await ContinuityFixture(db, "retiro");
            await ContinuityFixture(db, "otra");
            Check(!(await Rows()).Any(r => r!["cve_ur"]!.ToString() == "02311"));
            await db.Sql("UPDATE fixture_roles SET rol_clave='administrador' WHERE email='persona@uacj.mx'");
            var historic = (await Rows()).Single(r => r!["avisoCatalogo"]?.ToString() == ProcedureNotice)!;
            Check((await Json(await client.GetAsync(historic["url"]!.ToString())))["props"]!["contenido"]!["encabezado"]!["responsable"]!.ToString() == "Indirecta");
            await db.Sql("UPDATE fixture_roles SET rol_clave='responsable_ur'; UPDATE fixture_users SET num_empleado='0001'");
            await ContinuityFixture(db, "regreso"); var live = await Live(client, tab, "A4b");
            Check(live["editable"]!.GetValue<bool>() && live["contenido"]!["encabezado"]!["responsable"]!.ToString() == "Indirecta");
        });
        Test("Edición/continuidad: dos capturas, clave reutilizada, reserva vacía y ceros iniciales", async (app, client) =>
        {
            await ContinuityFixture(db, "2026"); await Login(app, client); await Csrf(client);
            var doc = CoveredFixture(app).ToJsonString();
            async Task Seed(string id, int year, int version) => await db.Sql("""
                INSERT INTO formatos_ur(id_ur,ejercicio,contenido,version,porcentaje,actualizado_por,created_at,updated_at)
                VALUES($1,$2,$3::json,$4,0,'prueba',now(),now())
                """, id, year, version == 0 ? app.Services.GetRequiredService<FormSchema>().New(new(id, "", "", 3, null, year)).ToJsonString() : doc, version);
            await Seed("A3", 2026, 2); await ContinuityFixture(db, "2027");
            await db.Sql("INSERT INTO unidades_responsables_poa(id_ur,ejercicio,cve_ur,desc_ur,id_ur_pertenece,nivel_ur,estatus_ur,presente) VALUES('Otra',2027,'2310','Área sintética A3','Ab',3,'Activo',true)");
            Check((await Live(client, Guid.NewGuid(), "Otra"))["version"]!.GetValue<int>() == 0);
            await Seed("A3b", 2027, 0);
            Check((await Live(client, Guid.NewGuid(), "A3b"))["version"]!.GetValue<int>() == 2);
            await db.Sql("UPDATE formatos_ur SET version=0,contenido=$1::json WHERE id_ur='A3b'", doc);
            var list = (await Json(await client.GetAsync("/inicio")))["props"]!["formatos"]!.AsArray();
            var conflicts = list.Where(r => r!["cve_ur"]!.ToString() == "02310").ToArray();
            Check(conflicts.Length == 2 && conflicts.All(r => r!["avisoCatalogo"]!.ToString().Contains("revisión") && !r["editable"]!.GetValue<bool>()));
            await db.Sql("UPDATE unidades_responsables_poa SET desc_ur='Otra identidad',id_ur_pertenece='Bb' WHERE id_ur='A3b'");
            Check((await client.GetAsync("/formatos/A3b")).StatusCode == HttpStatusCode.Forbidden);
            await db.Sql("UPDATE fixture_users SET num_empleado='0003',\"ID_UR\"='Bb'");
            var foreign = await client.GetAsync("/formatos/A3b");
            Check(foreign.StatusCode == HttpStatusCode.Conflict && !(await foreign.Content.ReadAsStringAsync()).Contains("encabezado"));
            Check(Convert.ToInt32(await db.Scalar("SELECT count(*) FROM formatos_ur")) == 2);
        });
        Test("Edición/continuidad: retiro dentro del ejercicio conserva el último nombre publicado", async (app, client) =>
        {
            await ContinuityFixture(db, "2026");
            await Login(app, client);
            await Csrf(client);
            var tab = Guid.NewGuid();
            var block = await Lease(client, tab, unit: "A4");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Dato guardado") }) with { Release = true }, "A4")).IsSuccessStatusCode);
            await db.Sql("UPDATE unidades_responsables_poa SET desc_ur='Nombre último' WHERE id_ur='A4'");
            await ContinuityFixture(db, "retiro");
            var rows = (await Json(await client.GetAsync("/inicio")))["props"]!["formatos"]!.AsArray();
            var archive = rows.Single(r => r!["cve_ur"]!.ToString() == "02311")!;
            Check(archive["desc_ur"]!.ToString() == "Nombre último" && archive["avisoCatalogo"]!.ToString() == ProcedureNotice);
            Check(archive["ultimaDependencia"]!.ToString() == "Área sintética A3");
        });
        Test("Edición/continuidad: el SII conserva los ID y actualiza el ejercicio en el lugar", async (app, client) =>
        {
            await ContinuityFixture(db, "2026"); await Login(app, client); await Csrf(client);
            var tab = Guid.NewGuid(); var block = await Lease(client, tab, unit: "A3");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Mismo ID") }) with { Release = true }, "A3")).IsSuccessStatusCode);
            await db.Sql("UPDATE unidades_responsables_poa SET ejercicio=2027; UPDATE sincronizacion_catalogos SET completada_en=clock_timestamp() WHERE fuente='sii'");
            var live = await Live(client, tab, "A3");
            Check(live["editable"]!.GetValue<bool>() && live["entrega"]!["etapa"]!["ejercicio"]!.GetValue<int>() == 2026);
            block = await Lease(client, tab, version: 1, unit: "A3");
            Check((await Patch(client, Edit(tab, block with { Value = Header("Mismo ID editado") }) with { Release = true }, "A3")).IsSuccessStatusCode);
            Check(Convert.ToInt32(await db.Scalar("SELECT ejercicio FROM formatos_ur WHERE id_ur='A3'")) == 2026);
            Check(Convert.ToInt32(await db.Scalar("SELECT count(*) FROM procedimientos_ur_por_ejercicio WHERE id_ur='A3'")) == 2);
            await db.Sql("UPDATE formatos_ur SET ejercicio=0 WHERE id_ur='A3'");
            Check((await client.GetAsync("/formatos/A3")).StatusCode == HttpStatusCode.Conflict);
            await db.Sql("UPDATE fixture_roles SET rol_clave='administrador'");
            var rows = (await Json(await client.GetAsync("/inicio")))["props"]!["formatos"]!.AsArray();
            var unknown = rows.Single(r => r!["ejercicio"]!.GetValue<int>() == 0)!;
            Check(!unknown["editable"]!.GetValue<bool>() && unknown["avisoCatalogo"]!.ToString().Contains("revisión"));
        });
    }

    private const string ProcedureNotice = "UR no existe en el catálogo vigente";

    private static async Task CheckBranchQuery(NativeDatabase db)
    {
        await using var connection = new NpgsqlConnection(db.Admin);
        await connection.OpenAsync();
        var sql = await File.ReadAllTextAsync(Path.Combine(db.Workspace, "scripts", "diagnostico-formatos-23000.sql"));
        await using var command = new NpgsqlCommand(sql, connection);
        await using var reader = await command.ExecuteReaderAsync();
        var ids = new List<string>();
        while (await reader.ReadAsync())
        {
            ids.Add(reader.GetString(2));
            if (reader.GetString(2) == "A4")
            {
                Check(reader.GetString(0) == "02311" && reader.GetInt32(4) == 2026 && reader.GetInt16(5) == 100);
                Check(JsonNode.Parse(reader.GetString(6))![0]!["fecha"] is not null);
            }
        }
        Check(ids.Order().SequenceEqual(new[] { "A", "A3", "A3b", "A4", "A4b", "Ab" }.Order()), "Diagnóstico de dos ejercicios");
    }
}
