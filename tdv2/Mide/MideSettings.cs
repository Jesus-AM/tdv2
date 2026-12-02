using System.Text.Json;

namespace Tdv2.Mide;

internal static class MideSettings
{
    private static readonly Dictionary<string,string[]> Sections = new()
    {
        ["fasesCfg"] = ["fases"], ["tablero"] = ["tablero"], ["textos"] = ["textos"], ["glosario"] = ["glosario"],
        ["instrumentos"] = ["instrumentos"], ["pide"] = ["ejes","lineas"], ["poaUR"] = ["unidades"], ["dgesui"] = ["dgesui"]
    };
    private static readonly (string Key,string Prefix,string Field)[] Assignments =
    [
        ("pilares","p","assigned"), ("lineamientos","l","assigned"), ("metas","h","assigned"),
        ("indicadoresPlan","m","areas"), ("indicadoresPolitica","m","areas"),
        ("accionesPlan","a","areas"), ("accionesPolitica","a","areas"), ("lineas","x","areas"), ("instrumentos","n","assigned")
    ];

    public static void ValidateManagement(MideRows rows)
    {
        var actionIds = rows["accionesPlan"].Concat(rows["accionesPolitica"]).Select(r => r["id"]).ToHashSet();
        using var document = JsonDocument.Parse(rows["marcos"].Single(r => r["id"] == "politica")["document"]);
        var management = document.RootElement.GetProperty("gestion");
        var invalid = MideCatalog.Invalid("Revisa los indicadores asignados a la gestión de la Política.");
        if (management.ValueKind != JsonValueKind.Object || !management.TryGetProperty("med", out var links)
            || links.ValueKind != JsonValueKind.Object) throw invalid;
        foreach (var key in new[] { "roles", "mec", "seg" })
        {
            if (!management.TryGetProperty(key, out var labels) || labels.ValueKind != JsonValueKind.Array
                || labels.EnumerateArray().Any(label => label.ValueKind != JsonValueKind.String)
                || !links.TryGetProperty(key, out var list) || list.ValueKind != JsonValueKind.Array
                || list.GetArrayLength() != labels.GetArrayLength()) throw invalid;
            foreach (var item in list.EnumerateArray())
                if (item.ValueKind != JsonValueKind.Array || item.EnumerateArray()
                    .Any(code => code.ValueKind != JsonValueKind.String || !actionIds.Contains(code.GetString()!)))
                    throw invalid;
        }
    }

    public static string Apply(MideRows rows, MideCatalog catalog, string? section, JsonElement? document, bool reset)
    {
        var original = reset ? catalog.Load(null) : null;
        var invalid = MideCatalog.Invalid("Revisa el formato JSON del catálogo seleccionado.");
        try
        {
            if (section is "politica" or "pitd" or "dgti")
            {
                var row = rows["marcos"].Single(r => r["id"] == section);
                row["document"] = reset ? catalog.Original("marcos",section)!["document"] : document?.GetRawText() ?? throw invalid;
            }
            else if (section == "asig")
            {
                var values = reset ? null : document?.Deserialize<Dictionary<string,string[]>>() ?? throw invalid;
                var targets = Assignments.SelectMany(a => rows[a.Key].Select(r => (Key:a.Prefix+":"+r["id"], Row:r, a.Field, Table:a.Key))).ToArray();
                if (values is not null && values.Keys.Except(targets.Select(t => t.Key)).Any()) throw invalid;
                foreach (var target in targets)
                {
                    if (reset) target.Row[target.Field] = catalog.Original(target.Table,target.Row["id"])?.GetValueOrDefault(target.Field) ?? "";
                    else if (values!.TryGetValue(target.Key, out var areas) && areas is not null)
                        target.Row[target.Field] = string.Join(",",areas);
                    else throw invalid;
                }
            }
            else if (section is not null && Sections.TryGetValue(section,out var tables))
            {
                var replacement = original;
                if (replacement is null)
                {
                    if (tables.Length == 1) replacement = new() { [tables[0]] = document?.Deserialize<List<Dictionary<string,string>>>() ?? throw invalid };
                    else replacement = document?.Deserialize<MideRows>() ?? throw invalid;
                    if (!tables.ToHashSet().SetEquals(replacement.Keys)) throw invalid;
                }
                foreach (var key in tables) rows[key] = replacement[key];
            }
            else throw invalid;
        }
        catch (JsonException) { throw invalid; }
        return $"{(reset ? "Restablecimiento" : "Edición")} · {section} · Configuración";
    }
}
