'use strict';

/*
 * Official ioBroker repository lists, read directly from GitHub (ioBroker/ioBroker.repositories):
 * - sources-dist-stable.json: adapters in the stable repository with the released version
 * - sources-dist.json: adapters in the latest repository (always the newest npm version, so no version here)
 * - open pull requests of that repository: pending additions/updates for latest or stable
 * The files on GitHub change at the moment a pull request is merged – unlike the built repository files
 * on download.iobroker.net and the copy in system.repositories, which are updated only every few days.
 */

const RAW = 'https://raw.githubusercontent.com/ioBroker/ioBroker.repositories/master';
const REPO = 'ioBroker/ioBroker.repositories';

class RepoLists {
    /**
     * @param {object} opts options
     * @param {import('./http').HttpClient} opts.http HTTP client without GitHub token (raw files)
     * @param {import('./github').GitHub} opts.github GitHub API client (pull requests)
     * @param {number} [opts.listInterval] reload the lists at most every … ms
     * @param {number} [opts.prInterval] reload the pull requests at most every … ms
     */
    constructor(opts) {
        this.http = opts.http;
        this.github = opts.github;
        this.listInterval = opts.listInterval || 10 * 60 * 1000;
        this.prInterval = opts.prInterval || 30 * 60 * 1000;
        /** @type {{stable: Map<string, string>, latest: Set<string>}|null} */
        this.lists = null;
        /** @type {{number: number, title: string, url: string, created: number}[]|null} */
        this.prs = null;
        this.listTime = 0;
        this.prTime = 0;
    }

    /** next call loads everything again */
    clear() {
        this.listTime = 0;
        this.prTime = 0;
    }

    /**
     * Current lists; on errors the last known values are kept (and the error is thrown if there are none).
     *
     * @returns {Promise<{stable: Map<string, string>, latest: Set<string>, prs: any[]|null}>} lists
     */
    async get() {
        const now = Date.now();
        let error = null;
        if (!this.lists || now - this.listTime >= this.listInterval) {
            try {
                const [stable, latest] = await Promise.all([
                    this.http.get(`${RAW}/sources-dist-stable.json`),
                    this.http.get(`${RAW}/sources-dist.json`),
                ]);
                this.lists = parseLists(stable && stable.body, latest && latest.body);
                this.listTime = now;
            } catch (e) {
                error = e;
            }
        }
        if (!this.prs || now - this.prTime >= this.prInterval) {
            try {
                const list = await this.github.list(`/repos/${REPO}/pulls?state=open&per_page=100`);
                this.prs = list.map(p => ({
                    number: p.number,
                    title: p.title || '',
                    url: p.html_url,
                    created: Date.parse(p.created_at) || 0,
                }));
                this.prTime = now;
            } catch {
                // pull requests are optional – keep the last known ones, the lists still count
            }
        }
        if (!this.lists) {
            throw error || new Error('ioBroker repository lists not available');
        }
        return { ...this.lists, prs: this.prs };
    }
}

/**
 * @param {any} stableJson sources-dist-stable.json
 * @param {any} latestJson sources-dist.json
 * @returns {{stable: Map<string, string>, latest: Set<string>}} adapter name → stable version, names in latest
 */
function parseLists(stableJson, latestJson) {
    const valid = j => j && typeof j === 'object' && !Array.isArray(j);
    if (!valid(stableJson) || !valid(latestJson)) {
        throw new Error('Unexpected content of the ioBroker repository lists');
    }
    const stable = new Map();
    for (const [name, entry] of Object.entries(stableJson)) {
        if (name.startsWith('_') || !entry || typeof entry !== 'object') {
            continue;
        }
        stable.set(name.toLowerCase(), entry.version ? String(entry.version) : '');
    }
    const latest = new Set(
        Object.keys(latestJson)
            .filter(k => !k.startsWith('_'))
            .map(k => k.toLowerCase()),
    );
    return { stable, latest };
}

/**
 * Does a pull request title name this adapter? "violet" must not match "violet-display".
 *
 * @param {string} title pull request title
 * @param {string} name adapter name
 * @returns {boolean} true if the adapter is named
 */
function namesAdapter(title, name) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9_.-])(iobroker\\.)?${esc}(?![a-z0-9_-])`, 'i').test(title);
}

/**
 * Target of a pull request: "Add x to LATEST" → latest, "Add x to STABLE" / "Update x to 1.2.3" → stable.
 *
 * @param {string} title pull request title
 * @param {boolean} inLatest adapter is already in latest
 * @returns {'stable'|'latest'} target
 */
function prTarget(title, inLatest) {
    if (/\bstable\b/i.test(title)) {
        return 'stable';
    }
    if (/\blatest\b|\bbeta\b/i.test(title)) {
        return 'latest';
    }
    // "Update x to 1.2.3" changes the stable version; otherwise new adapters go to latest first
    return /^\s*update\b/i.test(title) || inLatest ? 'stable' : 'latest';
}

/**
 * Status of one adapter in the official repositories.
 *
 * @param {{stable: Map<string, string>, latest: Set<string>, prs: any[]|null}|null} lists lists from RepoLists.get()
 * @param {string} name adapter name
 * @returns {{stable: string|null, inStable: boolean|null, inLatest: boolean|null, pr: {number: number, title: string, url: string, target: string}|null}} status, null where unknown
 */
function repoStatus(lists, name) {
    if (!lists) {
        return { stable: null, inStable: null, inLatest: null, pr: null };
    }
    const key = name.toLowerCase();
    const inStable = lists.stable.has(key);
    const inLatest = lists.latest.has(key);
    let pr = null;
    if (Array.isArray(lists.prs)) {
        const found = lists.prs.filter(p => namesAdapter(p.title, key)).sort((a, b) => b.created - a.created)[0];
        if (found) {
            pr = { number: found.number, title: found.title, url: found.url, target: prTarget(found.title, inLatest) };
        }
    }
    return { stable: inStable ? lists.stable.get(key) || null : null, inStable, inLatest, pr };
}

module.exports = { RepoLists, parseLists, namesAdapter, prTarget, repoStatus };
