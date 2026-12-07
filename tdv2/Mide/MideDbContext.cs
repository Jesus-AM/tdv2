using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Tdv2.Domain;

namespace Tdv2.Mide;

public sealed class MideEdition
{
    public int Id { get; set; }
    public long Version { get; set; }
    public string? Catalog { get; set; }
    public string? Reporting { get; set; }
}
public sealed class MideEvent
{
    public long Id { get; set; }
    public long Version { get; set; }
    public DateTimeOffset At { get; set; }
    public long ActorId { get; set; }
    public Guid MicrosoftTenant { get; set; }
    public Guid MicrosoftObject { get; set; }
    public string Actor { get; set; } = "";
    public string Detail { get; set; } = "";
}
public sealed class MideDbContext(DbContextOptions<MideDbContext> options) : DbContext(options)
{
    public DbSet<MideEdition> Editions => Set<MideEdition>();
    public DbSet<MideEvent> Events => Set<MideEvent>();
    protected override void OnModelCreating(ModelBuilder model)
    {
        var edition = model.Entity<MideEdition>();
        edition.ToTable("mide_edicion");
        edition.Property(x => x.Catalog).HasColumnType("jsonb");
        edition.Property(x => x.Reporting).HasColumnType("jsonb");
        edition.Property(x => x.Version).IsConcurrencyToken();
        edition.HasData(new MideEdition { Id = 1 });
        var events = model.Entity<MideEvent>();
        events.ToTable("mide_bitacora");
        events.HasIndex(x => x.Version).IsUnique();
    }
    public static void Configure(DbContextOptionsBuilder options, IConfiguration config)
    {
        var raw = config.GetConnectionString("Mide");
        if (string.IsNullOrWhiteSpace(raw)) throw new DomainProblem(503, "Falta configurar la base de MIDE.");
        var own = new NpgsqlConnectionStringBuilder(raw) { IncludeErrorDetail = false, LogParameters = false };
        foreach (var key in new[] { "Tdv2", "CompetenciasDigitales", "Nexo", "CompetenciasDigitalesNexo", "MideNexo" })
        {
            if (config.GetConnectionString(key) is not { Length: > 0 } other) continue;
            var peer = new NpgsqlConnectionStringBuilder(other);
            if (string.Equals(own.Host, peer.Host, StringComparison.OrdinalIgnoreCase) && own.Port == peer.Port && own.Database == peer.Database)
                throw new DomainProblem(503, "MIDE requiere una base de trabajo independiente.");
        }
        options.UseNpgsql(own.ConnectionString, p => p.MigrationsHistoryTable("__MideMigrationsHistory"));
        options.UseLoggerFactory(NullLoggerFactory.Instance);
    }
}
public sealed class MideDbContextFactory : IDesignTimeDbContextFactory<MideDbContext>
{
    public MideDbContext CreateDbContext(string[] args)
    {
        var directory = Directory.GetCurrentDirectory();
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args,
            ContentRootPath = File.Exists(Path.Combine(directory, "tdv2.csproj")) ? directory : Path.Combine(directory, "tdv2"),
            ApplicationName = typeof(MideDbContext).Assembly.GetName().Name });
        var options = new DbContextOptionsBuilder<MideDbContext>();
        MideDbContext.Configure(options, builder.Configuration);
        return new(options.Options);
    }
}
