using System.Text.Json;
using Microsoft.JSInterop;

namespace music_builder.Services;

public class AudioService
{
    private readonly IJSRuntime _js;
    private IJSObjectReference? _module;

    public AudioService(IJSRuntime js) => _js = js;

    private async Task<IJSObjectReference> ModuleAsync()
    {
        _module ??= await _js.InvokeAsync<IJSObjectReference>("import", "./js/audio-engine.js");
        return _module;
    }

    public async Task InitAsync()
    {
        var m = await ModuleAsync();
        await m.InvokeVoidAsync("init");
    }

    public async Task PreviewAsync(string instrument, int midi)
    {
        var m = await ModuleAsync();
        await m.InvokeVoidAsync("previewNote", instrument, midi);
    }

    public async Task PlayAsync(string notesJson, double bpm)
    {
        var m = await ModuleAsync();
        await m.InvokeVoidAsync("playSequence", notesJson, bpm);
    }

    public async Task StopAsync()
    {
        var m = await ModuleAsync();
        await m.InvokeVoidAsync("stop");
    }
}
