namespace music_builder.Models;

public class MusicProject
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "Untitled";
    public double Bpm { get; set; } = 120;
    public int Bars { get; set; } = 8;
    public List<NoteBlock> Notes { get; set; } = new();
}
