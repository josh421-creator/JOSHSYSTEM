import axios from "axios";
import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

function blockedIPv4(address) {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = parts;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
        (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
        (a === 203 && b === 0 && c === 113);
}

function blockedAddress(address) {
    const value = String(address || "").toLowerCase().split("%")[0];
    if (net.isIPv4(value)) return blockedIPv4(value);
    if (!net.isIPv6(value)) return true;

    // Reject non-global IPv6 ranges and IPv4-mapped private addresses.
    if (/^::ffff:/i.test(value)) {
        const tail = value.slice(value.lastIndexOf(":") + 1);
        if (net.isIPv4(tail)) return blockedIPv4(tail);
        const hex = value.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
        if (hex) {
            const high = parseInt(hex[1], 16), low = parseInt(hex[2], 16);
            return blockedIPv4([high >> 8, high & 255, low >> 8, low & 255].join("."));
        }
        return true;
    }
    return value === "::" || value === "::1" ||
        /^f[cd]/i.test(value) || /^fe[89ab]/i.test(value) || /^ff/i.test(value) ||
        /^2001:db8:/i.test(value) || !/^[23]/.test(value);
}

export function isPublicAddress(address) {
    return !blockedAddress(address);
}

/**
 * Make one request to a public HTTP(S) host. DNS is checked and pinned for the
 * connection, and redirects are returned to the caller rather than followed.
 */
export async function safePublicRequest(rawUrl, options = {}) {
    const url = new URL(String(rawUrl || ""));
    if (!/^https?:$/.test(url.protocol)) throw new Error("Only public HTTP and HTTPS URLs are allowed.");
    if (url.username || url.password) throw new Error("URLs with embedded credentials are not allowed.");

    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!hostname || /^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) {
        throw new Error("Private network addresses are not allowed.");
    }
    const addresses = net.isIP(hostname)
        ? [{ address: hostname, family: net.isIP(hostname) }]
        : await dns.lookup(hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(item => blockedAddress(item.address))) {
        throw new Error("Private or non-public network addresses are not allowed.");
    }

    const pinned = addresses[0];
    const lookup = (requestedHost, lookupOptions, callback) => {
        if (String(requestedHost).toLowerCase() !== hostname) {
            callback(new Error("Unexpected host during connection."));
            return;
        }
        if (lookupOptions?.all) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
    };
    const agent = url.protocol === "https:"
        ? new https.Agent({ lookup, keepAlive: false })
        : new http.Agent({ lookup, keepAlive: false });

    try {
        const { maxRedirects: _redirects, httpAgent: _httpAgent, httpsAgent: _httpsAgent, proxy: _proxy, ...safeOptions } = options;
        return await axios({
            ...safeOptions,
            url: url.toString(),
            proxy: false,
            maxRedirects: 0,
            httpAgent: agent,
            httpsAgent: agent
        });
    } finally {
        agent.destroy();
    }
}
