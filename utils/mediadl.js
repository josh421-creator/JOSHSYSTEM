// Josh System - shared media downloader using the open-source yt-dlp client.
// Media URLs are sent directly to the source platform; no conversion API key is needed.
import axios from "axios";
import fs from "fs-extra";
import path from "path";
import yts from "yt-search";
import { spawn, spawnSync } from "node:child_process";
import dns from "node:dns/promises";
import net from "node:net";
import { isPublicAddress } from "./safe-http.js";
import { isOwner } from "./access.js";

const TMP_DIR = path.join(process.cwd(), "cache", "tmp");
const BIN_DIR = path.join(process.cwd(), "cache", "bin");
const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// Remove old leftovers from earlier runs
try {
    fs.ensureDirSync(TMP_DIR);
    for (const name of fs.readdirSync(TMP_DIR)) {
        const file = path.join(TMP_DIR, name);
        if (Date.now() - fs.statSync(file).mtimeMs > 3600000) fs.removeSync(file);
    }
} catch (error) {}

/* ---- Only two downloads at a time (keeps a 512 MB server safe) ---- */
const MAX_SLOTS = 2;
let slots = 0;
export function acquireSlot() {
    if (slots >= MAX_SLOTS) return false;
    slots++;
    return true;
}
export function releaseSlot() {
    slots = Math.max(0, slots - 1);
}

/* ---- Small helpers ---- */
export function safeUnlink(file) {
    try {
        if (file && fs.existsSync(file)) fs.unlinkSync(file);
    } catch (error) {
        console.error("[media] cleanup error:", error.message);
    }
}

// The owner sees the real reason in chat. Everyone else gets the friendly text.
export function failureText(context, error, friendly) {
    let owner = false;
    try { owner = Boolean(isOwner(context)); } catch (e) {}
    const detail = String(error?.message || error).slice(0, 400);
    return owner ? `${friendly}\n\n🔧 Owner details: ${detail}` : friendly;
}

export const AUDIO_MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav" };
export const isPlayableAudio = ext => Object.hasOwn(AUDIO_MIME, String(ext).toLowerCase());

/* ---- YouTube lookup ---- */
export function getVideoId(text) {
    const match = String(text || "").match(
        /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/
    );
    return match ? match[1] : null;
}

function toInfo(v) {
    return {
        url: v.url,
        title: v.title || "YouTube video",
        thumbnail: v.thumbnail || v.image || "",
        timestamp: v.timestamp || "",
        author: v.author?.name || (typeof v.author === "string" ? v.author : "")
    };
}

export async function findVideo(query) {
    const id = getVideoId(query);
    if (id) {
        const url = `https://www.youtube.com/watch?v=${id}`;
        try {
            const video = await yts({ videoId: id });
            if (video?.url) return toInfo(video);
        } catch (error) {
            console.error("[media] yt-search lookup failed:", error.message);
        }
        try {
            const { data } = await axios.get("https://www.youtube.com/oembed", {
                params: { url, format: "json" },
                timeout: 15000,
                headers: { "User-Agent": UA }
            });
            return { url, title: data.title || "YouTube video", thumbnail: data.thumbnail_url || "", timestamp: "", author: data.author_name || "" };
        } catch (error) {
            console.error("[media] oembed lookup failed:", error.message);
        }
        return { url, title: "YouTube video", thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, timestamp: "", author: "" };
    }

    const search = await yts(query);
    const first = search.videos?.[0];
    return first ? toInfo(first) : null;
}

export async function searchVideos(query, limit = 5) {
    const search = await yts(query);
    return (search.videos || []).slice(0, limit).map(toInfo);
}

/* ------------------------------------------------------------------ */
/*  Saving a file from a direct link                                    */
/* ------------------------------------------------------------------ */
export async function downloadToFile(downloadUrl, { ext = "bin", maxBytes = 100 * 1024 * 1024 } = {}) {
    fs.ensureDirSync(TMP_DIR);
    const file = path.join(TMP_DIR, `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`);
    const limitMb = Math.round(maxBytes / (1024 * 1024));

    try {
        const res = await axios({
            url: downloadUrl,
            method: "GET",
            responseType: "stream",
            timeout: 60000,
            maxRedirects: 5,
            headers: { "User-Agent": UA }
        });

        const type = String(res.headers["content-type"] || "");
        if (type.includes("text/html") || type.includes("application/json")) {
            res.data.destroy();
            throw new Error("The source returned a web page instead of a file");
        }

        const length = Number(res.headers["content-length"] || 0);
        if (length > maxBytes) {
            res.data.destroy();
            throw new Error(`File is bigger than ${limitMb} MB`);
        }

        await new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(file);
            const timer = setTimeout(() => {
                res.data.destroy();
                writer.destroy();
                reject(new Error("Download timeout"));
            }, 300000);

            res.data.on("error", error => { clearTimeout(timer); writer.destroy(); reject(error); });
            writer.on("error", error => { clearTimeout(timer); reject(error); });
            writer.on("finish", () => { clearTimeout(timer); resolve(); });
            res.data.pipe(writer);
        });

        const size = fs.statSync(file).size;
        if (size < 1000) throw new Error("The downloaded file was empty");
        if (size > maxBytes) throw new Error(`File is bigger than ${limitMb} MB`);
        return { file, size, type };
    } catch (error) {
        safeUnlink(file);
        throw error;
    }
}

/* ------------------------------------------------------------------ */
/*  Source 3: yt-dlp (installs itself into cache/bin)                   */
/* ------------------------------------------------------------------ */
const isWin = process.platform === "win32";
const LOCAL_BIN = path.join(BIN_DIR, isWin ? "yt-dlp.exe" : "yt-dlp");
const REFRESH_AFTER_MS = 3 * 24 * 3600 * 1000; // YouTube changes often, so keep it fresh

function assetName() {
    if (isWin) return "yt-dlp.exe";
    if (process.platform === "darwin") return "yt-dlp_macos";
    return process.arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
}

function works(bin) {
    try { return spawnSync(bin, ["--version"], { timeout: 20000 }).status === 0; }
    catch (error) { return false; }
}

let ffmpegOk;
const hasFfmpeg = () => (ffmpegOk ??= (() => { try { return spawnSync("ffmpeg", ["-version"], { timeout: 8000 }).status === 0; } catch (e) { return false; } })());

async function downloadYtdlp() {
    fs.ensureDirSync(BIN_DIR);
    const tmp = LOCAL_BIN + ".new";
    const res = await axios({
        url: `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${assetName()}`,
        method: "GET", responseType: "stream", timeout: 60000, maxRedirects: 8, headers: { "User-Agent": UA }
    });
    await new Promise((resolve, reject) => {
        const writer = fs.createWriteStream(tmp);
        res.data.on("error", reject);
        writer.on("error", reject);
        writer.on("finish", resolve);
        res.data.pipe(writer);
    });
    if (fs.statSync(tmp).size < 1024 * 1024) { safeUnlink(tmp); throw new Error("yt-dlp download was incomplete"); }
    fs.chmodSync(tmp, 0o755);
    fs.renameSync(tmp, LOCAL_BIN);
    console.log("[media] yt-dlp downloaded to", LOCAL_BIN);
}

let ytdlpReady = null;
async function ensureYtdlp() {
    if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
    if (fs.existsSync(LOCAL_BIN)) {
        const old = Date.now() - fs.statSync(LOCAL_BIN).mtimeMs > REFRESH_AFTER_MS;
        if (old && process.env.YTDLP_AUTO !== "0") { try { await downloadYtdlp(); } catch (error) { console.error("[media] yt-dlp refresh failed:", error.message); } }
        return LOCAL_BIN;
    }
    if (works("yt-dlp")) return "yt-dlp";
    if (process.env.YTDLP_AUTO === "0") throw new Error("yt-dlp is not installed and YTDLP_AUTO=0");
    ytdlpReady ||= downloadYtdlp().finally(() => { ytdlpReady = null; });
    await ytdlpReady;
    return LOCAL_BIN;
}

export async function ytdlpStatus() {
    try {
        const bin = await ensureYtdlp();
        const result = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 20000 });
        if (result.status !== 0) return `installed at ${bin} but it cannot run: ${String(result.stderr || result.error?.message || "").slice(0, 120)}`;
        return `${String(result.stdout).trim()} · ffmpeg ${hasFfmpeg() ? "yes" : "no"}`;
    } catch (error) {
        throw new Error(error.message);
    }
}

function runProcess(bin, args, timeoutMs) {
    return new Promise((resolve, reject) => {
        const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
        let out = "", err = "";
        const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("yt-dlp timed out")); }, timeoutMs);
        child.stdout.on("data", d => { out += d; if (out.length > 20000) out = out.slice(-10000); });
        child.stderr.on("data", d => { err += d; if (err.length > 20000) err = err.slice(-10000); });
        child.on("error", error => { clearTimeout(timer); reject(error); });
        child.on("close", code => { clearTimeout(timer); resolve({ code, out, err }); });
    });
}

function explainYtdlp(stderr) {
    const lines = String(stderr).split("\n").map(l => l.trim()).filter(Boolean);
    const last = [...lines].reverse().find(l => /^ERROR/i.test(l)) || lines[lines.length - 1] || "unknown error";
    let hint = "";
    if (/confirm you.re not a bot|sign in/i.test(last)) hint = " (YouTube is blocking this server's IP. Set YTDLP_COOKIES to a cookies.txt file or YTDLP_PROXY to a proxy)";
    return last.replace(/^ERROR:\s*/i, "").slice(0, 260) + hint;
}

async function viaYtdlp(url, kind, maxBytes) {
    const bin = await ensureYtdlp();
    fs.ensureDirSync(TMP_DIR);
    const prefix = `yt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const build = withRuntime => {
        const args = [
            "--no-playlist", "--no-warnings", "--no-progress", "--no-part",
            "--socket-timeout", "20", "--retries", "2",
            "--max-filesize", String(maxBytes),
            "-o", path.join(TMP_DIR, `${prefix}.%(ext)s`),
            "--print", "title", "--no-simulate"
        ];
        if (withRuntime) args.push("--js-runtimes", `node:${process.execPath}`);
        const cookies = process.env.YTDLP_COOKIES || (fs.existsSync(path.join(process.cwd(), "cache", "cookies.txt")) ? path.join(process.cwd(), "cache", "cookies.txt") : "");
        if (cookies) args.push("--cookies", cookies);
        if (process.env.YTDLP_PROXY) args.push("--proxy", process.env.YTDLP_PROXY);
        if (kind === "audio") {
            if (hasFfmpeg()) args.push("-f", "bestaudio/best", "-x", "--audio-format", "mp3", "--audio-quality", "5");
            else args.push("-f", "bestaudio[ext=m4a]/bestaudio");
        } else {
            args.push("-f", "best[ext=mp4][height<=480]/best[height<=480]/best[ext=mp4]/best");
        }
        args.push(url);
        return args;
    };

    let result = await runProcess(bin, build(true), 240000);
    if (result.code !== 0 && /no such option|unrecognized arguments/i.test(result.err)) {
        result = await runProcess(bin, build(false), 240000);
    }

    const files = fs.readdirSync(TMP_DIR).filter(n => n.startsWith(prefix) && !/\.(part|ytdl|temp)$/i.test(n));
    if (result.code !== 0 || !files.length) {
        for (const n of fs.readdirSync(TMP_DIR).filter(n => n.startsWith(prefix))) safeUnlink(path.join(TMP_DIR, n));
        throw new Error(explainYtdlp(result.err));
    }

    const best = files.map(n => path.join(TMP_DIR, n)).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    for (const n of files) { const f = path.join(TMP_DIR, n); if (f !== best) safeUnlink(f); }
    const size = fs.statSync(best).size;
    if (size < 1000) { safeUnlink(best); throw new Error("yt-dlp produced an empty file"); }
    return {
        file: best, size, ext: path.extname(best).slice(1).toLowerCase(),
        title: String(result.out).split("\n").map(l => l.trim()).find(Boolean) || "",
        quality: kind === "audio" ? "Audio" : "≤480p", source: "yt-dlp"
    };
}

/* ------------------------------------------------------------------ */
/*  The one function the commands call                                  */
/* ------------------------------------------------------------------ */
// Returns { file, size, ext, mime, title, quality, source }. The caller deletes the file.
async function validatePublicMediaUrl(raw) {
    let url;
    try { url = new URL(String(raw || "").trim()); }
    catch { throw new Error("Provide a full public http(s) media URL."); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("Only public http(s) media URLs without embedded credentials are allowed.");
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!hostname || /^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) {
        throw new Error("Private network addresses are not allowed.");
    }
    const addresses = net.isIP(hostname)
        ? [{ address: hostname }]
        : await dns.lookup(hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
        throw new Error("Media URL must resolve only to public IP addresses.");
    }
    return url.toString();
}

/* ------------------------------------------------------------------ */
/*  The one function the commands call                                  */
/* ------------------------------------------------------------------ */
// Returns { file, size, ext, mime, title, quality, source }. The caller deletes the file.
export async function getMedia({ url, kind = "video", maxBytes = 100 * 1024 * 1024 } = {}) {
    if (!["audio", "video"].includes(kind)) throw new Error("Choose audio or video.");
    const publicUrl = await validatePublicMediaUrl(url);
    const result = await viaYtdlp(publicUrl, kind, maxBytes);
    result.mime = kind === "audio"
        ? AUDIO_MIME[result.ext] || "audio/mpeg"
        : result.ext === "webm" ? "video/webm" : "video/mp4";
    return result;
}
