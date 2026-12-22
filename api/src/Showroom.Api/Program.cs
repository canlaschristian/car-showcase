using System.Text.Json;
using System.Text.Json.Serialization;
using Showroom.Api.Builds;
using Showroom.Api.Catalogue;
using Showroom.Api.Credits;
using Showroom.Api.Data;
using Showroom.Api.Reference;
using Showroom.Api.Security;
using Showroom.Api.Status;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddShowroomDb();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DatabaseAsleepHandler>();
builder.Services.AddCachedAnswers();
builder.Services.AddValidation(); // for the request types of this project, by the attributes on them
builder.Services.AddSaveLimit();
builder.Services.AddSingleton<NewShareCode>(ShareCode.New);
builder.Services.ConfigureHttpJsonOptions(json =>
{
    json.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower)); // the words of contract.ts
    json.SerializerOptions.NumberHandling = JsonNumberHandling.Strict; // or OpenAPI calls a number "a number or a text"
});
builder.Services.AddApiReference();

await using var app = builder.Build();

if (args.Contains(MigrateCommand.Switch))
{
    return await MigrateCommand.RunAsync(app);
}

app.UseExceptionHandler();
app.UseStatusCodePages();

if (!app.Environment.IsDevelopment())
{
    app.UseWorkerSecretCheck();
}

app.UseCommitHeader();
app.UseRateLimiter();
app.UseOutputCache();

app.MapCatalogueEndpoints();
app.MapBuildEndpoints();
app.MapCreditEndpoints();
app.MapStatusEndpoints();
app.MapApiReference();

await app.RunAsync();
return 0;
