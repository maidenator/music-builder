namespace music_builder.Models;

public class NoteBlock
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public int Pitch { get; set; } = 60;          // MIDI note number
    public double StartBeat { get; set; }        // position in beats
    public double DurationBeat { get; set; } = 1; // length in beats
    public Instrument Instrument { get; set; } = Instrument.Piano;
    public double Velocity { get; set; } = 0.8;
}
