using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using Tdv2.Domain;

namespace Tdv2.Integrations.Nexo;

public sealed record NexoPopulationPerson(long UserId, string Employee, string? UnitId, string Email, bool EmployeeUnique = true, string[]? PossibleUnits = null)
{
    public bool Within(IReadOnlySet<string> units) => UnitId is not null && (PossibleUnits is null ? units.Contains(UnitId) : PossibleUnits.All(units.Contains));
}
public sealed record NexoScopedPopulation(NexoPopulationPerson[] People, string[] UncertainUnits, bool UnknownUnit, bool UnknownIdentity = false)
{
    public bool Affects(IReadOnlySet<string> units) => units.Count > 0 && (UnknownUnit || UncertainUnits.Any(units.Contains)
        || People.Any(p => p.PossibleUnits is { } options && options.Any(units.Contains) && !p.Within(units)));
}
// Conteos de validación, no identidades; los detalles no se publican en el reporte.
public sealed record NexoPopulationInspection(Dictionary<string, int> Issues, NexoScopedPopulation Scoped, int Candidates)
{
    public NexoPopulationPerson[] People => Scoped.People;
}

public sealed partial class PostgresNexoProfiles
{
    // Compartida con la inspección privada del operador: mismo universo y misma
    // agrupación exacta, sin normalizar num_empleado ni resolver por correo.
    public const string PopulationIdentityCte = """
        WITH eligible AS MATERIALIZED (
            SELECT DISTINCT u.usuario_id::bigint AS id,u.num_empleado AS employee,u."ID_UR" AS unit,u.origen_ur AS origin,lower(btrim(u.email)) AS email,
                u."CVE_UR" AS code,u."ID_UR_SUPERIOR" AS parent
            FROM public.nexo_usuarios u
            WHERE u.tipo_cuenta='individual'
              AND EXISTS (SELECT 1 FROM public.nexo_usuario_rol r
                  WHERE r.usuario_aplicacion_id=u.usuario_aplicacion_id AND r.email=u.email AND r.rol_clave=ANY($1))
        ), identities AS (SELECT DISTINCT id,employee,unit,email FROM eligible)
        """;
    // Las mismas vistas efectivas que LoadProfile: membresía y roles vigentes.
    // La publicación resuelve concesiones centrales/delegadas y adscripción; no se reproduce aquí.
    // Una consulta agrupada, sin usuarios locales, Graph ni búsquedas por alias/persona.
    public async Task<NexoScopedPopulation> Population(string[] roles, string[] units, Unit[] validUnits, CancellationToken ct, bool institutional)
    {
        var phase = "application";
        try
        {
            await ApplicationId(ct); // Verifica la publicación filtrada para esta aplicación.
            phase = "population";
            var result = await InspectPopulation(roles, units, validUnits, ct, institutional);
            return result.Scoped;
        }
        catch (DomainProblem error)
        { logger.LogWarning("Población no comprobada. Fase: {Phase}; estado: {Status}", phase, error.Status); throw; }
        catch (Exception error) when (error is not OperationCanceledException)
        { logger.LogWarning("Población de Competencias no disponible. Fase: {Phase}; tipo: {Type}; SQLSTATE: {SqlState}", phase, error.GetType().Name, (error as PostgresException)?.SqlState); throw Unavailable(); }
    }
    // Utilizado también por el diagnóstico explícito de sólo lectura. No transforma errores
    // del proveedor: permite identificar su SQLSTATE sin registrar mensajes con datos.
    public async Task<NexoPopulationInspection> InspectPopulation(string[] roles, string[] units, Unit[] validUnits, CancellationToken ct, bool institutional = false)
    {
            await ApplicationId(ct); // Cacheada en esta instancia; tampoco el diagnóstico omite esta comprobación.
            await using var connection = await connections.Open(ConnectionName, ct);
            await using var command = new NpgsqlCommand(PopulationIdentityCte + "\n" + """
                , catalog AS (SELECT * FROM jsonb_to_recordset($3::jsonb) AS u(id text,code text,parent text)),
                locations AS (
                    SELECT e.*, (u.id IS NOT NULL AND (e.code IS NULL OR e.code=u.code)
                        AND (e.parent IS NULL OR e.parent=u.parent) AND origin IN ('adscripcion','responsable_ur','asignacion_manual')) IS TRUE AS located
                    FROM eligible e LEFT JOIN catalog u ON u.id=e.unit
                ), persons AS (
                    SELECT id, bool_and(located) AND id>0 AS certain, array_agg(DISTINCT unit::text) AS options,
                        CASE WHEN count(DISTINCT employee)=1 AND bool_and(employee IS NOT NULL AND length(employee) BETWEEN 1 AND 32 AND employee !~ '^\s*$')
                            THEN min(employee) END AS employee, min(email) AS email, min(unit) AS unit
                    FROM locations GROUP BY id
                ), employees AS (
                    SELECT employee, count(DISTINCT id)=1 AND bool_and(id IS NOT NULL AND id>0) AS unique_owner FROM identities GROUP BY employee
                )
                SELECT jsonb_build_object(
                    'issues', jsonb_build_object(
                        'canonical_id', (SELECT count(*) FROM eligible WHERE id IS NULL OR id<=0),
                        'employee', (SELECT count(*) FROM eligible WHERE employee IS NULL OR length(employee) NOT BETWEEN 1 AND 32 OR employee ~ '^\s*$'),
                        'unit_missing', (SELECT count(*) FROM eligible WHERE unit IS NULL),
                        'unit_or_chain', (SELECT count(*) FROM locations WHERE unit IS NOT NULL AND NOT located),
                        'origin_multiple', (SELECT count(*) FROM eligible WHERE origin='multiple'),
                        'origin_missing_or_unknown', (SELECT count(*) FROM eligible WHERE origin IS NULL OR origin NOT IN ('adscripcion','responsable_ur','asignacion_manual','multiple')),
                        'canonical_conflict', (SELECT count(*) FROM (SELECT id FROM identities GROUP BY id HAVING count(*)>1) x),
                        'employee_conflict', (SELECT count(*) FROM (SELECT employee FROM identities GROUP BY employee HAVING count(DISTINCT id)>1) x)),
                    'candidates', (SELECT count(*) FROM persons WHERE id>0),
                    'unknownUnit', EXISTS(SELECT FROM locations WHERE NOT located),
                    'uncertainUnits', ARRAY(SELECT DISTINCT l.unit FROM locations l JOIN persons p ON l.id IS NOT DISTINCT FROM p.id
                        WHERE l.unit=ANY($2) AND (p.certain IS NOT TRUE OR NOT (p.options <@ $2))),
                    'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',p.id,'employee',p.employee,'unitId',CASE WHEN p.certain THEN p.unit END,'email',p.email,
                        'employeeUnique',coalesce(e.unique_owner,false),'possibleUnits',CASE WHEN p.certain AND cardinality(p.options)>1 THEN p.options END))
                        FROM persons p LEFT JOIN employees e ON e.employee=p.employee
                        WHERE p.id>0 AND ($4 OR (p.certain AND p.options <@ $2))), '[]'::jsonb))::text
                """, connection);
            command.Parameters.AddWithValue(NpgsqlDbType.Array | NpgsqlDbType.Varchar, roles);
            // La contención de arreglos exige el mismo tipo de elemento en options y $2.
            command.Parameters.AddWithValue(NpgsqlDbType.Array | NpgsqlDbType.Text, units);
            command.Parameters.AddWithValue(NpgsqlDbType.Jsonb, JsonSerializer.Serialize(validUnits.Select(u => new { id=u.Id, code=u.Code, parent=u.Parent })));
            command.Parameters.AddWithValue(NpgsqlDbType.Boolean, institutional);
            using var result = JsonDocument.Parse((string)(await command.ExecuteScalarAsync(ct))!);
            var people = result.RootElement.GetProperty("people").Deserialize<NexoPopulationPerson[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
            var issues = result.RootElement.GetProperty("issues").Deserialize<Dictionary<string, int>>()!;
            // Misma normalización/validación de la cuenta canónica que LoadProfile. El correo no une personas.
            issues["email"] = 0;
            var uncertain = result.RootElement.GetProperty("uncertainUnits").Deserialize<string[]>()!.ToHashSet(StringComparer.Ordinal);
            foreach (var person in people)
                try { Email(person.Email); }
                catch (DomainProblem) { issues["email"]++; }
            return new(issues, new(people, uncertain.ToArray(), result.RootElement.GetProperty("unknownUnit").GetBoolean(), issues["canonical_id"] > 0),
                result.RootElement.GetProperty("candidates").GetInt32());
    }
}
