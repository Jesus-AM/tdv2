using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Tdv2.Mide;
using Tdv2.Security;
using Tdv2.Web;

namespace Tdv2.Controllers;

[Route("mide")]
public sealed class MideController(MideAccess access, IAntiforgery csrf) : ControllerBase
{
    [HttpGet("")]
    public async Task<IResult> Entry()
    {
        var first = (await access.Resolve(HttpContext)).Landing.Path;
        return Request.Headers.ContainsKey("X-TDV2-Page") ? Results.Json(new { redirect = first }) : Results.Redirect(first);
    }
    [HttpGet("{**route}")]
    public async Task<IResult> Page()
    {
        var scope = await access.Resolve(HttpContext);
        var page = scope.ForPath(Request.Path);
        var module = page.Key;
        var ct = HttpContext.RequestAborted;
        var store = HttpContext.RequestServices.GetRequiredService<MideStore>();
        object content = module switch
        {
            "administracion" => new { schema = HttpContext.RequestServices.GetRequiredService<MideCatalog>().Schema, view = await store.Read(ct) },
            "mapa" => await store.Map(ct),
            "guia" => await store.Guide(scope.Navigation.Any(m => m.Key == "glosario"), ct),
            "glosario" => await store.Glossary(ct),
            _ => throw new Tdv2.Domain.DomainProblem(403, MideScope.InactiveModule)
        };
        return Results.Json(new { component = "Mide", url = page.Path, props = new {
            name = "MIDE", csrfToken = csrf.GetAndStoreTokens(HttpContext).RequestToken, contextoEdicion = "own",
            auth = new { user = new { name = scope.Profile.User.Name, email = scope.Profile.User.Email }, roles = scope.Profile.Roles,
                modules = Array.Empty<object>(), canPreview = false, canRepresent = false },
            session = SessionLifetime.Client(HttpContext), routes = new { inicio = "/mide", logout = "/logout", home = "/", connect = "/connect" },
            mide = new { module, canEdit = scope.CanEdit, page.Name, navigation = scope.Navigation.Select(m => new { m.Key, m.Name, m.Path, viewKey = m.Key == "matriz" ? "mir" : m.Key, enabled = MideScope.Enabled(m.Key) }), content } } });
    }
    [HttpGet("api/glosario")]
    public async Task<IResult> Glossary()
    {
        (await access.Resolve(HttpContext)).Require("glosario");
        return Results.Json(await HttpContext.RequestServices.GetRequiredService<MideStore>().Glossary(HttpContext.RequestAborted));
    }
    [HttpGet("api/administracion/respaldo")]
    public async Task<IResult> Backup()
    {
        (await access.Resolve(HttpContext)).RequireEditor();
        var view = await HttpContext.RequestServices.GetRequiredService<MideStore>().Read(HttpContext.RequestAborted);
        return Results.Json(new { format = "mide-2026-v1", rows = view.Rows, reports = MideReports.Snapshot(view.Reporting) });
    }
    [HttpPost("api/administracion")]
    [RequestSizeLimit(6000000)]
    [EnableRateLimiting("form-writes")]
    public async Task<IResult> Save([FromBody] MideChange input)
    {
        var scope = await access.Resolve(HttpContext);
        scope.RequireEditor();
        return Results.Json(await HttpContext.RequestServices.GetRequiredService<MideStore>().Save(input, scope, HttpContext.RequestAborted));
    }
}
