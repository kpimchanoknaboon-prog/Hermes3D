import { NextResponse } from "next/server";

export const runtime = "nodejs";

import { MAX_VOICE_UPLOAD_BYTES } from "@/lib/voice/limits";

export async function POST(request: Request) {
  try {
    // ── Early size check via Content-Length ──────────────────────────────────
    // Reject obviously-oversized uploads BEFORE buffering any request body
    // into memory. This prevents a DoS/OOM attack where a huge payload is
    // fully read before the limit is enforced.
    //
    // Important: Content-Length for multipart/form-data includes boundary
    // headers and field metadata overhead — not just the raw audio bytes.
    // A typical multipart envelope adds ~200–500 bytes; we use a generous
    // 1 KB overhead allowance so that a file at exactly MAX_VOICE_UPLOAD_BYTES
    // is never incorrectly rejected by this pre-buffer check.
    //
    // The post-buffer check (below) is the authoritative size limit and
    // measures the actual audio bytes — this early check only eliminates
    // obviously-oversized requests.
    const MULTIPART_OVERHEAD_ALLOWANCE = 1024; // 1 KB — safe upper bound
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (
        !Number.isNaN(contentLength) &&
        contentLength > MAX_VOICE_UPLOAD_BYTES + MULTIPART_OVERHEAD_ALLOWANCE
      ) {
        return NextResponse.json(
          {
            error: `Audio upload exceeds the ${MAX_VOICE_UPLOAD_BYTES} byte limit.`,
          },
          { status: 413 },
        );
      }
    }

    const formData = await request.formData();
    const audio = formData.get("audio");
    // Use duck-typing instead of `instanceof File` to guard against cross-realm
    // issues where jsdom/test environments expose a different File constructor.
    if (
      audio === null ||
      typeof audio !== "object" ||
      typeof (audio as File).arrayBuffer !== "function"
    ) {
      return NextResponse.json({ error: "audio file is required." }, { status: 400 });
    }
    const audioFile = audio as File;

    const arrayBuffer = await audioFile.arrayBuffer();
    const byteLength = arrayBuffer.byteLength;
    if (byteLength <= 0) {
      return NextResponse.json({ error: "Audio upload is empty." }, { status: 400 });
    }

    // ── Secondary (post-buffer) size check ──────────────────────────────────
    // Guards against a missing or falsified Content-Length header. Status 413
    // is used here too for consistency (the body IS too large, regardless of
    // what the header claimed).
    if (byteLength > MAX_VOICE_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: `Audio upload exceeds the ${MAX_VOICE_UPLOAD_BYTES} byte limit.`,
        },
        { status: 413 },
      );
    }

    // Speech-to-text via ElevenLabs Scribe (Thai by default).
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Voice transcription is not configured (missing ELEVENLABS_API_KEY)." },
        { status: 501 },
      );
    }
    const model = process.env.ELEVENLABS_STT_MODEL_ID?.trim() || "scribe_v1";
    const language = process.env.ELEVENLABS_STT_LANGUAGE?.trim() || "";
    const upstream = new FormData();
    upstream.set("model_id", model);
    if (language) upstream.set("language_code", language);
    upstream.set("tag_audio_events", "false");
    upstream.set(
      "file",
      new Blob([arrayBuffer], { type: audioFile.type || "audio/webm" }),
      audioFile.name || "voice-note.webm",
    );
    const sttResponse = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": apiKey },
      body: upstream,
      cache: "no-store",
    });
    const sttResult = (await sttResponse.json().catch(() => null)) as {
      text?: string;
      detail?: { message?: string } | string;
    } | null;
    if (!sttResponse.ok) {
      const detail =
        typeof sttResult?.detail === "string" ? sttResult.detail : sttResult?.detail?.message;
      return NextResponse.json(
        { error: detail || "ElevenLabs transcription failed." },
        { status: 502 },
      );
    }
    const transcript = sttResult?.text?.trim() ?? "";
    return NextResponse.json({
      transcript,
      provider: "elevenlabs",
      model,
      decision: null,
      ignored: transcript.length === 0,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to transcribe audio.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
