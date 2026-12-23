<div align="center">

# Linya

**Talk to anyone in your own language.**

A call app where everyone speaks their own language and reads the others in theirs, live.

[Watch the video](docs/linya.mp4) · [Host it yourself](SERVER.md) · [How it works](#how-the-translation-works)

![Next.js 16](https://img.shields.io/badge/Next.js-16-22104A) ![React 19](https://img.shields.io/badge/React-19-5B21C8) ![Node.js 22.13+](https://img.shields.io/badge/Node.js-22.13+-5B21C8) ![Docker](https://img.shields.io/badge/Docker-ready-5B21C8)

<img src="docs/call.gif" width="400" alt="Animated demo: Mei speaks Chinese, Ali speaks English, and each sentence appears in the other language">

</div>

## What it does

- **Live subtitles in 75 languages.** Send a link, talk normally, and read what the others say in your language.
- **Meaning, not single words.** It listens to the whole sentence and what was said before it.
- **Arabic dialects.** Lebanese, Syrian, Egyptian, Gulf, Iraqi and Moroccan.
- **Group calls.** Up to 8 people, with several languages at once.
- **Corrections.** Tap your own sentence to fix a misheard word, and it is translated again.
- **Notes after the call.** Summary, decisions and to-dos in each person's language, with a Word download. Only when saving is on, which everyone in the call can see.
- **Groups.** Past meetings, a shared to-do list, one permanent link, and your own names and terms.

| Landing page | Start a call | Teams and notes |
|---|---|---|
| ![Landing page](docs/landing.png) | ![Start a call](docs/start.png) | ![Teams and notes](docs/notes.png) |

Linya is an early version, and the translation makes mistakes. Check names, numbers, money and anything medical.

## Host it

You need a Linux server with Docker, a domain that points to it, and a [Gemini API key](https://aistudio.google.com/apikey) from a project with billing on.

```bash
git clone https://github.com/ali-saadi111/Linya.git
cd Linya
./start.sh
```

The script asks for your address and your key, sets up HTTPS and the voice relay, and prints your links. **[SERVER.md](SERVER.md)** has the firewall ports, the nginx settings, the setup behind a Cloudflare tunnel, updates and backups.

## Run it on your computer

You need Node.js 22.13 or newer.

```bash
npm install
echo "GEMINI_API_KEY=your-key" > .env.local
npm run dev
```

Open http://localhost:3000. To test both sides of a call on one computer, open the call link in a private window. On Windows you can double-click `start-linya.bat` instead.

Without a key the calls still work, but without translation.

## Settings

They go in `.env` on a server, or `.env.local` on your computer. [.env.example](.env.example) lists all of them.

| Name | What it does | Default |
|---|---|---|
| `GEMINI_API_KEY` | The key for the translation and the notes. It stays on the server. | |
| `DOMAIN` | The address of your site, without `https://`. | |
| `OWNER_CODE` | Opening `/?owner=CODE` once removes your time limit and opens `/admin`. | made by `start.sh` |
| `FREE_MINUTES` | Free call time for each visitor. | `5` |
| `MONTHLY_HOURS` | Translation stops for everyone after this many hours of calls in a month. This is your spending limit. | `10` |
| `MAX_PEOPLE` | People in one call, 2 to 8. | `8` |
| `TURN_SECRET` | The password of the included voice relay. | made by `start.sh` |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_TOKEN` | Cloudflare's voice relay instead of the included one. | |
| `IP_HEADER` | The header with the visitor's address, when it isn't `X-Real-IP`. | `x-real-ip` |

Ten hours of two-person calls cost roughly 15 to 25 US dollars at Google. Groups with several languages cost more.

## How the translation works

```mermaid
flowchart LR
  A[Browser A] <-- "voice, encrypted (WebRTC)" --> B[Browser B]
  A -- "microphone (WebSocket)" --> S[Linya server]
  B -- "microphone (WebSocket)" --> S
  S -- "one sentence" --> G[Gemini]
  G -- "translation" --> S
  S -- "subtitles" --> A
  S -- "subtitles" --> B
  S --- D[(SQLite)]
```

1. Each microphone goes straight to the server, before the call compresses it.
2. A speech detector finds the real pauses, so sentences aren't cut in the middle.
3. While someone is still talking, a fast model writes a grey draft.
4. When they pause, a stronger model listens to the whole sentence again. It knows the languages and dialects, the names and the last ten lines. Its version replaces the draft.
5. An unfinished sentence is joined with what comes next and translated again as one.
6. If saving is on, another request turns the lines into notes after the call.

The sound is never saved.

## Project structure

| Path | What is there |
|---|---|
| `server/index.mjs` | The one program that serves the pages, the calls and the interpreter |
| `server/rooms.mjs`, `speaker.mjs`, `vad.mjs` | A call, one person's speech, and the pauses in it |
| `server/gemini.mjs`, `notes.mjs` | Translation and meeting notes |
| `server/relay.mjs` | How two browsers reach each other |
| `server/api.mjs`, `db.mjs` | All other requests, and the database (one SQLite file) |
| `app/`, `components/` | The pages and what they are made of |
| `lib/words.ts`, `lib/work.ts` | Every word on the site, in English, Polish, Arabic, French, Spanish and Filipino |
| `lib/site.ts` | Name, price and payment link |
| `test/` | Tests, with a stand-in for Google |

## Tests

```bash
npm run typecheck
npm test
```

They play recorded speech through the translator, then run accounts, groups, calls, notes, downloads and the Cloudflare setup against a real server. No key is needed, and nothing is sent to Google.

## Credits

Speech detection: [Silero VAD](https://github.com/snakers4/silero-vad) (MIT). Flags: [circle-flags](https://github.com/HatScripts/circle-flags) (MIT). Parts of the interface follow components from [21st.dev](https://21st.dev): Live Waveform (ElevenLabs UI), Animated Text (Build UI) and Scroll Velocity Text (Cnippet).

Made by [Ali Saadi](https://github.com/ali-saadi111).
