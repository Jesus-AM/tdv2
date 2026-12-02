using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Tdv2.Security;
using Tdv2.Services;

namespace Tdv2.Web;

public sealed class SessionExpiryMiddleware(RequestDelegate next)
{
    public const string Marker="tdv2.session-ended";
    public static void Mark(HttpContext http)=>http.Response.Cookies.Append(Marker,"1",new(){HttpOnly=true,Secure=true,SameSite=SameSiteMode.Lax,Path="/",IsEssential=true});
    public static async Task End(HttpContext http)
    {
        if(http.Items[SessionLifetime.ExpiredTicketKey] is AuthenticationTicket old) http.User=old.Principal;
        try
        {
            await http.RequestServices.GetRequiredService<SessionTerminationService>().Expire(http.User.FindFirstValue(ClaimTypes.Email),http.RequestAborted);
            if(http.User.FindFirstValue(AccessState.Claim) is not null)
                await Tdv2.Competencias.DigitalActivityHooks.Logout(http.RequestServices);
        }
        finally
        {
            await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            http.Response.Cookies.Delete("tdv2.aspnet.csrf"); Mark(http);
            http.User=new ClaimsPrincipal(new ClaimsIdentity());
        }
    }
    public static async Task Reply(HttpContext http)
    {
        http.Response.Headers["X-TDV2-Session-Expired"]="1";
        var page=PagePaths.IsPage(http.Request.Path) || http.RequestServices.GetRequiredService<PortalSites>().IsLanding(http.Request.Path);
        if(page && HttpMethods.IsGet(http.Request.Method) && http.Request.Headers.Accept.Any(v=>v?.Contains("text/html")==true) && !http.Request.Headers.ContainsKey("X-TDV2-Page"))
            http.Response.Redirect("/");
        else { http.Response.StatusCode=401; await http.Response.WriteAsJsonAsync(new{message="La sesión terminó.",sessionExpired=true,redirect="/"}); }
    }
    public async Task InvokeAsync(HttpContext http)
    {
        var expired=http.Items.ContainsKey(SessionLifetime.ExpiredTicketKey)
            || http.Request.Cookies.ContainsKey("tdv2.aspnet.session") && http.User.Identity?.IsAuthenticated!=true;
        var ended=http.User.Identity?.IsAuthenticated!=true && http.Request.Cookies.ContainsKey(Marker);
        if(expired) await End(http);
        var path=http.Request.Path;
        // La primera detección de vencimiento vuelve a la portada. Una navegación
        // posterior al documento de MIDE inicia OAuth con el mismo retorno validado.
        var request = http.Request;
        if (ended && !expired && Mide.MideAccess.Page(path) && HttpMethods.IsGet(request.Method)
            && request.Headers.Accept.Any(v => v?.Contains("text/html") == true)
            && !request.Headers.ContainsKey("X-TDV2-Page") && !request.Headers.ContainsKey("X-TDV2-Session")
            && (!request.Headers.TryGetValue("Sec-Fetch-Dest", out var dest) || dest == "document")
            && !request.Headers.ContainsKey("Sec-Purpose") && !request.Headers.ContainsKey("Purpose"))
        {
            DomainProblemResponse.RedirectToLogin(http, http.RequestServices.GetRequiredService<PortalSites>());
            return;
        }
        if((expired || ended) && path!="/" && path!="/connect" && path!="/health/live" && !path.StartsWithSegments("/quiz") && !path.StartsWithSegments("/documentos"))
        { await Reply(http); return; }
        if(http.Items[SessionLifetime.TicketKey] is AuthenticationTicket ticket)
        {
            var id=SessionLifetime.Item(ticket.Properties,SessionLifetime.IdKey)!;
            http.Response.Headers["X-TDV2-Session-Id"]=id;
            if(http.Request.Headers["X-TDV2-Session"].FirstOrDefault() is { Length:>0 } expected && expected!=id)
            {
                http.Response.StatusCode=409;
                await http.Response.WriteAsJsonAsync(new{message="La sesión cambió.",sessionChanged=true,redirect="/"});return;
            }
            if (HttpMethods.IsGet(http.Request.Method) && NexoActorIdentity.Id(http.User) is null
                && http.User.FindFirstValue("tdv2.session_version") == PostgresIdentity.SessionVersion
                && (path == ApplicationEntry.Choices || ApplicationEntry.IsDestination(path) && path != "/"))
                await http.RequestServices.GetRequiredService<MicrosoftLoginService>()
                    .ResumePending(http, ticket);
        }
        await next(http);
    }
}
