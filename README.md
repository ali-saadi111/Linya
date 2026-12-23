# Linya

Up to eight people open a link and talk. Everyone speaks their own language and reads the others in theirs. Afterwards there are notes, a transcript and a to-do list.

On a server: see `SERVER.md`. On your own computer: double-click `start-linya.bat`, or put `GEMINI_API_KEY=...` in `.env.local` and run `npm install`, then `npm run dev`. To test both sides on one computer, open the link in a private window.

## How the translation works

1. Each person's microphone goes straight to the server, before the call compresses it. (`lib/call.ts`)
2. A speech detector finds the real pauses, so sentences aren't cut in the middle. (`server/vad.mjs`, `server/speaker.mjs`)
3. While someone is still talking, a fast model writes a grey draft.
4. When they pause, a stronger model listens to the whole sentence again. It knows both languages and dialects, the names, he or she, and the last ten lines. With several languages in the call it writes all of them in one go. Its version replaces the draft. (`server/gemini.mjs`)
5. An unfinished sentence is joined with what comes next and translated again as one.
6. Tapping your own line lets you correct it, and it's translated again.
7. If saving is on, another request turns the lines into notes: summary, decisions, to-dos and open questions, in every language of the call. (`server/notes.mjs`)

## Where things are

- `server/index.mjs`: the one program that serves the pages, the calls and the interpreter.
- `server/rooms.mjs`: a call and its seats. `server/api.mjs`: every other request.
- `server/db.mjs`: the database (SQLite, one file). `accounts.mjs`, `teams.mjs`, `meetings.mjs` and `store.mjs` read and write it.
- `server/files.mjs`: the Word and text downloads.
- `components/Home.tsx`: the landing page. `Start.tsx`, `Room.tsx`, `Conversation.tsx`: a call. `Space.tsx`, `Team.tsx`, `Notes.tsx`, `Admin.tsx`: the pages behind it.
- `lib/words.ts`: every word on the site, in English, Polish, Arabic, French, Spanish and Filipino. `lib/work.ts`: the same for accounts, groups and notes. `/admin` and `/privacy` are in English.
- `lib/site.ts`: name, price and payment link.
- `npm test`: plays recorded speech through the translator, then runs accounts, groups, calls, notes and downloads against a real server, with a stand-in for Google.

The speech detector is Silero VAD (MIT).

Flags: [circle-flags](https://github.com/HatScripts/circle-flags) (MIT). Parts of the interface follow components from 21st.dev: Live Waveform (ElevenLabs UI), Animated Text (Build UI), Scroll Velocity Text (Cnippet).
