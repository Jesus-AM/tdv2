using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using System.Text.Json.Nodes;
using Tdv2.Domain;
using Tdv2.Domain.Entities;
using Tdv2.Security;
namespace Tdv2.Infrastructure;

/// <summary>EF para consultas/guardado; SQL únicamente para los bloqueos y la auditoría compartida.</summary>
public sealed class PostgresFormStore(Tdv2DbContext db, AccessState state, FormSchema schema) : IFormStore
{
    private DateTime? catalogReadAt;
    private bool unitsRead;
    private int? participationVersion;
    private Unit[] presentUnits = [];
    private bool published;

    public async Task<Participation> Participation(CancellationToken cancellation)
    {
        var settings = await db.ProcessSettings.AsNoTracking().SingleAsync(cancellation);
        participationVersion = settings.Version;
        return new(settings.Version, settings.Levels, settings.ExcludedTypes);
    }

    public async Task<IReadOnlyList<Unit>> Units(CancellationToken cancellation)
    {
        // Una sola sentencia toma la misma instantánea para áreas y fecha del catálogo.
        var present = db.ResponsibleUnits.AsNoTracking().Where(u => u.Present);
        var rows = await present.Where(u => u.Year == present.Max(current => current.Year))
            .Select(u => new { Unit = u, TotalPresent = present.Count(), PublishedCount = db.CatalogSynchronizations
                .Where(c => c.Id == "sii").Select(c => (int?)c.Records).FirstOrDefault(), CatalogDate = db.CatalogSynchronizations
                .Where(c => c.Id == "sii").Select(c => (DateTime?)c.CompletedAt).FirstOrDefault() })
            .ToListAsync(cancellation);
        if (rows.Count > 0) { catalogReadAt = rows[0].CatalogDate; unitsRead = true; }
        published = rows.Count > 0 && catalogReadAt.HasValue && rows[0].PublishedCount == rows.Count && rows[0].TotalPresent == rows.Count;
        return presentUnits = rows.Select(r => new Unit(r.Unit.Id, r.Unit.Code, r.Unit.Description, r.Unit.Level ?? 0,
            r.Unit.ParentId, r.Unit.Year, r.Unit.EmployeeNumber, r.Unit.Present, r.Unit.Status ?? "", r.Unit.Kind, r.Unit.Level.HasValue)).ToArray();
    }

    public async Task<IReadOnlyDictionary<string, Scope>> FormScopes(Tdv2.Web.AccessContext context, CancellationToken ct, bool includeArchives = true)
    {
        if (!unitsRead) return context.Scopes;
        // Versiones antiguas podían tener respuestas aun con versión y avance en cero.
        // Sólo una plantilla idéntica y sin envío se considera una reserva vacía.
        var blank = schema.New().ToJsonString();
        var forms = await db.Database.SqlQuery<FormReference>($"""
            SELECT f.id AS "Id", f.id_ur AS "UnitId", f.ejercicio AS "Year",
                   (f.version > 0 OR f.porcentaje > 0 OR f.enviado_en IS NOT NULL
                    OR EXISTS (SELECT 1 FROM formato_envios_etapas e WHERE e.id_ur=f.id_ur)
                    OR f.contenido::jsonb IS DISTINCT FROM CAST({blank} AS jsonb)) AS "HasCapture"
            FROM formatos_ur f
            """).ToArrayAsync(ct);
        var history = await db.Database.SqlQuery<CatalogUnit>($"""
            SELECT id_ur AS "Id", ejercicio AS "Year", cve_ur AS "Code", desc_ur AS "Name",
                   id_ur_pertenece AS "Parent", nivel_ur AS "Level", tipo_ur AS "Kind", es_ultima AS "Latest"
            FROM public.procedimientos_ur_por_ejercicio
            """).ToArrayAsync(ct);
        var year = presentUnits[0].Year.ToString(System.Globalization.CultureInfo.InvariantCulture);
        var publication = await db.Database.SqlQuery<ProcedurePublication>($"""
            SELECT c.completada_en AS "CompletedAt",
                   (SELECT s.resumen->>'ejercicio'={year} AND s.resumen->>'unidades'=c.registros::text
                           AND s.resumen->>'comprobacion'='false'
                    FROM sincronizaciones_institucionales s ORDER BY s.completada_en DESC, s.id DESC LIMIT 1) IS TRUE AS "Complete"
            FROM sincronizacion_catalogos c WHERE c.fuente='sii'
            """).SingleOrDefaultAsync(ct);
        if (publication?.CompletedAt != catalogReadAt) throw new DomainProblem(409,"El catálogo cambió. Actualiza la página para consultar las unidades vigentes.");
        // Una corrección de mayúsculas o de tipo de participación conserva la identidad.
        var identities = history.OrderByDescending(u => u.Latest).DistinctBy(u => (u.Year,u.Id,u.Code,u.Name?.Trim().ToUpperInvariant(),u.Parent,u.Level)).ToArray();
        return new ProcedureFormDirectory(identities,presentUnits).Resolve(context,forms,published && publication?.Complete == true,includeArchives);
    }

    private sealed record ProcedurePublication(DateTime CompletedAt, bool Complete);

    public async Task<IReadOnlyList<Collaboration>> Collaborations(string email, CancellationToken cancellation) =>
        await db.UnitCollaborations.AsNoTracking().Where(c => c.Email == email && c.RevokedAt == null)
            .Select(c => new Collaboration(c.Email, c.EmployeeNumber, c.OriginUnitId, c.ScopeUnitId,
                c.Kind, c.NexoGrantId, c.NexoRoleId, c.GrantorUnitId)).ToListAsync(cancellation);

    public async Task<StoredForm?> Get(string unit, CancellationToken cancellation)
    {
        var form = await db.UnitForms.AsNoTracking().Include(f => f.StageSubmissions).SingleOrDefaultAsync(f => f.UnitId == unit, cancellation);
        return form is null ? null : Stored(form);
    }

    private static StoredForm Stored(UnitForm form) => new(form.UnitId, FormDocument.Read(form.Content),
        form.Version, form.Progress, form.UpdatedAt is { } at ? new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)) : null, form.UpdatedBy,
        FormStages.Status(form).enviadoEn, form.SubmissionSnapshot ?? FormStages.Submission(form)?.Snapshot,
        form.Year, FormStages.Status(form).enviadoPor, FormStages.Status(form));

    public async Task<IReadOnlyDictionary<string, StoredForm>> GetMany(string[] units, CancellationToken cancellation) =>
        (await db.UnitForms.AsNoTracking().Include(f => f.StageSubmissions).Where(f => units.Contains(f.UnitId)).ToListAsync(cancellation)).ToDictionary(f => f.UnitId, Stored);

    public async Task LockUnit(string unit, NpgsqlConnection connection, NpgsqlTransaction transaction, CancellationToken cancellation)
    {
        await state.Guard(connection, transaction, cancellation);
        // El bloqueo compartido dura sólo la transacción de escritura. Configurar toma el exclusivo:
        // una autorización calculada antes del cambio nunca confirma una escritura después de él.
        await using var participation = new NpgsqlCommand("SELECT version FROM configuracion_procesos WHERE id=1 FOR SHARE", connection, transaction);
        if (Convert.ToInt32(await participation.ExecuteScalarAsync(cancellation)) != participationVersion)
            throw new DomainProblem(409, "La participación de áreas cambió. Conserva tu propuesta y actualiza el estado.");
        await using var command = new NpgsqlCommand("SELECT id_ur FROM unidades_responsables_poa WHERE id_ur=$1 AND presente AND lower(trim(estatus_ur))='activo' FOR UPDATE", connection, transaction);
        command.Parameters.AddWithValue(unit);
        if (await command.ExecuteScalarAsync(cancellation) is null) throw new DomainProblem(403, "La UR ya no está activa.");
        var catalog = await db.CatalogSynchronizations.AsNoTracking().Where(c => c.Id == "sii").Select(c => (DateTime?)c.CompletedAt).FirstOrDefaultAsync(cancellation);
        if (!unitsRead || catalog != catalogReadAt) throw new DomainProblem(409, "El catálogo cambió. Conserva tu propuesta y actualiza el estado.");
    }

}
