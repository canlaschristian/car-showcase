using System.Text.Json;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Showroom.Api.Data;

/// <summary>Stores an enum as the word that JSON and <c>contract.ts</c> use: <c>ModelSwap</c> becomes <c>model-swap</c>.</summary>
internal sealed class EnumAsWord<TEnum>() : ValueConverter<TEnum, string>(value => ToWord(value), word => Values[word])
    where TEnum : struct, Enum
{
    private static readonly Dictionary<string, TEnum> Values = Enum.GetValues<TEnum>().ToDictionary(ToWord);

    private static string ToWord(TEnum value) => JsonNamingPolicy.KebabCaseLower.ConvertName(value.ToString());
}
