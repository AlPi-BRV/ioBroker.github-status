'use strict';

/*
 * Small HTTP helper on top of the built-in fetch (Node.js >= 22):
 * - timeout per request
 * - ETag cache: unchanged answers come back as "304 Not Modified" and are taken from the cache
 *   (for GitHub with token these requests do not count against the rate limit)
 */

class HttpError extends Error {
    /**
     * @param {string} message text
     * @param {number} status HTTP status
     * @param {string} url requested URL
     */
    constructor(message, status, url) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
        this.url = url;
    }
}

class RateLimitError extends Error {
    /**
     * @param {number} reset epoch ms at which the limit is reset
     */
    constructor(reset) {
        super(`GitHub rate limit reached, reset at ${new Date(reset).toLocaleTimeString()}`);
        this.name = 'RateLimitError';
        this.reset = reset;
    }
}

class HttpClient {
    /**
     * @param {object} opts options
     * @param {number} [opts.timeout] timeout in ms
     * @param {Record<string, string>} [opts.headers] headers for every request
     * @param {Function} [opts.fetch] fetch implementation (tests)
     */
    constructor(opts = {}) {
        this.timeout = opts.timeout || 15000;
        this.headers = opts.headers || {};
        this.fetch = opts.fetch || globalThis.fetch;
        this.cache = new Map();
        /** number of real requests / answers from the cache (304) */
        this.stats = { requests: 0, notModified: 0 };
        this.controller = new AbortController();
    }

    /** cancel running requests and refuse new ones (adapter is stopping) */
    abort() {
        this.controller.abort();
    }

    /**
     * GET with ETag cache.
     *
     * @param {string} url absolute URL
     * @param {object} [opts] options
     * @param {'json'|'text'} [opts.type] answer type
     * @param {boolean} [opts.allow404] return null instead of throwing on 404
     * @returns {Promise<{body: any, headers: Record<string, string>, status: number} | null>} answer
     */
    async get(url, opts = {}) {
        const type = opts.type || 'json';
        const headers = { ...this.headers };
        const cached = this.cache.get(url);
        if (cached && cached.etag) {
            headers['If-None-Match'] = cached.etag;
        }
        this.stats.requests++;
        const res = await this.fetch(url, {
            headers,
            signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(this.timeout)]),
        });
        const h = {};
        res.headers.forEach((v, k) => (h[k.toLowerCase()] = v));
        this.onHeaders && this.onHeaders(h, url);

        if (res.status === 304 && cached) {
            this.stats.notModified++;
            return { body: cached.body, headers: { ...cached.headers, ...h }, status: 304 };
        }
        if (res.status === 404 && opts.allow404) {
            return null;
        }
        if ((res.status === 403 || res.status === 429) && h['x-ratelimit-remaining'] === '0') {
            const reset = parseInt(h['x-ratelimit-reset'], 10);
            throw new RateLimitError(reset > 0 ? reset * 1000 : Date.now() + 60 * 60 * 1000);
        }
        if (!res.ok) {
            let detail = '';
            try {
                const b = await res.json();
                detail = b && b.message ? `: ${b.message}` : '';
            } catch {
                // no JSON body
            }
            throw new HttpError(`HTTP ${res.status}${detail}`, res.status, url);
        }
        const body = type === 'text' ? await res.text() : await res.json();
        if (h.etag) {
            this.cache.set(url, { etag: h.etag, body, headers: h });
        }
        return { body, headers: h, status: res.status };
    }
}

module.exports = { HttpClient, HttpError, RateLimitError };
