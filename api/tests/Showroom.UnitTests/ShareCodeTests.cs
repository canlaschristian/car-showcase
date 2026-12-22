using Showroom.Api.Builds;

namespace Showroom.UnitTests;

/// <summary>The end of a short link, which somebody may have to read from a screen and type.</summary>
public class ShareCodeTests
{
    [Fact]
    public void A_code_has_eight_characters_that_nobody_mixes_up()
    {
        var codes = Enumerable.Range(0, 1_000).Select(_ => ShareCode.New()).ToList();

        codes.ShouldAllBe(code => code.Length == 8);
        codes.SelectMany(code => code).Distinct().Order().ShouldBe("23456789abcdefghjkmnpqrstuvwxyz");
        codes.ShouldBeUnique();
    }

    [Theory]
    [InlineData("7kq2m9xt", true)]
    [InlineData("7kq2m9x", false)]
    [InlineData("7kq2m9xt2", false)]
    [InlineData("7KQ2M9XT", false)]
    [InlineData("7kq2m9x0", false)] // no zero, because it looks like an o
    [InlineData("", false)]
    public void Only_what_can_be_a_code_is_worth_a_look_into_the_database(string text, bool possible)
    {
        ShareCode.IsPossible(text).ShouldBe(possible);
    }
}
