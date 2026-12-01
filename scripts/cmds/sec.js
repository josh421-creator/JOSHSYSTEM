import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import crypto from "node:crypto";
import fs from "fs-extra";
import path from "node:path";
import { opendir } from "node:fs/promises";
import { panel } from "../../utils/menu.js";
import { safePublicRequest, isPublicAddress } from "../../utils/safe-http.js";
import { lookupPhone, lookupIp, inspectSite } from "../../utils/osint.js";

const ROADMAP = [
 ["1. Computer Fundamentals", "Architecture, OS, Processes & Memory, Filesystems, Virtualization"],
 ["2. Networking Fundamentals", "OSI & TCP/IP, IP/Subnetting, DNS/DHCP/ARP, TCP/UDP/ICMP, HTTP/S, Ports, Firewalls/VPNs, Wireshark"],
 ["3. Linux & Windows Mastery", "Bash, Kali/Ubuntu/Debian, Windows Admin, PowerShell, Permissions, Processes, Logs"],
 ["4. Programming & Scripting", "Python, Bash, PowerShell, JavaScript, SQL, Regex, Security Automation"],
 ["5. Cybersecurity Fundamentals", "CIA Triad, AuthN/AuthZ, Encryption & Hashing, Threats, Attack Surfaces, Risk"],
 ["6. Reconnaissance & OSINT", "Passive/Active Recon, DNS Enum, WHOIS, Subdomains, Google Dorking (Maltego, theHarvester, Amass)"],
 ["7. Scanning & Enumeration", "Network Discovery, Port Scanning, Service/OS Detection, Vuln Scanning (Nmap, Nessus, OpenVAS)"],
 ["8. Vulnerability Assessment", "CVE & CVSS, Misconfigs, Patch Management, Risk Prioritization, Remediation"],
 ["9. Web Application Hacking", "HTTP, Auth Testing, SQLi, XSS, CSRF, SSRF, Broken Access Control, Upload/Traversal, APIs (Burp, ZAP)"],
 ["10. System & Network Pentesting", "Network/Service Testing, Windows/Linux/AD Security, PrivEsc, Password Auditing (Metasploit, Hydra, John)"],
 ["11. Wireless & Mobile Security", "WPA2/WPA3, Wireless Auditing, Bluetooth, Android/iOS Testing (Aircrack-ng, MobSF)"],
 ["12. Exploitation & Post-Exploitation", "Exploit Fundamentals, PoC Validation, PrivEsc, Lateral Movement, Persistence Detection, Cleanup"],
 ["13. Advanced Security Testing", "AD Pentesting, Cloud & Container Security, API Pentesting, Source/Binary Analysis, Reverse Engineering"],
 ["14. Reporting & Professional Practice", "Rules of Engagement, Scope, Evidence, CVSS Classification, Executive Summaries, Remediation & Retesting"],
 ["15. Practical Labs & Projects", "Virtual Lab, Linux Auditing, OWASP Juice Shop, PortSwigger Labs, TryHackMe, Hack The Box, Authorized Audit"],
 ["16. Career & Certifications", "Security+, eJPT, PNPT, OSCP, CEH, BSCP -> Pentester / Red Team / AppSec / Security Consultant"]
];

const COMMON_PORTS = [21, 22, 23, 25, 53, 80, 110, 143, 443, 445, 3306, 3389, 5432, 6379, 7030, 8080, 8443];
const LOOPBACK_TARGETS = new Set(["localhost", "127.0.0.1", "::1"]);

function hostFromTarget(value) {
 const raw = String(value || "").trim();
 if (!raw) return "";
 const bareIp = raw.replace(/^\[|\]$/g, "");
 if (net.isIP(bareIp) === 6) return bareIp.toLowerCase();
 try {
  const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  return parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
 } catch {
  return "";
 }
}

function isAllowedTarget(value, { allowLoopback = false } = {}) {
 const host = hostFromTarget(value);
 if (!host) return false;
 if (allowLoopback && LOOPBACK_TARGETS.has(host)) return true;
 const configured = String(process.env.SEC_ALLOWED_TARGETS || "")
  .split(",").map(hostFromTarget).filter(Boolean);
 return configured.some(allowed =>
  host === allowed ||
  (!net.isIP(host) && !net.isIP(allowed) && host.endsWith(`.${allowed}`))
 );
}
async function resolveScanAddress(value, { allowLoopback = false } = {}) {
 const host = hostFromTarget(value);
 if (!host) throw new Error("That host is invalid.");
 if (allowLoopback && LOOPBACK_TARGETS.has(host)) return host === "localhost" ? "127.0.0.1" : host;
 if (!isAllowedTarget(host, { allowLoopback })) {
  throw new Error("Add this host to SEC_ALLOWED_TARGETS before running an active audit.");
 }
 if (net.isIP(host)) return host;

 const addresses = await dns.lookup(host, { all: true, verbatim: true });
 if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
  throw new Error("This hostname resolves to a non-public address. For an authorized private lab, allowlist its IP address directly.");
 }
 return addresses[0].address;
}

const SOURCE_EXTENSIONS = new Set([".c", ".cc", ".cpp", ".cs", ".css", ".go", ".h", ".html", ".java", ".js", ".json", ".jsx", ".mjs", ".php", ".py", ".rb", ".rs", ".sh", ".sql", ".ts", ".tsx", ".yaml", ".yml"]);
const SOURCE_SKIP = new Set([".git", "node_modules", "cache", "bin", "dist", "build", "coverage"]);
const SOURCE_RULES = [
 { id: "DYNAMIC_EVAL", severity: "high", pattern: /\beval\s*\(|\bnew\s+Function\s*\(/i },
 { id: "TLS_VERIFY_DISABLED", severity: "high", pattern: /rejectUnauthorized\s*:\s*false/i },
 { id: "HARDCODED_CREDENTIAL", severity: "high", pattern: /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*["'`][A-Za-z0-9/+=._-]{16,}["'`]/i },
 { id: "PRIVATE_KEY_MATERIAL", severity: "high", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i },
 { id: "SHELL_EXECUTION", severity: "review", pattern: /\b(?:execSync|execFileSync)\s*\(|\bshell\s*:\s*true/i },
 { id: "WILDCARD_CORS", severity: "review", pattern: /(?:Access-Control-Allow-Origin|origin)\s*[:=]\s*["'`]\*["'`]/i }
];

async function scanLocalSource(rawDir = "") {
 const root = process.cwd();
 const target = path.resolve(root, String(rawDir || ""));
 const relative = path.relative(root, target);
 if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Choose a directory inside the bot project.");
 if (!await fs.pathExists(target) || !(await fs.stat(target)).isDirectory()) throw new Error("That project directory does not exist.");
 const [realRoot, realTarget] = await Promise.all([fs.realpath(root), fs.realpath(target)]);
 const realRelative = path.relative(realRoot, realTarget);
 if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) throw new Error("Choose a directory inside the bot project.");

 const pending = [{ dir: realTarget, depth: 0 }];
 const findings = [];
 let scanned = 0, considered = 0, totalBytes = 0, directories = 0, truncated = false;
 const MAX_FILES = 250, MAX_DIRECTORIES = 500, MAX_FILE_BYTES = 1024 * 1024, MAX_TOTAL_BYTES = 8 * 1024 * 1024, MAX_FINDINGS = 25;
 while (pending.length && considered < MAX_FILES && totalBytes < MAX_TOTAL_BYTES && findings.length < MAX_FINDINGS) {
  const { dir, depth } = pending.pop();
  let entries;
  try { entries = await opendir(dir); } catch { continue; }
  try {
   for await (const entry of entries) {
    if (SOURCE_SKIP.has(entry.name) || entry.name.startsWith(".env")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
     if (depth < 8 && directories < MAX_DIRECTORIES) {
      pending.push({ dir: full, depth: depth + 1 });
      directories++;
     } else {
      truncated = true;
     }
     continue;
    }
    if (!entry.isFile() || !SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    considered++;
    if (considered > MAX_FILES) { truncated = true; break; }
    let stat;
    try { stat = await fs.stat(full); } catch { continue; }
    if (stat.size > MAX_FILE_BYTES || totalBytes + stat.size > MAX_TOTAL_BYTES) {
     truncated = true;
     if (totalBytes + stat.size > MAX_TOTAL_BYTES) break;
     continue;
    }
    let lines;
    try { lines = (await fs.readFile(full, "utf8")).split(/\r?\n/); } catch { continue; }
    scanned++;
    totalBytes += stat.size;
    const rel = path.relative(root, full).replace(/\\/g, "/");
    for (let i = 0; i < lines.length && findings.length < MAX_FINDINGS; i++) {
     for (const rule of SOURCE_RULES) {
      if (rule.pattern.test(lines[i])) {
       findings.push(rule.severity.toUpperCase() + " · " + rule.id + " · " + rel + ":" + (i + 1));
       break;
      }
     }
    }
    if (considered >= MAX_FILES || totalBytes >= MAX_TOTAL_BYTES || findings.length >= MAX_FINDINGS) {
     truncated = true;
     break;
    }
   }
  } catch {
   truncated = true;
  }
 }
 if (pending.length) truncated = true;
 return { findings, scanned, totalBytes, truncated };
}

function checkPort(host, port, timeout = 1200) {
 return new Promise(resolve => {
  const socket = new net.Socket();
  let open = false;
  socket.setTimeout(timeout);
  socket.on("connect", () => { open = true; socket.destroy(); });
  socket.on("timeout", () => socket.destroy());
  socket.on("error", () => {});
  socket.on("close", () => resolve(open ? port : null));
  socket.connect(port, host);
 });
}

export default {
 config: {
  name: "sec",
  aliases: ["pentest", "audit", "roadmap"],
  description: "🛡️ Authorized security auditing & Ethical Hacking Roadmap 2026",
  usage: "!sec roadmap [1-16] | source [dir] | headers <url> | dns <domain> | ssl <domain> | ports <host> | hash <sha256|md5> <text>",
  role: 3,
  cooldown: 5,
  category: "owner"
 },
 async onRun({ message, args }) {
  const sub = (args[0] || "").toLowerCase();

  if (!sub || sub === "help") {
   return message.reply(panel("🛡️ Security & Ethical Hacking", [
    "AUTHORIZED SYSTEMS & LABS ONLY",
    "Set SEC_ALLOWED_TARGETS for domains/IPs you own or have permission to audit.",
    "",
    "!sec roadmap [1-16]       2026 Ethical Hacking Roadmap",
    "!sec source [dir]         Scan local source for risky patterns",
    "!sec headers <url>        Audit HTTP security headers",
    "!sec dns <domain>         DNS / MX / TXT / SPF recon",
    "!sec ssl <domain>         TLS certificate audit",
    "!sec ports <host>         Scan common TCP ports (own/lab host)",
    "!sec phone <number>       Phone E.164 / country / carrier lookup",
    "!sec ip <ip|domain>       Open-source approximate IP region lookup; not device tracking",
    "!sec inspect <url>        Inspect website tech stack & public APIs",
    "!sec hash <algo> <text>   Compute SHA-256 / SHA-512 / MD5"
   ], "Josh System · Security"));
  }

  if (sub === "roadmap") {
   const idx = Number(args[1]);
   if (idx >= 1 && idx <= ROADMAP.length) {
    const [title, detail] = ROADMAP[idx - 1];
    return message.reply(panel(`🛡️ Roadmap · ${title}`, [detail, "", "💡 Ask Near: !chat teach me module " + idx], "Josh System · 2026 Roadmap"));
   }
   return message.reply(panel("🛡️ Ethical Hacking Roadmap 2026", [
    ...ROADMAP.map(([t]) => t),
    "",
    "Use *!sec roadmap <1-16>* for details."
   ], "Authorized labs only"));
  }

  if (sub === "headers") {
   const target = args[1];
   if (!target) return message.reply("Usage: !sec headers https://example.com");
   let url;
   try { url = new URL(/^https?:\/\//i.test(target) ? target : `https://${target}`); }
   catch { return message.reply("That URL is invalid."); }
   if (!/^https?:$/.test(url.protocol) || url.username || url.password) return message.reply("Use a public HTTP or HTTPS URL without embedded credentials.");
   if (!isAllowedTarget(url.hostname)) return message.reply("Add this host to SEC_ALLOWED_TARGETS before running an active audit.");
   const res = await safePublicRequest(url.toString(), { timeout: 10000, validateStatus: () => true, maxContentLength: 256 * 1024 });
   const h = res.headers;
   const checks = [
    ["Strict-Transport-Security", h["strict-transport-security"]],
    ["Content-Security-Policy", h["content-security-policy"]],
    ["X-Frame-Options", h["x-frame-options"]],
    ["X-Content-Type-Options", h["x-content-type-options"]],
    ["Referrer-Policy", h["referrer-policy"]],
    ["Permissions-Policy", h["permissions-policy"]]
   ];
   const rows = [
    `🌐 ${url} (HTTP ${res.status})`,
    `🖥️ Server: ${h["server"] || "hidden"}`,
    "",
    ...checks.map(([k, v]) => `${v ? "✅" : "❌"} ${k}${v ? `: ${String(v).slice(0, 60)}` : " (missing)"}`)
   ];
   return message.reply(panel("🛡️ HTTP Security Headers", rows, "Josh System · Audit"));
  }

  if (sub === "dns") {
   const domain = String(args[1] || "").replace(/^https?:\/\//i, "").split("/")[0];
   if (!domain) return message.reply("Usage: !sec dns example.com");
   const [a, aaaa, mx, txt, ns] = await Promise.allSettled([
    dns.resolve4(domain), dns.resolve6(domain), dns.resolveMx(domain), dns.resolveTxt(domain), dns.resolveNs(domain)
   ]);
   const fmt = (label, r, map = x => x) => `${label}: ${r.status === "fulfilled" && r.value.length ? r.value.map(map).slice(0, 4).join(", ") : "none"}`;
   return message.reply(panel(`🛡️ DNS Recon · ${domain}`, [
    fmt("A", a),
    fmt("AAAA", aaaa),
    fmt("NS", ns),
    fmt("MX", mx, m => `${m.exchange}(${m.priority})`),
    fmt("TXT", txt, t => t.join("").slice(0, 80))
   ], "Josh System · Recon"));
  }

  if (sub === "ssl" || sub === "tls") {
   const domain = hostFromTarget(args[1]);
   if (!domain) return message.reply("Usage: !sec ssl example.com");
   let address;
   try { address = await resolveScanAddress(domain); }
   catch (error) { return message.reply(error.message); }
   const cert = await new Promise((resolve, reject) => {
    const tlsOptions = { host: address, port: 443, timeout: 8000 };
    if (!net.isIP(domain)) tlsOptions.servername = domain;
    const s = tls.connect(tlsOptions, () => {
     const c = s.getPeerCertificate();
     const proto = s.getProtocol();
     s.end();
     resolve({ ...c, proto });
    });
    s.on("error", reject);
    s.on("timeout", () => { s.destroy(); reject(new Error("TLS timeout")); });
   });
   return message.reply(panel(`🛡️ TLS Audit · ${domain}`, [
    `🔐 Protocol: ${cert.proto || "?"}`,
    `📜 Subject:  ${cert.subject?.CN || "?"}`,
    `🏢 Issuer:   ${cert.issuer?.O || cert.issuer?.CN || "?"}`,
    `📅 Valid:    ${cert.valid_from || "?"} → ${cert.valid_to || "?"}`
   ], "Josh System · TLS"));
  }

  if (sub === "ports") {
   const host = hostFromTarget(args[1]);
   if (!host) return message.reply("Usage: !sec ports <localhost|authorized-host>");
   let address;
   try { address = await resolveScanAddress(host, { allowLoopback: true }); }
   catch (error) { return message.reply(error.message); }
   const results = await Promise.all(COMMON_PORTS.map(p => checkPort(address, p)));
   const open = results.filter(Boolean);
   return message.reply(panel(`🛡️ Port Scan · ${host}`, [
    `Scanned ${COMMON_PORTS.length} common TCP ports`,
    "",
    open.length ? `✅ Open: ${open.join(", ")}` : "🔒 No common ports responded."
   ], "Authorized targets only"));
  }

  if (sub === "source") {
   try {
    const result = await scanLocalSource(args.slice(1).join(" "));
    const rows = [
     `Scanned ${result.scanned} source files · ${(result.totalBytes / 1024).toFixed(0)} KB`,
     "",
     ...(result.findings.length ? result.findings : ["✅ No configured patterns found."]),
     "",
     result.truncated ? "Scan limits reached; some files may not have been checked." : "Scan completed.",
     "Pattern matches need manual review; this is not a proof of vulnerability."
    ];
    return message.reply(panel("🛡️ Local Source Audit", rows, "Offline · Owner project"));
   } catch (error) {
    return message.reply(`⚠️ Source audit failed: ${String(error.message).slice(0, 180)}`);
   }
  }

  if (sub === "hash") {
   const algo = (args[1] || "sha256").toLowerCase();
   const input = args.slice(2).join(" ");
   if (!input || !["md5", "sha1", "sha256", "sha512"].includes(algo)) {
    return message.reply("Usage: !sec hash <md5|sha1|sha256|sha512> <text>");
   }
   const digest = crypto.createHash(algo).update(input).digest("hex");
   return message.reply(panel(`🛡️ Hash · ${algo.toUpperCase()}`, [digest], "Josh System · Crypto"));
  }

  if (sub === "phone") {
   if (!args[1]) return message.reply("Usage: !sec phone <number with country code>");
   const out = await lookupPhone(args.slice(1).join(""));
   return message.reply(panel("📱 Phone OSINT", out.split("\n"), "Open-source E.164 lookup"));
  }

  if (sub === "ip" || sub === "geo") {
   if (!args[1]) return message.reply("Usage: !sec ip <ip or domain>");
   try {
    const out = await lookupIp(args[1]);
    return message.reply(panel("🌐 IP Geolocation", out.split("\n"), "Open-source ip-api"));
   } catch (e) { return message.reply(`⚠️ IP lookup failed: ${e.message}`); }
  }

  if (sub === "inspect" || sub === "stack") {
   if (!args[1]) return message.reply("Usage: !sec inspect <url>");
   try {
    const out = await inspectSite(args[1]);
    return message.reply(panel("🔎 Site Stack Inspector", out.split("\n"), "Public architecture view"));
   } catch (e) { return message.reply(`⚠️ Inspect failed: ${e.message}`); }
  }

  return message.reply("Unknown subcommand. Use *!sec* to see options.");
 }
};
