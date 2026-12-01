import { askText } from "../../utils/ai.js";
import { panel } from "../../utils/menu.js";

const MAX_TOPIC = 240;
const MAX_LESSON = 3600;
const MAX_SVG = 18000;
const ALLOWED_TAGS = new Set([
    "svg", "g", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "path", "text", "tspan", "defs", "marker", "linearGradient", "stop",
    "title", "desc"
]);

function parseLesson(raw) {
    const text = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("The tutor returned an invalid lesson.");
    const lesson = JSON.parse(text.slice(start, end + 1));
    if (!lesson || typeof lesson !== "object" || Array.isArray(lesson)) throw new Error("The tutor returned an invalid lesson.");
    return lesson;
}

function safeSvg(value) {
    const svg = String(value || "").trim();
    if (!svg || svg.length > MAX_SVG || !/^<svg\b[\s\S]*<\/svg>$/i.test(svg)) return null;
    if (/<!DOCTYPE|<!ENTITY|<\?|<script\b|<foreignObject\b|\bon[a-z]+\s*=|\bhref\s*=|javascript:/i.test(svg)) return null;
    for (const match of svg.matchAll(/\burl\s*\(([^)]*)\)/gi)) {
        if (!/^\s*["']?#[-\w:.]+["']?\s*$/.test(match[1])) return null;
    }
    const tags = [...svg.matchAll(/<\/?([a-z][\w:-]*)\b/gi)].map(match => match[1]);
    if (tags.some(tag => !ALLOWED_TAGS.has(tag))) return null;
    return svg;
}

export default {
    config: {
        name: "tutor",
        aliases: ["teach", "learn"],
        description: "Learn a topic step by step with a simple SVG diagram",
        category: "study",
        cooldown: 20,
        usage: "!tutor <topic> [| your level]"
    },

    async onRun(context) {
        const raw = context.args.join(" ").trim();
        if (!raw) {
            return context.message.reply(panel("📚 Beginner Tutor", [
                "!tutor fractions",
                "!teach how websites work | complete beginner",
                "",
                "Near explains one idea at a time, gives an example and a practice question, and attaches a small SVG diagram when it can."
            ], "Josh System · Study"));
        }

        const [topicPart, levelPart] = raw.split("|", 2);
        const topic = String(topicPart || "").trim().slice(0, MAX_TOPIC);
        const level = String(levelPart || "complete beginner").trim().slice(0, 80);
        if (!topic) return context.message.reply("Tell me what you want to learn.");

        try {
            const rawLesson = await askText({
                system: [
                    "You are Near, a patient tutor for a beginner. Teach the requested topic at the learner's stated level.",
                    "Return only one valid JSON object with exactly these string fields: title, lesson, svg.",
                    "The lesson should be under 220 words and use plain language, one small analogy, one worked example, and one question the learner can try.",
                    "The svg must be a self-contained, readable diagram under 18000 characters using only SVG elements: svg, g, rect, circle, ellipse, line, polyline, polygon, path, text, tspan, defs, marker, linearGradient, stop, title, desc.",
                    "Use a viewBox, explicit width and height, and readable text. Do not use scripts, links, images, foreignObject, event handlers, external resources, or animation.",
                    "Do not include markdown fences or extra text outside the JSON object."
                ].join(" "),
                user: `Teach: ${topic}\nLearner level: ${level}`,
                maxTokens: 1800,
                temperature: 0.35
            });
            const result = parseLesson(rawLesson);
            const title = String(result.title || topic).replace(/[\r\n]/g, " ").slice(0, 100);
            const lesson = String(result.lesson || "").trim().slice(0, MAX_LESSON);
            if (!lesson) throw new Error("The tutor did not return a lesson.");

            await context.message.reply(panel(`📚 ${title}`, [lesson], "Near · Beginner Tutor"));
            const svg = safeSvg(result.svg);
            if (svg) {
                await context.sock.sendMessage(context.threadID, {
                    document: Buffer.from(svg, "utf8"),
                    mimetype: "image/svg+xml",
                    fileName: "near-tutor-diagram.svg"
                }, { quoted: context.event });
            }
        } catch (error) {
            context.log?.error?.(`[tutor] ${error.message}`);
            await context.message.reply("I couldn't create that lesson just now. Please try again with a shorter topic.");
        }
    }
};
