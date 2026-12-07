namespace music_builder.Models;

public class MusicProject
{
    public const int MaxBars = 64;
    public const int MaxNotes = 5000;
    public const double MinBpm = 20;
    public const double MaxBpm = 300;

    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "Untitled";
    public double Bpm { get; set; } = 120;
    public int Bars { get; set; } = 8;
    public List<NoteBlock> Notes { get; set; } = new();

    /// <summary>
    /// Clamps values coming from localStorage or an imported file so a corrupt or
    /// hostile document cannot break rendering or scheduling.
    /// </summary>
    public void Normalize()
    {
        if (Id == Guid.Empty) Id = Guid.NewGuid();

        Name = string.IsNullOrWhiteSpace(Name) ? "Untitled" : Name.Trim();
        if (Name.Length > 100) Name = Name[..100];

        Bpm = double.IsFinite(Bpm) ? Math.Clamp(Bpm, MinBpm, MaxBpm) : 120;
        Bars = Math.Clamp(Bars, 1, MaxBars);

        Notes ??= new();
        if (Notes.Count > MaxNotes) Notes = Notes.Take(MaxNotes).ToList();
        Notes.RemoveAll(n => n is null);

        var totalBeats = Bars * 4;
        var seen = new HashSet<Guid>();

        foreach (var note in Notes)
        {
            if (note.Id == Guid.Empty) note.Id = Guid.NewGuid();
            if (!seen.Add(note.Id))
            {
                note.Id = Guid.NewGuid();
                seen.Add(note.Id);
            }

            if (!Enum.IsDefined(note.Instrument)) note.Instrument = Instrument.Piano;

            note.Pitch = Math.Clamp(note.Pitch, 0, 127);
            note.StartBeat = double.IsFinite(note.StartBeat)
                ? Math.Clamp(note.StartBeat, 0, Math.Max(0, totalBeats - 0.25))
                : 0;
            note.DurationBeat = double.IsFinite(note.DurationBeat)
                ? Math.Clamp(note.DurationBeat, 0.25, 64)
                : 1;
            note.Velocity = double.IsFinite(note.Velocity) ? Math.Clamp(note.Velocity, 0, 1) : 0.8;
        }
    }
}
