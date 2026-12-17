using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data;

public sealed class ShowroomDb(DbContextOptions<ShowroomDb> options) : DbContext(options)
{
    public DbSet<Bay> Bays => Set<Bay>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Bay>(bay =>
        {
            bay.Property(x => x.AnchorName).HasMaxLength(40).IsUnicode(false);
            bay.HasIndex(x => x.AnchorName).IsUnique().HasDatabaseName("UQ_Bays_AnchorName");
            bay.HasIndex(x => x.Sequence).IsUnique().HasDatabaseName("UQ_Bays_Sequence");
        });
    }
}
