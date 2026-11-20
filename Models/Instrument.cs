using System.Text.Json.Serialization;

namespace music_builder.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum Instrument
{
    Piano,
    Guitar,
    Flute,
    Bass,
    Strings,
    Organ,
    DrumKit
}
