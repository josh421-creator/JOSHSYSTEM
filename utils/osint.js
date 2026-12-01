// Josh System - Open-source OSINT, phone/IP lookup, site stack inspector & Google Lens-style visual search.
import axios from "axios";
import dns from "node:dns/promises";
import net from "node:net";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { IPv4, IPv6, loadVectorIndexFromFile, newWithVectorIndex } from "ip2region.js";
import { safePublicRequest, isPublicAddress } from "./safe-http.js";
import { describeImage, deepResearch } from "./ai.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const COUNTRY_CODES = [
    ["260", "Zambia", "Africa/Lusaka"],
    ["263", "Zimbabwe", "Africa/Harare"],
    ["265", "Malawi", "Africa/Blantyre"],
    ["267", "Botswana", "Africa/Gaborone"],
    ["264", "Namibia", "Africa/Windhoek"],
    ["258", "Mozambique", "Africa/Maputo"],
    ["255", "Tanzania", "Africa/Dar_es_Salaam"],
    ["254", "Kenya", "Africa/Nairobi"],
    ["256", "Uganda", "Africa/Kampala"],
    ["250", "Rwanda", "Africa/Kigali"],
    ["243", "DR Congo", "Africa/Kinshasa"],
    ["234", "Nigeria", "Africa/Lagos"],
    ["233", "Ghana", "Africa/Accra"],
    ["27", "South Africa", "Africa/Johannesburg"],
    ["20", "Egypt", "Africa/Cairo"],
    ["44", "United Kingdom", "Europe/London"],
    ["91", "India", "Asia/Kolkata"],
    ["86", "China", "Asia/Shanghai"],
    ["81", "Japan", "Asia/Tokyo"],
    ["49", "Germany", "Europe/Berlin"],
    ["33", "France", "Europe/Paris"],
    ["61", "Australia", "Australia/Sydney"],
    ["971", "UAE", "Asia/Dubai"],
    ["1", "USA / Canada", "America/New_York"]
].sort((a, b) => b[0].length - a[0].length);

const ZM_CARRIERS = {
    "96": "MTN Zambia", "76": "MTN Zambia",
    "97": "Airtel Zambia", "77": "Airtel Zambia",
    "95": "Zamtel", "75": "Zamtel", "21": "Zamtel Landline"
};

export async function lookupPhone(raw) {
    const digits = String(raw || "").replace(/[^\d]/g, "");
    if (digits.length < 7 || digits.length > 15) return "Invalid phone number. Include country code (e.g. 260971234567).";

    const match = COUNTRY_CODES.find(([cc]) => digits.startsWith(cc));
    const country = match ? match[1] : "Unknown";
    const tz = match ? match[2] : "Unknown";
    const cc = match ? match[0] : "?";
    const local = match ? digits.slice(cc.length) : digits;

    let carrier = "Unknown (prefix lookup)";
    if (cc === "260" && local.length >= 2) {
        carrier = ZM_CARRIERS[local.slice(0, 2)] || "Zambia Other";
    }

    const lines = [
        `Number (E.164): +${digits}`,
        `WhatsApp JID: ${digits}@s.whatsapp.net`,
        `Country: ${country} (+${cc})`,
        `Timezone: ${tz}`,
        `Carrier / Line: ${carrier}`,
        "Location is based on the number's numbering plan, not the phone's current position.",
        "Carrier estimates from prefixes can be wrong, especially if a number was ported."
    ];


    return lines.join("\n");
}

const IP_LOOKUP_CACHE = new Map();
const IP_LOOKUP_CACHE_TTL = 60 * 60 * 1000;
const MAX_IP_LOOKUP_CACHE = 256;
const IP2REGION_FILES = {
    4: { file: "ip2region_v4.xdb", size: 11123858, gitBlobSha: "c6fabeda4715a7400f36ad9091eea662204b1937" },
    6: { file: "ip2region_v6.xdb", size: 37283761, gitBlobSha: "d0eb5b3ea98589c8b6ad77e9e7d5fd5afe600971" }
};
const IP2REGION_COMMIT = "f1781b7f9b7a17c96246433d83804404f0a22120";
const IP2REGION_DIR = path.resolve("cache", "ip2region");
const IP2REGION_SEARCHERS = new Map();
const IP2REGION_LOADING = new Map();

function normalizeIpLookupHost(raw) {
    const value = String(raw || "").trim().slice(0, 2048);
    if (!value || /\s/.test(value)) return "";
    if (net.isIP(value)) return value.toLowerCase();
    try {
        const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
        if (url.username || url.password) return "";
        return url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
    } catch {
        return "";
    }
}

function formatIpLookup(requested, data) {
    return [
        "Requested: " + requested,
        "Resolved IP: " + (data.ip || "unknown"),
        "Country / region: " + [data.country, data.area].filter(Boolean).join(", "),
        "ISP: " + (data.isp || "unknown"),
        "IP geolocation is approximate; it cannot locate a phone or household.",
        "Lookup uses the local ip2region database; results can be outdated."
    ].join("\n");
}

async function hashGitBlob(filePath, expectedSize) {
    const hash = createHash("sha1").update(Buffer.from("blob " + expectedSize + "\0"));
    let size = 0;
    for await (const chunk of createReadStream(filePath)) {
        size += chunk.length;
        hash.update(chunk);
    }
    return { size, sha: hash.digest("hex") };
}

async function ensureIp2regionFile(version) {
    const metadata = IP2REGION_FILES[version];
    const filePath = path.join(IP2REGION_DIR, metadata.file);
    await fs.mkdir(IP2REGION_DIR, { recursive: true });
    try {
        const stat = await fs.stat(filePath);
        if (stat.size === metadata.size) {
            const actual = await hashGitBlob(filePath, metadata.size);
            if (actual.size === metadata.size && actual.sha === metadata.gitBlobSha) return filePath;
        }
    } catch {}

    const url = "https://raw.githubusercontent.com/lionsoul2014/ip2region/" + IP2REGION_COMMIT + "/data/" + metadata.file;
    const response = await safePublicRequest(url, {
        timeout: 90000,
        maxContentLength: metadata.size,
        maxBodyLength: metadata.size,
        responseType: "arraybuffer",
        headers: { Accept: "application/octet-stream" }
    });
    const bytes = Buffer.from(response.data);
    const hash = createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex");
    if (bytes.length !== metadata.size || hash !== metadata.gitBlobSha) {
        throw new Error("Downloaded database did not match its pinned upstream hash.");
    }

    const tempPath = filePath + ".download";
    try {
        await fs.writeFile(tempPath, bytes, { flag: "w" });
        await fs.rename(tempPath, filePath);
    } catch (error) {
        await fs.rm(tempPath, { force: true });
        throw error;
    }
    return filePath;
}

async function getIp2regionSearcher(version) {
    if (IP2REGION_SEARCHERS.has(version)) return IP2REGION_SEARCHERS.get(version);
    if (!IP2REGION_LOADING.has(version)) {
        const loading = (async () => {
            const filePath = await ensureIp2regionFile(version);
            const versionCode = version === 4 ? IPv4 : IPv6;
            const vectorIndex = loadVectorIndexFromFile(filePath);
            const searcher = newWithVectorIndex(versionCode, filePath, vectorIndex);
            IP2REGION_SEARCHERS.set(version, searcher);
            return searcher;
        })().finally(() => IP2REGION_LOADING.delete(version));
        IP2REGION_LOADING.set(version, loading);
    }
    return IP2REGION_LOADING.get(version);
}

export async function lookupIp(target) {
    const requested = normalizeIpLookupHost(target);
    if (!requested) return "Provide a valid public IP address or hostname.";
    let ip = requested;
    if (!net.isIP(requested)) {
        const addresses = await dns.lookup(requested, { all: true, verbatim: true });
        if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
            return "That hostname does not resolve only to public IP addresses.";
        }
        ip = addresses[0].address;
    } else if (!isPublicAddress(ip)) {
        return "Only public IP addresses can be looked up.";
    }

    const now = Date.now();
    const cached = IP_LOOKUP_CACHE.get(ip);
    if (cached && now - cached.at < IP_LOOKUP_CACHE_TTL) {
        IP_LOOKUP_CACHE.delete(ip);
        IP_LOOKUP_CACHE.set(ip, cached);
        return formatIpLookup(requested, cached.data);
    }
    if (cached) IP_LOOKUP_CACHE.delete(ip);

    try {
        const version = net.isIPv4(ip) ? 4 : 6;
        const searcher = await getIp2regionSearcher(version);
        const region = String(await searcher.search(ip) || "");
        if (!region) return "No region record was found for that public IP.";
        const parts = region.split("|");
        const data = {
            ip,
            country: parts[0] && parts[0] !== "0" ? parts[0] : (parts[4] || "unknown"),
            area: parts.slice(1, 3).filter(value => value && value !== "0").join(", "),
            isp: parts[3] && parts[3] !== "0" ? parts[3] : "unknown"
        };
        if (IP_LOOKUP_CACHE.size >= MAX_IP_LOOKUP_CACHE) {
            IP_LOOKUP_CACHE.delete(IP_LOOKUP_CACHE.keys().next().value);
        }
        IP_LOOKUP_CACHE.set(ip, { at: now, data });
        return formatIpLookup(requested, data);
    } catch (error) {
        return "Local IP database unavailable: " + String(error?.message || error).slice(0, 160);
    }
}

export async function inspectSite(rawUrl) {
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const res = await safePublicRequest(url, { timeout: 12000, maxContentLength: 2 * 1024 * 1024, validateStatus: () => true, headers: { "User-Agent": UA } });
    const html = String(res.data || "");
    const h = res.headers || {};

    const tech = [];
    if (/__NEXT_DATA__|_next\/static/i.test(html)) tech.push("Next.js");
    if (/__NUXT__|_nuxt\//i.test(html)) tech.push("Nuxt.js / Vue");
    if (/react|data-reactroot/i.test(html)) tech.push("React");
    if (/tailwind/i.test(html)) tech.push("Tailwind CSS");
    if (/bootstrap/i.test(html)) tech.push("Bootstrap");
    if (/wp-content|wp-includes/i.test(html)) tech.push("WordPress");
    if (/shopify/i.test(html)) tech.push("Shopify");
    if (h["cf-ray"] || /cloudflare/i.test(h.server || "")) tech.push("Cloudflare");
    if (h["x-vercel-id"]) tech.push("Vercel");
    if (h["x-nf-request-id"]) tech.push("Netlify");
    if (h["x-powered-by"]) tech.push(`X-Powered-By: ${h["x-powered-by"]}`);
    if (h.server) tech.push(`Server: ${h.server}`);

    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
    const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] || "").trim();
    const scripts = [...new Set([...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]))].slice(0, 8);
    const apis = [...new Set([...html.matchAll(/https?:\/\/[a-zA-Z0-9.-]+\/(?:api|v1|v2|graphql)[^\s"'<>]*/g)].map(m => m[0]))].slice(0, 6);

    return [
        `URL: ${url} (HTTP ${res.status})`,
        `Title: ${title || "(none)"}`,
        desc ? `Description: ${desc.slice(0, 200)}` : null,
        `Detected Stack: ${tech.length ? [...new Set(tech)].join(", ") : "Plain HTML/CSS/JS or custom"}`,
        scripts.length ? `Scripts:\n  ${scripts.join("\n  ")}` : null,
        apis.length ? `Public API endpoints found:\n  ${apis.join("\n  ")}` : null
    ].filter(Boolean).join("\n");
}

export async function reverseImageSearch(imageDataUrl, hint = "") {
    const prompt = "Identify what is in this image for a reverse image search: exact product/brand/model, person/character/anime, landmark/location, visible text/logos, and a concise 4-8 word search query. Reply in plain text." + (hint ? ` User hint: ${hint}` : "");
    const visual = await describeImage(imageDataUrl, prompt, 500);
    const queryLine = visual.split(/\r?\n/).pop()?.replace(/^.*?:\s*/, "").trim() || visual.slice(0, 100);
    const research = await deepResearch(queryLine);
    return `VISUAL ANALYSIS:\n${visual}\n\nWEB MATCHES (${queryLine}):\n${research}`.slice(0, 5500);
}
