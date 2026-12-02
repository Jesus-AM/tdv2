using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text.Json;
using Tdv2.Domain;

namespace Tdv2.Mide;

internal static class MideEvaluation
{
    private sealed record Rating(Dictionary<string, int> Scores, string Note, string? Date);
    private static readonly string[] Criteria = ["per", "coh", "efc", "efi", "imp", "sos"];
    private static DomainProblem Invalid() => MideCatalog.Invalid("Revisa la valoración de los seis criterios y la nota de la evaluación.");

    private static void Check([NotNull] Rating? value)
    {
        if (value?.Scores is null || !Criteria.ToHashSet().SetEquals(value.Scores.Keys)
            || value.Scores.Values.Any(score => score is < 0 or > 4) || value.Note is null || value.Note.Length > 800)
            throw Invalid();
    }

    private static Dictionary<string, Rating> Read(string raw)
    {
        if (raw.Length == 0) return [];
        try
        {
            var years = JsonSerializer.Deserialize<Dictionary<string, Rating>>(raw, MideCatalog.Json) ?? throw Invalid();
            foreach (var (year, rating) in years)
            {
                Check(rating);
                if (!int.TryParse(year, NumberStyles.None, CultureInfo.InvariantCulture, out var number)
                    || year.Length != 4 || number is < 2026 or > 2030
                    || !DateOnly.TryParseExact(rating.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                    throw Invalid();
            }
            return years;
        }
        catch (JsonException) { throw Invalid(); }
    }

    public static void Validate(string raw) => Read(raw);

    public static string Save(Dictionary<string, string> indicator, JsonElement? document)
    {
        Rating? rating;
        try { rating = document?.Deserialize<Rating>(MideCatalog.Json); }
        catch (JsonException) { throw Invalid(); }
        Check(rating);
        var now = DateTime.UtcNow;
        var year = Math.Clamp(now.Year, 2026, 2030).ToString(CultureInfo.InvariantCulture);
        var years = Read(indicator["evaluation"]);
        years[year] = rating with { Note = rating.Note.Trim(), Date = now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };
        indicator["evaluation"] = JsonSerializer.Serialize(years, MideCatalog.Json);
        var average = rating.Scores.Values.Where(score => score > 0).DefaultIfEmpty(0).Average();
        return $"Evaluación OCDE-CAD {year} · {indicator["id"]} · {average.ToString("0.0", CultureInfo.InvariantCulture)}";
    }
}
