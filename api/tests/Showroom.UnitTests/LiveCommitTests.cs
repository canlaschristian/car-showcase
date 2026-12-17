using Showroom.Api.Status;

namespace Showroom.UnitTests;

public class LiveCommitTests
{
    [Fact]
    public void The_commit_is_the_start_of_what_the_SDK_writes_behind_the_plus_sign()
    {
        LiveCommit.From("1.0.0+3ff66f4a1b2c3d4e5f60718293a4b5c6d7e8f901").ShouldBe("3ff66f4");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("1.0.0")]
    [InlineData("1.0.0+")]
    public void Without_a_commit_in_the_build_it_is_unknown(string? version)
    {
        LiveCommit.From(version).ShouldBe("unknown");
    }
}
