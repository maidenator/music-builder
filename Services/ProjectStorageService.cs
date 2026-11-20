using Microsoft.JSInterop;

namespace music_builder.Services;

public class ProjectStorageService
{
    private readonly IJSRuntime _js;
    private const string Key = "music-builder:project";

    public ProjectStorageService(IJSRuntime js) => _js = js;

    public async Task<string?> LoadAsync()
    {
        try
        {
            return await _js.InvokeAsync<string?>("localStorage.getItem", Key);
        }
        catch
        {
            return null;
        }
    }

    public async Task SaveAsync(string json)
    {
        try
        {
            await _js.InvokeVoidAsync("localStorage.setItem", Key, json);
        }
        catch
        {
            // ignore (prerender / unavailable)
        }
    }

    public async Task ClearAsync()
    {
        try
        {
            await _js.InvokeVoidAsync("localStorage.removeItem", Key);
        }
        catch { }
    }
}
