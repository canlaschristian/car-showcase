using Microsoft.Data.SqlClient;

namespace Showroom.IntegrationTests;

/// <summary>
/// What the database refuses by itself, whatever the program does (section 2.8 of the plan).
/// So these tests write with plain SQL, and nothing they write stays.
/// </summary>
public class DatabaseRulesTests(TestDatabase database) : IClassFixture<TestDatabase>
{
    /// <summary>Two cars and two option groups without a mistake, and names for the rows that the tests need.</summary>
    private const string TwoCars = """
        INSERT Bays (AnchorName, Sequence) VALUES ('Bay_01', 1), ('Bay_02', 2), ('Bay_03', 3);
        DECLARE @bay1 int = (SELECT Id FROM Bays WHERE Sequence = 1), @bay3 int = (SELECT Id FROM Bays WHERE Sequence = 3);

        INSERT Cars (Slug, Make, Model, ModelYear, WallText, Blurb, BasePrice, BayId, AssetFolder)
        SELECT 'porsche-911-turbo-1975', 'Porsche', '911', 1975, '911 TURBO', 'Turbocharged.', 148000, Id, 'porsche-911-turbo-1975/v1' FROM Bays WHERE Sequence = 1
        UNION ALL
        SELECT 'bmw-m3-1986', 'BMW', 'M3', 1986, 'M3', 'Built to race.', 92000, Id, 'bmw-m3-1986/v1' FROM Bays WHERE Sequence = 2;
        DECLARE @porsche int = (SELECT Id FROM Cars WHERE Make = 'Porsche'), @bmw int = (SELECT Id FROM Cars WHERE Make = 'BMW');

        INSERT OptionGroups (Code, Label, Control, Part, ShownIn, SortOrder) VALUES
            ('paint', 'Paint', 'swatch', 'paint', '["side"]', 1), ('finish', 'Finish', 'segmented', 'paint', '["side","top"]', 2);
        DECLARE @paint int = (SELECT Id FROM OptionGroups WHERE Code = 'paint'), @finish int = (SELECT Id FROM OptionGroups WHERE Code = 'finish');

        INSERT Options (OptionGroupId, Code, Label, SwatchHex) VALUES
            (@paint, 'paint-signal-red', 'Signal red', '#B5121B'), (@paint, 'paint-night-black', 'Night black', '#0B0B0D'), (@finish, 'finish-gloss', 'Gloss', NULL);
        DECLARE @red int = (SELECT Id FROM Options WHERE Code = 'paint-signal-red'), @black int = (SELECT Id FROM Options WHERE Code = 'paint-night-black');
        DECLARE @gloss int = (SELECT Id FROM Options WHERE Code = 'finish-gloss');

        INSERT CarOptions (CarId, OptionId, OptionGroupId, Price, IsDefault, SortOrder) VALUES (@porsche, @red, @paint, 0, 1, 1), (@porsche, @black, @paint, 0, 0, 2);
        INSERT CarSpecs (CarId, SpecKey, Label, NumberValue, Unit, SortOrder, SourceUrl) VALUES (@porsche, 'power', 'Power', 260, 'PS', 1, 'https://example.com/911');
        INSERT CameraPresets (CarId, Code, Label, AzimuthDeg, ElevationDeg, DistanceM, TargetHeightM, FovDeg, SortOrder) VALUES (@porsche, 'side', 'Side', 0, 4, 7, 1.1, 42, 1);

        """;

    private const string Effect = "INSERT OptionEffects (OptionId, TargetKind, TargetName, Action, Property, ColorHex, NumberValue, AssetPath) VALUES ";
    private const string Spec = "INSERT CarSpecs (CarId, SpecKey, Label, NumberValue, TextValue, SortOrder, SourceUrl) VALUES ";
    private const string View = "INSERT CameraPresets (CarId, Code, Label, AzimuthDeg, ElevationDeg, DistanceM, TargetHeightM, FovDeg, SortOrder) VALUES ";
    private const string Credit = "INSERT AssetCredits (CarId, Title, AuthorName, SourceUrl, LicenceCode, LicenceUrl, ChangesMade, RetrievedOn) VALUES ";
    private const string Choice = "INSERT BuildOptions (BuildId, CarId, OptionGroupId, OptionId, PriceAtSave) VALUES ";

    private const string Offer = "INSERT CarOptions (CarId, OptionId, OptionGroupId, Price, IsDefault, SortOrder) VALUES (@bmw, @red, @paint, 0, 1, 1); ";

    /// <summary>A saved Porsche in red, seen from the side.</summary>
    private const string Saved = "DECLARE @build uniqueidentifier = NEWID(); "
        + "INSERT Builds (Id, ShareCode, CarId, CameraCode, TotalPrice) VALUES (@build, '7kq2m9xt', @porsche, 'side', 148000); "
        + Choice + "(@build, @porsche, @paint, @red, 0); ";

    [Theory]
    // Cars
    [InlineData("two cars in one bay", "UPDATE Cars SET BayId = @bay1 WHERE Id = @bmw", "UX_Cars_BayId")]
    [InlineData("two cars with one address", "UPDATE Cars SET Slug = 'porsche-911-turbo-1975' WHERE Id = @bmw", "UQ_Cars_Slug")]
    [InlineData("a car that costs less than nothing", "UPDATE Cars SET BasePrice = -1 WHERE Id = @bmw", "CK_Cars_BasePrice")]
    // Specifications
    [InlineData("a specification with a number and a text", Spec + "(@porsche, 'engine', 'Engine', 6, 'Flat six', 2, 'https://example.com')", "CK_CarSpecs_OneValue")]
    [InlineData("a specification with neither", Spec + "(@porsche, 'engine', 'Engine', NULL, NULL, 2, 'https://example.com')", "CK_CarSpecs_OneValue")]
    [InlineData("a specification without a source", Spec + "(@porsche, 'engine', 'Engine', NULL, 'Flat six', 2, NULL)", "SourceUrl")]
    // Views
    [InlineData("a view from below the floor", View + "(@bmw, 'side', 'Side', 0, -1, 7, 1.1, 42, 1)", "CK_CameraPresets_Range")]
    [InlineData("a view from inside the car", View + "(@bmw, 'side', 'Side', 0, 4, 0.5, 1.1, 42, 1)", "CK_CameraPresets_Range")]
    [InlineData("a view through a fisheye", View + "(@bmw, 'side', 'Side', 0, 4, 7, 1.1, 90, 1)", "CK_CameraPresets_Range")]
    [InlineData("a front axle behind the middle of the car", "UPDATE CameraPresets SET AlongM = -1.14", "CK_CameraPresets_Range")]
    [InlineData("a front axle in front of the car", "UPDATE CameraPresets SET AlongM = 3.5", "CK_CameraPresets_Range")]
    // Options
    [InlineData("two options with one code", "INSERT Options (OptionGroupId, Code, Label) VALUES (@finish, 'paint-signal-red', 'Gloss')", "UQ_Options_Code")]
    [InlineData("a colour that is not a hex value", "UPDATE Options SET SwatchHex = '#B5121G' WHERE Id = @red", "CK_Options_SwatchHex")]
    [InlineData("a control that the panel does not have", "UPDATE OptionGroups SET Control = 'slider' WHERE Id = @paint", "CK_OptionGroups_Control")]
    [InlineData("a part that the panel does not have", "UPDATE OptionGroups SET Part = 'engine' WHERE Id = @paint", "CK_OptionGroups_Part")]
    [InlineData("a group in no part", "INSERT OptionGroups (Code, Label, Control, ShownIn, SortOrder) VALUES ('rims', 'Rims', 'segmented', '[\"side\"]', 3)", "'Part'")]
    [InlineData("a group that says nothing about the views", "INSERT OptionGroups (Code, Label, Control, Part, SortOrder) VALUES ('rims', 'Rims', 'segmented', 'wheels', 3)", "'ShownIn'")]
    [InlineData("a group that no view shows", "UPDATE OptionGroups SET ShownIn = '[]' WHERE Id = @paint", "CK_OptionGroups_ShownIn")]
    [InlineData("views without a list around them", "UPDATE OptionGroups SET ShownIn = 'side, top' WHERE Id = @paint", "CK_OptionGroups_ShownIn")]
    [InlineData("a list that the API cannot read", "UPDATE OptionGroups SET ShownIn = '[\"side\" \"top\"]' WHERE Id = @paint", "CK_OptionGroups_ShownIn")]
    [InlineData("a list of numbers in place of views", "UPDATE OptionGroups SET ShownIn = '[1,2]' WHERE Id = @paint", "CK_OptionGroups_ShownIn")]
    // What a car offers
    [InlineData("two default paints for one car", "UPDATE CarOptions SET IsDefault = 1 WHERE OptionId = @black", "UX_CarOptions_OneDefault")]
    [InlineData("an option filed under the wrong group", "UPDATE CarOptions SET OptionGroupId = @finish WHERE OptionId = @black", "FK_CarOptions_Options")]
    [InlineData("an option that costs less than nothing", "UPDATE CarOptions SET Price = -1 WHERE OptionId = @black", "CK_CarOptions_Price")]
    // Effects
    [InlineData("a colour effect without a colour", Effect + "(@red, 'material', 'Body_Paint', 'color', NULL, NULL, NULL, NULL)", "CK_OptionEffects_Value")]
    [InlineData("a colour effect with a malformed colour", Effect + "(@red, 'material', 'Body_Paint', 'color', NULL, 'red', NULL, NULL)", "CK_OptionEffects_ColorHex")]
    [InlineData("a colour effect with a property", Effect + "(@red, 'material', 'Body_Paint', 'color', 'roughness', '#B5121B', NULL, NULL)", "CK_OptionEffects_Value")]
    [InlineData("a number effect without a property", Effect + "(@red, 'material', 'Body_Paint', 'number', NULL, NULL, 0.35, NULL)", "CK_OptionEffects_Value")]
    [InlineData("an intensity without a number", Effect + "(@red, 'light', 'Headlight_Glow', 'intensity', NULL, NULL, NULL, NULL)", "CK_OptionEffects_Value")]
    [InlineData("an intensity below zero", Effect + "(@red, 'light', 'Headlight_Glow', 'intensity', NULL, NULL, -1, NULL)", "CK_OptionEffects_Value")]
    [InlineData("a visibility without a number", Effect + "(@red, 'node', 'Part_Rear_Wing', 'visibility', NULL, NULL, NULL, NULL)", "CK_OptionEffects_Value")]
    [InlineData("a visibility between hidden and shown", Effect + "(@red, 'node', 'Part_Rear_Wing', 'visibility', NULL, NULL, 0.5, NULL)", "CK_OptionEffects_Value")]
    [InlineData("another rim without a file", Effect + "(@red, 'slot', 'Wheel_Slots', 'model-swap', NULL, NULL, NULL, NULL)", "CK_OptionEffects_Value")]
    [InlineData("an unknown action", Effect + "(@red, 'material', 'Body_Paint', 'explode', NULL, NULL, 1, NULL)", "CK_OptionEffects_Value")]
    [InlineData("an unknown kind of target", Effect + "(@red, 'wheel', 'Wheel_Slots', 'model-swap', NULL, NULL, NULL, 'self')", "CK_OptionEffects_TargetKind")]
    [InlineData("the same change twice in one option", Effect + "(@red, 'material', 'Body_Paint', 'color', NULL, '#B5121B', NULL, NULL), (@red, 'material', 'Body_Paint', 'color', NULL, '#0B0B0D', NULL, NULL)", "UQ_OptionEffects")]
    // Credits
    [InlineData("a licence that does not allow our use", Credit + "(@bmw, 'BMW M3', 'Somebody', 'https://example.com', 'CC-BY-NC-4.0', 'https://example.com', 'None', '2026-12-17')", "CK_AssetCredits_Licence")]
    // Saved builds
    [InlineData("a view that this car does not have", Saved + "UPDATE Builds SET CameraCode = 'underneath'", "FK_Builds_CameraPresets")]
    [InlineData("two paints in one build", Saved + Choice + "(@build, @porsche, @paint, @black, 0)", "PK_BuildOptions")]
    [InlineData("an option that this car does not offer", Saved + "UPDATE BuildOptions SET OptionGroupId = @finish, OptionId = @gloss", "FK_BuildOptions_CarOptions")]
    [InlineData("a choice for another car than the build's", Saved + Offer + "UPDATE BuildOptions SET CarId = @bmw", "FK_BuildOptions_Builds")]
    [InlineData("two builds behind one short link", Saved + "INSERT Builds (Id, ShareCode, CarId, CameraCode, TotalPrice) VALUES (NEWID(), '7kq2m9xt', @porsche, 'side', 148000)", "UQ_Builds_ShareCode")]
    [InlineData("that an option goes which a build still uses", Saved + "DELETE CarOptions WHERE OptionId = @red", "FK_BuildOptions_CarOptions")]
    [InlineData("that a view goes which a build still uses", Saved + "DELETE CameraPresets", "FK_Builds_CameraPresets")]
    public async Task The_database_refuses(string what, string write, string rule)
    {
        var error = await Should.ThrowAsync<SqlException>(() => WriteAsync(write), what);

        error.Message.ShouldContain(rule);
    }

    [Theory]
    [InlineData("a car moves to a free bay", "UPDATE Cars SET BayId = @bay3 WHERE Id = @bmw")]
    [InlineData("two cars without a bay", "UPDATE Cars SET BayId = NULL")]
    [InlineData("a specification with a text", Spec + "(@porsche, 'engine', 'Engine', NULL, 'Flat six', 2, 'https://example.com')")]
    [InlineData("the same view for another car", View + "(@bmw, 'side', 'Side', 0, 4, 7, 1.1, 42, 1)")]
    [InlineData("another default paint", "UPDATE CarOptions SET IsDefault = 0; UPDATE CarOptions SET IsDefault = 1 WHERE OptionId = @black")]
    [InlineData("a default paint for another car", Offer)]
    [InlineData("every kind of effect", Effect + """
        (@red, 'material', 'Body_Paint', 'color', NULL, '#B5121B', NULL, NULL), (@red, 'wall', 'Light_Wall', 'color', NULL, '#d8232d', NULL, NULL),
        (@red, 'material', 'Body_Paint', 'number', 'clearcoat', NULL, 0, NULL), (@red, 'material', 'Body_Paint', 'number', 'roughness', NULL, 0.62, NULL),
        (@red, 'light', 'Headlight_Glow', 'intensity', NULL, NULL, 0, NULL), (@red, 'node', 'Part_Rear_Wing', 'visibility', NULL, NULL, 1, NULL),
        (@red, 'slot', 'Wheel_Slots', 'model-swap', NULL, NULL, NULL, 'self'), (@red, 'material', 'Plate', 'texture', NULL, NULL, NULL, 'plates/v1.webp')
        """)]
    [InlineData("a saved build", Saved)]
    [InlineData("another price for an option that a build uses", Saved + "UPDATE CarOptions SET Price = 900 WHERE OptionId = @red")]
    [InlineData("a car that is taken down, but was saved", Saved + "UPDATE Cars SET IsPublished = 0, BayId = NULL WHERE Id = @porsche")]
    [InlineData("a licence that allows our use", Credit + "(NULL, 'Mona Sans', 'GitHub', 'https://example.com', 'OFL-1.1', 'https://example.com', 'None', '2026-12-17')")]
    public async Task The_database_accepts(string what, string write)
    {
        await Should.NotThrowAsync(() => WriteAsync(write), what);
    }

    private async Task WriteAsync(string write)
    {
        var cancel = TestContext.Current.CancellationToken;
        await using var connection = new SqlConnection(database.ConnectionString);
        await connection.OpenAsync(cancel);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancel); // never committed
        await using var command = new SqlCommand(TwoCars + write, connection, transaction);

        await command.ExecuteNonQueryAsync(cancel);
    }
}
