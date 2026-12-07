# music-builder

A browser piano roll for sketching melodies. Click the grid to place notes, drag to
move them, resize from the right edge, and press Play to hear the sequence through
the Web Audio API. Projects are saved in the browser and can be exported/imported
as JSON.

## Requirements

- .NET 10 SDK (the project targets `net10.0`)

## Run locally

```sh
dotnet watch
```

Open <http://localhost:5222>. The `https` launch profile also works if you need a
secure context (clipboard / audio behave slightly differently over plain HTTP).

## Build and publish

```sh
dotnet publish -c Release -o ./publish
```

Run the published output with:

```sh
ASPNETCORE_URLS=http://localhost:8080 dotnet ./publish/music_builder.dll
```

## Docker

```sh
docker compose up --build
```

The app listens on <http://localhost:8080>. Compose mounts a named volume at
`/var/keys` for the Data Protection key ring — see below.

## How it works

| Layer | Where | What it owns |
| --- | --- | --- |
| Editor state | Blazor Server (`ProjectState`, scoped per circuit) | The current project: notes, BPM, bars, selected instrument |
| Rendering & input | `wwwroot/js/piano-roll.js` | Note drag/resize, marquee selection, playhead animation |
| Audio | `wwwroot/js/audio-engine.js`, Web Audio API | Synthesis, scheduling, the clock |
| Persistence | `localStorage` via `ProjectStorageService` | One project per browser |

The document is serialized with `ProjectJson` so save, import and export all use the
same shape. Imported files are normalized (`MusicProject.Normalize`) to keep BPM,
bars, notes and pitch values in range.

Playback timing is driven by `AudioContext.currentTime`; the playhead is a visual
projection of that clock, so it never drifts from what you hear.

## Deployment notes

This is a Blazor Server app, which means the UI lives on the server and the browser
holds a SignalR circuit.

- **WebSockets must be enabled** on any reverse proxy (nginx, Caddy, Traefik, IIS…).
  If they aren't, Blazor falls back to long polling and everything feels slow.
- **Sticky sessions are required** when you run more than one instance. A circuit
  lives on exactly one server; without affinity, reconnects will land on the wrong
  node and fail.
- **Forwarded headers** are enabled in `Program.cs` so `X-Forwarded-Proto` from a TLS
  proxy is respected. If the app is exposed directly to the internet, restrict which
  proxies you trust.
- **Persist the Data Protection key ring.** Set `DataProtection__KeysPath` to a
  writable directory backed by a volume. Without it, every restart rotates the keys
  and open pages/circuits start failing antiforgery validation.
- **Health check:** `GET /health` returns `{"status":"ok"}` and bypasses the HTTPS
  redirect so container probes can use plain HTTP.
- **Storage is per browser.** There is no server-side database; clearing site data
  deletes the project. Use Export to keep a copy.
- **Inter is loaded from Google Fonts.** If the deployment must avoid third-party
  requests, self-host the font and update `Components/App.razor`.
