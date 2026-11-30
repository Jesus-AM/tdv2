using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tdv2.Domain;

namespace Tdv2.Competencias;

// Sólo transporta referencias de organización. Los informes y perfiles se leen después del filtro.
internal static class DigitalReportUnits
{
    private sealed record Reference(Guid Id, bool Archived, string UnitId, string? Unit, string? Ancestors, bool Legacy);

    internal static async Task<(Dictionary<Guid, string> Current, Dictionary<Guid, string> Archived, HashSet<Guid> Direct)> Read(
        DigitalDbContext db, DigitalScope scope, string[] ids, Guid generation, bool archived, CancellationToken ct)
    {
        var allowed = ids.ToHashSet(StringComparer.Ordinal);
        var directory = scope.Directory.Units.Values.Select(u => scope.Chain(u.Id)).OfType<Unit[]>()
            .ToLookup(chain => (chain[0].Code, chain[0].Level));
        var codes = ids.Select(id => scope.Directory.Get(id)!.Code).Distinct().ToArray();
        var references = await db.Database.SqlQuery<Reference>($"""
            WITH refs AS (
                SELECT s."Id", false AS "Archived", s."UnitId", s."InstitutionJson" AS org
                FROM cd_surveys s
                UNION ALL
                SELECT h."Id", true, h."UnitId", h."SnapshotJson"->'InstitutionJson'
                FROM cd_submissions h JOIN cd_surveys s ON s."Id"=h."SurveyId" AND s."CompletedAt" IS NULL
                WHERE {archived} AND h."Generation"={generation}
                  AND NOT EXISTS (SELECT FROM cd_submissions n WHERE n."SurveyId"=h."SurveyId"
                      AND n."Generation"=h."Generation" AND n."Revision">h."Revision")
            )
            SELECT "Id","Archived","UnitId",(org->'unit')::text AS "Unit",(org->'ancestors')::text AS "Ancestors",
                coalesce(org=jsonb_build_object(),false) AS "Legacy"
            FROM refs WHERE "UnitId" IS NOT NULL AND ("UnitId"=ANY({ids}) OR EXISTS (
                SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(org->'ancestors')='array' THEN org->'ancestors' ELSE '[]'::jsonb END) node
                WHERE node->>'code'=ANY({codes})))
            """).ToArrayAsync(ct);
        var current = new Dictionary<Guid, string>();
        var history = new Dictionary<Guid, string>();
        var direct = new HashSet<Guid>();
        foreach (var reference in references)
        {
            string? match = null;
            var exact = true;
            if (reference.Legacy && allowed.Contains(reference.UnitId) && scope.Chain(reference.UnitId) is not null)
                match = reference.UnitId;
            else if (reference.Unit is not null && reference.Ancestors is not null)
            {
                DigitalUnitOption? unit;
                DigitalUnitOption[]? chain;
                try
                {
                    unit = JsonSerializer.Deserialize<DigitalUnitOption>(reference.Unit, DigitalInstrument.Json);
                    chain = JsonSerializer.Deserialize<DigitalUnitOption[]>(reference.Ancestors, DigitalInstrument.Json);
                }
                catch (JsonException) { continue; }
                if (unit is null || chain is not { Length: > 0 } || unit.Id != reference.UnitId || !unit.LevelKnown
                    || chain.Any(n => n is null || !n.LevelKnown || string.IsNullOrWhiteSpace(n.Id) || string.IsNullOrWhiteSpace(n.Code))
                    || (chain[0].Id, chain[0].Code, chain[0].Level, chain[0].Parent) != (unit.Id, unit.Code, unit.Level, unit.Parent)
                    || chain.Select(n => n.Id).Distinct().Count() != chain.Length
                    || chain.Where((n, i) => i + 1 == chain.Length ? !string.IsNullOrWhiteSpace(n.Parent)
                        : n.Parent != chain[i+1].Id || n.Level <= chain[i+1].Level).Any()) continue;
                // Si desapareció una dependencia, su superior comprobado aún puede incluir
                // el envío. La fila cuenta como descendiente y no como entrega directa de ese superior.
                for (var i = 0; i < chain.Length && match is null; i++)
                {
                    var node = chain[i];
                    var matches = directory[(node.Code, node.Level)].Where(path =>
                        path.Select(n => (n.Code, n.Level)).SequenceEqual(chain.Skip(i).Select(n => (n.Code, n.Level)))).ToArray();
                    match = matches.Length == 1 ? matches[0][0].Id : matches.FirstOrDefault(p => p[0].Id == node.Id)?[0].Id;
                    exact = i == 0;
                }
            }
            if (match is null || !allowed.Contains(match)) continue;
            (reference.Archived ? history : current).Add(reference.Id, match);
            if (exact) direct.Add(reference.Id);
        }
        return (current, history, direct);
    }
}
