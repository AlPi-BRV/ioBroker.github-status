'use strict';
// Runs of main.js with a simulated adapter and simulated GitHub answers (no network, no ioBroker needed)
const assert = require('node:assert');
const { describe, it, before, after } = require('mocha');
const { minIntervalNoToken, tokenHint } = require('../lib/limits');
const { HttpError } = require('../lib/http');

const RESET = () => Math.floor(Date.now() / 1000) + 600;

/** Minimal replacement for the adapter class */
class FakeAdapter {
    constructor() {
        this.namespace = 'github-status.0';
        this.version = '0.0.0';
        this.FORBIDDEN_CHARS = /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]+/gu;
        this.config = {};
        this.states = {};
        this.logs = [];
        this.deleted = [];
        this.custom = [];
        this.extended = [];
        this.delays = [];
        const add = level => text => this.logs.push(`${level}: ${text}`);
        this.log = { debug: () => {}, info: add('info'), warn: add('warn'), error: add('error') };
    }
    on() {}
    subscribeStates() {}
    setTimeout(fn, ms) {
        this.delays.push(ms);
        return 1;
    }
    clearTimeout() {}
    async getForeignObjectAsync() {
        return null;
    }
    async getStateAsync(id) {
        return id in this.states ? { val: this.states[id] } : null;
    }
    async setStateAsync(id, val) {
        this.states[id] = val;
    }
    async setStateChangedAsync(id, st) {
        this.states[id] = st.val;
    }
    async extendObjectAsync(id, obj, options) {
        this.extended.push({ id, options });
    }
    async getObjectViewAsync(design, type, range) {
        if (type === 'state') {
            return {
                rows: this.custom
                    .map(id => `${this.namespace}.${id}`)
                    .filter(id => id.startsWith(range.startkey))
                    .map(id => ({ id, value: { common: { custom: { 'history.0': { enabled: true } } } } })),
            };
        }
        const ids = new Set(
            Object.keys(this.states)
                .filter(k => k.startsWith('repos.'))
                .map(k => k.split('.')[1]),
        );
        return { rows: [...ids].map(i => ({ id: `${this.namespace}.repos.${i}` })) };
    }
    async delObjectAsync(id) {
        this.deleted.push(id);
    }
    sendTo(from, command, answer) {
        this.answer = answer;
    }
}

describe('main.js', () => {
    const core = require.resolve('@iobroker/adapter-core');
    const realCore = require.cache[core];
    const realFetch = globalThis.fetch;
    let create;
    /** simulated GitHub */
    const gh = {};

    before(() => {
        require.cache[core] = { id: core, loaded: true, exports: { Adapter: FakeAdapter } };
        delete require.cache[require.resolve('../main.js')];
        create = require('../main.js');
        globalThis.fetch = async url => {
            const u = new URL(url);
            let status = 200;
            let body = [];
            gh.calls.push(u.pathname);
            if (gh.remaining <= 0) {
                status = 403;
                body = { message: 'API rate limit exceeded' };
            } else {
                gh.remaining--;
                const repo = u.pathname.split('/')[3];
                if (gh.error) {
                    ({ status, body } = gh.error);
                } else if (gh.broken && u.pathname.startsWith('/repos/') && repo === gh.broken) {
                    status = 502;
                    body = { message: 'Bad gateway' };
                } else if (u.pathname === '/user') {
                    body = { login: 'someone' };
                } else if (u.pathname === '/users/org') {
                    body = { type: 'Organization' };
                } else if (u.pathname === '/orgs/org/repos') {
                    body = gh.repos.map(n => ({ name: n, full_name: `org/${n}`, html_url: `https://x/${n}` }));
                } else if (u.pathname.endsWith('/runs')) {
                    body = { workflow_runs: [] };
                }
            }
            const headers = new Map([
                ['x-ratelimit-limit', '60'],
                ['x-ratelimit-remaining', String(Math.max(gh.remaining, 0))],
                ['x-ratelimit-reset', String(RESET())],
            ]);
            return { status, ok: status === 200, headers, json: async () => body, text: async () => '' };
        };
    });
    after(() => {
        globalThis.fetch = realFetch;
        if (realCore) {
            require.cache[core] = realCore;
        } else {
            delete require.cache[core];
        }
        delete require.cache[require.resolve('../main.js')];
    });

    const start = async (count, remaining, config = {}, states = {}) => {
        Object.assign(gh, {
            calls: [],
            remaining,
            error: null,
            broken: '',
            repos: Array.from({ length: count }, (_, i) => `r${String(i).padStart(2, '0')}`),
        });
        const a = create({});
        a.config = { owner: 'org', interval: 30, adapterStats: false, ...config };
        a.states = states;
        await a.onReady();
        return a;
    };
    const rows = a => JSON.parse(a.states['summary.json']).map(r => r.repo);

    it('extends the interval without token for 14 repositories', async () => {
        const a = await start(14, 60);
        assert.strictEqual(rows(a).length, 14);
        assert.strictEqual(a.delays.at(-1), 60 * 60 * 1000);
        assert.strictEqual(a.states['info.connection'], true);
        assert.ok(a.logs.some(l => l.includes('every 60 instead of 30 min')));
    });

    it('shows the interval in use and the time of the next update', async () => {
        const near = (a, minutes) => Math.abs(a.states['info.nextUpdate'] - Date.now() - minutes * 60000) < 5000;
        const a = await start(11, 60);
        assert.strictEqual(a.states['info.interval'], 60, 'extended without token');
        assert.ok(near(a, 60));
        const b = await start(11, 5000, { token: 'x' });
        assert.strictEqual(b.states['info.interval'], 30);
        assert.ok(near(b, 30));
        // limit reached: next update directly after the reset (in 10 min), the interval stays
        gh.remaining = 0;
        await b.poll();
        assert.strictEqual(b.states['info.interval'], 30);
        assert.ok(near(b, 10));
        // failed update: the next one is still shown
        const c = await start(1, 5000, { token: 'x' });
        gh.error = { status: 500, body: {} };
        c.states['info.nextUpdate'] = 0;
        await c.poll();
        assert.strictEqual(c.states['info.connection'], false);
        assert.ok(near(c, 30));
    });

    it('keeps the configured interval with token and few repositories', async () => {
        assert.strictEqual((await start(14, 5000, { token: 'x' })).delays.at(-1), 30 * 60 * 1000);
        assert.strictEqual((await start(5, 60)).delays.at(-1), 30 * 60 * 1000);
        assert.strictEqual((await start(14, 60, { interval: 120 })).delays.at(-1), 120 * 60 * 1000);
    });

    it('writes the table when the limit is reached and loads the rest after the reset', async () => {
        const a = await start(14, 2 + 10 * 3);
        assert.strictEqual(rows(a).length, 10);
        assert.strictEqual(a.pending.size, 4);
        assert.strictEqual(a.deleted.length, 0);
        assert.strictEqual(a.states['info.connection'], false);
        assert.ok(a.delays.at(-1) < 11 * 60 * 1000, 'next run directly after the reset');

        a.blockedUntil = 0;
        Object.assign(gh, { remaining: 60, calls: [] });
        await a.poll();
        assert.strictEqual(gh.calls.length, 2 + 4 * 3, 'only the missing repositories');
        assert.deepStrictEqual(rows(a), gh.repos);
        assert.strictEqual(a.pending.size, 0);
        assert.strictEqual(a.states['info.connection'], true);
        assert.strictEqual(a.states['info.lastError'], '');

        Object.assign(gh, { remaining: 60, calls: [] });
        await a.poll();
        assert.strictEqual(gh.calls.length, 2 + 14 * 3, 'then all again');
    });

    it('finishes more repositories than one hour allows', async () => {
        const a = await start(25, 60);
        for (let i = 0; i < 3 && a.pending.size; i++) {
            a.blockedUntil = 0;
            gh.remaining = 60;
            await a.poll();
        }
        assert.strictEqual(a.pending.size, 0);
        assert.strictEqual(rows(a).length, 25);
        assert.strictEqual(a.delays.at(-1), 120 * 60 * 1000);
    });

    it('uses the last known values after a restart', async () => {
        const first = await start(6, 60);
        const a = await start(6, 2 + 2 * 3, {}, { ...first.states });
        assert.strictEqual(rows(a).length, 6);
        assert.strictEqual(a.pending.size, 4);
    });

    it('keeps the old table if the limit is already reached at the start', async () => {
        const a = await start(3, 0, {}, { 'summary.json': '[{"repo":"old"}]' });
        assert.deepStrictEqual(rows(a), ['old']);
        assert.ok(a.delays.at(-1) < 11 * 60 * 1000);
    });

    it('keeps data points and values of a repository with a failed request', async () => {
        const a = await start(3, 60);
        gh.broken = 'r01';
        await a.poll();
        assert.deepStrictEqual(a.deleted, []);
        assert.strictEqual(rows(a).length, 3);
        assert.ok(a.logs.some(l => l.startsWith('warn: org/r01')));
    });

    it('removes repositories that no longer exist', async () => {
        const a = await start(3, 60);
        gh.repos = ['r00', 'r02'];
        await a.poll();
        assert.deepStrictEqual(a.deleted, ['repos.r01']);
        assert.strictEqual(rows(a).length, 2);
    });

    it('keeps data points with custom settings of repositories that are gone', async () => {
        const a = await start(3, 5000, { token: 'x' });
        a.custom = ['repos.r01.stars'];
        gh.repos = ['r00'];
        await a.poll();
        await a.poll();
        assert.deepStrictEqual([...new Set(a.deleted)], ['repos.r02']);
        assert.strictEqual(a.logs.filter(l => l.startsWith('warn') && l.includes('r01')).length, 1);
    });

    it('keeps names changed by the user', async () => {
        const a = await start(1, 5000, { token: 'x' });
        assert.ok(a.extended.length > 0);
        assert.ok(a.extended.every(e => e.options.preserve.common.includes('name')));
    });

    it('limits interval and timeout from the configuration', async () => {
        const a = await start(1, 5000, { token: 'x', interval: 1e9, timeout: 1e9 });
        assert.strictEqual(a.delays.at(-1), 1440 * 60 * 1000);
        assert.strictEqual(a.github.http.timeout, 120 * 1000);
        const b = await start(1, 5000, { token: 'x', interval: -5, timeout: 'abc' });
        assert.strictEqual(b.delays.at(-1), 30 * 60 * 1000);
        assert.strictEqual(b.github.http.timeout, 15 * 1000);
    });

    it('stops quietly during a running update', async () => {
        const a = await start(3, 5000, { token: 'x' });
        const timers = a.delays.length;
        const logs = a.logs.length;
        const running = a.update();
        let done = 0;
        a.onUnload(() => done++);
        a.setStateAsync = async () => {
            throw new Error('Connection is closed');
        };
        await running;
        assert.strictEqual(done, 1);
        assert.strictEqual(a.delays.length, timers);
        assert.strictEqual(a.logs.length, logs);
        assert.strictEqual(a.github.http.controller.signal.aborted, true);
    });

    it('goes on with the next update if writing fails', async () => {
        const a = await start(1, 5000, { token: 'x' });
        const timers = a.delays.length;
        a.setStateAsync = async () => {
            throw new Error('write error');
        };
        await a.update();
        assert.strictEqual(a.busy, false);
        assert.strictEqual(a.delays.length, timers + 1);
        assert.ok(a.logs.at(-1).includes('write error'));
    });

    it('gives no wrong warning for the token of an organisation member', async () => {
        const a = await start(2, 5000, { token: 'x' });
        assert.ok(!a.logs.some(l => l.startsWith('warn')));
        assert.ok(a.logs.some(l => l.includes('2 repositories of the organisation "org" visible')));
    });

    it('explains a rejected token in the configuration dialog', async () => {
        const a = await start(1, 5000);
        const message =
            "The 'org' organization forbids access via a fine-grained personal access tokens if the token's lifetime is greater than 366 days.";
        gh.error = { status: 403, body: { message } };
        a.language = 'de';
        await a.onMessage({ command: 'loadRepos', callback: {}, from: 'x', message: { owner: 'org', token: 't' } });
        assert.ok(a.answer.error.includes('höchstens 366 Tagen'));
        assert.ok(a.answer.error.includes(message));
    });
});

describe('lib/limits', () => {
    it('never exceeds 60 requests per hour', () => {
        assert.strictEqual(minIntervalNoToken(1), 15);
        assert.strictEqual(minIntervalNoToken(14), 60);
        assert.strictEqual(minIntervalNoToken(19), 60);
        assert.strictEqual(minIntervalNoToken(20), 120);
        for (let n = 0; n <= 19; n++) {
            assert.ok((60 / minIntervalNoToken(n)) * (3 + 3 * n) <= 60, `${n} repositories`);
        }
    });

    it('gives hints only for token errors', () => {
        assert.ok(tokenHint(new HttpError('HTTP 401: Bad credentials', 401, '')).includes('expired'));
        assert.ok(
            tokenHint(
                new HttpError(
                    'HTTP 403: The x organization forbids access via a personal access token (classic)',
                    403,
                    '',
                ),
            ).includes('kind of token'),
        );
        assert.strictEqual(tokenHint(new HttpError('HTTP 403: Resource not accessible', 403, '')), '');
        assert.strictEqual(tokenHint(new HttpError('HTTP 500', 500, '')), '');
        assert.strictEqual(tokenHint(new Error('timeout')), '');
    });
});
