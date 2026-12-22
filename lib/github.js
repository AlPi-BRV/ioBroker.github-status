'use strict';

/*
 * GitHub REST API – only reading, only what the adapter needs.
 * Calls per repository and cycle: open issues/PRs (1, more with > 100 open items),
 * releases (1), workflow runs (1). The repository list is one call for all repositories.
 */

const { HttpClient } = require('./http');

const API = 'https://api.github.com';
const MAX_PAGES = 10;

/** Conclusions of workflow runs that count as failed */
const FAILED = ['failure', 'timed_out', 'startup_failure', 'action_required'];
/** Status of workflow runs that are still running */
const RUNNING = ['queued', 'in_progress', 'waiting', 'requested', 'pending'];

class GitHub {
    /**
     * @param {object} opts options
     * @param {string} [opts.token] personal access token (optional)
     * @param {number} [opts.timeout] timeout in ms
     * @param {string} [opts.userAgent] user agent
     * @param {Function} [opts.fetch] fetch implementation (tests)
     */
    constructor(opts = {}) {
        const headers = {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': opts.userAgent || 'ioBroker.github-status',
        };
        if (opts.token) {
            headers.Authorization = `Bearer ${opts.token}`;
        }
        this.hasToken = !!opts.token;
        this.http = new HttpClient({ timeout: opts.timeout, headers, fetch: opts.fetch });
        /** last known rate limit */
        this.rate = { limit: null, remaining: null, reset: null };
        this.http.onHeaders = h => {
            if (h['x-ratelimit-remaining'] !== undefined) {
                this.rate = {
                    limit: parseInt(h['x-ratelimit-limit'], 10),
                    remaining: parseInt(h['x-ratelimit-remaining'], 10),
                    reset: parseInt(h['x-ratelimit-reset'], 10) * 1000,
                };
            }
        };
        this.login = null;
        /** the watched owner is an organisation (known after repos()) */
        this.isOrg = false;
    }

    /**
     * All pages of a list endpoint (Link header).
     *
     * @param {string} path path with query
     * @param {object} [opts] options
     * @param {boolean} [opts.allow404] empty list on 404
     * @returns {Promise<any[]>} items
     */
    async list(path, opts = {}) {
        let url = API + path;
        const items = [];
        for (let page = 0; url && page < MAX_PAGES; page++) {
            const res = await this.http.get(url, { allow404: opts.allow404 });
            if (!res) {
                return items;
            }
            items.push(...(Array.isArray(res.body) ? res.body : []));
            const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.link || '');
            url = next ? next[1] : null;
        }
        return items;
    }

    /**
     * Login of the token owner (null without token).
     *
     * @returns {Promise<string|null>} login
     */
    async tokenLogin() {
        if (!this.hasToken) {
            return null;
        }
        if (!this.login) {
            const res = await this.http.get(`${API}/user`);
            this.login = res && res.body ? res.body.login : null;
        }
        return this.login;
    }

    /**
     * Repositories of a user or an organisation.
     * With a token of this user also the private ones.
     *
     * @param {string} owner user or organisation
     * @returns {Promise<any[]>} repositories
     */
    async repos(owner) {
        const login = await this.tokenLogin();
        if (login && login.toLowerCase() === owner.toLowerCase()) {
            return this.list('/user/repos?affiliation=owner&visibility=all&per_page=100&sort=full_name');
        }
        const res = await this.http.get(`${API}/users/${encodeURIComponent(owner)}`);
        this.isOrg = !!(res && res.body && res.body.type === 'Organization');
        if (this.isOrg) {
            return this.list(`/orgs/${encodeURIComponent(owner)}/repos?type=all&per_page=100&sort=full_name`);
        }
        return this.list(`/users/${encodeURIComponent(owner)}/repos?type=owner&per_page=100&sort=full_name`);
    }

    /**
     * Open issues and pull requests (one endpoint delivers both).
     *
     * @param {string} full owner/repo
     * @returns {Promise<{number: number, title: string, pr: boolean, bot: boolean, created: number, url: string, user: string}[]>} items, newest first
     */
    async openItems(full) {
        const items = await this.list(`/repos/${full}/issues?state=open&per_page=100&sort=created&direction=desc`, {
            allow404: true,
        });
        return items.map(i => ({
            number: i.number,
            title: i.title || '',
            pr: !!i.pull_request,
            bot: isBot(i.user),
            created: Date.parse(i.created_at) || 0,
            url: i.html_url,
            user: i.user ? i.user.login : '',
        }));
    }

    /**
     * Releases with download counts.
     *
     * @param {string} full owner/repo
     * @returns {Promise<{latest: any|null, downloads: number, downloadsLatest: number, count: number}>} release info
     */
    async releases(full) {
        const list = (await this.list(`/repos/${full}/releases?per_page=100`, { allow404: true })).filter(
            r => !r.draft,
        );
        const dl = r => (r.assets || []).reduce((s, a) => s + (a.download_count || 0), 0);
        // newest non-pre-release, otherwise newest pre-release
        const sorted = list.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
        const latest = sorted.find(r => !r.prerelease) || sorted[0] || null;
        return {
            latest: latest
                ? {
                      version: latest.tag_name,
                      name: latest.name || latest.tag_name,
                      date: Date.parse(latest.published_at) || null,
                      url: latest.html_url,
                      prerelease: !!latest.prerelease,
                  }
                : null,
            downloads: list.reduce((s, r) => s + dl(r), 0),
            downloadsLatest: latest ? dl(latest) : 0,
            count: list.length,
        };
    }

    /**
     * State of GitHub Actions on the default branch:
     * newest run per workflow, combined to one status.
     *
     * @param {string} full owner/repo
     * @param {string} branch default branch
     * @returns {Promise<{status: string, date: number|null, url: string, failed: string[]}>} CI state
     */
    async ci(full, branch) {
        const res = await this.http.get(
            `${API}/repos/${full}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=30&exclude_pull_requests=true`,
            { allow404: true },
        );
        const runs = res && res.body && Array.isArray(res.body.workflow_runs) ? res.body.workflow_runs : [];
        return combineRuns(runs);
    }
}

/**
 * Newest run per workflow → one status: failure > running > success > none.
 *
 * @param {any[]} runs workflow runs, newest first
 * @returns {{status: string, date: number|null, url: string, failed: string[]}} CI state
 */
function combineRuns(runs) {
    const newest = new Map();
    for (const r of runs) {
        // skipped/cancelled runs (e.g. dependabot auto-merge on push) say nothing about the code
        if (['skipped', 'cancelled', 'neutral'].includes(r.conclusion)) {
            continue;
        }
        if (!newest.has(r.workflow_id)) {
            newest.set(r.workflow_id, r);
        }
    }
    const latest = [...newest.values()];
    if (!latest.length) {
        return { status: 'none', date: null, url: '', failed: [] };
    }
    const failed = latest.filter(r => FAILED.includes(r.conclusion));
    const running = latest.filter(r => RUNNING.includes(r.status));
    const pick = failed[0] || running[0] || latest[0];
    let status = 'success';
    if (failed.length) {
        status = 'failure';
    } else if (running.length) {
        status = 'running';
    } else if (!latest.some(r => r.conclusion === 'success')) {
        status = 'none';
    }
    return {
        status,
        date: Date.parse(pick.updated_at || pick.created_at) || null,
        url: pick.html_url || '',
        failed: failed.map(r => r.name),
    };
}

/**
 * @param {any} user GitHub user object
 * @returns {boolean} true for bots (dependabot, renovate, ioBroker-Bot …)
 */
function isBot(user) {
    if (!user) {
        return false;
    }
    return (
        user.type === 'Bot' || /\[bot\]$/i.test(user.login || '') || /^iobroker-?(bot|checker)$/i.test(user.login || '')
    );
}

module.exports = { GitHub, combineRuns, isBot };
