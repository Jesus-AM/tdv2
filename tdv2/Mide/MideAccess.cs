using Tdv2.Domain;
using System.Security.Claims;
using Tdv2.Infrastructure;
using Tdv2.Integrations.Nexo;
using Tdv2.Security;
using Tdv2.Web;

namespace Tdv2.Mide;

public sealed class MideNexo(DatabaseConnections connections, IConfiguration config, ILogger<PostgresNexoProfiles> logger)
{
    public bool Configured => !string.IsNullOrWhiteSpace(config.GetConnectionString("MideNexo"))
        || !string.IsNullOrWhiteSpace(config["Mide:Nexo:ApplicationId"]) || !string.IsNullOrWhiteSpace(config.GetConnectionString("Mide"));
    public PostgresNexoProfiles Profiles { get; } = new(connections, logger, "MideNexo",
        long.TryParse(config["Mide:Nexo:ApplicationId"], out var id) ? id : null);
}

public sealed record MideScope(Profile Profile, Module[] Navigation, Guid Tenant, Guid MicrosoftObject)
{
    public const string ModuleDenied = "Tu cuenta no tiene acceso a este módulo de MIDE.";
    public Module Require(string key) => Navigation.FirstOrDefault(m => m.Key == key)
        ?? throw new DomainProblem(403, ModuleDenied);
    public const string InactiveModule = "Este módulo de MIDE aún no está habilitado.";
    public static bool Enabled(string key) => key is "administracion" or "guia" or "glosario" or "mapa";
    public Module Landing => Navigation.FirstOrDefault(m => m.Key == "administracion") ?? Navigation.First(m => Enabled(m.Key));
    public bool CanEdit => Profile.Has("administrador") && Navigation.Any(m => m.Key == "administracion" && m.AssignedToAdministrator);
    public void RequireEditor()
    {
        if (!CanEdit) throw new DomainProblem(403, "Esta operación requiere el rol Administrador de MIDE con Administración asignada.");
    }
    public Module ForPath(PathString path)
    {
        var module = Navigation.FirstOrDefault(m => m.Path == path) ?? throw new DomainProblem(403, ModuleDenied);
        return Enabled(module.Key) ? module : throw new DomainProblem(403, InactiveModule);
    }
}

public sealed class MideAccess(MideNexo nexo, AccessState state)
{
    private static readonly string[] Keys = ["tablero", "plan", "politica", "mapa", "matriz", "diagnostico",
        "rendicion", "seguimiento", "informes", "guia", "glosario", "administracion"];
    public static bool Page(PathString path) => path == "/mide" || path == "/mide/" || ModulePath(path);
    private static bool ModulePath(PathString path) => path.StartsWithSegments("/mide", out var rest)
        && !rest.StartsWithSegments("/api") && rest.Value is { Length: > 1 and < 256 } value
        && value[1..].Split('/').All(part => part.Length > 0 && part.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'));
    private MideScope? current;

    public async Task<MideScope> Resolve(HttpContext http)
    {
        if (current is not null) return current;
        await ApplicationEntry.RequireIdentity(http);
        var snapshot = await state.Load(http.RequestAborted);
        if (snapshot.Selection is not null || (!HttpMethods.IsGet(http.Request.Method) && !HttpMethods.IsHead(http.Request.Method)
            && http.Request.Headers["X-TDV2-Context"].FirstOrDefault() != snapshot.Key))
            throw new DomainProblem(409, "El contexto de la sesión cambió. Vuelve a tu usuario y recarga MIDE.");
        var profile = await nexo.Profiles.ForActor(http.User, http.RequestAborted);
        var modules = profile.Modules.Where(m => Keys.Contains(m.Key) && m.Path.StartsWith("/mide/", StringComparison.Ordinal) && ModulePath(m.Path)).ToArray();
        if (modules.Select(m => m.Path).Distinct(StringComparer.OrdinalIgnoreCase).Count() != modules.Length
            || modules.Select(m => m.Key).Distinct().Count() != modules.Length) throw new DomainProblem(503, ApplicationEntry.Unavailable);
        if (!modules.Any(m => MideScope.Enabled(m.Key))) throw new DomainProblem(403, MideScope.ModuleDenied);
        if (!Guid.TryParse(http.User.FindFirstValue("tdv2.tenant"), out var tenant)
            || !Guid.TryParse(http.User.FindFirstValue("tdv2.object"), out var actor)) throw new DomainProblem(401, "Inicia sesión nuevamente.");
        return current = new(profile, modules, tenant, actor);
    }
}
