# pi-voice-mode

Voice mode for pi: a TUI-only extension that streams microphone audio to
[Deepgram](https://deepgram.com), types the live transcript into the prompt
editor, and reads the agent's replies back through Deepgram text-to-speech.
Three modes decide which halves are active: `s2s` both, `s2t` only
speech-to-text, and `t2s` only text-to-speech. `/voice mode` changes that for
the current session without touching the config.

![Demo](demo.gif)

## Requirements

- `ffmpeg` and `ffplay` on `PATH` (ffplay ships with ffmpeg).
- PulseAudio or PipeWire with a working default input device.
- A Deepgram account with an API key.

## Install

```sh
pi install git:github.com/offside-persona/pi-voice-mode
```

To try it without installing:

```sh
pi -e git:github.com/offside-persona/pi-voice-mode
```

The extension needs the interactive TUI: starting it in a non-interactive
session reports that voice mode requires the TUI and stays off.

## Configuration

Two files live in the agent directory (`--agent-dir` / `PI_CODING_AGENT_DIR`,
normally `~/.pi/agent/`):

| File                   | Owner         | Contents                                             |
| ---------------------- | ------------- | ---------------------------------------------------- |
| `voice-mode.json`      | you           | settings; **never written by the extension**         |
| `voice-mode-keys.json` | the extension | a bare JSON array of Deepgram keys, rewritten when a key is rejected |

`voice-mode.json` is read **once per session** and never written. An edit
mid-session has no effect: use `/reload`, or start, resume or fork a session,
to pick it up. Every field is optional; the defaults are in
`voice-mode.example.json`.

| Key                        | Type      | Default                   | Accepted values                                                      |
| -------------------------- | --------- | ------------------------- | -------------------------------------------------------------------- |
| `defaultMode`              | string    | `"s2s"`                   | `"s2t"`, `"t2s"`, `"s2s"`                                            |
| `stopPhrase`               | string    | `"I am done"`             | any string, trimmed; empty disables                                  |
| `offPhrase`                | string    | `"voice mode off"`        | any string, trimmed; empty disables                                  |
| `finalizeTimeout`          | number    | `3000`                    | integer 500–30000                                                    |
| `pcmPrebufferBytes`        | number    | `64000`                   | integer 0–262144                                                     |
| `deepgram.baseUrl`         | string    | `"https://api.deepgram.com"` | an `http://` or `https://` URL                                    |
| `deepgram.authProbeTimeout`| number    | `3000`                    | integer 500–30000                                                    |
| `stt.model`                | string    | `"nova-3"`                | non-empty                                                            |
| `stt.language`             | string    | `"en"`                    | non-empty                                                            |
| `stt.sampleRate`           | number    | `16000`                   | integer 8000–48000                                                   |
| `stt.endpointing`          | number    | `300`                     | integer 10–5000                                                      |
| `stt.interimResults`       | boolean   | `true`                    | boolean                                                              |
| `stt.punctuate`            | boolean   | `true`                    | boolean                                                              |
| `stt.smartFormat`          | boolean   | `true`                    | boolean                                                              |
| `tts.model`                | string    | `"flux-rufus-en"`         | non-empty                                                            |
| `tts.speed`                | number    | `1.3`                     | 0.5–1.5 in 0.05 steps                                                |
| `tts.expressivity`         | number    | `0`                       | integer -2–2                                                         |
| `tts.sampleRate`           | number    | `24000`                   | 8000, 16000, 24000, 32000, 44100, 48000                              |
| `tts.chunkChars`           | number    | `1800`                    | integer 100–2000                                                     |
| `tts.stallTimeout`         | number    | `20000`                   | integer 1000–120000                                                  |
| `audio.capture.command`    | string    | `"ffmpeg"`                | non-empty                                                            |
| `audio.capture.args`       | string[]  | ffmpeg PulseAudio argv    | array of strings                                                     |
| `audio.playback.command`   | string    | `"ffplay"`                | non-empty                                                            |
| `audio.playback.args`      | string[]  | ffplay argv               | array of strings                                                     |
| `debug.enabled`            | boolean   | `false`                   | boolean                                                              |
| `debug.path`               | string    | `"/tmp/voice-debug.log"`  | non-empty                                                            |

A `defaultMode` of `s2t` only listens and never opens a TTS socket; `t2s` only
speaks and never starts the recorder; `s2s` does both.

Invalid config never blocks voice mode: each distinct problem is reported once
per session, and only the bad field falls back to its default. Unknown keys are
ignored.

## Audio commands

`audio.capture` and `audio.playback` each carry one command and its argv. The
defaults are:

```text
ffmpeg -hide_banner -nostdin -loglevel error -f pulse -i default -f s16le -ar 16000 -ac 1 -
ffplay -nodisp -autoexit -loglevel error -f s16le -sample_rate 24000 -ch_layout mono -
```

A supplied section replaces the whole default: a section you write is used
verbatim, not merged. When `stt.sampleRate` or `tts.sampleRate` changes and you
leave the audio sections out, the generated argv follows the new rate. A
hand-written argv must carry `-ar` for capture and `-sample_rate` for playback
matching `stt.sampleRate` and `tts.sampleRate`, or the audio will play at the
wrong speed.

Three copy-pasteable presets:

```json
{ "audio": { "capture": { "command": "ffmpeg", "args": ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "pulse", "-i", "default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"] }, "playback": { "command": "ffplay", "args": ["-nodisp", "-autoexit", "-loglevel", "error", "-f", "s16le", "-sample_rate", "24000", "-ch_layout", "mono", "-"] } } }
```

```json
{ "audio": { "capture": { "command": "ffmpeg", "args": ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "alsa", "-i", "default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"] } } }
```

```json
{ "audio": { "capture": { "command": "ffmpeg", "args": ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "avfoundation", "-i", ":0", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"] } } }
```

The first is PulseAudio, the second ALSA, the third macOS. Only Linux is
tested.

## Deepgram keys

The key comes from `DEEPGRAM_API_KEY` first. A valid environment key is used
without reading the keys file at all; a rejected one falls through to the file
with one warning; an unverifiable one aborts the turn-on and changes nothing.

The fallback is `voice-mode-keys.json`, a bare array tried in order:

```json
["dg_first_key", "dg_backup_key"]
```

The extension owns this file: it is read at every turn-on, written atomically
with mode `0600`, and never deleted (an exhausted list is written as `[]`).

Before every turn-on each key is probed:

- the first **valid** key is used and probing stops;
- a **rejected** key (401/403) is removed from the file, one durable
  `Voice-mode: key #N removed (rejected)` entry is added to the chat per key
  (`N` is the 1-based position before removal, never the secret), and probing
  continues;
- an **unverifiable** key (network error, timeout, other status) aborts the
  turn-on and changes nothing — a transient error must never cost a working
  key.

`/voice status` also probes, but only while voice mode is off. Its exact
strings are:

```text
voice-mode: off (t2s) — key: ready (2 in file)
voice-mode: off (s2s) — key: env
voice-mode: off (s2s) — key: env rejected — file: 2
voice-mode: off (s2s) — key: ready (1 rejected key removed)
voice-mode: off (s2s) — no usable key — see …/voice-mode-keys.json
voice-mode: off (s2s) — no usable key (DEEPGRAM_API_KEY rejected) — see …/voice-mode-keys.json
voice-mode: armed (s2s) — key unverified — Deepgram unreachable
voice-mode: listening (s2s) — key: in use
```

## Bindings

| Binding                       | Effect                                                    |
| ----------------------------- | --------------------------------------------------------- |
| `alt+v`                       | Toggle voice mode                                         |
| `/voice` or `/voice on`       | Turn voice mode on                                        |
| `/voice off`                  | Stop and tear down                                        |
| `/voice status`               | Report state, mode, and whether a usable key is available |
| `/voice mode`                 | Report the effective mode and the configured default      |
| `/voice mode [s2t\|t2s\|s2s]` | Change the mode for this session (config untouched)       |

## States

One status row is shared with the footer: `{glyph} | {mode} | {label} | {meter}`.

| State        | Status row                                     | Meaning                                                                                     |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `armed`      | `\ueabc \| s2s \| voice enabled`               | Voice on, mic closed: parked after a send, turned on while the agent is busy, or idle in `t2s` |
| `listening`  | red `\uf111 \| s2s \| listening… \| <meter>`   | Mic open, transcript live in the editor                                                     |
| `finalizing` | `\ueabc \| s2s \| finalizing… \| <marquee>`    | Stop phrase heard, waiting for Deepgram to drain                                            |
| `speaking`   | blue `\uf111 \| s2s \| speaking… \| <marquee>` | Reply being spoken; mic stays off until the audio ends                                      |
| `off`        | no status                                      | Idle                                                                                        |

The meter is a six-cell RMS ring fed by the recorder; `finalizing` and
`speaking` have no audio level, so they show a two-cell band sweeping the same
six cells.

In `s2t` the mic stays parked while the agent works or replies; in `t2s` the
agent settling changes nothing, because there is no mic to re-arm.

## Speaking replies

The assistant's text is synthesized with Deepgram Flux TTS and played through
the playback command. In `s2s` only replies to messages you sent by voice are
spoken; in `t2s` every reply is.

- Code blocks are dropped, links become their labels and markdown markers are
  stripped — speech is for prose, not raw formatting.
- Replies longer than `tts.chunkChars` characters are split into chunks with a
  short pause between them.
- A chunk that sends no audio for `tts.stallTimeout` milliseconds is abandoned
  with a warning. The timer re-arms on every audio frame, so a long reply is
  never cut off mid-word — only a socket that has gone silent is.
- `alt+v` during speech stops the audio immediately and turns voice mode off.
- TTS reuses the key accepted at turn-on: it never re-reads the keys file and
  never rewrites it. A speech failure notifies and drops the audio; it never
  disables voice mode.

## Development

```sh
bun install
bun run typecheck  # tsc --noEmit
bun run lint       # biome check .
bun run fix        # biome check --write .
bun run test       # node --test tests/*.test.ts
bun run check      # typecheck, lint, then test
```

Do not run the suite with `bun test`: it relies on `node:test` mock timers,
which Bun's shim does not implement. A config default is changed in
`src/config/schema.ts` only; the example file and this README are guarded by
tests that follow it.

## Troubleshooting

- **No usable key** — set `DEEPGRAM_API_KEY`, or put at least one key in
  `voice-mode-keys.json`. `/voice status` names which source answered.
- **Unreachable Deepgram** — a probe that cannot reach the API aborts the
  turn-on without touching the keys file. Check the network and
  `deepgram.baseUrl`.
- **Missing ffmpeg or ffplay** — voice mode reports `<command> not found in
  PATH` and turns off. Install ffmpeg, or point `audio.capture.command` and
  `audio.playback.command` at another binary.
- **No audio device** — the recorder exits and reports its code. Check that
  PulseAudio or PipeWire has a default source, or use an ALSA/AVFoundation
  preset above.
- **Debug log** — set `debug.enabled` to `true` and read `debug.path`
  (default `/tmp/voice-debug.log`).

## License

MIT. See [LICENSE](LICENSE).
