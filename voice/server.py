"""Linya's own interpreter for a computer with an NVIDIA card: Faster-Whisper -> QuickMT -> Piper.

Speech recognition and translation run on the card in FP16, the voice runs on the processor.
Nothing that is said is stored or logged. Settings (environment, or a .env file next to this one):
  VOICE_TOKEN    required, the same value as LOCAL_VOICE_TOKEN on the Linya server
  VOICE_PORT     8451
  VOICE_WHISPER  deepdml/faster-whisper-large-v3-turbo-ct2
  VOICE_IDLE     600, seconds without work after which the card's memory is given back
"""
import base64, gc, hmac, io, json, os, re, site, sys, threading, time, traceback
from concurrent.futures import Future
from concurrent.futures import TimeoutError as Late
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
if (HERE / ".env").exists():
    for row in (HERE / ".env").read_text(encoding="utf-8").splitlines():
        k, eq, v = row.partition("=")
        if eq and not k.startswith("#"): os.environ.setdefault(k.strip(), v.strip())
if sys.stdout is None:  # started without a window
    sys.stdout = sys.stderr = open(HERE / "voice.log", "w", encoding="utf-8", buffering=1)

if sys.platform == "win32":  # the CUDA libraries that pip installed
    for d in site.getsitepackages():
        for p in Path(d).glob("nvidia/*/bin"):
            os.add_dll_directory(str(p)); os.environ["PATH"] = f"{p};{os.environ['PATH']}"

import av
import ctranslate2
import numpy as np
import sentencepiece
from faster_whisper import WhisperModel
from huggingface_hub import hf_hub_download, snapshot_download
from piper_tts import PiperVoice

TOKEN = os.environ.get("VOICE_TOKEN", "")
PORT = int(os.environ.get("VOICE_PORT", "8451"))
WHISPER = os.environ.get("VOICE_WHISPER", "deepdml/faster-whisper-large-v3-turbo-ct2")
IDLE = float(os.environ.get("VOICE_IDLE", "600"))
MAX_BODY = 4_000_000

# QuickMT translates to and from English, so Polish -> Arabic is two steps.
MT = set("ar bn cs da de el es fa fr he hi hu id is it ja ko lv pl pt ro ru sv th tr uk ur vi zh".split()) | {"en"}
NOT_WRITTEN = {"zh-Hant"}  # QuickMT writes simplified characters
VOICES = {
    "ar": "ar_JO-kareem-medium", "bn": "bn_BD-google-medium", "cs": "cs_CZ-jirka-medium", "da": "da_DK-talesyntese-medium", "de": "de_DE-thorsten-medium",
    "el": "el_GR-rapunzelina-medium", "en": "en_US-lessac-medium", "es": "es_ES-davefx-medium", "fa": "fa_IR-amir-medium", "fr": "fr_FR-siwis-medium",
    "he": "he_IL-saspeech-medium", "hi": "hi_IN-pratham-medium", "hu": "hu_HU-anna-medium", "id": "id_ID-news_tts-medium", "is": "is_IS-salka-medium",
    "it": "it_IT-paola-medium", "ja": "ja_JP-hi_fi_captain-medium", "ko": "ko_KR-kss-medium", "lv": "lv_LV-aivars-medium", "pl": "pl_PL-gosia-medium",
    "pt": "pt_BR-faber-medium", "pt-PT": "pt_PT-tugão-medium", "ro": "ro_RO-mihai-medium", "ru": "ru_RU-irina-medium", "sv": "sv_SE-nst-medium",
    "th": "th_TH-tsync2-medium", "tr": "tr_TR-dfki-medium", "uk": "uk_UA-ukrainian_tts-medium", "ur": "ur_PK-fasih-medium", "vi": "vi_VN-vais1000-medium", "zh": "zh_CN-huayan-medium",
}
# What Whisper writes when it hears nothing: credits from the subtitles it learned from.
GHOSTS = re.compile(r"amara\.org|napisy stworzone przez|subtitles by|sous-titres r|untertitel (der|von|im)|субтитры (сделал|создавал)|ترجمة نانسي|thanks for watching|dziękuję za oglądanie", re.I)

base = lambda code: code.split("-")[0]


class Busy(Exception):
    """Not ready yet. Linya uses Gemini meanwhile."""


class Shelf:
    """Loads each model once, in the background, and puts them all away when nobody calls."""
    def __init__(self):
        self.lock, self.items, self.used = threading.Lock(), {}, time.monotonic()

    def order(self, key, make):
        with self.lock:
            f = self.items.get(key)
            if f is None or (f.done() and f.exception()):
                f = self.items[key] = Future()
                threading.Thread(target=self._load, args=(key, make, f), daemon=True).start()
            return f

    @staticmethod
    def _load(key, make, f):
        t = time.monotonic()
        try:
            model = make()
            print(f"loaded {' '.join(key)} in {time.monotonic() - t:.1f} s", flush=True)
            f.set_result(model)
        except Exception as e:
            print(f"could not load {' '.join(key)}: {e}", flush=True)
            f.set_exception(e)

    def take(self, key, make):
        self.used = time.monotonic()
        try:
            return self.order(key, make).result(getattr(patience, "s", 1.5))
        except Late:
            raise Busy(f"{' '.join(key)} is still loading")

    def tidy(self):
        while True:
            time.sleep(15)
            with self.lock:
                if self.items and time.monotonic() - self.used > IDLE and all(f.done() for f in self.items.values()):
                    self.items.clear()
                    print("idle, models put away", flush=True)
                else:
                    continue
            gc.collect()


patience = threading.local()  # how long this request waits for a model
shelf = Shelf()


def fetch(repo):
    skip = {"ignore_patterns": ["eole-model/*", ".ipynb_checkpoints/*"]}
    try:
        return snapshot_download(repo, local_files_only=True, **skip)
    except Exception:
        return snapshot_download(repo, **skip)


def make_whisper():
    m = WhisperModel(fetch(WHISPER), device="cuda", compute_type="float16")
    list(m.transcribe(np.zeros(16000, np.float32), language="en", beam_size=1)[0])  # the first run is slow
    return m


class QuickMT:
    def __init__(self, src, tgt):
        d = Path(fetch(f"quickmt/quickmt-{src}-{tgt}"))
        self.src = sentencepiece.SentencePieceProcessor(model_file=str(d / "src.spm.model"))
        self.tgt = sentencepiece.SentencePieceProcessor(model_file=str(d / "tgt.spm.model"))
        self.model = ctranslate2.Translator(str(d), device="cuda", compute_type="float16")
        self(["1."], 1)

    def __call__(self, sentences, beam):
        rows = [self.src.encode(s, out_type=str) for s in sentences]  # no end mark: with one, the models add junk
        found = self.model.translate_batch(rows, beam_size=beam, max_decoding_length=256, no_repeat_ngram_size=6)
        return [self.tgt.decode(r.hypotheses[0]).strip() for r in found]


def make_voice(name):
    lang, speaker, quality = name.split("-")
    path = f"{lang.split('_')[0]}/{lang}/{speaker}/{quality}/{name}.onnx"
    files = [hf_hub_download("rhasspy/piper-voices", path + end) for end in ("", ".json")]
    return PiperVoice.load(files[0], files[1])


whisper = lambda: shelf.take(("whisper",), make_whisper)
quickmt = lambda s, t: shelf.take(("quickmt", s, t), lambda: QuickMT(s, t))
voice_of = lambda code: VOICES.get(code) or VOICES.get(base(code))
steps = lambda s, t: [] if s == t else [(s, t)] if "en" in (s, t) else [(s, "en"), ("en", t)]


def sentences(text):
    parts = [p.strip() for p in re.split(r"(?<=[.!?؟।۔])\s+|(?<=[。！？])", text) if p.strip()]
    out = []
    for p in parts:  # "Dr." alone is not a sentence
        if out and len(out[-1]) < 5: out[-1] += " " + p
        else: out.append(p)
    return out


def translate(text, src, targets, beam):
    """{code: text}. Every language is reached through English, which is worked out once."""
    known = {src: sentences(text)}
    out = {}
    for code in targets:
        for a, b in steps(src, base(code)):
            if b not in known: known[b] = quickmt(a, b)(known[a], beam)
        out[code] = ("" if base(code) in ("zh", "ja", "th") else " ").join(known[base(code)])
    return out


def hear(pcm, lang, words, draft):
    sound = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    parts, _ = whisper().transcribe(
        sound, language={"nb": "no", "fil": "tl"}.get(base(lang), base(lang)), beam_size=1 if draft else 5, temperature=0.0,
        condition_on_previous_text=False, without_timestamps=True, vad_filter=True, hotwords=", ".join(words) or None)
    keep = [p.text for p in parts if not (p.no_speech_prob > 0.6 and p.avg_logprob < -0.7) and p.compression_ratio < 2.6]
    text = re.sub(r"\s+", " ", "".join(keep)).strip()
    return "" if GHOSTS.search(text) or not re.search(r"\w", text) else text


def interpret(q):
    src, targets, draft = base(q["lang"]), q["to"], bool(q.get("draft"))
    if src not in MT or any(base(t) not in MT or t in NOT_WRITTEN for t in targets): raise ValueError("language")
    t0 = time.perf_counter()
    text = q["text"].strip() if q.get("text") else hear(base64.b64decode(q["pcm"]), q["lang"], q.get("words") or [], draft)
    t1 = time.perf_counter()
    out = translate(text, src, targets, 1 if draft else 5) if text else None
    ms = {"hear": round((t1 - t0) * 1000), "translate": round((time.perf_counter() - t1) * 1000)}
    return {"heard": text, "out": out, "done": not re.search(r"(\.\.\.|…|[,،、\-–])$", text), "ms": ms}


def say(q):
    name = voice_of(q["lang"])
    if not name: raise ValueError("language")
    voice = shelf.take(("voice", name), lambda: make_voice(name))
    chunks = list(voice.synthesize(q["text"][:1500]))
    if not chunks: raise ValueError("nothing to say")
    rate, pcm = chunks[0].sample_rate, np.concatenate([np.frombuffer(c.audio_int16_bytes, np.int16) for c in chunks])
    buf = io.BytesIO()
    with av.open(buf, "w", format="mp3") as f:
        s = f.add_stream("libmp3lame", rate=rate); c = s.codec_context; c.bit_rate = 64_000; c.layout = "mono"
        frame = av.AudioFrame.from_ndarray(pcm.reshape(1, -1), format="s16", layout="mono"); frame.sample_rate = rate
        fit = av.AudioResampler(format=c.format, layout="mono", rate=rate, frame_size=c.frame_size or 1152)
        for x in [*fit.resample(frame), *fit.resample(None)]: f.mux(s.encode(x))
        f.mux(s.encode(None))
    return buf.getvalue()


def warm(q):
    """A call begins: fetch what it will need."""
    shelf.used = time.monotonic()
    langs = [c for c in q["langs"] if base(c) in MT]
    shelf.order(("whisper",), make_whisper)
    for a in langs:
        for b in langs:
            for s, t in steps(base(a), base(b)): shelf.order(("quickmt", s, t), lambda s=s, t=t: QuickMT(s, t))
    for n in {voice_of(c) for c in q.get("voices", [])} - {None} if q.get("say") else (): shelf.order(("voice", n), lambda n=n: make_voice(n))
    return {}


def health(_):
    return {"translates": sorted(MT), "not_written": sorted(NOT_WRITTEN), "speaks": sorted(VOICES), "loaded": [" ".join(k) for k, f in list(shelf.items.items()) if f.done() and not f.exception()]}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60
    routes = {"/interpret": interpret, "/say": say, "/warm": warm, "/health": health}

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        if not hmac.compare_digest((self.headers.get("Authorization") or "").encode(), f"Bearer {TOKEN}".encode()) or size > MAX_BODY:
            self.close_connection = True
            return self.reply(403, {"error": "no"})
        body = self.rfile.read(size)
        run = self.routes.get(self.path)
        if not run: return self.reply(404, {"error": "no"})
        try:
            q = json.loads(body or b"{}")
            patience.s = min(10.0, float(q.get("wait") or 1.5))
            self.reply(200, run(q))
        except Busy as e: self.reply(503, {"error": str(e)})
        except (ValueError, KeyError, TypeError) as e: self.reply(400, {"error": str(e)})
        except ConnectionError: pass
        except Exception as e: traceback.print_exc(); self.reply(500, {"error": type(e).__name__})

    def reply(self, status, body):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "audio/mpeg" if isinstance(body, bytes) else "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a): pass


if __name__ == "__main__":
    if len(TOKEN) < 16: sys.exit("VOICE_TOKEN is missing or too short.")
    threading.Thread(target=shelf.tidy, daemon=True).start()
    print(f"Linya voice is listening on 127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
