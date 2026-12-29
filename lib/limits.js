'use strict';

/*
 * Rate limit without token and explanations for rejected tokens.
 */

const LIMIT_NO_TOKEN = 60; // requests per hour that GitHub allows without token
const USABLE_NO_TOKEN = 50; // planned requests per hour, the rest is reserve (e.g. for "Load repositories")
const REQUESTS_FIXED = 3; // user/organisation, repository list, pull requests of ioBroker.repositories
const REQUESTS_PER_REPO = 3; // issues/PRs, releases, workflow runs
const MIN_INTERVAL_NO_TOKEN = 15; // minutes
const MIN_INTERVAL = 5; // minutes
const MAX_INTERVAL = 1440; // minutes
const MIN_TIMEOUT = 3; // seconds
const MAX_TIMEOUT = 120; // seconds
const MAX_DELAY = 2147483647; // ms, longest delay of a timer

/**
 * Number from the configuration within its limits.
 *
 * @param {any} value configured value
 * @param {number} def default for missing or invalid values
 * @param {number} min lower limit
 * @param {number} max upper limit
 * @returns {number} valid number
 */
function limited(value, def, min, max) {
    const n = Number(value);
    return Math.min(Math.max(Number.isFinite(n) && n > 0 ? n : def, min), max);
}

/**
 * @param {number} count number of repositories
 * @returns {number} requests of one update
 */
function requestsPerUpdate(count) {
    return REQUESTS_FIXED + count * REQUESTS_PER_REPO;
}

/**
 * Shortest interval without token so that the updates stay within the limit.
 *
 * @param {number} count number of repositories
 * @returns {number} minutes
 */
function minIntervalNoToken(count) {
    const needed = requestsPerUpdate(count);
    const perHour = Math.floor(USABLE_NO_TOKEN / needed);
    if (perHour >= 1) {
        return Math.max(MIN_INTERVAL_NO_TOKEN, Math.ceil(60 / perHour));
    }
    return Math.ceil(needed / LIMIT_NO_TOKEN) * 60;
}

/**
 * What to do when GitHub rejects the token.
 *
 * @param {any} error error of the request
 * @param {string} [lang] 'de' or 'en'
 * @returns {string} hint, empty if the token is not the reason
 */
function tokenHint(error, lang) {
    const de = lang === 'de';
    if (!error || error.name !== 'HttpError') {
        return '';
    }
    if (error.status === 401) {
        return de
            ? 'Der Token ist ungültig oder abgelaufen. Bitte auf GitHub einen neuen anlegen und hier eintragen.'
            : 'The token is invalid or has expired. Please create a new one on GitHub and enter it in the configuration.';
    }
    if (error.status !== 403) {
        return '';
    }
    const days = /lifetime is greater than (\d+) days/i.exec(error.message);
    if (days) {
        return de
            ? `Die Organisation erlaubt nur Token mit höchstens ${days[1]} Tagen Laufzeit. Bitte auf GitHub die Laufzeit des Tokens verkürzen oder einen neuen anlegen.`
            : `The organisation only allows tokens with a lifetime of at most ${days[1]} days. Please shorten the lifetime of the token on GitHub or create a new one.`;
    }
    if (/forbids access via/i.test(error.message)) {
        return de
            ? 'Die Organisation erlaubt diese Art von Token nicht. Bitte einen anderen Token verwenden oder die Regeln der Organisation auf GitHub prüfen.'
            : 'The organisation does not allow this kind of token. Please use another token or check the rules of the organisation on GitHub.';
    }
    return '';
}

module.exports = {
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
};
