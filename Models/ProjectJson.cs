using System.Text.Json;

namespace music_builder.Models;

/// <summary>
/// Shared serializer settings so saved, imported and re-exported projects stay
/// compatible with each other.
/// </summary>
public static class ProjectJson
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    public static string Serialize(MusicProject project) =>
        JsonSerializer.Serialize(project, Options);

    public static MusicProject? Deserialize(string json) =>
        JsonSerializer.Deserialize<MusicProject>(json, Options);
}
