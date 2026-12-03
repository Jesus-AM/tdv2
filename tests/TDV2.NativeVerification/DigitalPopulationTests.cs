using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
using Tdv2.Competencias;

namespace Tdv2.NativeVerification;

internal sealed partial class DigitalTests
{
    private async Task PopulationPerson(int id, string employee, string unit, bool survey = true)
    {
        var email = $"population-{id}@uacj.mx";
        await Nexo("INSERT INTO fixture_users VALUES($1,$2,$3,'Persona sintética','individual',$4,nullif($5,''),'adscripcion')", 1000L + id, 2000L + id, email, employee, unit);
        await Nexo("INSERT INTO fixture_roles VALUES($1,$2,31,'participante','Participante')", 1000L + id, email);
        if (!survey)
        {
            await Nexo("UPDATE fixture_roles SET rol_id=999 WHERE email=$1", email);
            await Nexo("INSERT INTO fixture_module_roles VALUES(999,103)"); // Informe personal, sin módulo de encuesta.
        }
    }
    private Task HistoricalTarget(int value) => Data("INSERT INTO cd_targets(\"UnitId\",\"Value\",\"Version\",\"UpdatedAt\",\"UpdatedBy\") VALUES('A',$1,1,now(),'synthetic@uacj.mx')", value);
    private async Task BrowserPopulation()
    {
        for (var i = 3; i <= 10; i++) { await PopulationPerson(i, i.ToString("D4"), "A4"); await Seed(i.ToString("D4"), "A4", 1, i <= 8); }
        await Nexo("""
            INSERT INTO fixture_users SELECT 1000+i,2000+i,'root-'||i||'@uacj.mx','Persona sintética','individual',lpad(i::text,4,'0'),'ROOT','adscripcion'
                FROM generate_series(11,113) i;
            INSERT INTO fixture_roles SELECT usuario_aplicacion_id,email,31,'participante','Participante' FROM fixture_users WHERE usuario_aplicacion_id BETWEEN 1011 AND 1113;
            """);
        for (var i = 11; i <= 48; i++) await Seed(i.ToString("D4"), "ROOT", 2, i <= 39);
        await shared.Sql("INSERT INTO unidades_responsables_poa(id_ur,ejercicio,cve_ur,desc_ur,nivel_ur,estatus_ur,presente,tipo_ur) VALUES('ROOT',2026,'000','Institución sintética',1,'Activo',true,'N'); UPDATE unidades_responsables_poa SET id_ur_pertenece='ROOT' WHERE id_ur IN ('A','B'); UPDATE unidades_responsables_poa SET tipo_ur='N' WHERE id_ur='A3'");
    }
    private async Task PopulationResponsibility()
    {
        await Role("responsable_ur");
        await shared.Sql("UPDATE unidades_responsables_poa SET num_empleado=NULL WHERE id_ur='A'; UPDATE unidades_responsables_poa SET num_empleado='0001' WHERE id_ur='A3'");
    }
    private async Task UnitDetailPopulation()
    {
        await shared.Sql("""
            INSERT INTO unidades_responsables_poa(id_ur,cve_ur,desc_ur,ejercicio,id_ur_pertenece,nivel_ur,estatus_ur,presente) VALUES
            ('C','300','Detalle sintético',2026,'ROOT',2,'Activo',true),('C3','310','Área de detalle',2026,'C',3,'Activo',true),
            ('D','400','Puntaje cero',2026,'ROOT',2,'Activo',true);
            INSERT INTO unidades_responsables_poa(id_ur,cve_ur,desc_ur,ejercicio,id_ur_pertenece,nivel_ur,estatus_ur,presente)
            SELECT 'SC'||i, (500+i)::text, 'Unidad de desplazamiento '||i, 2026, 'ROOT', 2, 'Activo', true
            FROM generate_series(1,24) i;
            """);
        for (int id = 201; id <= 205; id++) await PopulationPerson(id, id.ToString("D4"), id == 205 ? "D" : id == 204 ? "C" : "C3");
        await Nexo("INSERT INTO fixture_roles SELECT * FROM fixture_roles WHERE usuario_aplicacion_id=1201");
        // La entrega de 0201 se hizo en otra rama. Sus dos respuestas adicionales
        // y su puntaje del puesto de cero deben aparecer juntos en la rama actual.
        await Seed("0201", "A4", 0, true, new() { ["m-excel"] = new("outside", 3), ["m-word"] = new("outside", 1), ["m-outlook"] = new("na") });
        await Seed("0202", "C3", 1, false);
        await Seed("0203", "C3", 0, false);
        await Seed("0205", "D", 0, true);
    }
    private Task<object?> PopulationSourceFailure(bool unavailable) => unavailable
        ? Nexo("""
            CREATE FUNCTION fixture_population_unit(text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic population unavailable'; END $$;
            CREATE OR REPLACE VIEW nexo_usuarios AS SELECT usuario_aplicacion_id,usuario_id,email,nombre,tipo_cuenta,num_empleado,
                CASE WHEN usuario_id=21 THEN fixture_population_unit("ID_UR") ELSE "ID_UR" END::varchar(32) AS "ID_UR",origen_ur,"CVE_UR","ID_UR_SUPERIOR" FROM fixture_effective_users
            """)
        : Nexo("CREATE OR REPLACE VIEW nexo_usuarios AS SELECT * FROM fixture_effective_users; DROP FUNCTION fixture_population_unit(text)");
    private void AddPopulationTests(List<(string Name, Func<NativeApplication, HttpClient, Task> Work)> cases)
    {
        void Test(string name, Func<NativeApplication, HttpClient, Task> work) => cases.Add(("Población: " + name, work));
        Test("UR varchar(32): endpoint y diagnóstico coinciden con roles repetidos y otra rama", async (app, client) =>
        {
            await shared.Sql("""
                INSERT INTO unidades_responsables_poa(id_ur,ejercicio,cve_ur,desc_ur,num_empleado,id_ur_pertenece,nivel_ur,estatus_ur,presente) VALUES
                ('9474',2027,'23000','Rama A','0001',null,2,'Activo',true),
                ('9475',2027,'23100','Dependencia A',null,'9474',3,'Activo',true),
                ('9500',2027,'24000','Rama B','0002',null,2,'Activo',true)
                """);
            await Nexo("""UPDATE fixture_users SET "ID_UR"=CASE WHEN usuario_id=20 THEN '9474' ELSE '9500' END""");
            for (var i = 3; i <= 5; i++) await PopulationPerson(i, i.ToString("D4"), "9475");
            await Nexo("INSERT INTO fixture_roles SELECT * FROM fixture_roles WHERE usuario_aplicacion_id=1003");
            await Seed("0003","9475",2,true);
            await Seed("0004","9475",1,false);
            await Seed("0005","9475",1,false);
            await Seed("0099","9475",2,true); // Entrega histórica sin acceso vigente.
            await Role("administrador");
            await Login(app,client);
            var summary = (await Json(await client.GetAsync(Base + "/api/avance?unit=9474&level=2")))["summary"]!;
            Check(summary["target"]?.GetValue<int>()==4 && summary["completed"]?.GetValue<int>()==1
                && summary["inProgress"]?.GetValue<int>()==2 && summary["notStarted"]?.GetValue<int>()==1
                && summary["participation"]?.GetValue<double>()==25 && summary["populationProblem"] is null);
            var historical = (await Json(await client.GetAsync(Base + "/api/resultados?unit=9474&level=2")))["summary"]!;
            Check(historical["completed"]?.GetValue<int>()==2);

            var settings = Configuration;
            settings["ConnectionStrings:Tdv2"] = shared.Admin;
            settings["ConnectionStrings:CompetenciasDigitales"] = diagnosis;
            using var output = new StringWriter();
            Check(await DigitalPopulationReadOnly.Run(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),output,
                branch:new("9474","23000",2027))==0, "Falló la comprobación de solo lectura de la rama sintética");
            var rows = output.ToString().Split('\n',StringSplitOptions.RemoveEmptyEntries).Select(line=>JsonNode.Parse(line)!).ToArray();
            JsonNode Counts(string phase) => rows.Single(r=>(string?)r["phase"]==phase && (string?)r["status"]=="COUNTS")["data"]!;
            var branch = Counts("survey.branch");
            var comparison = branch["Comparison"]!;
            Check(comparison["Both"]!.GetValue<int>()==1 && comparison["StoredWithoutMatchingEmployee"]!.GetValue<int>()==1
                && comparison["StoredWithUnconfirmedOwner"]!.GetValue<int>()==0);
            Check(Counts("nexo.membership")["eligibleApplicationUsers"]!.GetValue<int>()==5 && Counts("population.validation")["verified"]!.GetValue<bool>());
            Check(JsonNode.DeepEquals(branch["Target"],summary["target"]) && JsonNode.DeepEquals(branch["Completed"],summary["completed"])
                && JsonNode.DeepEquals(branch["Participation"],summary["participation"]) && JsonNode.DeepEquals(branch["historicalCompleted"],historical["completed"]));
            await Role("responsable_ur");
            await Status(client.GetAsync(Base + "/api/avance?unit=9500"),403);
            Check((await Json(await client.GetAsync(Base + "/api/avance")))["summary"]!["target"]!.GetValue<int>()==4);
        });
        Test("10 personas, 6 finalizadas, 2 en curso, 2 sin iniciar; roles duplicados y sin usuarios locales", async (app, client) =>
        {
            for (var i = 3; i <= 10; i++) await PopulationPerson(i, i.ToString("D4"), "A4");
            for (var i = 1; i <= 8; i++) await Seed(i.ToString("D4"), "A4", 0, i <= 6);
            await Seed("0009", "A4", 0, false);
            await Data("UPDATE cd_surveys SET \"ProfileJson\"='{}',\"AnswersJson\"='{}' WHERE \"Employee\"='0009'");
            // La persona 10 tiene acceso a la aplicación, pero ningún permiso explícito a Encuesta.
            await Nexo("DELETE FROM fixture_roles WHERE usuario_aplicacion_id=1010");
            await Nexo("INSERT INTO fixture_roles VALUES(1010,'population-10@uacj.mx',999,'participante','Participante'); INSERT INTO fixture_module_roles VALUES(999,103)");
            await PopulationPerson(11, "0011", "A4", false); await Seed("0011", "A4", 3, true);
            await Nexo("DELETE FROM fixture_roles WHERE usuario_aplicacion_id=1011"); // Sin acceso vigente a la aplicación.
            await Nexo("INSERT INTO fixture_roles SELECT * FROM fixture_roles WHERE usuario_aplicacion_id=1003");
            await Nexo("UPDATE fixture_users SET email=upper(email) WHERE usuario_aplicacion_id=1004; UPDATE fixture_roles SET email=upper(email) WHERE usuario_aplicacion_id=1004");
            await HistoricalTarget(999); await Role("administrador"); await Login(app, client);
            var progress = await Json(await client.GetAsync(Base + "/api/avance?unit=A&level=2")); var s = progress["summary"]!;
            Check(s["populationAvailable"]!.GetValue<bool>() && s["target"]!.GetValue<int>() == 10);
            Check(s["completed"]!.GetValue<int>() == 6 && s["inProgress"]!.GetValue<int>() == 2 && s["notStarted"]!.GetValue<int>() == 2);
            Check(s["participation"]!.GetValue<double>() == 60 && s["maturity"]!.GetValue<double>() == 0);
            Check(progress["units"]!.AsArray().Count == 1 && JsonNode.DeepEquals(progress["units"]![0]!["summary"], s));
            Check(Convert.ToInt64(await shared.Scalar("SELECT count(*) FROM users WHERE email LIKE 'population-%'")) == 0);
            Check(Convert.ToInt64(await Data("SELECT count(*) FROM cd_surveys WHERE \"Employee\"='0010'")) == 0);
            Check(Convert.ToInt64(await Data("SELECT \"Value\" FROM cd_targets WHERE \"UnitId\"='A'")) == 999);
            await Status(client.PutAsJsonAsync(Base + "/api/metas/A", new DigitalTargetInput(1, 1, (await Survey(client)).Generation)), 410);
            await Status(client.GetAsync(Base + "/api/avance?position=Dirección"), 422);
        });
        Test("adscripción vigente, revocación y resultados congelados separados", async (app, client) =>
        {
            await Seed("0002", "A3", 3, true); await Role("administrador"); await Login(app, client);
            await Nexo("UPDATE fixture_users SET \"ID_UR\"='B4',email='alias-nuevo@uacj.mx' WHERE usuario_id=21; UPDATE fixture_roles SET email='alias-nuevo@uacj.mx' WHERE usuario_aplicacion_id=11");
            var a = await Json(await client.GetAsync(Base + "/api/avance?unit=A"));
            var b = await Json(await client.GetAsync(Base + "/api/avance?unit=B"));
            Check(a["summary"]!["target"]!.GetValue<int>() == 1 && a["summary"]!["completed"]!.GetValue<int>() == 0);
            Check(b["summary"]!["target"]!.GetValue<int>() == 1 && b["summary"]!["completed"]!.GetValue<int>() == 1);
            var historical = await Json(await client.GetAsync(Base + "/api/resultados?unit=A")); Check(historical["summary"]!["completed"]!.GetValue<int>() == 1);
            var frozen = await Data("SELECT \"ReportJson\"::text FROM cd_surveys WHERE \"Employee\"='0002'");
            await Nexo("DELETE FROM fixture_roles WHERE usuario_aplicacion_id=11");
            b = await Json(await client.GetAsync(Base + "/api/avance?unit=B")); Check(b["summary"]!["target"]!.GetValue<int>() == 0 && b["summary"]!["participation"] is null && b["summary"]!["maturity"] is null);
            historical = await Json(await client.GetAsync(Base + "/api/resultados?unit=A")); Check(historical["summary"]!["completed"]!.GetValue<int>() == 1);
            Check(Equals(frozen, await Data("SELECT \"ReportJson\"::text FROM cd_surveys WHERE \"Employee\"='0002'")));
        });
        Test("opciones sin nivel 1 ni tipo N conservan descendientes y alcances 2/3", async (app, client) =>
        {
            await shared.Sql("INSERT INTO unidades_responsables_poa(id_ur,ejercicio,cve_ur,desc_ur,nivel_ur,estatus_ur,presente,tipo_ur) VALUES('ROOT',2026,'000','Institución sintética',1,'Activo',true,'N'); UPDATE unidades_responsables_poa SET id_ur_pertenece='ROOT' WHERE id_ur IN ('A','B'); UPDATE unidades_responsables_poa SET tipo_ur='N' WHERE id_ur='A3'");
            await Role("administrador"); await Login(app, client);
            foreach (var endpoint in new[] { "avance", "resultados" })
            {
                var data = await Json(await client.GetAsync(Base + "/api/" + endpoint));
                Check(data["selectedLevel"]!.GetValue<int>() == 2 && data["levels"]!.ToJsonString() == "[2,3,4,5]");
                Check(!data["levels"]!.AsArray().Any(n => n!.GetValue<int>() == 1));
                Check(!data["options"]!.AsArray().Any(n => n!["id"]!.ToString() is "ROOT" or "A3"));
                Check(data["options"]!.AsArray().Single(n => n!["id"]!.ToString() == "A4")!["ancestors"]!.AsArray().Any(n => n!.ToString() == "A"));
                Check(data["options"]!.AsArray().Single(n => n!["id"]!.ToString() == "A4")!["parentName"]!.ToString().Contains("Área sintética A3"));
                await Status(client.GetAsync(Base + "/api/" + endpoint + "?level=1"), 403);
                await Status(client.GetAsync(Base + "/api/" + endpoint + "?unit=A3"), 422);
            }
            var progress = await Json(await client.GetAsync(Base + "/api/avance?unit=A&level=2")); Check(progress["summary"]!["target"]!.GetValue<int>() == 2);
            await shared.Sql("UPDATE unidades_responsables_poa SET tipo_ur='N' WHERE nivel_ur=3");
            foreach (var endpoint in new[] { "avance", "resultados" })
            {
                var grouped = await Json(await client.GetAsync(Base + "/api/" + endpoint + "?unit=A&level=3"));
                Check(grouped["levels"]!.AsArray().Any(n => n!.GetValue<int>() == 3));
                Check(grouped["units"]!.AsArray().Any(n => n!["id"]!.ToString() == "A3"));
                Check(!grouped["options"]!.AsArray().Any(n => n!["level"]!.GetValue<int>() == 3));
                if (endpoint == "avance") Check(grouped["summary"]!["target"]!.GetValue<int>() == 2);
            }
            await Role("responsable_ur_supervisor"); Check((await Json(await client.GetAsync(Base + "/api/avance")))["institutional"]!.GetValue<bool>());
            await Role("responsable_ur"); progress = await Json(await client.GetAsync(Base + "/api/avance"));
            Check(progress["levels"]!.AsArray().Count == 0 && !progress["options"]!.AsArray().Any(n => n!["id"]!.ToString() == "B"));
            await Status(client.GetAsync(Base + "/api/avance?unit=B"), 403);
            await shared.Sql("UPDATE unidades_responsables_poa SET num_empleado=NULL WHERE id_ur='A'; UPDATE unidades_responsables_poa SET num_empleado='0001' WHERE id_ur='A3'");
            progress = await Json(await client.GetAsync(Base + "/api/avance")); Check(progress["summary"]!["target"]!.GetValue<int>() == 2);
            Check(progress["units"]!.AsArray().Any(n => n!["id"]!.ToString() == "A3") && progress["options"]!.AsArray().All(n => n!["id"]!.ToString() == "A4"));
            await Status(client.GetAsync(Base + "/api/avance?unit=A31"), 403);
            await Status(client.GetAsync(Base + "/api/resultados?unit=A"), 403);
        });
        Test("población ambigua o fuente caída no se presenta como cero; captura independiente", async (app, client) =>
        {
            await Role("administrador"); await Login(app, client);
            await Nexo("UPDATE fixture_users SET origen_ur='multiple',\"ID_UR\"=NULL WHERE usuario_id=21");
            var progress = await Json(await client.GetAsync(Base + "/api/avance"));
            Check(progress["summary"]!["populationAvailable"]!.GetValue<bool>() && progress["summary"]!["target"]!.GetValue<int>()==2);
            var branch = (await Json(await client.GetAsync(Base + "/api/avance?unit=A")))["summary"]!;
            Check((int?)branch["target"] == 1 && (int?)branch["completed"] == 0 && (double?)branch["participation"] == 0);
            Check((int?)progress["summary"]!["unlocatedPeople"] == 1 && (int?)branch["unlocatedPeople"] == 0);
            await Nexo("UPDATE fixture_users SET origen_ur='adscripcion',\"ID_UR\"='A3',num_empleado='0001' WHERE usuario_id=21");
            progress = await Json(await client.GetAsync(Base + "/api/avance")); Check(progress["summary"]!["target"]!.GetValue<int>()==2);
            await Nexo("UPDATE fixture_users SET num_empleado='0002' WHERE usuario_id=21");
            // El doble simula fallo exclusivamente en lectura colectiva; las consultas personales siguen disponibles.
            await PopulationSourceFailure(true);
            try
            {
                progress = await Json(await client.GetAsync(Base + "/api/avance")); Check(progress["summary"]!["target"] is null && !progress["summary"]!["populationAvailable"]!.GetValue<bool>());
                var view = await Accept(client); await Status(client.PutAsJsonAsync(Base + "/api/encuesta", new DigitalSave(view.Version, Complete(view).Profile, view.Answers, view.Generation)), 200);
                Check(Convert.ToInt64(await Data("SELECT count(*) FROM cd_activity_events WHERE \"Payload\"->>'accion'='guardar'")) == 0);
            }
            finally { await PopulationSourceFailure(false); }
        });
    }
}
