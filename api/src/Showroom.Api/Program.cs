using System.Text.Json;
using System.Text.Json.Serialization;
using Showroom.Api.Data;
using Showroom.Api.Security;
using Showroom.Api.Status;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddShowroomDb();
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(json =>
    json.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
builder.Services.AddOpenApi(openApi => openApi.AddDocumentTransformer((document, _, _) =>
{
    // By default this names the API's internal address, and generated clients would call that one.
    document.Servers = null;
    return Task.CompletedTask;
}));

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

// Both live under /api/, because that is what the Worker forwards.
app.MapOpenApi("/api/openapi/{documentName}.json");
app.MapStatusEndpoints();

await app.RunAsync();
return 0;
