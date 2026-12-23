"""Linya's own interpreter for a computer with an NVIDIA card: Faster-Whisper -> QuickMT -> Piper.
Arabic is translated by NLLB, which knows its dialects, and so is every language QuickMT doesn't have.
Levantine has a voice of its own.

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
# NLLB goes straight from any of these to any Arabic and back. Its license is CC BY-NC: not for commercial use.
NLLB = {"ar": "arb_Arab", "ar-LB": "apc_Arab", "ar-SY": "apc_Arab", "ar-EG": "arz_Arab", "ar-SA": "ars_Arab", "ar-IQ": "acm_Arab", "ar-MA": "ary_Arab",
        "bn": "ben_Beng", "cs": "ces_Latn", "da": "dan_Latn", "de": "deu_Latn", "el": "ell_Grek", "en": "eng_Latn", "es": "spa_Latn", "fa": "pes_Arab", "fr": "fra_Latn", "he": "heb_Hebr",
        "hi": "hin_Deva", "hu": "hun_Latn", "id": "ind_Latn", "is": "isl_Latn", "it": "ita_Latn", "ja": "jpn_Jpan", "ko": "kor_Hang", "lv": "lvs_Latn", "pl": "pol_Latn", "pt": "por_Latn",
        "ro": "ron_Latn", "ru": "rus_Cyrl", "sv": "swe_Latn", "th": "tha_Thai", "tr": "tur_Latn", "uk": "ukr_Cyrl", "ur": "urd_Arab", "vi": "vie_Latn", "zh": "zho_Hans", "zh-Hant": "zho_Hant",
        "af": "afr_Latn", "ak": "aka_Latn", "am": "amh_Ethi", "az": "azj_Latn", "be": "bel_Cyrl", "bg": "bul_Cyrl", "ca": "cat_Latn", "et": "est_Latn", "eu": "eus_Latn", "fi": "fin_Latn", "fil": "tgl_Latn",
        "gl": "glg_Latn", "gu": "guj_Gujr", "ha": "hau_Latn", "hr": "hrv_Latn", "hy": "hye_Armn", "jv": "jav_Latn", "ka": "kat_Geor", "kk": "kaz_Cyrl", "km": "khm_Khmr", "kn": "kan_Knda", "lo": "lao_Laoo",
        "lt": "lit_Latn", "mk": "mkd_Cyrl", "ml": "mal_Mlym", "mn": "khk_Cyrl", "mr": "mar_Deva", "ms": "zsm_Latn", "my": "mya_Mymr", "nb": "nob_Latn", "ne": "npi_Deva", "nl": "nld_Latn", "pa": "pan_Guru",
        "rw": "kin_Latn", "sd": "snd_Arab", "si": "sin_Sinh", "sk": "slk_Latn", "sl": "slv_Latn", "sq": "als_Latn", "sr": "srp_Cyrl", "su": "sun_Latn", "sw": "swh_Latn", "ta": "tam_Taml", "te": "tel_Telu",
        "uz": "uzn_Latn", "zu": "zul_Latn"}
HEARD_AS = {"nb": "no", "fil": "tl", "jv": "jw"}  # Whisper's names for them
SILENT = {"ak", "rw", "zu"}  # Whisper doesn't know these: they can be typed, but not spoken
LEVANTINE = ("oddadmix/tiny-voca-neural-levantine-code-switching", "93f7e81a68d6e23e170ef2da92b5568778fd2e09")  # it brings its own code, so exactly this version
by_nllb = lambda *codes: any(base(c) == "ar" or c == "zh-Hant" or base(c) not in MT for c in codes)
VOICES = {
    "ar": "ar_JO-kareem-medium", "ar-LB": "levantine", "ar-SY": "levantine", "bn": "bn_BD-google-medium", "cs": "cs_CZ-jirka-medium", "da": "da_DK-talesyntese-medium", "de": "de_DE-thorsten-medium",
    "el": "el_GR-rapunzelina-medium", "en": "en_US-lessac-medium", "es": "es_ES-davefx-medium", "fa": "fa_IR-amir-medium", "fr": "fr_FR-siwis-medium",
    "he": "he_IL-saspeech-medium", "hi": "hi_IN-pratham-medium", "hu": "hu_HU-anna-medium", "id": "id_ID-news_tts-medium", "is": "is_IS-salka-medium",
    "it": "it_IT-paola-medium", "ja": "ja_JP-hi_fi_captain-medium", "ko": "ko_KR-kss-medium", "lv": "lv_LV-aivars-medium", "pl": "pl_PL-gosia-medium",
    "pt": "pt_BR-faber-medium", "pt-PT": "pt_PT-tugão-medium", "ro": "ro_RO-mihai-medium", "ru": "ru_RU-irina-medium", "sv": "sv_SE-nst-medium",
    "af": "af_ZA-google-medium", "bg": "bg_BG-dimitar-medium", "ca": "ca_ES-upc_ona-medium", "et": "et_EE-news-medium", "eu": "eu_ES-maider-medium", "fi": "fi_FI-harri-medium", "gu": "gu_IN-google-medium",
    "hy": "hy_AM-gor-medium", "ka": "ka_GE-natia-medium", "kk": "kk_KZ-issai-high", "kn": "kn_IN-google-medium", "lt": "lt_LT-ingute-medium", "ml": "ml_IN-meera-medium", "mr": "mr_IN-google-medium", "nb": "no_NO-talesyntese-medium",
    "ne": "ne_NP-google-medium", "nl": "nl_NL-ronnie-medium", "si": "si_LK-google-medium", "sk": "sk_SK-lili-medium", "sl": "sl_SI-artur-medium", "sq": "sq_AL-edon-medium", "sr": "sr_RS-serbski_institut-medium", "sw": "sw_CD-lanfrica-medium",
    "ta": "ta_IN-google-medium", "te": "te_IN-maya-medium",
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

    def take(self, key, make, most=60):
        self.used = time.monotonic()
        try:
            return self.order(key, make).result(min(most, getattr(patience, "s", 1.5)))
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


ZLOTY = re.compile(r"\b(złot(y|e|ych|ego|ówki|ówek)|zł|pln|zlot(y|ys))\b", re.I)


class Nllb:
    def __init__(self):
        words = hf_hub_download("facebook/nllb-200-distilled-1.3B", "sentencepiece.bpe.model")
        self.words = sentencepiece.SentencePieceProcessor(model_file=words)
        self.model = ctranslate2.Translator(fetch("OpenNMT/nllb-200-distilled-1.3B-ct2-int8"), device="cuda", compute_type="int8_float16")
        self(["1."], "en", "ar", 1)

    def __call__(self, sentences, src, tgt, beam):
        code = lambda c: NLLB.get(c) or NLLB[base(c)]
        # Whoever picked plain Arabic still talks the way people talk, and the Levantine setting understands both.
        heard = "apc_Arab" if src == "ar" else code(src)
        # It turns zlotys into dollars, but gets euros right, so they travel as euros.
        swap = [base(tgt) == "ar" and bool(ZLOTY.search(s)) and not re.search(r"euro|eur\b|€", s, re.I) for s in sentences]
        sentences, said = [ZLOTY.sub("euro", s) if w else s for s, w in zip(sentences, swap)], sentences
        rows = [[heard] + self.words.encode(s, out_type=str) + ["</s>"] for s in sentences]
        found = self.model.translate_batch(rows, target_prefix=[[code(tgt)]] * len(rows), beam_size=beam, max_decoding_length=256, no_repeat_ngram_size=6)
        out = [re.sub(r"\s+([?.!,:;؟،])", r"\1", self.words.decode(r.hypotheses[0][1:])).strip() for r in found]
        out = [re.sub("يورو", "زلوتي", o) if w else o for o, w in zip(out, swap)]
        if code(tgt) == "apc_Arab":  # "and when" comes out as "and where"
            out = [re.sub(r"\b(و?)[أا]ين\b", r"\1أيمتا", o) if re.search(r"\b(kiedy|when)\b", s, re.I) and not re.search(r"\b(gdzie|dokąd|skąd|where)\b", s, re.I) else o for o, s in zip(out, said)]
        return out


class Levantine:
    rate = 24000

    def __init__(self):
        d = snapshot_download(LEVANTINE[0], revision=LEVANTINE[1], allow_patterns=["code/*", "phonemizer/*", "espeak-ng-data/*", "onnx/*", "*.jsonl", "config.json"])
        os.environ["DIZIONE_DATA"] = str(Path(d) / "phonemizer")
        sys.path.insert(0, str(Path(d) / "code"))
        import tiny_voca_neural_onnx as tvo
        self.tvo, self.model, self.lock = tvo, tvo.load(str(Path(d) / "onnx" / "model.onnx"), threads=4), threading.Lock()
        self("مرحبا")

    def __call__(self, text):
        with self.lock: return (self.tvo.speak(self.model, text, "lv_male") * 32767).astype(np.int16)


def make_voice(name):
    if name == "levantine": return Levantine()
    lang, speaker, quality = name.split("-")
    path = f"{lang.split('_')[0]}/{lang}/{speaker}/{quality}/{name}.onnx"
    files = [hf_hub_download("rhasspy/piper-voices", path + end) for end in ("", ".json")]
    return PiperVoice.load(files[0], files[1])


whisper = lambda: shelf.take(("whisper",), make_whisper)
nllb = lambda: shelf.take(("nllb",), Nllb)
quickmt = lambda s, t: shelf.take(("quickmt", s, t), lambda: QuickMT(s, t), 1.5)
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
    """{code: text}. Arabic is one step, everything else goes through English, which is worked out once."""
    lang, src = src, base(src)
    known = {src: sentences(text)}
    out = {}
    for code in targets:
        if by_nllb(lang, code):
            out[code] = ("" if base(code) in ("zh", "ja", "th", "lo", "km", "my") else " ").join(nllb()(known[src], lang, code, beam))
            continue
        try:
            for a, b in steps(src, base(code)):
                if b not in known: known[b] = quickmt(a, b)(known[a], beam)
        except Busy:  # the first time, its model is still being downloaded
            out[code] = ("" if base(code) in ("zh", "ja", "th") else " ").join(nllb()(known[src], lang, code, beam))
            continue
        out[code] = ("" if base(code) in ("zh", "ja", "th") else " ").join(known[base(code)])
    return out


def hear(pcm, lang, words, draft):
    sound = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    parts, _ = whisper().transcribe(
        sound, language=HEARD_AS.get(base(lang), base(lang)), beam_size=1 if draft else 5, temperature=0.0,
        condition_on_previous_text=False, without_timestamps=True, vad_filter=True, hotwords=", ".join(words) or None)
    keep = [p.text for p in parts if not (p.no_speech_prob > 0.6 and p.avg_logprob < -0.7) and p.compression_ratio < 2.6]
    text = re.sub(r"\s+", " ", "".join(keep)).strip()
    return "" if GHOSTS.search(text) or not re.search(r"\w", text) else text


def interpret(q):
    src, targets, draft = base(q["lang"]), q["to"], bool(q.get("draft"))
    if any(base(c) not in NLLB for c in (src, *targets)) or (src in SILENT and not q.get("text")): raise ValueError("language")
    t0 = time.perf_counter()
    text = q["text"].strip() if q.get("text") else hear(base64.b64decode(q["pcm"]), q["lang"], q.get("words") or [], draft)
    t1 = time.perf_counter()
    out = translate(text, q["lang"], targets, 1 if draft else 4) if text else None
    ms = {"hear": round((t1 - t0) * 1000), "translate": round((time.perf_counter() - t1) * 1000)}
    return {"heard": text, "out": out, "done": not re.search(r"(\.\.\.|…|[,،、\-–])$", text), "ms": ms}


def say(q):
    name = voice_of(q["lang"])
    if not name: raise ValueError("language")
    voice = shelf.take(("voice", name), lambda: make_voice(name))
    text = q["text"][:1500]
    if not re.search(r"\w", text): raise ValueError("nothing to say")
    if name == "levantine": rate, pcm = voice.rate, voice(text)
    else:
        chunks = list(voice.synthesize(text))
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
    langs = [c for c in q["langs"] if base(c) in NLLB]
    shelf.order(("whisper",), make_whisper)
    for a in langs:
        for b in langs:
            if base(a) == base(b): continue
            if by_nllb(a, b): shelf.order(("nllb",), Nllb); continue
            for s, t in steps(base(a), base(b)): shelf.order(("quickmt", s, t), lambda s=s, t=t: QuickMT(s, t))
    for n in {voice_of(c) for c in q.get("voices", [])} - {None} if q.get("say") else (): shelf.order(("voice", n), lambda n=n: make_voice(n))
    return {}


def health(_):
    return {"translates": sorted({base(c) for c in NLLB}), "silent": sorted(SILENT), "speaks": sorted(VOICES), "loaded": [" ".join(k) for k, f in list(shelf.items.items()) if f.done() and not f.exception()]}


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


class Server(ThreadingHTTPServer):
    def handle_error(self, request, address):
        if not isinstance(sys.exc_info()[1], OSError): super().handle_error(request, address)  # Linya hung up: nothing to report


if __name__ == "__main__":
    if len(TOKEN) < 16: sys.exit("VOICE_TOKEN is missing or too short.")
    threading.Thread(target=shelf.tidy, daemon=True).start()
    print(f"Linya voice is listening on 127.0.0.1:{PORT}", flush=True)
    Server(("127.0.0.1", PORT), Handler).serve_forever()
