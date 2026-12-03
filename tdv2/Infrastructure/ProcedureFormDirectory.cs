using Tdv2.Domain;
using Tdv2.Web;

namespace Tdv2.Infrastructure;

internal sealed record CatalogUnit(string Id, int Year, string Code, string? Name, string? Parent, int? Level, string? Kind, bool Latest)
{
    internal Unit Capture(int? formYear = null) => new(Id, Code, Name, Level ?? 0, Parent,
        formYear ?? Year, Kind: Kind, LevelKnown: Level.HasValue);
}

internal sealed record FormReference(long Id, string UnitId, int Year, bool HasCapture);

// El ID de navegación acredita la UR vigente. El ID de almacenamiento conserva las
// respuestas, reservas, posiciones, recibos y envíos en sus filas originales.
internal sealed class ProcedureFormDirectory(CatalogUnit[] history, Unit[] present)
{
    internal const string Retired = "UR no existe en el catálogo vigente";
    internal const string Review = "Correspondencia de UR pendiente de revisión";
    private readonly ILookup<(int, string), CatalogUnit> byId = history.ToLookup(u => (u.Year, u.Id));
    private readonly ILookup<string, CatalogUnit> byCode = history.ToLookup(u => u.Code);
    private readonly ILookup<string, Unit> live = present.ToLookup(u => u.Code);

    private readonly Dictionary<string, Unit> presentById = present.ToDictionary(u => u.Id);

    private CatalogUnit? At(int year, string id)
    {
        var rows = byId[(year, id)];
        var first = rows.FirstOrDefault();
        if (first is null || rows.Any(u => u.Code != first.Code || u.Parent != first.Parent || u.Level != first.Level))
            return null;
        var current = presentById.GetValueOrDefault(id);
        return current?.Year == year
            ? rows.FirstOrDefault(u => string.Equals(u.Name?.Trim(), current.Description?.Trim(), StringComparison.OrdinalIgnoreCase)) ?? first
            : first;
    }

    // Exigir una única ruta de claves por ejercicio. La coincidencia de dos códigos
    // no basta si el nombre, nivel o superior institucional distinguen otra unidad.
    private IEnumerable<CatalogUnit> Lineage(CatalogUnit leaf)
    {
        var seen = new HashSet<string>();
        for (var node = leaf; node is not null && seen.Add(node.Id); node = At(node.Year, node.Parent!))
        {
            yield return node;
            if (string.IsNullOrEmpty(node.Parent)) break;
        }
    }

    private bool Same(CatalogUnit a, CatalogUnit b)
    {
        if (a == b || (a.Year == b.Year && a.Id == b.Id && a.Code == b.Code && a.Parent == b.Parent && a.Level == b.Level)) return true;
        var left = Lineage(a).ToArray(); var right = Lineage(b).ToArray();
        return left.Length == right.Length && string.IsNullOrEmpty(left[^1].Parent) && string.IsNullOrEmpty(right[^1].Parent)
            && left.Zip(right).All(pair => pair.First.Code == pair.Second.Code
                && pair.First.Level == pair.Second.Level && !string.IsNullOrWhiteSpace(pair.First.Name)
                && string.Equals(pair.First.Name.Trim(), pair.Second.Name?.Trim(), StringComparison.OrdinalIgnoreCase)
                && byCode[pair.First.Code].Count(u => u.Year == pair.First.Year) == 1
                && byCode[pair.Second.Code].Count(u => u.Year == pair.Second.Year) == 1);
    }

    internal IReadOnlyDictionary<string, Scope> Resolve(AccessContext context, FormReference[] forms, bool published, bool includeArchives)
    {
        var scopes = context.Scopes.ToDictionary();
        var owners = history.ToLookup(u => u.Id);
        CatalogUnit? Origin(FormReference f)
        {
            if (f.Year != 0) return At(f.Year, f.UnitId);
            var years = owners[f.UnitId].Select(u => u.Year).Distinct().Take(2).ToArray();
            return years is [var onlyYear] ? At(onlyYear, f.UnitId) : null;
        }
        var byStorage = forms.ToDictionary(f => f.UnitId);
        var byKey = forms.SelectMany(f => owners[f.UnitId].Select(u => u.Code).Distinct().Select(code => (code, f)))
            .ToLookup(pair => pair.code, pair => pair.f);
        var shown = new HashSet<long>();
        foreach (var (id, scope) in context.Scopes)
        {
            var candidates = byKey[scope.Unit.Code].Where(f => f.HasCapture).ToArray();
            if (candidates.Length == 0 && byStorage.TryGetValue(id, out var empty)) candidates = [empty];
            if (candidates.Length == 0 && byKey[scope.Unit.Code].Count() == 1) candidates = [byKey[scope.Unit.Code].First()];
            var current = At(scope.Unit.Year, id);
            var consistent = current is not null && byCode[current.Code].All(r => Same(r, current))
                && live[current.Code].Count() == 1;
            if (candidates.Length == 0 && consistent) continue;
            if (consistent && candidates is [var form] && Origin(form) is { } origin && Same(origin, current!))
            {
                scopes[id] = scope with { CaptureUnit = origin.Capture() };
                shown.Add(form.Id);
                continue;
            }
            // Sólo la captura inequívoca de este mismo ID y ejercicio se puede
            // mostrar en esta ruta si hay otras capturas con la misma clave.
            var exact = byStorage.GetValueOrDefault(id);
            var own = exact is not null && current is not null && Origin(exact) == current;
            scopes[id] = scope with { Edit = false, CatalogNotice = Review, NeedsReview = !own };
            if (own) shown.Add(exact!.Id);
        }
        if (!includeArchives) return scopes;

        var roots = context.Profile.Responsible ? context.Directory.Responsibilities(context.Profile.User)
            .Where(u => u.Level == 2).Select(u => u.Id).ToHashSet() : [];
        var adminRoot = context.Profile.Has("administrador") ? context.Directory.AdministratorRoot(context.Profile.User) : null;
        foreach (var form in forms.Where(f => f.HasCapture && !shown.Contains(f.Id)).OrderBy(f => f.Id))
        {
            var origin = Origin(form);
            var unknown = origin is null;
            origin ??= owners[form.UnitId].OrderByDescending(u => u.Year).FirstOrDefault();
            if (origin is null) continue;
            var versions = byCode[origin.Code].ToArray();
            var ambiguous = unknown || byKey[origin.Code].Count(f => f.HasCapture) != 1 || versions.Any(u => !Same(origin, u))
                || owners[form.UnitId].Any(u => u.Code != origin.Code);
            var latest = ambiguous ? origin : versions.OrderByDescending(u => u.Year).ThenByDescending(u => u.Latest).First();
            if (!ambiguous && live[latest.Code].Any()) continue; // Sigue presente, pero fuera del alcance o de participación.
            if (!ambiguous && !published) continue;
            var ancestors = Lineage(latest).Skip(1).ToArray();
            var parent = ancestors.Select(a =>
            {
                var matches = live[a.Code];
                if (matches.Count() != 1) return null;
                var p = matches.First();
                return At(p.Year, p.Id) is { } candidate && Same(a, candidate) ? context.Directory.Get(p.Id) : null;
            }).FirstOrDefault(p => p is not null);
            var responsible = !unknown && parent is not null && roots.Any(r => context.Directory.Within(parent.Id, r));
            if (!context.Profile.InstitutionalRead && !responsible) continue;
            var route = latest.Id;
            if (scopes.ContainsKey(route) || presentById.ContainsKey(route))
            {
                route = "historico-" + form.Id;
                while (owners.Contains(route) || scopes.ContainsKey(route)) route += "-";
            }
            var unit = new Unit(route, latest.Code, latest.Name, latest.Level ?? 0, parent?.Id, latest.Year,
                Present: false, Kind: latest.Kind, LevelKnown: latest.Level.HasValue);
            var ownBranch = responsible || !unknown && adminRoot is not null && parent is not null && context.Directory.Within(parent.Id, adminRoot.Id);
            scopes[route] = new Scope(unit, false, ownBranch)
            {
                CaptureUnit = origin.Capture(unknown ? form.Year : null),
                CatalogNotice = ambiguous ? Review : Retired,
                LastParent = ancestors.FirstOrDefault()?.Name ?? latest.Parent
            };
        }
        return scopes;
    }
}
