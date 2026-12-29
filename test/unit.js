'use strict';
// Unit tests of the helper modules with simulated API answers (no network needed)
const assert = require('node:assert');
const { describe, it } = require('mocha');
const { GitHub, combineRuns, isBot } = require('../lib/github');
const { badgeValue, parseCount, fromRepositories, adapterNameOf, Stats } = require('../lib/stats');
const { summaryHtml, summaryRows } = require('../lib/render');
const { REPO_STATES, SUMMARY_STATES } = require('../lib/datapoints');
const { sortByTable } = require('../lib/order');
const { RepoLists, parseLists, namesAdapter, prTarget, repoStatus } = require('../lib/repolists');
const { HttpClient } = require('../lib/http');

/**
 * Fake fetch: routes → body (function or value); records the requests.
 *
 * @param {Record<string, any>} routes path (without host) → answer
 */
function fakeFetch(routes) {
    const calls = [];
    const fn = async (url, opts) => {
        calls.push({ url, headers: opts.headers });
        const u = new URL(url);
        const key = u.pathname + u.search;
        const route = routes[key] !== undefined ? routes[key] : routes[u.pathname];
        let status = 200;
        let body = route;
        const headers = new Map([
            ['x-ratelimit-remaining', '4999'],
            ['x-ratelimit-limit', '5000'],
            ['x-ratelimit-reset', '2000000000'],
        ]);
        if (typeof route === 'function') {
            const r = route(opts);
            status = r.status || 200;
            body = r.body;
            Object.entries(r.headers || {}).forEach(([k, v]) => headers.set(k, v));
        } else if (route === undefined) {
            status = 404;
            body = { message: 'Not Found' };
        }
        return {
            status,
            ok: status >= 200 && status < 300,
            headers: { forEach: cb => headers.forEach((v, k) => cb(v, k)) },
            json: async () => body,
            text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
        };
    };
    fn.calls = calls;
    return fn;
}

describe('lib/github', () => {
    it('counts issues and pull requests from one endpoint', async () => {
        const f = fakeFetch({
            '/repos/me/a/issues': [
                {
                    number: 3,
                    title: 'Bump x',
                    pull_request: {},
                    user: { login: 'dependabot[bot]', type: 'Bot' },
                    created_at: '2026-12-03T10:00:00Z',
                },
                {
                    number: 2,
                    title: 'Crash',
                    user: { login: 'someone', type: 'User' },
                    created_at: '2026-12-02T10:00:00Z',
                },
            ],
        });
        const gh = new GitHub({ fetch: f });
        const items = await gh.openItems('me/a');
        assert.strictEqual(items.length, 2);
        assert.strictEqual(items.filter(i => i.pr).length, 1);
        assert.strictEqual(items[0].bot, true);
        assert.strictEqual(items[1].bot, false);
    });

    it('follows the Link header for more than 100 items', async () => {
        const page1 = Array.from({ length: 100 }, (_, i) => ({
            number: 200 - i,
            title: `t${i}`,
            user: { login: 'u' },
        }));
        const f = fakeFetch({
            '/repos/me/a/issues?state=open&per_page=100&sort=created&direction=desc': () => ({
                body: page1,
                headers: { link: '<https://api.github.com/repos/me/a/issues?page=2>; rel="next"' },
            }),
            '/repos/me/a/issues?page=2': [{ number: 1, title: 'last', user: { login: 'u' } }],
        });
        const items = await new GitHub({ fetch: f }).openItems('me/a');
        assert.strictEqual(items.length, 101);
    });

    it('sums release downloads and picks the newest stable release', async () => {
        const f = fakeFetch({
            '/repos/me/a/releases': [
                {
                    tag_name: 'v2.0.0-beta',
                    prerelease: true,
                    published_at: '2026-12-01T00:00:00Z',
                    assets: [{ download_count: 5 }],
                },
                {
                    tag_name: 'v1.1.0',
                    published_at: '2026-11-01T00:00:00Z',
                    assets: [{ download_count: 10 }, { download_count: 3 }],
                },
                { tag_name: 'v1.0.0', published_at: '2026-10-01T00:00:00Z', assets: [{ download_count: 20 }] },
                { tag_name: 'v3', draft: true, assets: [{ download_count: 99 }] },
            ],
        });
        const r = await new GitHub({ fetch: f }).releases('me/a');
        assert.strictEqual(r.latest.version, 'v1.1.0');
        assert.strictEqual(r.downloads, 38);
        assert.strictEqual(r.downloadsLatest, 13);
        assert.strictEqual(r.count, 3);
    });

    it('returns empty values when releases/actions do not exist', async () => {
        const gh = new GitHub({ fetch: fakeFetch({}) });
        const r = await gh.releases('me/x');
        assert.strictEqual(r.latest, null);
        assert.strictEqual(r.downloads, 0);
        assert.deepStrictEqual(await gh.ci('me/x', 'main'), { status: 'none', date: null, url: '', failed: [] });
    });

    it('uses the ETag cache (304)', async () => {
        let n = 0;
        const f = fakeFetch({
            '/repos/me/a/releases': opts => {
                n++;
                if (opts.headers['If-None-Match'] === '"abc"') {
                    return { status: 304, body: null };
                }
                return {
                    body: [{ tag_name: 'v1', published_at: '2026-01-01T00:00:00Z', assets: [] }],
                    headers: { etag: '"abc"' },
                };
            },
        });
        const gh = new GitHub({ fetch: f });
        await gh.releases('me/a');
        const r = await gh.releases('me/a');
        assert.strictEqual(n, 2);
        assert.strictEqual(r.latest.version, 'v1');
        assert.strictEqual(gh.http.stats.notModified, 1);
    });

    it('throws a RateLimitError with reset time', async () => {
        const f = fakeFetch({
            '/users/me': () => ({
                status: 403,
                body: { message: 'API rate limit exceeded' },
                headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' },
            }),
        });
        await assert.rejects(
            new GitHub({ fetch: f }).repos('me'),
            e => e.name === 'RateLimitError' && e.reset === 2000000000000,
        );
    });

    it('lists private repositories with a token of the same user', async () => {
        const f = fakeFetch({
            '/user': { login: 'Me' },
            '/user/repos': [{ name: 'a', private: true }],
        });
        const repos = await new GitHub({ fetch: f, token: 'x' }).repos('me');
        assert.strictEqual(repos.length, 1);
        assert.strictEqual(f.calls[0].headers.Authorization, 'Bearer x');
    });

    it('combines workflow runs', () => {
        const runs = [
            {
                workflow_id: 1,
                name: 'Test',
                status: 'completed',
                conclusion: 'failure',
                updated_at: '2026-12-02T00:00:00Z',
                html_url: 'u1',
            },
            {
                workflow_id: 2,
                name: 'Check',
                status: 'completed',
                conclusion: 'success',
                updated_at: '2026-12-01T00:00:00Z',
            },
            {
                workflow_id: 1,
                name: 'Test',
                status: 'completed',
                conclusion: 'success',
                updated_at: '2026-11-30T00:00:00Z',
            },
            { workflow_id: 3, name: 'Automerge', status: 'completed', conclusion: 'skipped' },
        ];
        const ci = combineRuns(runs);
        assert.strictEqual(ci.status, 'failure');
        assert.deepStrictEqual(ci.failed, ['Test']);
        assert.strictEqual(ci.url, 'u1');
        assert.strictEqual(combineRuns(runs.slice(1)).status, 'success');
        assert.strictEqual(
            combineRuns([{ workflow_id: 1, status: 'in_progress', conclusion: null }]).status,
            'running',
        );
    });

    it('detects bots', () => {
        assert.ok(isBot({ login: 'dependabot[bot]', type: 'Bot' }));
        assert.ok(isBot({ login: 'ioBroker-Bot', type: 'User' }));
        assert.ok(isBot({ login: 'ioBrokerChecker', type: 'User' }));
        assert.ok(!isBot({ login: 'AlPi-BRV', type: 'User' }));
    });
});

describe('lib/stats', () => {
    it('reads badge values', () => {
        const svg =
            '<svg><text x="1">installed</text><text x="2">installed</text><text x="3">1.2k</text><text>1.2k</text></svg>';
        assert.strictEqual(badgeValue(svg), '1.2k');
        assert.strictEqual(parseCount('1.2k'), 1200);
        assert.strictEqual(parseCount('345'), 345);
        assert.strictEqual(parseCount('unknown'), null);
        assert.strictEqual(badgeValue('<svg><text>stable</text><text>unknown</text></svg>'), null);
    });

    it('reads the own repository data', () => {
        const obj = {
            native: {
                repositories: {
                    stable: { json: { _repoInfo: { stable: true }, violet: { version: '0.7.0', stat: 40 } } },
                    beta: { json: { _repoInfo: { stable: false }, violet: { version: '0.8.0', stat: 42 } } },
                },
            },
        };
        assert.deepStrictEqual(fromRepositories(obj, 'violet'), { installed: 42, stable: '0.7.0', latest: '0.8.0' });
        assert.deepStrictEqual(fromRepositories(obj, 'other'), { installed: null, stable: null, latest: null });
        assert.deepStrictEqual(fromRepositories(null, 'x'), { installed: null, stable: null, latest: null });
    });

    it('does not take the latest list under the key "stable" as stable', () => {
        const obj = {
            native: {
                repositories: {
                    stable: { json: { _repoInfo: { stable: false }, violet: { version: '0.8.0', stat: 2 } } },
                },
            },
        };
        assert.deepStrictEqual(fromRepositories(obj, 'violet'), { installed: 2, stable: null, latest: '0.8.0' });
    });

    it('detects adapter names', () => {
        assert.strictEqual(adapterNameOf('ioBroker.violet'), 'violet');
        assert.strictEqual(adapterNameOf('ioBroker.github-status'), 'github-status');
        assert.strictEqual(adapterNameOf('ioBroker.repositories'), 'repositories');
        assert.strictEqual(adapterNameOf('violet-display'), null);
    });

    it('reads npm data and returns null for unknown packages', async () => {
        const f = fakeFetch({
            '/iobroker.violet/latest': { version: '0.8.0' },
            '/downloads/point/last-week/iobroker.violet': { downloads: 77 },
            '/downloads/point/last-month/iobroker.violet': { downloads: 300 },
        });
        const s = new Stats({ fetch: f });
        assert.deepStrictEqual(await s.npm('iobroker.violet'), { version: '0.8.0', week: 77, month: 300 });
        assert.strictEqual(await s.npm('iobroker.nothing'), null);
    });
});

describe('lib/render', () => {
    const info = {
        name: 'ioBroker.violet',
        url: 'https://github.com/x/ioBroker.violet',
        private: false,
        issues: 2,
        pulls: 0,
        stars: 3,
        release: { version: 'v0.8.0', date: Date.UTC(2026, 10, 7), url: 'r', downloads: 0 },
        ci: { status: 'failure', failed: ['Test <x>'], url: 'c' },
        adapter: { name: 'violet', installed: 42, stable: '0.7.0', npm: '0.8.0', npmWeek: 77 },
        newest: { number: 5, title: 'Bug' },
    };

    it('builds the HTML table and escapes texts', () => {
        const html = summaryHtml([info, { ...info, name: '<b>x</b>', adapter: null }], {
            lang: 'de',
            time: Date.now(),
        });
        assert.ok(html.includes('ioBroker.violet'));
        assert.ok(html.includes('Fehler'));
        assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
        assert.ok(!html.includes('<b>x</b>'));
        assert.ok(html.includes('Test &lt;x&gt;'));
        assert.ok(!html.includes('Downloads')); // no release downloads → no column
    });

    it('shows the downloads of the latest release instead of installations (option)', () => {
        const esp = {
            ...info,
            name: 'violet-display',
            adapter: null,
            release: { ...info.release, downloadsLatest: 21 },
        };
        const withOpt = summaryHtml([info, esp], { lang: 'de', downloadsLatest: true });
        assert.ok(withOpt.includes('⬇ 21'));
        assert.ok(withOpt.includes('>42<'));
        assert.ok(!summaryHtml([info, esp], { lang: 'de' }).includes('⬇'));
        assert.ok(summaryHtml([esp], { lang: 'en', downloadsLatest: true }).includes('Installations'));
    });

    it('builds the JSON rows', () => {
        const rows = summaryRows([info]);
        assert.strictEqual(rows[0].installed, 42);
        assert.strictEqual(rows[0].newest, '#5 Bug');
        assert.ok(!('downloadsLatest' in rows[0]));
        const empty = summaryRows([{ ...info, adapter: null, release: { downloads: 0 } }])[0];
        assert.strictEqual(empty.installed, '–');
        assert.strictEqual(empty.release, '–');
        assert.strictEqual(empty.releaseDate, '–');
        assert.strictEqual(empty.downloads, 0);
    });

    it('has links in summary.json, empty where there is no target', () => {
        const url = 'https://github.com/x/y';
        const row = summaryRows([
            {
                ...info,
                url,
                newest: { number: 5, title: 'Bug', url: `${url}/issues/5`, pr: false },
                release: { ...info.release, url: `${url}/releases/tag/v1` },
                ci: { status: 'success', url: `${url}/actions/runs/1` },
                adapter: { ...info.adapter, pr: { number: 7, title: 'Add y', url: 'https://pr/7', target: 'latest' } },
            },
        ])[0];
        assert.strictEqual(row.url, url);
        assert.strictEqual(row.issuesUrl, `${url}/issues`);
        assert.strictEqual(row.pullsUrl, `${url}/pulls`);
        assert.strictEqual(row.newestUrl, `${url}/issues/5`);
        assert.strictEqual(row.releaseUrl, `${url}/releases/tag/v1`);
        assert.strictEqual(row.ciUrl, `${url}/actions/runs/1`);
        assert.strictEqual(row.prUrl, 'https://pr/7');
        const empty = summaryRows([
            { ...info, newest: null, adapter: null, release: { downloads: 0 }, ci: { status: 'none', url: '' } },
        ])[0];
        for (const k of ['newestUrl', 'releaseUrl', 'ciUrl', 'prUrl']) {
            assert.strictEqual(empty[k], '', k);
        }
    });

    it('adds downloadsLatest only where no installation count exists', () => {
        const esp = {
            ...info,
            name: 'violet-display',
            adapter: null,
            release: { ...info.release, downloadsLatest: 21 },
        };
        const notListed = {
            ...info,
            adapter: { ...info.adapter, installed: null },
            release: { ...info.release, downloadsLatest: 0 },
        };
        const rows = summaryRows([info, esp, notListed], { downloadsLatest: true });
        assert.strictEqual(rows[0].downloadsLatest, '–');
        assert.strictEqual(rows[1].downloadsLatest, 21);
        assert.strictEqual(rows[2].downloadsLatest, 0);
    });
});

describe('lib/order', () => {
    it('keeps the order of the table, others alphabetically behind', () => {
        const repos = ['pam', 'ioBroker.violet', 'zeta', 'fronius-display', 'alpha', 'violet-display'].map(name => ({
            name,
        }));
        const list = [
            { repo: 'fronius-display' },
            { repo: 'violet-display' },
            { repo: 'ioBroker.Violet' },
            { repo: 'pam' },
        ];
        assert.deepStrictEqual(
            sortByTable(repos, list).map(r => r.name),
            ['fronius-display', 'violet-display', 'ioBroker.violet', 'pam', 'alpha', 'zeta'],
        );
        assert.deepStrictEqual(
            sortByTable(repos, undefined).map(r => r.name),
            ['alpha', 'fronius-display', 'ioBroker.violet', 'pam', 'violet-display', 'zeta'],
        );
    });
});

describe('lib/datapoints', () => {
    it('has names in all 11 languages', () => {
        for (const [id, def] of Object.entries({ ...REPO_STATES, ...SUMMARY_STATES })) {
            assert.strictEqual(def.names.length, 11, id);
            assert.ok(def.type && def.role, id);
        }
    });
});

describe('lib/repolists', () => {
    const stableJson = {
        _repoInfo: { stable: true },
        admin: { meta: 'm', version: '8.3.15' },
        pvnode: { meta: 'm', version: '0.2.4' },
    };
    const latestJson = {
        _repoInfo: { stable: false },
        admin: { meta: 'm' },
        pvnode: { meta: 'm' },
        violet: { meta: 'm' },
    };

    it('parses the lists', () => {
        const l = parseLists(stableJson, latestJson);
        assert.strictEqual(l.stable.get('admin'), '8.3.15');
        assert.ok(!l.stable.has('_repoinfo'));
        assert.ok(l.latest.has('violet'));
        assert.throws(() => parseLists(null, latestJson));
    });

    it('matches adapter names in pull request titles', () => {
        assert.ok(namesAdapter('Add violet to STABLE', 'violet'));
        assert.ok(namesAdapter('Update ioBroker.violet to 0.8.1', 'violet'));
        assert.ok(!namesAdapter('Add violet-display to LATEST', 'violet'));
        assert.ok(!namesAdapter('Add ultraviolet to LATEST', 'violet'));
        assert.ok(namesAdapter('Add vis-2-widgets-x to LATEST', 'vis-2-widgets-x'));
    });

    it('detects the target of a pull request', () => {
        assert.strictEqual(prTarget('Add violet to LATEST', false), 'latest');
        assert.strictEqual(prTarget('Add violet to STABLE', true), 'stable');
        assert.strictEqual(prTarget('Update wireless-mbus to 0.14.1', true), 'stable');
        assert.strictEqual(prTarget('violet', false), 'latest');
        assert.strictEqual(prTarget('violet', true), 'stable');
    });

    it('gives the status of an adapter', () => {
        const lists = {
            ...parseLists(stableJson, latestJson),
            prs: [{ number: 7000, title: 'Add violet to STABLE', url: 'u', created: 1 }],
        };
        assert.deepStrictEqual(repoStatus(lists, 'violet'), {
            stable: null,
            inStable: false,
            inLatest: true,
            pr: { number: 7000, title: 'Add violet to STABLE', url: 'u', target: 'stable' },
        });
        assert.deepStrictEqual(repoStatus(lists, 'pvnode'), {
            stable: '0.2.4',
            inStable: true,
            inLatest: true,
            pr: null,
        });
        assert.strictEqual(repoStatus(lists, 'github-status').inLatest, false);
        assert.deepStrictEqual(repoStatus(null, 'x'), { stable: null, inStable: null, inLatest: null, pr: null });
    });

    it('loads the lists from GitHub and keeps them on errors', async () => {
        let fail = false;
        const f = async url => {
            const u = new URL(url);
            let body;
            if (fail) {
                return new Response('{}', { status: 500 });
            } else if (u.pathname.endsWith('/sources-dist-stable.json')) {
                body = stableJson;
            } else if (u.pathname.endsWith('/sources-dist.json')) {
                body = latestJson;
            } else if (u.pathname.endsWith('/pulls')) {
                body = [
                    { number: 1, title: 'Add violet to STABLE', html_url: 'u', created_at: '2026-12-12T20:00:00Z' },
                ];
            }
            return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
        };
        const rl = new RepoLists({ http: new HttpClient({ fetch: f }), github: new GitHub({ fetch: f }) });
        const l = await rl.get();
        assert.strictEqual(l.stable.get('pvnode'), '0.2.4');
        assert.strictEqual(l.prs.length, 1);
        fail = true;
        rl.clear();
        const again = await rl.get();
        assert.strictEqual(again.stable.get('pvnode'), '0.2.4');
        const empty = new RepoLists({ http: new HttpClient({ fetch: f }), github: new GitHub({ fetch: f }) });
        await assert.rejects(() => empty.get());
    });

    it('shows no dash next to the mark of an open pull request', () => {
        const table = adapter =>
            summaryHtml(
                [
                    {
                        name: 'ioBroker.test',
                        url: 'x',
                        private: false,
                        issues: 0,
                        pulls: 0,
                        stars: 0,
                        release: { version: 'v1.0.0', downloads: 0 },
                        ci: { status: 'success', failed: [], url: '' },
                        adapter: { name: 'test', npm: '1.0.0', npmWeek: 1, installed: 1, ...adapter },
                    },
                ],
                { lang: 'de' },
            );
        // [stable, latest] of the first row as plain text
        const cells = html =>
            [...html.matchAll(/<td[^>]*>(.*?)<\/td>/g)].slice(-2).map(m => m[1].replace(/<[^>]+>/g, ''));
        const pr = target => ({ number: 1, title: 'Add test', url: 'https://pr', target });
        assert.deepStrictEqual(cells(table({ stable: null, inLatest: false })), ['–', '–']);
        assert.deepStrictEqual(cells(table({ stable: null, inLatest: null })), ['–', '–']);
        assert.deepStrictEqual(cells(table({ stable: null, inLatest: false, pr: pr('latest') })), ['–', '⏳']);
        assert.deepStrictEqual(cells(table({ stable: null, inLatest: true, pr: pr('stable') })), ['⏳', '✓']);
        assert.deepStrictEqual(cells(table({ stable: '0.9.0', inLatest: true, pr: pr('stable') })), ['0.9.0 ⏳', '✓']);
    });

    it('shows stable, latest and open pull requests in the HTML table', () => {
        const base = {
            name: 'ioBroker.violet',
            url: 'x',
            private: false,
            issues: 0,
            pulls: 0,
            stars: 0,
            release: { version: 'v0.8.1', downloads: 0 },
            ci: { status: 'success', failed: [], url: '' },
        };
        const html = summaryHtml(
            [
                {
                    ...base,
                    adapter: {
                        name: 'violet',
                        stable: null,
                        inLatest: true,
                        npm: '0.8.1',
                        pr: { number: 7000, title: 'Add violet to STABLE', url: 'https://pr', target: 'stable' },
                    },
                },
                { ...base, name: 'ioBroker.github-status', adapter: { name: 'github-status', inLatest: false } },
            ],
            { lang: 'de' },
        );
        assert.ok(html.includes('>Latest<'));
        assert.ok(html.includes('✓'));
        assert.ok(html.includes('⏳'));
        assert.ok(html.includes('href="https://pr"'));
        const rows = summaryRows([{ ...base, adapter: { name: 'violet', inLatest: true, pr: null } }]);
        assert.strictEqual(rows[0].inLatest, true);
        assert.strictEqual(rows[0].stable, '–');
    });
});
