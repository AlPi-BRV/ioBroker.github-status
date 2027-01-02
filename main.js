'use strict';

/*
 * ioBroker.github-status – status of your GitHub repositories in ioBroker
 * - open issues and pull requests, newest entry, notification on new entries
 * - releases with download counts, state of GitHub Actions
 * - for ioBroker adapters: npm downloads/version, active installations, stable version and latest entry
 *   (directly from ioBroker/ioBroker.repositories on GitHub) and open pull requests there
 * - summary as JSON and as ready-made HTML table for VIS
 * Only reads – never changes anything on GitHub.
 */

const utils = require('@iobroker/adapter-core');
const { GitHub } = require('./lib/github');
const { RateLimitError } = require('./lib/http');
const { Stats, parseCount, fromRepositories, adapterNameOf } = require('./lib/stats');
const { RepoLists, repoStatus } = require('./lib/repolists');
const { REPO_STATES, SUMMARY_STATES, CHANNELS, TOP, common } = require('./lib/datapoints');
const { summaryRows, summaryHtml } = require('./lib/render');
const { sortByTable } = require('./lib/order');
const {
    MIN_INTERVAL,
    MIN_INTERVAL_NO_TOKEN,
    MAX_INTERVAL,
    MIN_TIMEOUT,
    MAX_TIMEOUT,
    MAX_DELAY,
    limited,
    requestsPerUpdate,
    minIntervalNoToken,
    tokenHint,
} = require('./lib/limits');

const REFRESH_PAUSE = 60 * 1000; // manual refresh at most once per minute
const STATS_INTERVAL = 6 * 60 * 60 * 1000; // npm/ioBroker statistics change slowly

class GithubStatus extends utils.Adapter {
    /** @param {Partial<utils.AdapterOptions>} [options] adapter options */
    constructor(options) {
        super({ ...options, name: 'github-status' });
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
        this.timer = null;
        this.busy = false;
        /** the adapter is stopping */
        this.unloading = false;
        this.lastRun = 0;
        this.blockedUntil = 0;
        this.tokenChecked = false;
        /** interval in use (without token longer with many repositories) */
        this.effective = 0;
        /** time of the next update (ms), set by schedule() */
        this.nextRun = 0;
        /** repositories that could not be loaded because of the rate limit – the next run loads only these */
        this.pending = new Set();
        /** object ids created in this run of the adapter */
        this.created = new Set();
        /** repositories that are no longer watched but have custom settings (e.g. history) – kept, reported once */
        this.kept = new Set();
        /** adapter statistics cache: name → {time, data} */
        this.statsCache = new Map();
        /** known open issue/PR numbers per repository (for "new activity") */
        this.known = {};
        this.language = 'en';
    }

    async onReady() {
        const c = this.config;
        this.owner = String(c.owner || '').trim();
        this.interval = limited(c.interval, 30, c.token ? MIN_INTERVAL : MIN_INTERVAL_NO_TOKEN, MAX_INTERVAL);
        if (!c.token && Number(c.interval) < MIN_INTERVAL_NO_TOKEN) {
            this.log.warn(
                `Without a GitHub token the interval is at least ${MIN_INTERVAL_NO_TOKEN} minutes (GitHub allows only 60 requests per hour without token)`,
            );
        }
        const timeout = limited(c.timeout, 15, MIN_TIMEOUT, MAX_TIMEOUT) * 1000;
        this.github = new GitHub({
            token: c.token || '',
            timeout,
            userAgent: `ioBroker.github-status/${this.version}`,
        });
        this.stats = new Stats({ timeout });
        this.repoLists = new RepoLists({
            http: this.stats.http,
            github: this.github,
            prInterval: (c.token ? 10 : 30) * 60 * 1000,
        });
        /** official repository lists of the current run (null if not available) */
        this.lists = null;

        try {
            const sys = await this.getForeignObjectAsync('system.config');
            this.language = sys && sys.common && sys.common.language === 'de' ? 'de' : 'en';
        } catch {
            // default en
        }
        try {
            const st = await this.getStateAsync('info.knownItems');
            this.known = st && st.val ? JSON.parse(String(st.val)) : {};
        } catch {
            this.known = {};
        }

        await this.setStateAsync('info.connection', false, true);
        if (!this.owner) {
            this.log.error('Please enter a GitHub user or organisation in the configuration');
            await this.setStateAsync('info.lastError', 'No GitHub user configured', true);
            return;
        }
        this.subscribeStates('summary.newActivity');
        this.subscribeStates('info.refresh');
        this.log.info(
            `Watching repositories of "${this.owner}" every ${this.interval} min ${c.token ? 'with' : 'without'} token`,
        );
        await this.update();
    }

    /** Update that never rejects (called by timer, start and button) */
    async update() {
        try {
            await this.poll();
        } catch (e) {
            if (!this.unloading) {
                this.log.error(`Update failed: ${e.message}`);
            }
        }
    }

    schedule() {
        if (this.unloading) {
            return;
        }
        this.timer && this.clearTimeout(this.timer);
        let delay = (this.effective || this.interval) * 60 * 1000;
        if (this.blockedUntil > Date.now()) {
            // continue directly after the reset of the rate limit
            delay = this.blockedUntil - Date.now() + 5000;
        }
        delay = Math.min(delay, MAX_DELAY);
        this.nextRun = Date.now() + delay;
        this.timer = this.setTimeout(() => this.update(), delay);
    }

    /** Data points with the interval in use and the time of the next update (e.g. for a display in VIS) */
    async writeSchedule() {
        await this.setStateChangedAsync('info.interval', { val: this.effective || this.interval, ack: true });
        await this.setStateAsync('info.nextUpdate', this.nextRun, true);
    }

    /**
     * Without token: longer interval if the updates would exceed the limit of GitHub.
     *
     * @param {number} count number of watched repositories
     */
    adjustInterval(count) {
        const effective = this.config.token ? this.interval : Math.max(this.interval, minIntervalNoToken(count));
        if (effective !== this.effective && effective > this.interval) {
            this.log.info(
                `${count} repositories need about ${requestsPerUpdate(count)} requests per update, GitHub allows 60 per hour without token – updating every ${effective} instead of ${this.interval} min. With a token the configured interval is used`,
            );
        }
        this.effective = effective;
    }

    /**
     * Last known values of a repository (also from before a restart of the adapter).
     *
     * @param {any} repo repository from the GitHub list
     * @returns {Promise<any|null>} info or null
     */
    async lastInfo(repo) {
        try {
            const st = await this.getStateAsync(`repos.${this.repoId(repo.name)}.json`);
            const info = st && st.val ? JSON.parse(String(st.val)) : null;
            return info && info.full === repo.full_name && info.release && info.ci ? info : null;
        } catch {
            return null;
        }
    }

    /**
     * @param {string} name repository name
     * @returns {string} id of the channel below "repos"
     */
    repoId(name) {
        return name.replace(this.FORBIDDEN_CHARS, '_').replace(/[.\s]/g, '_');
    }

    /** Selection from the table in the configuration: repo name (lower case) → row */
    tableRows() {
        const rows = new Map();
        for (const r of Array.isArray(this.config.list) ? this.config.list : []) {
            if (r && r.repo) {
                rows.set(String(r.repo).trim().toLowerCase(), r);
            }
        }
        return rows;
    }

    /**
     * Which repositories are shown.
     *
     * @param {any[]} all repositories from GitHub
     * @returns {any[]} selected repositories
     */
    select(all) {
        const c = this.config;
        const rows = this.tableRows();
        return all.filter(r => {
            const row = rows.get(r.name.toLowerCase());
            if (c.mode === 'list') {
                return !!row && row.show !== false;
            }
            if (row && row.show === false) {
                return false;
            }
            if (row && row.show) {
                return true; // explicitly wanted, also forks/archived
            }
            if (r.fork && !c.forks) {
                return false;
            }
            if (r.archived && !c.archived) {
                return false;
            }
            if (r.private && c.private === false) {
                return false;
            }
            return true;
        });
    }

    async poll() {
        if (this.busy || this.unloading) {
            return;
        }
        if (this.blockedUntil > Date.now()) {
            this.schedule();
            await this.writeSchedule();
            return;
        }
        this.busy = true;
        this.lastRun = Date.now();
        try {
            const all = await this.github.repos(this.owner);
            if (!this.tokenChecked && this.config.token) {
                this.tokenChecked = true;
                this.checkToken(all);
            }
            const repos = sortByTable(this.select(all), this.config.list);
            if (this.config.adapterStats !== false) {
                try {
                    this.lists = await this.repoLists.get();
                } catch (e) {
                    this.log.debug(`ioBroker repository lists: ${e.message}`);
                    this.lists = null;
                }
            }
            this.adjustInterval(repos.length);
            const infos = [];
            const fresh = [];
            // after a rate limit only the missing repositories are loaded
            const only = new Set(repos.map(r => r.full_name).filter(f => this.pending.has(f)));
            this.pending.clear();
            let limit = null;
            let loaded = 0;
            for (const repo of repos) {
                if (limit || (only.size && !only.has(repo.full_name))) {
                    if (limit && (!only.size || only.has(repo.full_name))) {
                        this.pending.add(repo.full_name);
                    }
                    infos.push(await this.lastInfo(repo));
                    continue;
                }
                try {
                    const info = await this.collect(repo);
                    await this.writeRepo(info);
                    fresh.push(...this.newItems(info));
                    infos.push(info);
                    loaded++;
                } catch (e) {
                    if (this.unloading) {
                        return;
                    }
                    if (e instanceof RateLimitError) {
                        limit = e;
                        this.pending.add(repo.full_name);
                    } else {
                        this.log.warn(`${repo.full_name}: ${e.message}`);
                    }
                    infos.push(await this.lastInfo(repo));
                }
            }
            const shown = infos.filter(Boolean);
            await this.cleanup(repos.map(r => this.repoId(r.name)));
            if (shown.length || !repos.length) {
                await this.writeSummary(shown, fresh);
            }
            await this.setStateAsync('info.knownItems', JSON.stringify(this.known), true);
            if (limit) {
                this.log.info(
                    `${loaded} repositories updated before the rate limit, ${this.pending.size} follow after the reset (until then with the last known values)`,
                );
                throw limit;
            }
            await this.setStateAsync('info.connection', true, true);
            await this.setStateAsync('info.lastUpdate', Date.now(), true);
            await this.setStateAsync('info.lastError', '', true);
            const h = this.github.http.stats;
            this.log.debug(
                `${loaded} repositories updated, ${h.requests} requests so far (${h.notModified} unchanged)`,
            );
        } catch (e) {
            if (this.unloading) {
                return;
            }
            if (e instanceof RateLimitError) {
                this.blockedUntil = e.reset;
                this.log.warn(
                    `${e.message} – ${this.config.token ? '' : 'a GitHub token raises the limit. '}Next try after the reset.`,
                );
            } else {
                this.log.error(`Update failed: ${[e.message, tokenHint(e)].filter(Boolean).join(' – ')}`);
            }
            await this.setStateAsync('info.connection', false, true);
            await this.setStateAsync('info.lastError', e.message, true);
        } finally {
            // first the timer, so that an error while writing never stops the updates
            this.busy = false;
            this.schedule();
            if (!this.unloading) {
                await this.writeSchedule();
                if (this.github.rate.remaining !== null) {
                    await this.setStateAsync('info.rateLimit', this.github.rate.remaining, true);
                }
            }
        }
    }

    /**
     * Hints in the log when the token cannot see private repositories.
     *
     * @param {any[]} all repositories from GitHub
     */
    checkToken(all) {
        const login = this.github.login;
        if (!login) {
            return;
        }
        if (this.github.isOrg) {
            const count = all.filter(r => r.private).length;
            this.log.info(
                `Token of "${login}": ${all.length} repositories of the organisation "${this.owner}" visible, ${count} of them private. For private ones the organisation must be the "Resource owner" of a fine-grained token`,
            );
            return;
        }
        if (login.toLowerCase() !== this.owner.toLowerCase()) {
            this.log.warn(
                `The token belongs to "${login}", not to "${this.owner}" – only public repositories of "${this.owner}" are visible`,
            );
            return;
        }
        const priv = all.filter(r => r.private).length;
        this.log.info(`Token of "${login}": ${all.length} repositories visible, ${priv} of them private`);
        if (!priv && this.config.private !== false) {
            this.log.info(
                'The token sees no private repository. For a fine-grained token set "Repository access" on GitHub to "All repositories" (or select the private ones) with read access to Metadata, Issues, Pull requests, Actions and Contents',
            );
        }
    }

    /**
     * All values of one repository.
     *
     * @param {any} repo repository from the GitHub list
     * @returns {Promise<any>} info
     */
    async collect(repo) {
        const full = repo.full_name;
        const [items, release, ci] = await Promise.all([
            this.github.openItems(full),
            this.github.releases(full),
            repo.archived
                ? Promise.resolve({ status: 'none', date: null, url: '', failed: [] })
                : this.github.ci(full, repo.default_branch || 'main'),
        ]);
        const ignoreBots = !!this.config.ignoreBots;
        const counted = ignoreBots ? items.filter(i => !i.bot) : items;
        const newest = counted[0] || null;
        const info = {
            id: this.repoId(repo.name),
            name: repo.name,
            full,
            url: repo.html_url,
            description: repo.description || '',
            private: !!repo.private,
            archived: !!repo.archived,
            fork: !!repo.fork,
            stars: repo.stargazers_count || 0,
            forks: repo.forks_count || 0,
            issues: counted.filter(i => !i.pr).length,
            pulls: counted.filter(i => i.pr).length,
            botItems: items.filter(i => i.bot).length,
            items: counted.map(i => i.number),
            itemTitles: Object.fromEntries(counted.map(i => [i.number, { title: i.title, pr: i.pr }])),
            newest: newest ? { number: newest.number, title: newest.title, url: newest.url, pr: newest.pr } : null,
            lastPush: Date.parse(repo.pushed_at) || null,
            release,
            ci,
            adapter: null,
        };

        const row = this.tableRows().get(repo.name.toLowerCase());
        const custom = row && String(row.adapter || '').trim();
        const name = custom === '-' ? null : (custom || adapterNameOf(repo.name) || '').toLowerCase() || null;
        if (name && this.config.adapterStats !== false && !repo.private) {
            const stats = await this.adapterStats(name);
            info.adapter = { ...stats, ...this.officialStatus(name, stats) };
        }
        return info;
    }

    /**
     * Stable version, latest entry and open pull request from ioBroker/ioBroker.repositories on GitHub.
     * Without the lists (GitHub not reachable) the values from system.repositories stay.
     *
     * @param {string} name adapter name
     * @param {any} stats statistics from adapterStats
     * @returns {any} values that replace those of the statistics
     */
    officialStatus(name, stats) {
        if (!this.lists) {
            return { inStable: null, inLatest: null, pr: null };
        }
        const st = repoStatus(this.lists, name);
        return {
            stable: st.stable,
            inStable: st.inStable,
            inLatest: st.inLatest,
            // version in the latest repository only if the adapter is listed there
            latest: st.inLatest ? stats.latest : null,
            pr: st.pr,
        };
    }

    /**
     * npm and ioBroker statistics (cached for some hours).
     *
     * @param {string} name adapter name
     * @returns {Promise<any>} statistics
     */
    async adapterStats(name) {
        const cached = this.statsCache.get(name);
        if (cached && Date.now() - cached.time < STATS_INTERVAL) {
            return cached.data;
        }
        const data = { name, installed: null, stable: null, latest: null, npm: null, npmWeek: null, npmMonth: null };
        try {
            const npm = await this.stats.npm(`iobroker.${name}`);
            if (npm) {
                data.npm = npm.version;
                data.npmWeek = npm.week;
                data.npmMonth = npm.month;
            }
        } catch (e) {
            this.log.debug(`npm ${name}: ${e.message}`);
        }
        try {
            const repoObj = await this.getForeignObjectAsync('system.repositories');
            Object.assign(
                data,
                Object.fromEntries(Object.entries(fromRepositories(repoObj, name)).filter(([, v]) => v !== null)),
            );
        } catch (e) {
            this.log.debug(`system.repositories: ${e.message}`);
        }
        try {
            if (data.installed === null) {
                data.installed = parseCount(await this.stats.badge(name, 'installed'));
            }
        } catch (e) {
            this.log.debug(`iobroker.live ${name}: ${e.message}`);
        }
        this.statsCache.set(name, { time: Date.now(), data });
        return data;
    }

    /**
     * New open issues/PRs since the last run (not on the first run for a repository).
     *
     * @param {any} info repository info
     * @returns {string[]} texts
     */
    newItems(info) {
        const before = this.known[info.full];
        this.known[info.full] = info.items;
        if (!Array.isArray(before)) {
            return [];
        }
        return info.items
            .filter(n => !before.includes(n))
            .map(n => {
                const t = info.itemTitles[n];
                return `${info.name}: ${t.pr ? 'PR' : 'Issue'} #${n} ${t.title}`;
            });
    }

    /**
     * Create or update an object once per adapter run. A name changed by the user is kept.
     *
     * @param {string} id relative id
     * @param {'channel'|'state'} type object type
     * @param {any} commonObj common
     */
    async ensure(id, type, commonObj) {
        if (this.created.has(id)) {
            return;
        }
        await this.extendObjectAsync(id, { type, common: commonObj, native: {} }, { preserve: { common: ['name'] } });
        this.created.add(id);
    }

    /**
     * @param {string} id relative id
     * @param {any} def definition
     * @param {any} val value
     */
    async put(id, def, val) {
        await this.ensure(id, 'state', common(def));
        await this.setStateChangedAsync(id, { val: val === undefined ? null : val, ack: true });
    }

    /** @param {any} info repository info */
    async writeRepo(info) {
        const base = `repos.${info.id}`;
        await this.ensure('repos', 'channel', { name: TOP.repos });
        await this.ensure(base, 'channel', { name: info.full });
        await this.ensure(`${base}.release`, 'channel', { name: CHANNELS.release });
        await this.ensure(`${base}.ci`, 'channel', { name: CHANNELS.ci });

        const values = {
            name: info.name,
            url: info.url,
            description: info.description,
            private: info.private,
            archived: info.archived,
            stars: info.stars,
            forks: info.forks,
            issues: info.issues,
            pulls: info.pulls,
            botItems: info.botItems,
            newestItem: info.newest
                ? `${info.newest.pr ? 'PR' : 'Issue'} #${info.newest.number} ${info.newest.title}`
                : '',
            lastPush: info.lastPush,
            'release.version': info.release.latest ? info.release.latest.version : '',
            'release.date': info.release.latest ? info.release.latest.date : null,
            'release.url': info.release.latest ? info.release.latest.url : '',
            'release.count': info.release.count,
            'release.downloads': info.release.downloads,
            'release.downloadsLatest': info.release.downloadsLatest,
            'ci.status': info.ci.status,
            'ci.failed': info.ci.failed.join(', '),
            'ci.date': info.ci.date,
            'ci.url': info.ci.url,
        };
        if (info.adapter) {
            await this.ensure(`${base}.adapter`, 'channel', { name: CHANNELS.adapter });
            Object.assign(values, {
                'adapter.name': info.adapter.name,
                'adapter.installed': info.adapter.installed,
                'adapter.stable': info.adapter.stable || '',
                'adapter.latest': info.adapter.latest || '',
                'adapter.inStable': info.adapter.inStable,
                'adapter.inLatest': info.adapter.inLatest,
                'adapter.pr': info.adapter.pr ? `#${info.adapter.pr.number} ${info.adapter.pr.title}` : '',
                'adapter.prTarget': info.adapter.pr ? info.adapter.pr.target : '',
                'adapter.prUrl': info.adapter.pr ? info.adapter.pr.url : '',
                'adapter.npm': info.adapter.npm || '',
                'adapter.npmWeek': info.adapter.npmWeek,
                'adapter.npmMonth': info.adapter.npmMonth,
            });
        }
        for (const [key, val] of Object.entries(values)) {
            await this.put(`${base}.${key}`, REPO_STATES[key], val);
        }
        const json = { ...info };
        delete json.items;
        delete json.itemTitles;
        await this.put(`${base}.json`, REPO_STATES.json, JSON.stringify(json));
    }

    /**
     * Has the user custom settings (history, InfluxDB, SQL …) for a data point of this repository?
     *
     * @param {string} id repository id
     * @returns {Promise<boolean>} true if there are any
     */
    async hasCustom(id) {
        const prefix = `${this.namespace}.repos.${id}.`;
        const states = await this.getObjectViewAsync('system', 'state', {
            startkey: prefix,
            endkey: `${prefix}\u9999`,
        });
        return states.rows.some(r => Object.keys(r.value?.common?.custom || {}).length > 0);
    }

    /**
     * Remove repositories that are no longer selected or no longer exist.
     * Repositories with custom settings are kept, as these settings would be lost.
     *
     * @param {string[]} ids current repository ids
     */
    async cleanup(ids) {
        const prefix = `${this.namespace}.repos.`;
        const objs = await this.getObjectViewAsync('system', 'channel', {
            startkey: prefix,
            endkey: `${prefix}\u9999`,
        });
        ids.forEach(id => this.kept.delete(id));
        for (const row of objs.rows) {
            const rest = row.id.substring(prefix.length);
            if (rest.includes('.') || ids.includes(rest)) {
                continue;
            }
            if (await this.hasCustom(rest)) {
                if (!this.kept.has(rest)) {
                    this.kept.add(rest);
                    this.log.warn(
                        `Repository ${rest} is no longer watched – data points kept because of custom settings (e.g. history), please delete them manually if they are no longer needed`,
                    );
                }
                continue;
            }
            this.log.info(`Repository ${rest} is no longer watched – data points removed`);
            await this.delObjectAsync(`repos.${rest}`, { recursive: true });
            for (const id of [...this.created]) {
                if (id === `repos.${rest}` || id.startsWith(`repos.${rest}.`)) {
                    this.created.delete(id);
                }
            }
        }
        // forget known items of repositories that are gone
        const fulls = new Set(Object.keys(this.known));
        for (const full of fulls) {
            const id = this.repoId(full.split('/')[1]);
            if (!ids.includes(id)) {
                delete this.known[full];
            }
        }
    }

    /**
     * @param {any[]} infos repository infos
     * @param {string[]} fresh texts of new issues/PRs
     */
    async writeSummary(infos, fresh) {
        await this.ensure('summary', 'channel', { name: TOP.summary });
        const sum = f => infos.reduce((s, i) => s + (f(i) || 0), 0);
        const rows = infos.map(i => ({
            ...i,
            release: {
                ...(i.release.latest || {}),
                downloads: i.release.downloads,
                downloadsLatest: i.release.downloadsLatest,
            },
        }));
        const values = {
            repos: infos.length,
            issues: sum(i => i.issues),
            pulls: sum(i => i.pulls),
            stars: sum(i => i.stars),
            downloads: sum(i => i.release.downloads),
            installed: sum(i => i.adapter && i.adapter.installed),
            npmWeek: sum(i => i.adapter && i.adapter.npmWeek),
            ciFailed: infos.filter(i => i.ci.status === 'failure').length,
            json: JSON.stringify(summaryRows(rows, { downloadsLatest: this.config.jsonDownloadsLatest !== false })),
            html: summaryHtml(rows, {
                lang: this.language,
                time: Date.now(),
                downloadsLatest: this.config.jsonDownloadsLatest !== false,
            }),
        };
        for (const [key, val] of Object.entries(values)) {
            await this.put(`summary.${key}`, SUMMARY_STATES[key], val);
        }
        await this.ensure('summary.newActivity', 'state', common(SUMMARY_STATES.newActivity));
        await this.ensure('summary.newActivityText', 'state', common(SUMMARY_STATES.newActivityText));
        if (!(await this.getStateAsync('summary.newActivity'))) {
            await this.setStateAsync('summary.newActivity', false, true);
            await this.setStateAsync('summary.newActivityText', '', true);
        }
        if (fresh.length) {
            const old = await this.getStateAsync('summary.newActivity');
            const oldText = await this.getStateAsync('summary.newActivityText');
            const keep = old && old.val && oldText && oldText.val ? String(oldText.val).split('\n') : [];
            const text = [...keep, ...fresh].slice(-20).join('\n');
            this.log.info(`New on GitHub: ${fresh.join(' | ')}`);
            await this.setStateAsync('summary.newActivityText', text, true);
            await this.setStateAsync('summary.newActivity', true, true);
        }
    }

    /**
     * @param {string} id state id
     * @param {ioBroker.State | null | undefined} state state
     */
    async onStateChange(id, state) {
        if (!state || state.ack) {
            return;
        }
        if (id === `${this.namespace}.summary.newActivity`) {
            const val = !!state.val;
            await this.setStateAsync('summary.newActivity', val, true);
            if (!val) {
                await this.setStateAsync('summary.newActivityText', '', true);
            }
        } else if (id === `${this.namespace}.info.refresh` && state.val) {
            await this.setStateAsync('info.refresh', false, true);
            if (Date.now() - this.lastRun < REFRESH_PAUSE) {
                this.log.info('Refresh ignored – the last update was less than a minute ago');
                return;
            }
            this.statsCache.clear();
            this.repoLists.clear();
            this.pending.clear();
            await this.update();
        }
    }

    /**
     * Button "Load repositories" in the configuration: fills the table.
     *
     * @param {ioBroker.Message} obj message
     */
    async onMessage(obj) {
        if (!obj || !obj.command || !obj.callback) {
            return;
        }
        if (obj.command === 'loadRepos') {
            const msg = obj.message || {};
            const owner = String(msg.owner || this.config.owner || '').trim();
            try {
                if (!owner) {
                    throw new Error('No GitHub user entered');
                }
                const token = msg.token !== undefined ? String(msg.token) : this.config.token;
                const gh = new GitHub({ token, timeout: 15000 });
                const all = sortByTable(await gh.repos(owner), msg.list);
                const old = new Map(
                    (Array.isArray(msg.list) ? msg.list : []).map(r => [String(r.repo).toLowerCase(), r]),
                );
                const list = all.map(r => {
                    const prev = old.get(r.name.toLowerCase());
                    return {
                        repo: r.name,
                        show: prev ? prev.show !== false : !r.fork && !r.archived,
                        adapter: prev ? prev.adapter || '' : '',
                        info: [r.private ? 'private' : '', r.fork ? 'fork' : '', r.archived ? 'archived' : '']
                            .filter(Boolean)
                            .join(', '),
                    };
                });
                this.sendTo(obj.from, obj.command, { native: { list } }, obj.callback);
            } catch (e) {
                const error = [tokenHint(e, this.language), e.message].filter(Boolean).join('\n\n');
                this.sendTo(obj.from, obj.command, { error }, obj.callback);
            }
        }
    }

    /** @param {() => void} callback done */
    onUnload(callback) {
        try {
            this.unloading = true;
            this.timer && this.clearTimeout(this.timer);
            this.github && this.github.http.abort();
            this.stats && this.stats.http.abort();
        } catch {
            // nothing to do, the adapter stops anyway
        } finally {
            callback();
        }
    }
}

if (require.main !== module) {
    module.exports = options => new GithubStatus(options);
} else {
    new GithubStatus();
}
