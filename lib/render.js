'use strict';

/*
 * Summary table of all repositories as JSON (for table widgets) and as HTML (for a basic HTML widget in VIS).
 * The HTML has no own background and uses the font color of the widget, so it fits light and dark views.
 */

const TEXT = {
    de: {
        repo: 'Repository',
        issues: 'Issues',
        pulls: 'PRs',
        release: 'Release',
        downloads: 'Downloads',
        ci: 'CI',
        npm: 'npm/Woche',
        installed: 'Installationen',
        dlLatest: 'Downloads des neuesten Releases (keine Installationszahl)',
        stable: 'Stable',
        latest: 'Latest',
        prOpen: 'Pull Request offen',
        updated: 'Stand',
        none: 'keine Repositories',
        ci_success: 'OK',
        ci_failure: 'Fehler',
        ci_running: 'läuft',
        ci_none: '–',
        private: 'privat',
    },
    en: {
        repo: 'Repository',
        issues: 'Issues',
        pulls: 'PRs',
        release: 'Release',
        downloads: 'Downloads',
        ci: 'CI',
        npm: 'npm/week',
        installed: 'Installations',
        dlLatest: 'Downloads of the latest release (no installation count)',
        stable: 'Stable',
        latest: 'Latest',
        prOpen: 'Pull request open',
        updated: 'Updated',
        none: 'no repositories',
        ci_success: 'OK',
        ci_failure: 'failed',
        ci_running: 'running',
        ci_none: '–',
        private: 'private',
    },
};

/** shown for missing values in summary.json */
const DASH = '–';

const COLORS = { ok: '#2e9e4f', warn: '#e08a00', bad: '#d93a3a', info: '#2f7fd6', muted: 'rgba(127,127,127,.85)' };

/**
 * @param {any} s text
 * @returns {string} HTML-escaped text
 */
function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(
        /[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
}

/**
 * @param {number|null|undefined} v number
 * @param {string} lang language
 * @returns {string} formatted number or dash
 */
function fmt(v, lang) {
    return typeof v === 'number' ? v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US') : '–';
}

/**
 * @param {number|null|undefined} ms epoch ms
 * @param {string} lang language
 * @returns {string} date
 */
function date(ms, lang) {
    if (!ms) {
        return '';
    }
    return new Date(ms).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
    });
}

/**
 * Compact rows for summary.json.
 *
 * @param {any[]} infos repository infos
 * @param {object} [opts] options
 * @param {boolean} [opts.downloadsLatest] field downloadsLatest for repositories without installation count
 * @returns {any[]} rows
 */
function summaryRows(infos, opts = {}) {
    return infos.map(i => {
        const row = {
            repo: i.name,
            url: i.url,
            private: i.private,
            issues: i.issues,
            pulls: i.pulls,
            stars: i.stars,
            release: i.release.version || '',
            releaseDate: i.release.date || null,
            downloads: i.release.downloads,
            ci: i.ci.status,
            adapter: i.adapter ? i.adapter.name : '',
            installed: i.adapter ? i.adapter.installed : null,
            stable: i.adapter ? i.adapter.stable : null,
            inLatest: i.adapter ? i.adapter.inLatest : null,
            pr: i.adapter && i.adapter.pr ? `${i.adapter.pr.target}: #${i.adapter.pr.number}` : '',
            npm: i.adapter ? i.adapter.npm : null,
            npmWeek: i.adapter ? i.adapter.npmWeek : null,
            newest: i.newest ? `#${i.newest.number} ${i.newest.title}` : '',
            // links: empty string (no dash) if there is no target
            issuesUrl: i.url ? `${i.url}/issues` : '',
            pullsUrl: i.url ? `${i.url}/pulls` : '',
            releaseUrl: i.release.url || '',
            ciUrl: i.ci.url || '',
            prUrl: (i.adapter && i.adapter.pr && i.adapter.pr.url) || '',
            newestUrl: (i.newest && i.newest.url) || '',
        };
        if (opts.downloadsLatest) {
            // only where no installation count exists (no ioBroker adapter or not yet in the repository)
            const hasInstalled = i.adapter && typeof i.adapter.installed === 'number';
            row.downloadsLatest = hasInstalled ? null : (i.release.downloadsLatest ?? null);
        }
        // missing values as dash, so table widgets do not show "null"
        for (const k of Object.keys(row)) {
            if (row[k] === null || row[k] === undefined) {
                row[k] = DASH;
            }
        }
        if (row.release === '') {
            row.release = DASH;
        }
        return row;
    });
}

/**
 * HTML table for VIS.
 *
 * @param {any[]} infos repository infos
 * @param {object} opts options
 * @param {string} [opts.lang] de or en
 * @param {number} [opts.time] time of the update
 * @param {boolean} [opts.downloadsLatest] downloads of the latest release where no installation count exists
 * @returns {string} HTML
 */
function summaryHtml(infos, opts = {}) {
    const lang = opts.lang === 'de' ? 'de' : 'en';
    const t = TEXT[lang];
    const hasAdapters = infos.some(i => i.adapter);
    const showInstalled = hasAdapters || !!opts.downloadsLatest;
    const hasDownloads = infos.some(i => i.release.downloads > 0);
    const td = 'padding:3px 8px;border-bottom:1px solid rgba(127,127,127,.25);white-space:nowrap;';
    const th = `${td}text-align:left;font-weight:600;opacity:.8;`;
    const right = 'text-align:right;';
    const badge = (v, color) =>
        `<span style="display:inline-block;min-width:1.6em;padding:0 6px;border-radius:9px;text-align:center;color:#fff;background:${color};font-weight:600">${esc(v)}</span>`;
    const count = (v, color) => (v > 0 ? badge(v, color) : `<span style="color:${COLORS.muted}">0</span>`);
    const ciCell = ci => {
        const color = { success: COLORS.ok, failure: COLORS.bad, running: COLORS.info }[ci.status];
        const label = t[`ci_${ci.status}`] || ci.status;
        const title = ci.failed && ci.failed.length ? ` title="${esc(ci.failed.join(', '))}"` : '';
        const inner = color
            ? `<span${title} style="color:${color};font-weight:600">● ${esc(label)}</span>`
            : `<span style="color:${COLORS.muted}">${esc(label)}</span>`;
        return ci.url ? `<a href="${esc(ci.url)}" target="_blank" style="text-decoration:none">${inner}</a>` : inner;
    };

    const head = [
        `<th style="${th}">${t.repo}</th>`,
        `<th style="${th}${right}">${t.issues}</th>`,
        `<th style="${th}${right}">${t.pulls}</th>`,
        `<th style="${th}">${t.release}</th>`,
        hasDownloads ? `<th style="${th}${right}">${t.downloads}</th>` : '',
        `<th style="${th}">${t.ci}</th>`,
        hasAdapters ? `<th style="${th}${right}">${t.npm}</th>` : '',
        showInstalled ? `<th style="${th}${right}">${t.installed}</th>` : '',
        hasAdapters ? `<th style="${th}">${t.stable}</th>` : '',
        hasAdapters ? `<th style="${th}">${t.latest}</th>` : '',
    ].join('');

    // ⏳ with link to an open pull request in ioBroker.repositories for this target
    const prMark = (a, target) =>
        a && a.pr && a.pr.target === target
            ? ` <a href="${esc(a.pr.url)}" target="_blank" title="${esc(`${t.prOpen}: #${a.pr.number} ${a.pr.title}`)}" style="text-decoration:none">⏳</a>`
            : '';
    const stableCell = a => {
        if (!a) {
            return '';
        }
        // stable version older than npm version → highlight
        const color = a.stable && a.npm && a.stable !== a.npm ? COLORS.warn : 'inherit';
        const v = a.stable
            ? `<span style="color:${color}">${esc(a.stable)}</span>`
            : `<span style="color:${COLORS.muted}">–</span>`;
        return v + prMark(a, 'stable');
    };
    const latestCell = a => {
        if (!a || (a.inLatest !== true && a.inLatest !== false)) {
            return a ? `<span style="color:${COLORS.muted}">–</span>${prMark(a, 'latest')}` : '';
        }
        const v = a.inLatest
            ? `<span style="color:${COLORS.ok};font-weight:600">✓</span>`
            : `<span style="color:${COLORS.muted}">–</span>`;
        return v + prMark(a, 'latest');
    };

    // installations; without installation count optionally the downloads of the latest release (marked with ⬇)
    const installedCell = i => {
        if (i.adapter && typeof i.adapter.installed === 'number') {
            return fmt(i.adapter.installed, lang);
        }
        if (opts.downloadsLatest && i.release.version) {
            return `<span title="${esc(t.dlLatest)}" style="color:${COLORS.muted}">⬇ ${fmt(i.release.downloadsLatest || 0, lang)}</span>`;
        }
        return i.adapter ? '–' : '';
    };

    const rows = infos.map(i => {
        const a = i.adapter;
        const priv = i.private ? ` <span style="font-size:.8em;color:${COLORS.muted}">(${t.private})</span>` : '';
        const rel = i.release.version
            ? `${esc(i.release.version)} <span style="font-size:.8em;color:${COLORS.muted}">${date(i.release.date, lang)}</span>`
            : `<span style="color:${COLORS.muted}">–</span>`;
        return `<tr>${[
            `<td style="${td}"><a href="${esc(i.url)}" target="_blank" style="color:inherit;text-decoration:none;font-weight:600">${esc(i.name)}</a>${priv}</td>`,
            `<td style="${td}${right}">${count(i.issues, COLORS.warn)}</td>`,
            `<td style="${td}${right}">${count(i.pulls, COLORS.info)}</td>`,
            `<td style="${td}">${i.release.url ? `<a href="${esc(i.release.url)}" target="_blank" style="color:inherit;text-decoration:none">${rel}</a>` : rel}</td>`,
            hasDownloads ? `<td style="${td}${right}">${fmt(i.release.downloads, lang)}</td>` : '',
            `<td style="${td}">${ciCell(i.ci)}</td>`,
            hasAdapters ? `<td style="${td}${right}">${a ? fmt(a.npmWeek, lang) : ''}</td>` : '',
            showInstalled ? `<td style="${td}${right}">${installedCell(i)}</td>` : '',
            hasAdapters ? `<td style="${td}">${stableCell(a)}</td>` : '',
            hasAdapters ? `<td style="${td}">${latestCell(a)}</td>` : '',
        ].join('')}</tr>`;
    });

    const body = rows.length ? rows.join('') : `<tr><td style="${td}" colspan="10">${t.none}</td></tr>`;
    const time = opts.time
        ? `<div style="font-size:.75em;color:${COLORS.muted};margin-top:4px;text-align:right">${t.updated}: ${new Date(
              opts.time,
          ).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}</div>`
        : '';
    return `<div style="font-family:inherit;font-size:inherit"><table style="border-collapse:collapse;width:100%;color:inherit;font-size:inherit;font-family:inherit"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${time}</div>`;
}

module.exports = { summaryRows, summaryHtml, esc };
