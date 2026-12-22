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
    [InlineData("7kq2m9xt")]
    [InlineData("7KQ2M9XT")]
    [InlineData("7kq2m9xt.")] // the full stop of the sentence that the link stood in
    [InlineData(" 7Kq2-M9xt)")]
    public void A_code_is_read_as_people_type_and_copy_it(string typed)
    {
        ShareCode.Read(typed).ShouldBe("7kq2m9xt");
    }

    [Theory]
    [InlineData("7kq2m9x")]
    [InlineData("7kq2m9xt2")]
    [InlineData("7kq2m9x0")] // no zero, because it looks like an o
    [InlineData("")]
    public void What_can_be_no_code_is_not_worth_a_look_into_the_database(string typed)
    {
        ShareCode.Read(typed).ShouldBeNull();
    }
}
