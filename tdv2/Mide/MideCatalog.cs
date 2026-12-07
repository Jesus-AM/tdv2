using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Tdv2.Domain;

namespace Tdv2.Mide;

public sealed record MideField(string Key, string Label, string? Kind, string? Ref, string[]? Choices,
    bool Required, bool ReadOnly, decimal? Min, decimal? Max, decimal? Step, int? MaxLength);
public sealed record MideTable(string Title, MideField[] Fields, bool Create, bool Remove)
{
    public string[] OriginalIds { get; internal set; } = [];
}
public sealed class MideRows : Dictionary<string, List<Dictionary<string, string>>>;
public sealed record MideContract(Dictionary<string, MideTable> Schema, MideRows Rows);

public sealed class MideCatalog
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly MideContract contract;
    public Dictionary<string, MideTable> Schema => contract.Schema;
    public MideCatalog(string path)
    {
        contract = JsonSerializer.Deserialize<MideContract>(File.ReadAllText(path), Json)!;
        CompleteLegacyFields(contract.Rows);
        foreach (var (key, table) in Schema) table.OriginalIds = contract.Rows[key].Select(r => r["id"]).ToArray();
    }
    public MideRows Load(string? catalog)
    {
        var rows = JsonSerializer.Deserialize<MideRows>(catalog ?? JsonSerializer.Serialize(contract.Rows))!;
        CompleteLegacyFields(rows);
        return rows;
    }
    public void CompleteLegacyFields(MideRows rows)
    {
        foreach (var key in new[] { "indicadoresPlan", "indicadoresPolitica" })
            if (rows.TryGetValue(key, out var indicators) && indicators is not null)
                foreach (var indicator in indicators) indicator?.TryAdd("evaluation", "");
        foreach (var key in new[] { "indicadoresPolitica", "accionesPolitica", "indicadoresPlan", "accionesPlan" })
            if (rows.TryGetValue(key, out var records) && records is not null)
                foreach (var record in records) record?.TryAdd("decision", "");
        foreach (var key in new[] { "pilares", "metas", "lineamientos", "instrumentos" })
            if (rows.TryGetValue(key, out var list) && list is not null)
                foreach (var row in list)
                    if (row is not null && !row.ContainsKey("assigned") && row.TryGetValue("id", out var id))
                        row["assigned"] = Original(key, id)?.GetValueOrDefault("assigned") ?? "";
    }
    public Dictionary<string, string[]> Modified(MideRows rows) => rows.ToDictionary(pair => pair.Key,
        pair => pair.Value.Where(r => Original(pair.Key, r["id"]) is { } original
            && original.Any(f => r.GetValueOrDefault(f.Key) != f.Value)).Select(r => r["id"]).ToArray());
    public static DomainProblem Invalid(string message) => new(422, message);
    public Dictionary<string, string>? Original(string table, string id) => contract.Rows[table].Find(row => row["id"] == id);
    private static decimal Number(string value) => decimal.TryParse(value, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign,
        CultureInfo.InvariantCulture, out var number) ? number : throw Invalid("Escribe un número válido.");

    public void Validate(MideRows rows)
    {
        if (!Schema.Keys.ToHashSet().SetEquals(rows.Keys) || rows.Values.Any(list => list is null || list.Count > 2000))
            throw Invalid("La estructura del catálogo no corresponde a MIDE.");
        foreach (var (key, table) in Schema)
        {
            var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var row in rows[key])
            {
                if (row is null || !row.TryGetValue("id", out var id) || id is null || !Regex.IsMatch(id, @"\A[A-Za-z0-9._-]{1,40}\z") || !ids.Add(id)
                    || row.Count != table.Fields.Length + 1) throw Invalid("Clave inválida o duplicada en " + table.Title + ".");
                var original = Original(key, id);
                if (original is null && !table.Create) throw Invalid("Este catálogo tiene claves fijas.");
                if (key == "indicadoresPlan" && !Regex.IsMatch(id, @"\AI[0-9A-Za-z._-]{1,10}\z")
                    || key == "lineamientos" && id != "GP" && !Regex.IsMatch(id, @"\A\d+(\.\d+){1,3}\z")
                    || key == "instrumentos" && !Regex.IsMatch(id, @"\A[A-Z0-9]{2,8}\z")) throw Invalid("Revisa el formato de la clave.");
                foreach (var field in table.Fields)
                {
                    if (!row.TryGetValue(field.Key, out var v) || v is null || v.Length > (field.MaxLength ?? (field.Kind is "sections" or "object" ? 65536 : 8000))
                        || field.Required && string.IsNullOrWhiteSpace(v) || field.ReadOnly && original?[field.Key] != v)
                        throw Invalid($"Revisa {field.Label} en {id}.");
                    if (v.Length == 0) continue;
                    var values = field.Kind == "multi" ? v.Split(',') : [v];
                    // Trece acciones del original comparten un dato con otra acción de Política.
                    // El editor de la referencia sólo ofrece acciones del Plan para vínculos nuevos.
                    var sourceLink = field.Key == "shared" && original?.GetValueOrDefault("shared") == v
                        && rows["accionesPolitica"].Any(r => r?.GetValueOrDefault("id") == v);
                    if (values.Distinct().Count() != values.Length || field.Choices is not null && values.Except(field.Choices).Any()
                        || field.Ref is not null && !sourceLink && values.Any(value => !rows[field.Ref].Any(r => r?.GetValueOrDefault("id") == value)))
                        throw Invalid($"La selección de {field.Label} en {id} no es válida.");
                    if (field.Kind == "number")
                    {
                        var n = Number(v);
                        if (n < field.Min || n > field.Max || field.Step > 0 && n % field.Step != 0
                            || row.GetValueOrDefault("unit") == "%" && field.Key.StartsWith('y') && n > 100)
                            throw Invalid($"Revisa el rango y la precisión de {field.Label} en {id}.");
                    }
                    if (field.Kind == "evaluation") MideEvaluation.Validate(v);
                    if (field.Kind is "sections" or "object") ValidateDocument(field.Kind, v, original?.GetValueOrDefault(field.Key));
                }
                if (key == "indicadoresPolitica" && !Regex.IsMatch(id, @"\AIP" + Regex.Escape(row["parent"]) + @"(?:-(?:[2-9]|[1-9][0-9]+))?\z")) throw Invalid("La clave del indicador debe corresponder al lineamiento.");
                if (key == "lineamientos" && original is not null && original["pillar"] != row["pillar"]) throw Invalid("Conserva el pilar del lineamiento original.");
            }
            if (!table.Remove && contract.Rows[key].Any(r => !ids.Contains(r["id"]))) throw Invalid("Faltan registros de " + table.Title + ".");
            if (key == "lineamientos" && contract.Rows[key].Any(r => !ids.Contains(r["id"]))) throw Invalid("Los lineamientos originales se pueden restablecer.");
        }
        if (rows["glosario"].Select(r => r["name"].Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Count() != rows["glosario"].Count)
            throw Invalid("Ese término ya existe en el glosario.");
        if (rows["indicadoresPlan"].Concat(rows["indicadoresPolitica"]).Select(r => r["id"]).Distinct().Count()
            != rows["indicadoresPlan"].Count + rows["indicadoresPolitica"].Count ||
            rows["accionesPlan"].Concat(rows["accionesPolitica"]).Select(r => r["id"]).Distinct().Count()
            != rows["accionesPlan"].Count + rows["accionesPolitica"].Count) throw Invalid("La clave ya se usa en el otro catálogo.");
        if (!rows["fases"].Any(r => r["focus"] == "Sí")) throw Invalid("Deja al menos una fase en foco.");
        var threshold = rows["umbrales"].Single();
        if (Number(threshold["green"]) <= Number(threshold["yellow"])) throw Invalid("El umbral verde debe superar al amarillo.");
        var instruments = rows["instrumentos"].ToDictionary(r => r["id"], r => InstrumentKeys(r["sections"]));
        foreach (var instrument in rows["instrumentos"])
            if (instrument["kpis"].Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Except(instruments[instrument["id"]]).Any())
                throw Invalid("Usa claves de campos existentes para las cifras destacadas.");
        foreach (var action in rows["accionesPlan"].Concat(rows["accionesPolitica"]))
        {
            if (action["unit"].StartsWith("Entregable") && action["direction"] != "Entregable")
                throw Invalid("La unidad Entregable requiere el sentido Entregable.");
            if (action["metric"] != "" || action["instrument"] != "")
                if (!instruments.TryGetValue(action["instrument"], out var keys) || !keys.Contains(action["metric"]))
                    throw Invalid("Selecciona un campo del instrumento vinculado.");
        }
        var used = rows["accionesPlan"].Select(r => r["parent"]).ToHashSet();
        if (rows["metas"].Any(m => m["archived"] == "Archivado" && rows["indicadoresPlan"].Any(i => i["parent"] == m["id"] && used.Contains(i["id"]))))
            throw Invalid("Reasigna las acciones antes de archivar la meta.");
    }

    private static HashSet<string> InstrumentKeys(string raw)
    {
        using var doc = JsonDocument.Parse(raw);
        return doc.RootElement.EnumerateArray().SelectMany(s => s.GetProperty("campos").EnumerateArray())
            .Select(f => f.GetProperty("k").GetString()!).ToHashSet();
    }

    private static void ValidateDocument(string kind, string raw, string? original)
    {
        try
        {
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (kind == "object")
            {
                using var baseline = JsonDocument.Parse(original!);
                if (root.ValueKind != JsonValueKind.Object || baseline.RootElement.EnumerateObject()
                    .Any(p => !root.TryGetProperty(p.Name, out var v) || v.ValueKind != p.Value.ValueKind))
                    throw Invalid("Conserva los apartados y tipos del catálogo original.");
                return;
            }
            var keys = new HashSet<string>();
            foreach (var section in root.EnumerateArray())
            {
                if (string.IsNullOrWhiteSpace(section.GetProperty("n").GetString())) throw Invalid("Escribe el nombre de la sección.");
                foreach (var field in section.GetProperty("campos").EnumerateArray())
                {
                    var key = field.GetProperty("k").GetString() ?? "";
                    if (!Regex.IsMatch(key, @"\A[A-Za-z0-9_]{1,24}\z") || !keys.Add(key)
                        || string.IsNullOrWhiteSpace(field.GetProperty("n").GetString())
                        || field.GetProperty("u").GetString() is not ("num" or "pct" or "esc"))
                        throw Invalid("Revisa las claves, nombres y unidades de los campos.");
                }
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException)
        { throw Invalid("El JSON no tiene la estructura requerida."); }
    }
}
