using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Tdv2.Domain;
using Tdv2.Infrastructure;
using Tdv2.Security;

namespace Tdv2.Mide;

public sealed record MideReview(string State, Dictionary<string, string> Actions, Dictionary<string, decimal>? Weights, Dictionary<string, string>? Fields = null, List<Dictionary<string,string>>? NewActions = null);
public sealed record MideBackup(string Format, MideRows Rows, Dictionary<string,MideReportEdit>? Reports = null);
public sealed record MideChange(long Version, string Operation, string? Table, string? Id,
    Dictionary<string, string>? Row, MideReview? Review, MideBackup? Backup, string? Area, List<Dictionary<string,string>>? Updated = null, string[]? Removed = null, List<Dictionary<string,string>>? Axes = null, JsonElement? Document = null, Dictionary<string,string>? NewGoal = null, Dictionary<string,string>? NewIndicator = null, MideReportEdit? Report = null);
public sealed record MideHistory(long Version, DateTimeOffset At, long ActorId, string Actor, string Detail);
public sealed record MideView(long Version, MideRows Rows, MideHistory[] Events, Dictionary<string,string[]> Modified, JsonObject Reporting);

public sealed class MideStore(MideDbContext db, MideCatalog catalog, DatabaseConnections connections, AccessState session)
{
    public async Task<MideView> Read(CancellationToken ct)
    {
        var edition = await db.Editions.AsNoTracking().SingleAsync(ct);
        var events = await db.Events.AsNoTracking().Where(e => e.Version <= edition.Version)
            .OrderByDescending(e => e.Version).Take(100)
            .Select(e => new MideHistory(e.Version, e.At, e.ActorId, e.Actor, e.Detail)).ToArrayAsync(ct);
        var rows = catalog.Load(edition.Catalog);
        return new(edition.Version, rows, events, catalog.Modified(rows), MideReports.Read(edition.Reporting));
    }
    private async Task<MideRows> ReadCatalog(CancellationToken ct)
    {
        var json = await db.Editions.AsNoTracking().Select(e => e.Catalog).SingleAsync(ct);
        return catalog.Load(json);
    }
    public async Task<List<Dictionary<string,string>>> Glossary(CancellationToken ct) => (await ReadCatalog(ct))["glosario"];

    public async Task<object> Map(CancellationToken ct)
    {
        var edition = await db.Editions.AsNoTracking().SingleAsync(ct);
        var rows = catalog.Load(edition.Catalog);
        string[] tables = ["indicadoresPolitica", "accionesPolitica", "metas", "indicadoresPlan", "accionesPlan",
            "lineamientos", "pilares", "lineas", "fases", "unidades"];
        string[] fields = ["id", "name", "parent", "pillar", "phase", "lines", "shared", "weight", "areas", "state",
            "archived", "assigned", "focus", "decision", "y2026", "y2027", "y2028", "y2029", "y2030", "yF4"];
        return new {
            rows = tables.ToDictionary(t => t, t => rows[t].Where(r => r.GetValueOrDefault("archived") != "Archivado")
                .Select(r => r.Where(f => fields.Contains(f.Key)).ToDictionary())),
            reporting = MideReports.Read(edition.Reporting)
        };
    }

    public async Task<object> Guide(bool includeTerms, CancellationToken ct)
    {
        var rows = await ReadCatalog(ct);
        var thresholds = rows["umbrales"].Single();
        return new {
            pillars = rows["pilares"].Count(r => r["id"] != "T"),
            guidelines = rows["lineamientos"].Count(r => r["id"] != "GP"),
            phases = rows["fases"].Where(r => r["focus"] == "Sí").Select(r => r["id"]),
            green = thresholds["green"], yellow = thresholds["yellow"],
            labels = rows["textos"].Where(r => r["id"] is "v" or "a" or "r" or "n" or "s").ToDictionary(r => r["id"], r => r["text"]),
            terms = includeTerms ? rows["glosario"] : null
        };
    }

    public async Task<MideView> Save(MideChange input, MideScope scope, CancellationToken ct)
    {
        scope.RequireEditor();
        await using var identityConnection = await connections.Open("Tdv2", ct);
        await using var guard = await identityConnection.BeginTransactionAsync(ct);
        await session.Guard(identityConnection, guard, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var edition = await db.Editions.FromSqlRaw("SELECT * FROM mide_edicion WHERE \"Id\" = 1 FOR UPDATE").SingleAsync(ct);
        if (edition.Version != input.Version) throw new DomainProblem(409, "Otra persona guardó cambios. Recarga para revisar la versión vigente.");
        var rows = catalog.Load(edition.Catalog);
        var policyActionTotals = PolicyActionTotals(rows);
        string detail;
        if (input.Operation == "restore" && input.Backup is { Format: "mide-2026-v1", Rows: not null })
        {
            rows = input.Backup.Rows;
            if (input.Backup.Reports is { } snapshot)
            {
                var reporting = MideReports.Read(edition.Reporting);
                if (!MideReports.Snapshot(reporting).Keys.ToHashSet().SetEquals(snapshot.Keys))
                    throw MideCatalog.Invalid("El respaldo debe conservar los registros de rendición.");
                catalog.CompleteLegacyFields(rows);
                catalog.Validate(rows);
                foreach (var (key, edit) in snapshot) MideReports.Apply(reporting, key, edit, rows);
                edition.Reporting = reporting.ToJsonString();
            }
            detail = "Restauración del respaldo de catálogos";
        }
        else if (input.Operation == "report" && input.Table is "activities" or "poa" or "pide" && input.Id is not null && input.Report is not null)
        {
            var reporting = MideReports.Read(edition.Reporting);
            var before = reporting.ToJsonString();
            MideReports.Apply(reporting, input.Table + "/" + input.Id, input.Report, rows);
            edition.Reporting = reporting.ToJsonString();
            if (edition.Reporting == before) throw MideCatalog.Invalid("No hay cambios para guardar.");
            detail = $"Edición · Rendición de cuentas · {input.Id} · Nombre y acciones vinculadas";
        }
        else if (input.Operation == "create" && input.Table == "indicadoresPolitica" && input.Row is { } policyIndicator)
        {
            if (!rows["lineamientos"].Any(line => line["id"] == policyIndicator.GetValueOrDefault("parent"))
                || string.IsNullOrWhiteSpace(policyIndicator.GetValueOrDefault("name")))
                throw MideCatalog.Invalid("Selecciona un lineamiento y escribe el nombre del indicador.");
            var prefix = "IP" + policyIndicator["parent"];
            var reserved = rows["indicadoresPolitica"].Concat(rows["indicadoresPlan"]).Select(r => r["id"]).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var id = prefix;
            for (int suffix = 2; reserved.Contains(id); suffix++) id = $"{prefix}-{suffix}";
            policyIndicator["id"] = id;
            detail = Add(rows[input.Table], policyIndicator, catalog.Schema[input.Table].Title);
        }
        else if (input.Operation is "settings" or "resetSettings")
            detail = MideSettings.Apply(rows, catalog, input.Table, input.Document, input.Operation == "resetSettings");
        else if (input.Operation is ("createPlanAction" or "editPlanAction") && input.Table == "accionesPlan" && input.Row is not null && input.Id == input.Row.GetValueOrDefault("id"))
        {
            var changes = new List<string>();
            if (input.NewGoal is { } goal)
            {
                if (input.NewIndicator is null || goal.GetValueOrDefault("id") != input.NewIndicator.GetValueOrDefault("parent"))
                    throw MideCatalog.Invalid("Vincula el indicador a la meta nueva.");
                changes.Add(Add(rows["metas"], goal, "Metas del Plan"));
            }
            if (input.NewIndicator is { } indicator)
            {
                if (indicator.GetValueOrDefault("id") != input.Row.GetValueOrDefault("parent"))
                    throw MideCatalog.Invalid("Vincula la acción al indicador nuevo.");
                changes.Add(Add(rows["indicadoresPlan"], indicator, "Indicadores del Plan"));
            }
            var prior = rows["accionesPlan"].Find(a => a["id"] == input.Id);
            if ((prior is null) != (input.Operation == "createPlanAction")) throw MideCatalog.Invalid("La clave de la acción ya existe o cambió.");
            changes.Add(prior is null ? Add(rows["accionesPlan"], input.Row, "Acciones del Plan")
                : Replace(prior, input.Row, catalog.Schema["accionesPlan"], input.Id!));
            detail = string.Join(" · ", changes);
        }
        else if (input.Operation == "pide")
        {
            var changes = new List<string>();
            foreach (var (key, edits) in new[] { ("ejes", input.Axes), ("lineas", input.Updated) })
            {
                var touched = new HashSet<string>();
                foreach (var row in edits ?? [])
                {
                    if (row?.GetValueOrDefault("id") is not { } id || !touched.Add(id)
                        || rows[key].Find(r => r["id"] == id) is not { } old)
                        throw MideCatalog.Invalid("Revisa la clave del eje o la línea PIDE.");
                    changes.Add(Replace(old, row, catalog.Schema[key], id));
                }
            }
            if (changes.Count == 0) throw MideCatalog.Invalid("No hay cambios para guardar.");
            detail = string.Join(" · ", changes);
        }
        else if (input.Operation == "catalog" && input.Table is "pilares" or "metas" or "unidades" or "ejes" or "lineas"
            or "dgesui" or "glosario" or "fases" or "tablero" or "textos" or "umbrales" or "marcos" or "priorizacion")
        {
            var table = catalog.Schema[input.Table];
            var list = rows[input.Table];
            var changes = new List<string>();
            var touched = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var id in input.Removed ?? [])
            {
                if (!table.Remove || !touched.Add(id) || list.Find(r => r["id"] == id) is not { } removed)
                    throw MideCatalog.Invalid("La baja no corresponde a un registro del catálogo.");
                list.Remove(removed);
                changes.Add(input.Table == "glosario" ? $"Baja · Glosario · {id} · {removed["name"]}" : "Baja " + id);
            }
            foreach (var row in input.Updated ?? [])
            {
                if (row?.GetValueOrDefault("id") is not { Length: > 0 } id || !touched.Add(id))
                    throw MideCatalog.Invalid("Revisa las claves del catálogo.");
                if (list.Find(r => r["id"] == id) is { } old) changes.Add(Replace(old, row, table, id));
                else if (table.Create) changes.Add(Add(list, row, table.Title));
                else throw MideCatalog.Invalid("Este catálogo tiene claves fijas.");
            }
            if (changes.Count == 0) throw MideCatalog.Invalid("No hay cambios para guardar.");
            detail = input.Table == "priorizacion"
                ? "Pesos de priorización · Criterios · " + string.Join(", ", list.Select(r => r["weight"]))
                : string.Join(" · ", changes);
        }
        else if (input.Operation == "resetTable" && input.Table is "pilares" or "metas" or "instrumentos" or "glosario" or "priorizacion"
            or "tablero" or "textos" or "fases" or "unidades" or "lineas" or "dgesui")
        {
            rows[input.Table] = catalog.Load(null)[input.Table];
            detail = "Restablecimiento · " + catalog.Schema[input.Table].Title;
        }
        else
        {
            if (input.Table is null || !catalog.Schema.TryGetValue(input.Table, out var table) || string.IsNullOrWhiteSpace(input.Id))
                throw MideCatalog.Invalid("El catálogo o la clave no son válidos.");
            var list = rows[input.Table];
            var old = list.Find(r => r["id"] == input.Id);
            if (input.Operation == "delete" && input.Table is "accionesPolitica" or "accionesPlan"
                && MideReports.Snapshot(MideReports.Read(edition.Reporting)).Values.Any(r => r.Links.Contains(input.Id)))
                throw MideCatalog.Invalid("Desvincula la acción de sus reportes antes de eliminarla.");
            detail = input.Operation switch
            {
                "evaluation" when old is not null && input.Table is "indicadoresPlan" or "indicadoresPolitica"
                    => MideEvaluation.Save(old, input.Document),
                "review" when old is not null && input.Table is "indicadoresPlan" or "indicadoresPolitica" && input.Review is not null
                    => Review(rows, input.Table, old, input.Review),
                "bulk" when old is not null && input.Table is "indicadoresPlan" or "indicadoresPolitica"
                    => Ratify(rows, input.Table, old, input.Area),
                "save" when input.Row is not null && old is not null => Replace(old, input.Row, table, input.Id),
                "create" when input.Row is not null && table.Create && old is null && input.Row.GetValueOrDefault("id") == input.Id
                    => Add(list, input.Row, table.Title),
                "delete" when input.Table != "indicadoresPolitica" && old is not null && table.Remove && list.Remove(old) => $"Baja · {table.Title} · {input.Id}",
                "reset" when old is not null && catalog.Original(input.Table, input.Id) is { } original
                    => Reset(old, original, table, input.Table),
                _ => throw MideCatalog.Invalid("Esa operación no está disponible para el registro.")
            };
        }
        catalog.CompleteLegacyFields(rows);
        catalog.Validate(rows);
        if (input.Table is "accionesPolitica" or "indicadoresPolitica")
            foreach (var (id, total) in PolicyActionTotals(rows))
                if (total != 100m && (!policyActionTotals.TryGetValue(id, out var prior) || total != prior))
                    throw MideCatalog.Invalid($"Los pesos de {id} deben sumar exactamente 100 %. Ajústalos juntos en Pesos y acciones.");
        if (input.Operation == "settings" && input.Table == "politica"
            || input.Table == "marcos" && (input.Operation == "save" && input.Id == "politica"
                || input.Operation == "catalog" && input.Updated?.Any(r => r.GetValueOrDefault("id") == "politica") == true))
            MideSettings.ValidateManagement(rows);
        var json = JsonSerializer.Serialize(rows);
        if (json.Length > 4000000) throw MideCatalog.Invalid("El catálogo supera el tamaño permitido.");
        edition.Catalog = json;
        edition.Version++;
        db.Events.Add(new() { Version = edition.Version, At = DateTimeOffset.UtcNow, Actor = scope.Profile.User.Email,
            ActorId = scope.Profile.NexoUserId!.Value, MicrosoftObject = scope.MicrosoftObject, MicrosoftTenant = scope.Tenant, Detail = detail });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await Read(ct);
    }
    private static Dictionary<string,decimal> PolicyActionTotals(MideRows rows) =>
        rows["accionesPolitica"].Where(a => a["archived"] == "Activo" && a["state"] != "En validación")
            .GroupBy(a => a["parent"]).ToDictionary(g => g.Key, g => g.Sum(a => decimal.Parse(
                string.IsNullOrEmpty(a["weight"]) ? "0" : a["weight"], CultureInfo.InvariantCulture)));

    private static string Add(List<Dictionary<string,string>> list, Dictionary<string,string> row, string title)
    {
        if (row.GetValueOrDefault("id") is not { Length: > 0 }) throw MideCatalog.Invalid("Escribe la clave del registro.");
        list.Add(row);
        return $"Alta · {title} · {row["id"]}";
    }
    private static string Replace(Dictionary<string,string> old, Dictionary<string,string> row, MideTable table, string id, string action = "Edición")
    {
        if (row.GetValueOrDefault("id") != id) throw MideCatalog.Invalid("La clave del registro es permanente.");
        if (old.TryGetValue("evaluation", out var evaluation)) row["evaluation"] = evaluation;
        if (old.TryGetValue("decision", out var decision)) row.TryAdd("decision", decision);
        if (old.TryGetValue("assigned", out var assigned)) row.TryAdd("assigned", assigned);
        var fields = table.Fields.Where(f => old.GetValueOrDefault(f.Key) != row.GetValueOrDefault(f.Key)).Select(f => f.Label).ToArray();
        old.Clear();
        foreach (var (key, value) in row) old[key] = value;
        return $"{action} · {table.Title} · {id} · {string.Join(", ", fields)}";
    }
    private static string Reset(Dictionary<string,string> old, Dictionary<string,string> original, MideTable table, string tableKey)
    {
        var row = new Dictionary<string,string>(original);
        if (tableKey is "accionesPolitica" or "accionesPlan")
            foreach (var key in old.Keys.Where(k => k.StartsWith('y') || k is "baseline" or "archived" or "state"))
                row[key] = old[key];
        return Replace(old, row, table, old["id"], "Restablecimiento");
    }
    private static Dictionary<string,string>[] Actions(MideRows rows, string table, Dictionary<string,string> indicator)
    {
        if (indicator["archived"] != "Activo") throw MideCatalog.Invalid("Reactiva el indicador antes de ratificarlo.");
        var actionsTable = table == "indicadoresPlan" ? "accionesPlan" : "accionesPolitica";
        return rows[actionsTable].Where(r => r["parent"] == indicator["id"] && r["archived"] == "Activo").ToArray();
    }
    private static string Ratify(MideRows rows, string table, Dictionary<string,string> indicator, string? area)
    {
        if (area is not (null or "" or "DGTI" or "SID" or "STE" or "SOR" or "SDS"))
            throw MideCatalog.Invalid("El área seleccionada no existe.");
        var actions = Actions(rows, table, indicator).Where(r => r["state"] != "En validación"
            && (string.IsNullOrEmpty(area) || r["areas"].Split(',').Contains(area))).ToArray();
        return Review(rows, table, indicator, new("Ratificado", actions.ToDictionary(r => r["id"], _ => "Ratificado"), null));
    }
    private static string Review(MideRows rows, string table, Dictionary<string,string> indicator, MideReview review)
    {
        var changes = new List<string>();
        var list = rows[table == "indicadoresPlan" ? "accionesPlan" : "accionesPolitica"];
        if (review.NewActions is { Count: > 0 } && review.Weights is null)
            throw MideCatalog.Invalid("Revisa los pesos al agregar acciones.");
        foreach (var row in review.NewActions ?? [])
        {
            if (row?.GetValueOrDefault("id") is not { Length: > 0 } id || row.GetValueOrDefault("parent") != indicator["id"]
                || row.GetValueOrDefault("archived") != "Activo" || row.GetValueOrDefault("state") != "Propuesto"
                || list.Any(r => r["id"] == id))
                throw MideCatalog.Invalid("Revisa la clave y el indicador de la acción nueva.");
            list.Add(row);
            changes.Add("Alta de acción " + id);
        }
        var actions = Actions(rows, table, indicator).ToDictionary(r => r["id"]);
        if (review.Actions is null || review.Actions.Keys.Except(actions.Keys).Any())
            throw MideCatalog.Invalid("Las acciones deben pertenecer al indicador.");
        void State(Dictionary<string,string> row, string value)
        {
            if (row["state"] != value) changes.Add($"{row["id"]} ({row["state"]} → {value})");
            row["state"] = value;
        }
        if (review.Fields is not null)
        {
            foreach (var (key, value) in review.Fields)
            {
                if (key is not ("name" or "y2026" or "y2027" or "y2028" or "y2029" or "y2030" or "yF4"))
                    throw MideCatalog.Invalid("Campo de revisión inválido.");
                indicator[key] = value;
                changes.Add(key == "name" ? "Nombre del indicador" : "Meta " + key[1..]);
            }
        }
        State(indicator, review.State);
        foreach (var (id, value) in review.Actions) State(actions[id], value);
        if (review.Weights is { } weights)
        {
            var active = actions.Values.Where(r => r["state"] != "En validación").Select(r => r["id"]).ToHashSet();
            if (!active.SetEquals(weights.Keys) || weights.Values.Any(v => v < 0 || v > 100)
                || (table == "indicadoresPolitica" ? weights.Values.Sum() != 100m : active.Count > 0 && Math.Abs(weights.Values.Sum() - 100) > 0.5m))
                throw MideCatalog.Invalid("Los pesos de las acciones disponibles deben sumar 100 %.");
            foreach (var (id, value) in weights)
            {
                actions[id]["weight"] = value.ToString(CultureInfo.InvariantCulture);
                changes.Add($"{id} ({value} %)");
            }
        }
        return $"Ratificación · {indicator["id"]} · {string.Join(", ", changes)}";
    }
}
