# Linya's own interpreter

Faster-Whisper → QuickMT → Piper on a computer with an NVIDIA card. Speech recognition and translation run on the card in FP16, the voice on the processor. Leave `GEMINI_API_KEY` empty and nothing goes to Google: this service does everything, except the notes after a call, which are then not written. When the computer is off, calls work without subtitles.

**With a Gemini key** Linya asks this service first and uses Gemini for Egyptian, Gulf, Iraqi and Moroccan Arabic as long as Google answers, for the notes after a call, and whenever this service is off or still loading.

## Windows

1. Install [uv](https://docs.astral.sh/uv/), then run `powershell -ExecutionPolicy Bypass -File voice\install.ps1`. It installs everything, makes a token in `voice\.env` and starts the service now and at every sign-in.
2. Open the port to your Tailscale network only: `tailscale serve --bg --tcp=8451 tcp://127.0.0.1:8451`
3. In `.env` on the Linya server, set `LOCAL_VOICE_URL=http://<Tailscale address>:8451` and `LOCAL_VOICE_TOKEN` to the token, then start Linya again. `local voice: ready` in its log means it works.

**Arabic** is translated by NLLB 1.3B instead, because it understands and writes dialects. Its license (CC BY-NC 4.0) doesn't allow commercial use: before Linya earns money, it has to be replaced. Lebanese and Syrian are read by a small Levantine voice.

The models are downloaded the first time a language is used, about 400 MB for each direction. They are loaded when someone opens a call and leave the card's memory after 10 minutes without work. The log is `voice\voice.log`. It never contains what was said.

## Settings

They go in `voice/.env` and are listed at the top of `server.py`.
