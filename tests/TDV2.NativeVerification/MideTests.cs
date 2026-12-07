using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Tdv2.Mide;

namespace Tdv2.NativeVerification;

internal sealed partial class DigitalTests
{
    private string? mideFixturePublication;
    private async Task MideIntegration()
    {
        var contract = new MideCatalog(Path.Combine(shared.Workspace, "tdv2/Contracts/mide-2026.json"));
        try { contract.Validate(contract.Load(null)); }
        catch (Tdv2.Domain.DomainProblem e) { throw new InvalidOperationException(e.Message); }
        await shared.ValidateCluster();
        await shared.Sql("CREATE DATABASE mide_native_test");
        await shared.Sql("CREATE DATABASE mide_nexo_test");
        string At(string name, string? credentials = null) => new NpgsqlConnectionStringBuilder(credentials ?? shared.Admin) { Database = name }.ConnectionString;
        var data = At("mide_native_test");
        var publication = At("mide_nexo_test");
        await using (var db = new MideDbContext(new DbContextOptionsBuilder<MideDbContext>().UseNpgsql(data, o => o.MigrationsHistoryTable("__MideMigrationsHistory")).Options))
        {
            await db.Database.MigrateAsync(); await db.Database.MigrateAsync(); Check(!db.Database.HasPendingModelChanges());
        }
        await Sql(publication, await File.ReadAllTextAsync(Path.Combine(shared.Workspace, "tests/TDV2.NativeVerification/nexo-fixture.sql")));
        await Sql(publication, """
            CREATE OR REPLACE VIEW nexo_aplicacion AS SELECT *,true AS activo FROM fixture_app;
            GRANT SELECT ON nexo_aplicacion,nexo_usuarios,nexo_usuario_rol,nexo_modulos,nexo_modulo_rol TO tdv2_native_nexo;
            INSERT INTO fixture_app VALUES (5,'mide','MIDE',2);
            INSERT INTO fixture_users VALUES(10,20,'persona@uacj.mx','Persona sintética','individual',null,null,'sin_ur');
            INSERT INTO fixture_roles VALUES(10,'persona@uacj.mx',17,'administrador','Administrador');
            INSERT INTO fixture_modules VALUES(9,5,'administracion','Administración','/mide/administracion',null,120,null),
                (2,5,'matriz','Matriz de indicadores','/mide/matriz',null,50,null),(5,5,'glosario','Glosario','/mide/glosario',null,110,null);
            INSERT INTO fixture_module_roles VALUES(17,9);
            """);
        await Sql(data, """GRANT SELECT,UPDATE ON mide_edicion TO tdv2_native_app; GRANT SELECT,INSERT ON mide_bitacora TO tdv2_native_app; GRANT USAGE ON SEQUENCE public."mide_bitacora_Id_seq" TO tdv2_native_app""");
        var config = Configuration;
        config["ConnectionStrings:Mide"] = At("mide_native_test", shared.AppConnection);
        config["ConnectionStrings:MideNexo"] = At("mide_nexo_test", shared.NexoConnection);
        config["Mide:Nexo:ApplicationId"] = "5";
        await using var app = new NativeApplication(shared) { DigitalConfiguration = config };
        using var client = app.Client();
        async Task Status(Task<HttpResponseMessage> call, int expected, [System.Runtime.CompilerServices.CallerArgumentExpression(nameof(call))] string? step = null)
        {
            using var response = await call;
            Check((int)response.StatusCode == expected, $"{step} devolvió {(int)response.StatusCode}; se esperaba {expected}.");
        }
        await shared.Sql("TRUNCATE tdv2_identity_links; INSERT INTO fixture_suspensions VALUES(10)");
        await Nexo("INSERT INTO fixture_suspensions VALUES(10)");
        using var request = new HttpRequestMessage(HttpMethod.Get, "/mide/administracion");
        request.Headers.Accept.ParseAdd("text/html");
        Check((await client.SendAsync(request)).Headers.Location?.OriginalString == "/connect?returnUrl=%2Fmide%2Fadministracion", "Retorno anónimo MIDE");
        await Login(app, client, "/mide/administracion");
        client.DefaultRequestHeaders.Add("X-TDV2-Context", "own");
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/administracion", "Entrada exclusiva");
        Check((string)(await Json(await client.GetAsync("/accesos")))["redirect"]! == "/mide", "Mi espacio exclusivo");
        var session = await Json(await client.GetAsync("/session/status"));
        Check((long)session["expires_at"]! - (long)session["started_at"]! == 7200000);
        Check(Convert.ToInt32(await shared.Scalar("SELECT count(*) FROM tdv2_identity_links WHERE nexo_user_id=20")) == 1, "Primer vínculo");
        await Status(client.GetAsync("/inicio"),403); await Status(client.GetAsync(Base),403);
        async Task<JsonNode> View() => (await Json(await client.GetAsync("/mide/administracion")))["props"]!["mide"]!["content"]!["view"]!;
        Check((await Json(await client.GetAsync("/mide/administracion")))["props"]!["mide"]!["navigation"]!.AsArray().Count == 1, "Se mostró un módulo sin asignación");
        var before = await View();
        Check(before["rows"]!["indicadoresPlan"]![0]!["id"]!.ToString() == "I1");
        const string api = "/mide/api/administracion";
        var edit = new { version = 0, operation = "review", table = "indicadoresPlan", id = "I1",
            review = new { state = "Ratificado", actions = new Dictionary<string,string> { ["A1.1"] = "En validación" } } };
        var csrf = client.DefaultRequestHeaders.GetValues("X-CSRF-TOKEN").Single();
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        await Status(client.PostAsJsonAsync(api,edit),419);
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN",csrf);
        client.DefaultRequestHeaders.Remove("X-TDV2-Context");
        await Status(client.PostAsJsonAsync(api,edit),409);
        client.DefaultRequestHeaders.Add("X-TDV2-Context","own");
        await Status(client.PostAsJsonAsync(api,edit),200);
        var reload = await View();
        Check((bool)(await Sql(data, """SELECT "MicrosoftObject"=$1 AND "MicrosoftTenant"=$2 FROM mide_bitacora WHERE "Version"=1""",
            Guid.Parse(FakeMicrosoft.ObjectId), Guid.Parse(FakeMicrosoft.Tenant)))!);
        Check(reload["rows"]!["indicadoresPlan"]![0]!["state"]!.ToString() == "Ratificado"
            && reload["rows"]!["accionesPlan"]![0]!["state"]!.ToString() == "En validación"
            && reload["events"]![0]!["detail"]!.ToString().Contains("A1.1") && (long)reload["events"]![0]!["actorId"]! == 20);
        await Status(client.PostAsJsonAsync(api,edit),409);
        var bulk = new { version = 1, operation = "bulk", table = "indicadoresPlan", id = "I1" };
        await Status(client.PostAsJsonAsync(api,bulk),200);
        Check((await View())["rows"]!["accionesPlan"]![0]!["state"]!.ToString() == "En validación");
        await Status(client.PostAsJsonAsync(api,new { version=2, operation="review", table="indicadoresPlan", id="I1", review=new { state="Otro", actions=new {} } }),422);
        await Sql(publication,"UPDATE fixture_roles SET rol_clave='supervisor'; INSERT INTO fixture_module_roles VALUES(17,5),(17,2)");
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/administracion");
        async Task<JsonNode> Page() => (await Json(await client.GetAsync("/mide/administracion")))["props"]!["mide"]!;
        var supervisor = await Page();
        var nav = supervisor["navigation"]!.AsArray();
        Check(!(bool)supervisor["canEdit"]! && nav.Select(m=>(string)m!["key"]!).SequenceEqual(["matriz","glosario","administracion"]));
        Check((string)nav[0]!["viewKey"]! == "mir" && (string)nav[0]!["path"]! == "/mide/matriz" && !(bool)nav[0]!["enabled"]!);
        var unchanged = await View();
        foreach (var operation in new[]{"evaluation","review","save","create","delete","bulk","reset","resetTable","catalog","restore"})
            await Status(client.PostAsJsonAsync(api,new { version=2, operation, table="indicadoresPlan", id="I1" }),403);
        await Status(client.GetAsync(api+"/respaldo"),403);
        Check(JsonNode.DeepEquals(unchanged,await View()), "La escritura del Supervisor cambió datos o bitácora");
        await Status(client.GetAsync("/mide/matriz"),403);
        var publicTerms = (await Json(await client.GetAsync("/mide/glosario")))["props"]!["mide"]!["content"]!;
        Check(JsonNode.DeepEquals(publicTerms,unchanged["rows"]!["glosario"]));
        Check(JsonNode.DeepEquals(publicTerms,await client.GetFromJsonAsync<JsonArray>("/mide/api/glosario")));
        await Sql(publication,"DELETE FROM fixture_module_roles WHERE modulo_id=9");
        var denied = await Json(await client.GetAsync("/mide/administracion"),403);
        Check(denied["message"]!.ToString().Contains("módulo") && denied["access"]!["options"]!.AsArray().Any(o=>(string)o!["path"]! == "/accesos"));
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/glosario");
        await Sql(publication,"DELETE FROM fixture_module_roles WHERE modulo_id=5");
        var noEnabled = await Json(await client.GetAsync("/mide"),403);
        Check(noEnabled["access"]!["options"]!.AsArray().Any(o=>(string)o!["path"]! == "/accesos"));
        await Status(client.GetAsync("/mide/api/glosario"),403);
        await Sql(publication,"INSERT INTO fixture_module_roles VALUES(17,5); UPDATE fixture_roles SET rol_clave='administrador'");
        await Status(client.GetAsync("/mide/administracion"),403);
        await Status(client.PostAsJsonAsync(api,edit),403);
        await Sql(publication,"UPDATE fixture_roles SET rol_clave='supervisor'; INSERT INTO fixture_module_roles VALUES(17,9)");
        await shared.Sql("DELETE FROM fixture_suspensions"); await Nexo("DELETE FROM fixture_suspensions");
        await Sql(publication,"INSERT INTO fixture_suspensions VALUES(10)");
        await Status(client.GetAsync("/mide/matriz"),403); await Status(client.GetAsync("/inicio"),200); await Status(client.GetAsync(Base+"/encuesta"),200);
        await Status(client.GetAsync("/mide/administracion"),403);
        await Sql(publication,"DELETE FROM fixture_suspensions"); await Status(client.GetAsync("/mide/administracion"),200);
        await Sql(publication,"UPDATE fixture_app SET clave='otra'");
        var unavailable = await client.GetAsync("/mide/matriz"); Check(unavailable.StatusCode==HttpStatusCode.ServiceUnavailable);
        Check((await Json(unavailable, 503))["access"]!["options"]!.AsArray().Count==3);
        var sites = (await Json(await client.GetAsync("/accesos")))["props"]!["available"]!;
        Check(sites["unavailableSites"]![0]!.ToString()=="MIDE" && sites["options"]!.AsArray().Count==2);
        await Sql(publication,"UPDATE fixture_app SET clave='mide'; UPDATE fixture_roles SET rol_clave='administrador'");
        Check((await View())["version"]!.GetValue<long>()==2);
        await Sql(publication,"UPDATE fixture_app SET nivel_control=3");
        await Status(client.GetAsync("/mide"),503);
        await Sql(publication,"UPDATE fixture_app SET nivel_control=2,id=6");
        await Status(client.GetAsync("/mide"),503);
        await Sql(publication,"UPDATE fixture_app SET id=5; REVOKE SELECT ON nexo_usuarios FROM tdv2_native_nexo");
        await Status(client.GetAsync("/mide"),503);
        await Status(client.GetAsync("/inicio"),200);
        await Status(client.GetAsync(Base + "/encuesta"),200);
        await Sql(publication,"GRANT SELECT ON nexo_usuarios TO tdv2_native_nexo");
        await Sql(data,"REVOKE INSERT ON mide_bitacora FROM tdv2_native_app");
        await Status(client.PostAsJsonAsync(api,new { version=2, operation="bulk", table="indicadoresPlan", id="I2" }),503);
        Check((await View())["version"]!.GetValue<long>()==2, "Se guardó un cambio sin bitácora");
        await Sql(data,"GRANT INSERT ON mide_bitacora TO tdv2_native_app");
        var version = 2;
        var terms = (await View())["rows"]!["glosario"]!;
        var term = terms[0]!.DeepClone(); term["definition"] = "Definición aislada";
        var duplicate = terms[1]!.DeepClone(); duplicate["name"] = term["name"]!.GetValue<string>();
        await Status(client.PostAsJsonAsync(api,new { version, operation="catalog", table="glosario", updated=new[]{term,duplicate} }),422);
        Check(JsonNode.DeepEquals((await View())["rows"]!["glosario"],terms), "Guardado parcial de un catálogo");
        await Status(client.PostAsJsonAsync(api,new { version, operation="review", table="indicadoresPlan", id="I1", review=new {
            state="Ratificado", actions=new {}, fields=new { archived="Archivado" } } }),422);
        var invalidAction = (await View())["rows"]!["accionesPlan"]![0]!.DeepClone();
        invalidAction["id"]="A-test";invalidAction["parent"]="I2";
        await Status(client.PostAsJsonAsync(api,new { version, operation="review", table="indicadoresPlan", id="I1", review=new {
            state="Ratificado", actions=new {}, newActions=new[]{invalidAction} } }),422);
        Check((int)(await View())["version"]! == version, "Cambió la versión tras una revisión inválida");
        var backup = (await View())["rows"]!.DeepClone();
        invalidAction["parent"]="I1"; invalidAction["state"]="Propuesto";
        var weights = backup["accionesPlan"]!.AsArray().Where(a=>(string)a!["parent"]! == "I1" && (string)a["state"]! != "En validación")
            .ToDictionary(a=>(string)a!["id"]!, _=>25);
        weights["A-test"] = 0;
        await Status(client.PostAsJsonAsync(api,new { version, operation="review", table="indicadoresPlan", id="I1", review=new {
            state="Ratificado", actions=new {}, fields=new {name="Revisión sintética"}, weights, newActions=new[]{invalidAction} } }),200);
        version++;
        var added = await View();
        Check((string)added["rows"]!["indicadoresPlan"]![0]!["name"]! == "Revisión sintética" &&
            added["rows"]!["accionesPlan"]!.AsArray().Any(a=>(string)a!["id"]! == "A-test") && ((string)added["events"]![0]!["detail"]!).Contains("Alta de acción A-test"));
        await Status(client.PostAsJsonAsync(api,new { version, operation="restore", backup=new { format="mide-2026-v1", rows=backup } }),200);
        version++;
        var edits = new[] {
            ("pilares","description"), ("lineamientos","action"), ("indicadoresPolitica","name"), ("accionesPolitica","notes"),
            ("metas","name"), ("indicadoresPlan","name"), ("accionesPlan","notes"), ("instrumentos","purpose"),
            ("unidades","name"), ("lineas","name"), ("glosario","definition"), ("tablero","name"), ("priorizacion","weight")
        };
        foreach (var (table,field) in edits)
        {
            var row = backup[table]![0]!.DeepClone();
            row[field] = table == "priorizacion" ? "2.5" : "Prueba aislada de " + table;
            await Status(client.PostAsJsonAsync(api,new { version, operation="save", table, id=(string)row["id"]!, row }),200);
            var saved = await View();
            Check((int)saved["version"]! == ++version && (string)saved["rows"]![table]![0]![field]! == (string)row[field]!, table);
        }
        var invalid = backup.DeepClone();
        invalid["accionesPlan"]![0]!["parent"] = "fuera-del-catalogo";
        await Status(client.PostAsJsonAsync(api,new { version, operation="restore", backup=new { format="mide-2026-v1", rows=invalid } }),422);
        await Status(client.PostAsJsonAsync(api,new { version, operation="restore", backup=new { format="mide-2026-v1", rows=backup } }),200);
        Check(JsonNode.DeepEquals((await View())["rows"], backup), "Restauración completa");
        version++;
        // Preserve older JSON editions and reject partial administrative changes in PostgreSQL.
        var legacy = backup.DeepClone();
        foreach (var key in new[]{"pilares","metas","lineamientos","instrumentos"})
            foreach (var row in legacy[key]!.AsArray()) row!.AsObject().Remove("assigned");
        foreach (var key in new[] { "indicadoresPlan", "indicadoresPolitica" })
            foreach (var row in legacy[key]!.AsArray()) row!.AsObject().Remove("evaluation");
        await Status(client.PostAsJsonAsync(api,new {version, operation="restore", backup=new {format="mide-2026-v1",rows=legacy}}),200);
        version++;
        var legacyView=await View();
        Check((string)legacyView["rows"]!["pilares"]![0]!["assigned"]! == "STE", "Coordinación del pilar original");
        Check((string)legacyView["rows"]!["indicadoresPlan"]![0]!["evaluation"]! == "", "Evaluación ausente en un respaldo anterior");
        var eje=backup["ejes"]![0]!.DeepClone(); eje["name"]="Eje temporal";
        var invalidLine=backup["lineas"]![0]!.DeepClone(); invalidLine["lines"]="fuera-del-catalogo";
        await Status(client.PostAsJsonAsync(api,new {version, operation="pide", axes=new[]{eje}, updated=new[]{invalidLine}}),422);
        var goal=backup["metas"]![0]!.DeepClone(); goal["id"]="M999";
        var indicator=backup["indicadoresPlan"]![0]!.DeepClone(); indicator["id"]="I999";indicator["parent"]="M999";
        var action=backup["accionesPlan"]![0]!.DeepClone();action["id"]="A999.1";action["parent"]="I999";action["unit"]="incorrecto";
        await Status(client.PostAsJsonAsync(api,new {version,operation="createPlanAction",table="accionesPlan",id="A999.1",row=action,newGoal=goal,newIndicator=indicator}),422);
        await Status(client.PostAsJsonAsync(api, new { version, operation = "evaluation", table = "indicadoresPlan", id = "I1",
            document = new { scores = new { per = 5, coh = 0, efc = 0, efi = 0, imp = 0, sos = 0 }, note = "" } }), 422);
        var afterInvalid=await View();Check(JsonNode.DeepEquals(legacyView,afterInvalid),"Una operación inválida dejó cambios");
        action["unit"]="%";
        await Status(client.PostAsJsonAsync(api,new {version,operation="createPlanAction",table="accionesPlan",id="A999.1",row=action,newGoal=goal,newIndicator=indicator}),200);version++;
        foreach (var pair in new[]{("metas","M999"),("indicadoresPlan","I999"),("accionesPlan","A999.1")})
            Check((await View())["rows"]![pair.Item1]!.AsArray().Any(r=>(string)r!["id"]! == pair.Item2));
        await Status(client.PostAsJsonAsync(api,new {version,operation="settings",table="pide",document=new {ejes=backup["ejes"],glosario=backup["glosario"]}}),422);
        await Status(client.PostAsJsonAsync(api,new {version,operation="restore",backup=new {format="mide-2026-v1",rows=backup}}),200);version++;
        var parallel = await Task.WhenAll(new[] { "I2","I3" }.Select(id=>client.PostAsJsonAsync(api,
            new { version, operation="bulk", table="indicadoresPlan", id })));
        Check(parallel.Select(r=>(int)r.StatusCode).Order().SequenceEqual([200,409]));
        foreach (var response in parallel) response.Dispose();
        await Sql(publication,"DELETE FROM fixture_module_roles WHERE modulo_id=9; INSERT INTO fixture_roles VALUES(10,'persona@uacj.mx',18,'supervisor','Supervisor'); INSERT INTO fixture_module_roles VALUES(18,9)");
        Check(!(bool)(await Page())["canEdit"]!, "Un rol adicional sin asignación concedió escritura");
        await Status(client.PostAsJsonAsync(api,bulk),403);
        await Sql(publication,"INSERT INTO fixture_module_roles VALUES(17,9)");
        Check((bool)(await Page())["canEdit"]!);
        await Status(client.GetAsync(api+"/respaldo"),200);
        await Sql(publication,"UPDATE fixture_modules SET ruta='/mide/consulta/terminos', orden=1 WHERE clave='glosario'");
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/administracion", "Entrada con orden publicado alterno");
        Check((string)(await Page())["navigation"]![0]!["path"]! == "/mide/consulta/terminos");
        await Status(client.GetAsync("/mide/consulta/terminos"),200);
        await Status(client.GetAsync("/mide/glosario"),403);
        await Sql(publication,"UPDATE fixture_modules SET ruta='/mide/glosario', orden=110 WHERE clave='glosario'");
        var names = new[]{"Tablero","Plan de Transformación Digital","Política","Mapa de trazabilidad","Diagnóstico","Rendición de cuentas","Seguimiento","Informes","Guía de uso"};
        var missing = new[]{"tablero","plan","politica","mapa","diagnostico","rendicion","seguimiento","informes","guia"};
        foreach (var (key, index) in missing.Select((key,i)=>(key,i)))
        {
            var moduleId = 50 + index;
            await Sql(publication,"INSERT INTO fixture_modules VALUES($1,5,$2,$5,$3,null,$4,null)",moduleId,key,"/mide/"+key,10*(index+1)+(index>=4?10:0),names[index]);
            await Sql(publication,"INSERT INTO fixture_module_roles VALUES(17,$1)",moduleId);
            await Status(client.GetAsync("/mide/"+key), key is "guia" or "mapa" ? 200 : 403);
        }
        await Sql(publication, "UPDATE fixture_modules SET ruta='/mide/consulta/trazabilidad' WHERE clave='mapa'");
        await Status(client.GetAsync("/mide/consulta/trazabilidad"), 200);
        await Status(client.GetAsync("/mide/mapa"), 403);
        await Sql(publication, "UPDATE fixture_modules SET ruta='/mide/mapa' WHERE clave='mapa'");
        var menu = (await Page())["navigation"]!.AsArray();
        Check(menu.Count == 12 && menu.Count(m => (bool)m!["enabled"]!) == 4);
        foreach (var module in menu.Where(m=>!(bool)m!["enabled"]!))
        {
            await Status(client.GetAsync((string)module!["path"]!),403);
            var inactive = await Json(await client.GetAsync("/mide/api/"+(string)module["key"]!),403);
            Check((string)inactive["message"]! == MideScope.InactiveModule);
        }
        await Sql(publication,"DELETE FROM fixture_module_roles WHERE modulo_id=9");
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/mapa");
        await Sql(publication,"UPDATE fixture_modules SET orden=115 WHERE clave='mapa'; UPDATE fixture_modules SET orden=109 WHERE clave='guia'; UPDATE fixture_modules SET orden=105 WHERE clave='glosario'");
        Check((await client.GetAsync("/mide")).Headers.Location?.OriginalString == "/mide/glosario");
        await Sql(publication,"UPDATE fixture_modules SET orden=40 WHERE clave='mapa'; UPDATE fixture_modules SET orden=100 WHERE clave='guia'; UPDATE fixture_modules SET orden=110 WHERE clave='glosario'; INSERT INTO fixture_module_roles VALUES(17,9)");
        await Sql(publication,"DELETE FROM fixture_roles WHERE rol_id=18");
        await Sql(publication,"DELETE FROM fixture_module_roles WHERE rol_id=17 AND modulo_id=5");
        await Status(client.GetAsync("/mide/api/glosario"),403);
        var adminOnly = await View();
        var adminTerm = new { id="G-admin", name="Sólo Administración", definition="Prueba aislada", group="Pruebas" };
        await Status(client.PostAsJsonAsync(api,new { version=(long)adminOnly["version"]!, operation="catalog", table="glosario", updated=new[]{adminTerm} }),200);
        await Status(client.PostAsJsonAsync(api,new { version=(long)adminOnly["version"]!+1, operation="catalog", table="glosario", removed=new[]{adminTerm.id} }),200);
        await Sql(publication,"INSERT INTO fixture_module_roles VALUES(17,5)");
        await Sql(publication,"""
            INSERT INTO fixture_users VALUES
                (34,44,'mapa-mide@uacj.mx','Consulta del mapa','individual',null,null,'sin_ur'),
                (31,41,'supervision-mide@uacj.mx','Supervisión sintética','individual',null,null,'sin_ur'),
                (32,42,'guia-mide@uacj.mx','Lectura de guía','individual',null,null,'sin_ur'),
                (33,43,'glosario-mide@uacj.mx','Lectura de glosario','individual',null,null,'sin_ur');
            INSERT INTO fixture_roles VALUES
                (34,'mapa-mide@uacj.mx',19,'supervisor','Supervisor'),
                (31,'supervision-mide@uacj.mx',18,'supervisor','Supervisor'),
                (32,'guia-mide@uacj.mx',18,'supervisor','Supervisor'),
                (33,'glosario-mide@uacj.mx',17,'administrador','Administrador');
            INSERT INTO fixture_module_roles SELECT 19,id FROM fixture_modules WHERE clave='mapa';
            INSERT INTO fixture_module_roles SELECT 18,id FROM fixture_modules;
            """);
        mideFixturePublication = publication;
        if (Environment.GetEnvironmentVariable("TDV2_TEST_MIDE_BROWSER")=="1")
        {
            // Compare the two instruments at the same initial edition, after verifying the persisted scenarios above.
            await Sql(data, """UPDATE mide_edicion SET "Catalog"=NULL WHERE "Id"=1; DELETE FROM mide_bitacora""");
            await Browser(config, "tests/browser/mide-native.mjs");
        }
        mideFixturePublication = null;
        app.Clock.FixedUtc = DateTimeOffset.FromUnixTimeMilliseconds((long)session["expires_at"]!);
        await Status(client.GetAsync("/mide/administracion"),401);
    }
}
