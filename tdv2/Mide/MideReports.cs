using System.Text.Json;
using System.Text.Json.Nodes;
using Tdv2.Domain;

namespace Tdv2.Mide;

public sealed record MideReportEdit(string Name, string[] Links);

internal static class MideReports
{
    public static JsonObject Read(string? json) => json is null
        ? throw new DomainProblem(503, "El catálogo de rendición de MIDE no está disponible.")
        : JsonNode.Parse(json)!.AsObject();

    public static Dictionary<string,MideReportEdit> Snapshot(JsonObject reports) =>
        reports.SelectMany(group => group.Value!.AsArray().Select(row => new {
            Key = group.Key + "/" + (string?)row!["id"],
            Edit = row.Deserialize<MideReportEdit>(MideCatalog.Json)!
        })).ToDictionary(r => r.Key, r => r.Edit);

    public static void Apply(JsonObject reports, string key, MideReportEdit edit, MideRows rows)
    {
        var pair = key.Split('/', 2);
        var row = pair.Length == 2 && reports[pair[0]] is JsonArray list
            ? list.FirstOrDefault(r => (string?)r?["id"] == pair[1]) : null;
        if (row is null || edit is null || string.IsNullOrWhiteSpace(edit.Name) || edit.Name.Length > 1000 || edit.Links is null
            || edit.Links.Distinct().Count() != edit.Links.Length
            || edit.Links.Except(rows["accionesPolitica"].Concat(rows["accionesPlan"]).Select(a => a["id"])).Any())
            throw MideCatalog.Invalid("Revisa el nombre y las acciones vinculadas del reporte.");
        row["name"] = edit.Name.Trim();
        row["links"] = JsonSerializer.SerializeToNode(edit.Links);
    }
}
