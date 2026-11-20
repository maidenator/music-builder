using music_builder.Models;

namespace music_builder.Services;

public class ProjectState
{
    public MusicProject Current { get; private set; } = new();
    public Instrument SelectedInstrument { get; set; } = Instrument.Piano;
    public double Zoom { get; set; } = 1.0; // horizontal px per beat multiplier
    public double PanX { get; set; } = 0;
    public double PanY { get; set; } = 0;
    public bool IsPlaying { get; set; }

    public event Action? Changed;

    public void NewProject()
    {
        Current = new MusicProject();
        Notify();
    }

    public void SetProject(MusicProject project)
    {
        Current = project;
        Notify();
    }

    public NoteBlock AddNote(int pitch, double startBeat, double durationBeat = 1)
    {
        Console.WriteLine($"AddNote pitch={pitch} start={startBeat} count before={Current.Notes.Count}");
        var note = new NoteBlock
        {
            Pitch = pitch,
            StartBeat = startBeat,
            DurationBeat = durationBeat,
            Instrument = SelectedInstrument
        };
        Current.Notes.Add(note);
        Notify();
        return note;
    }

    public void UpdateNote(Guid id, int pitch, double startBeat, double durationBeat)
    {
        var note = Current.Notes.FirstOrDefault(n => n.Id == id);
        if (note is null) return;
        note.Pitch = pitch;
        note.StartBeat = startBeat;
        note.DurationBeat = durationBeat;
        Notify();
    }

    public void RemoveNote(Guid id)
    {
        Current.Notes.RemoveAll(n => n.Id == id);
        Notify();
    }

    public void Notify() => Changed?.Invoke();
}
