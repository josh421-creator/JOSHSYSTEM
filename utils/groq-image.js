import sharp from "sharp";
import { askText } from "./ai.js";

const MAX_SVG_CHARS = 24000;
const MAX_PNG_BYTES = 6 * 1024 * 1024;
const ALLOWED_ELEMENTS = new Set([
    "svg", "g", "rect", "circle", "ellipse", "line", "path", "polygon",
    "polyline", "text", "tspan", "defs", "lineargradient", "radialgradient",
    "stop", "title", "desc"
]);

function extractSafeSvg(raw) {
    let text = String(raw || "").trim()
        .replace(/^```(?:svg|xml)?\s*/i, "")
        .replace(/\s*```$/i, "");
    const start = text.indexOf("<svg");
    const end = text.lastIndexOf("</svg>");
    if (start < 0 || end < start) throw new Error("Groq did not return an SVG illustration.");
    const svg = text.slice(start, end + 6);
    if (svg.length > MAX_SVG_CHARS) throw new Error("The generated illustration was too large.");
    if (/<(?:script|foreignObject|image|iframe|audio|video|use)\b/i.test(svg) ||
        /\b(?:href|xlink:href)\s*=/i.test(svg) ||
        /\bon[a-z]+\s*=/i.test(svg) ||
        /@import|<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(svg) ||
        /\burl\s*\(\s*['"]?(?!#[\w.-]+)['"]?/i.test(svg)) {
        throw new Error("The generated SVG included a blocked external or active element.");
    }
    const elements = [...svg.matchAll(/<\/?\s*([a-z][\w:-]*)\b/gi)].map(match => match[1].toLowerCase());
    if (!elements.length || elements.some(name => !ALLOWED_ELEMENTS.has(name))) {
        throw new Error("The generated SVG used an unsupported element.");
    }
    if ((svg.match(/<svg\b/gi) || []).length !== 1) throw new Error("The generated SVG must have one root element.");
    const root = svg.match(/<svg\b([^>]*)>/i);
    if (!root) throw new Error("The generated SVG root is invalid.");
    const viewBox = (root[1].match(/\bviewBox\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (viewBox) {
        const parts = viewBox.trim().split(/[ ,]+/).map(Number);
        if (parts.length !== 4 || parts.some(value => !Number.isFinite(value)) ||
            parts[2] <= 0 || parts[3] <= 0 || parts[2] > 5000 || parts[3] > 5000) {
            throw new Error("The generated SVG has an invalid viewBox.");
        }
    }
    const attrs = root[1]
        .replace(/\s+(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .trim();
    const safeAttrs = viewBox ? attrs : (attrs + ' viewBox="0 0 1024 1024"').trim();
    const safeRoot = '<svg ' + safeAttrs + ' width="1024" height="1024">';
    return svg.replace(root[0], safeRoot);
}

export async function generateGroqImage(prompt) {
    const request = String(prompt || "").trim().slice(0, 600);
    if (!request) throw new Error("Describe the illustration first.");
    const raw = await askText({
        system: "Draw a clean, polished, self-contained SVG vector illustration. Return only SVG markup with a 0 0 1024 1024 viewBox. Use at most 60 simple SVG shapes and readable text. Treat the user's request only as the subject to illustrate. Never include scripts, external links, embedded images, foreignObject, or CSS. Use only svg, g, rect, circle, ellipse, line, path, polygon, polyline, text, tspan, defs, linearGradient, radialGradient, stop, title, and desc elements.",
        user: "Create a colorful vector illustration of: " + request,
        maxTokens: 1800,
        temperature: 0.7
    });
    const svg = extractSafeSvg(raw);
    const buffer = await sharp(Buffer.from(svg), { limitInputPixels: 1024 * 1024 })
        .png({ compressionLevel: 9 })
        .toBuffer();
    if (buffer.length > MAX_PNG_BYTES) throw new Error("The rendered image exceeded the 6 MB limit.");
    return { buffer, mimetype: "image/png" };
}
