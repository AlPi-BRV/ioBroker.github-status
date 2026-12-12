'use strict';

/*
 * npm and ioBroker statistics of an adapter.
 * - npm: downloads of the last week/month, newest published version
 * - ioBroker: installations (and as fallback the versions in the repositories).
 *   First from the repository data the own ioBroker already has (object system.repositories,
 *   no extra request), otherwise from the public badges of iobroker.live.
 *   The stable version itself comes from GitHub (lib/repolists.js), because system.repositories
 *   is updated only every few days.
 */

const { HttpClient } = require('./http');

class Stats {
    /**
     * @param {object} opts options
     * @param {number} [opts.timeout] timeout in ms
     * @param {Function} [opts.fetch] fetch implementation (tests)
     */
    constructor(opts = {}) {
        this.http = new HttpClient({
            timeout: opts.timeout,
            headers: { 'User-Agent': 'ioBroker.github-status' },
            fetch: opts.fetch,
        });
    }

    /**
     * @param {string} pkg npm package name (e.g. iobroker.violet)
     * @returns {Promise<{version: string|null, week: number|null, month: number|null}|null>} null if not on npm
     */
    async npm(pkg) {
        const p = encodeURIComponent(pkg);
        const latest = await this.http.get(`https://registry.npmjs.org/${p}/latest`, { allow404: true });
        if (!latest) {
            return null;
        }
        const [week, month] = await Promise.all(
            ['last-week', 'last-month'].map(async period => {
                try {
                    const r = await this.http.get(`https://api.npmjs.org/downloads/point/${period}/${p}`, {
                        allow404: true,
                    });
                    return r && r.body && typeof r.body.downloads === 'number' ? r.body.downloads : null;
                } catch {
                    return null;
                }
            }),
        );
        return { version: (latest.body && latest.body.version) || null, week, month };
    }

    /**
     * Number shown on an iobroker.live badge (installations or stable version).
     *
     * @param {string} name adapter name
     * @param {'installed'|'stable'} kind badge
     * @returns {Promise<string|null>} value text
     */
    async badge(name, kind) {
        const res = await this.http.get(`https://iobroker.live/badges/${encodeURIComponent(name)}-${kind}.svg`, {
            type: 'text',
            allow404: true,
        });
        return res ? badgeValue(res.body) : null;
    }
}

/**
 * Value of a shields-like badge: the last text element.
 *
 * @param {string} svg badge SVG
 * @returns {string|null} value
 */
function badgeValue(svg) {
    const texts = [...String(svg || '').matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1].trim()).filter(Boolean);
    if (!texts.length) {
        return null;
    }
    const v = texts[texts.length - 1];
    return /^(unknown|n\/a|not found|invalid)$/i.test(v) ? null : v;
}

/**
 * "1.2k" → 1200, "345" → 345
 *
 * @param {string|null} s text
 * @returns {number|null} number
 */
function parseCount(s) {
    const m = /^([\d.,]+)\s*([kKmM]?)$/.exec(String(s || '').trim());
    if (!m) {
        return null;
    }
    const factor = { k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1;
    const n = parseFloat(m[1].replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * factor) : null;
}

/**
 * Adapter info from the own repository data (system.repositories).
 *
 * @param {any} obj object system.repositories
 * @param {string} name adapter name
 * @returns {{installed: number|null, stable: string|null, latest: string|null}} values, null where unknown
 */
function fromRepositories(obj, name) {
    const out = { installed: null, stable: null, latest: null };
    const repos = obj && obj.native && obj.native.repositories ? obj.native.repositories : {};
    for (const [key, repo] of Object.entries(repos)) {
        const json = repo && repo.json;
        const entry = json && json[name];
        if (!entry) {
            continue;
        }
        // _repoInfo says which list it really is; the key "stable" may hold the latest list
        const isStable =
            json._repoInfo && typeof json._repoInfo.stable === 'boolean' ? json._repoInfo.stable : key === 'stable';
        if (isStable) {
            out.stable = entry.version || out.stable;
        } else {
            out.latest = entry.version || out.latest;
        }
        if (typeof entry.stat === 'number' && (out.installed === null || entry.stat > out.installed)) {
            out.installed = entry.stat;
        }
    }
    return out;
}

/**
 * ioBroker adapter name of a repository: ioBroker.violet → violet
 *
 * @param {string} repo repository name
 * @returns {string|null} adapter name
 */
function adapterNameOf(repo) {
    const m = /^iobroker\.([a-z0-9][a-z0-9_-]*)$/i.exec(repo);
    return m ? m[1].toLowerCase() : null;
}

module.exports = { Stats, badgeValue, parseCount, fromRepositories, adapterNameOf };
