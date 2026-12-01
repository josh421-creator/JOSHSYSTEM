// Josh System - text-to-speech voice notes (Groq Orpheus). Used by !say and by the AI chat.
import axios from "axios";
import fs from "fs-extra";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { listModels, groqKey, withGroqSlot } from "./ai.js";

const GROQ_BASE = "https://api.groq.com/openai/v1";
export const VOICES = ["autumn", "diana", "hannah", "austin", "daniel", "troy"];
export const DEFAULT_VOICE = String(process.env.GROQ_TTS_VOICE || "troy").replace(/-playai$/i, "").toLowerCase();
export const MAX_CHARS = 900;

let ffmpegOk;
export const hasFfmpeg = () =>
    (ffmpegOk ??= (() => { try { return spawnSync("ffmpeg", ["-version"], { timeout: 8000 }).status === 0; } catch (e) { return false; } })());

async function ttsModel() {
    if (process.env.GROQ_TTS_MODEL) return process.env.GROQ_TTS_MODEL;
    const ids = await listModels();
    return (ids && [...ids].find(id => /orpheus.*english/i.test(id))) || "canopylabs/orpheus-v1-english";
}

// Orpheus takes short inputs, so long text is spoken in pieces and joined.
function splitForTts(text, max = 190) {
    const pieces = [];
    for (const sentence of String(text).replace(/\s+/g, " ").match(/[^.!?]+[.!?]*\s*/g) || []) {
        let s = sentence.trim();
        while (s.length > max) {
            const cut = s.lastIndexOf(" ", max) > 40 ? s.lastIndexOf(" ", max) : max;
            pieces.push(s.slice(0, cut));
            s = s.slice(cut).trim();
        }
        if (s) {
            if (pieces.length && (pieces[pieces.length - 1] + " " + s).length <= max) pieces[pieces.length - 1] += " " + s;
            else pieces.push(s);
        }
    }
    return pieces.slice(0, 6);
}

function mergeWav(buffers) {
    const dataOf = b => { const i = b.indexOf("data"); return b.subarray(i + 8, i + 8 + b.readUInt32LE(i + 4)); };
    const first = buffers[0];
    const body = Buffer.concat(buffers.map(dataOf));
    const header = Buffer.from(first.subarray(0, first.indexOf("data") + 8));
    header.writeUInt32LE(36 + body.length, 4);
    header.writeUInt32LE(body.length, header.length - 4);
    return Buffer.concat([header, body]);
}

// Returns a WhatsApp message content object ready for sock.sendMessage
export async function buildVoiceNote(text, { voice } = {}) {
    const spoken = String(text || "").trim().slice(0, MAX_CHARS);
    if (!spoken) throw new Error("Nothing to say.");
    const chosen = VOICES.includes(String(voice || "").toLowerCase()) ? String(voice).toLowerCase() : DEFAULT_VOICE;
    const model = await ttsModel();

    const wavs = [];
    for (const piece of splitForTts(spoken)) {
        try {
            const { data } = await withGroqSlot(() => axios.post(`${GROQ_BASE}/audio/speech`,
                { model, input: piece, voice: chosen, response_format: "wav" },
                { headers: { Authorization: `Bearer ${groqKey()}`, "Content-Type": "application/json" }, responseType: "arraybuffer", timeout: 60000 }));
            wavs.push(Buffer.from(data));
        } catch (error) {
            let detail = error.message;
            try { detail = JSON.parse(Buffer.from(error.response.data).toString()).error.message || detail; } catch (e) {}
            if (/terms|accept/i.test(detail)) detail += " (open console.groq.com Playground, pick the Orpheus model once and accept its terms)";
            throw new Error(detail);
        }
    }
    const audio = wavs.length > 1 ? mergeWav(wavs) : wavs[0];
    let content = { audio, mimetype: "audio/wav", ptt: false };

    if (hasFfmpeg()) {
        const tmp = path.join(process.cwd(), "cache", "tmp");
        fs.ensureDirSync(tmp);
        const base = path.join(tmp, `vn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        try {
            fs.writeFileSync(base + ".wav", audio);
            const r = spawnSync("ffmpeg", ["-y", "-i", base + ".wav", "-c:a", "libopus", "-b:a", "32k", "-ar", "48000", base + ".ogg"], { timeout: 60000 });
            if (r.status === 0) content = { audio: fs.readFileSync(base + ".ogg"), mimetype: "audio/ogg; codecs=opus", ptt: true };
        } catch (error) { /* fall back to the wav */ }
        for (const ext of [".wav", ".ogg"]) { try { fs.removeSync(base + ext); } catch (error) {} }
    }
    return content;
}