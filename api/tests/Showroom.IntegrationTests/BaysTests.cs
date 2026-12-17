using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;

namespace Showroom.IntegrationTests;

public class BaysTests(TestDatabase database) : IClassFixture<TestDatabase>
{
    [Fact]
    public async Task Two_bays_at_the_same_anchor_are_refused()
    {
        var error = await SaveAsync(
            new Bay { AnchorName = "Bay_01", Sequence = 1 },
            new Bay { AnchorName = "Bay_01", Sequence = 2 });

        error.ShouldContain("UQ_Bays_AnchorName");
    }

    [Fact]
    public async Task Two_bays_with_the_same_place_in_the_order_are_refused()
    {
        var error = await SaveAsync(
            new Bay { AnchorName = "Bay_03", Sequence = 3 },
            new Bay { AnchorName = "Bay_04", Sequence = 3 });

        error.ShouldContain("UQ_Bays_Sequence");
    }

    private async Task<string> SaveAsync(params Bay[] bays)
    {
        await using var db = database.Open();
        db.Bays.AddRange(bays);

        var error = await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync(TestContext.Current.CancellationToken));
        return error.InnerException!.Message;
    }
}
