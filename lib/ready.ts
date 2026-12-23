// The microphone and the sound player have to be opened by a tap. The start button does it, and the call picks them up.
export type Ready = { mic: MediaStream; ctx: AudioContext };
let kept: Ready | null = null;
export type MicProblem = "noMic" | "noMicFound" | "oldBrowser";

export async function openMic(): Promise<Ready> {
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") throw "oldBrowser" satisfies MicProblem;
  const ctx = new AudioContext();
  void ctx.resume();
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    return { mic, ctx };
  } catch (e) {
    void ctx.close();
    throw ((e as DOMException).name === "NotFoundError" ? "noMicFound" : "noMic") satisfies MicProblem;
  }
}
export const keep = (r: Ready) => { kept = r; };
export const take = () => { const r = kept; kept = null; return r; };

export type Mine = { name: string; lang: string };
export const memory = {
  read(): Partial<Mine> { try { return JSON.parse(localStorage.getItem("linya.me") ?? "{}"); } catch { return {}; } },
  write(m: Mine) { try { localStorage.setItem("linya.me", JSON.stringify(m)); } catch {} },
};
