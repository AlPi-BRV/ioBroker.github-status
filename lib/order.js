'use strict';

/**
 * Order of the repositories: first in the order of the table in the configuration,
 * repositories that are not in the table follow alphabetically.
 *
 * @param {any[]} repos repositories (with name)
 * @param {any[]} [list] table rows of the configuration (with repo)
 * @returns {any[]} sorted copy
 */
function sortByTable(repos, list) {
    const pos = new Map();
    (Array.isArray(list) ? list : []).forEach((r, i) => {
        const key = r && r.repo ? String(r.repo).trim().toLowerCase() : '';
        if (key && !pos.has(key)) {
            pos.set(key, i);
        }
    });
    return [...repos].sort((a, b) => {
        const pa = pos.get(a.name.toLowerCase());
        const pb = pos.get(b.name.toLowerCase());
        if (pa !== undefined && pb !== undefined) {
            return pa - pb;
        }
        if (pa !== undefined) {
            return -1;
        }
        if (pb !== undefined) {
            return 1;
        }
        return a.name.localeCompare(b.name);
    });
}

module.exports = { sortByTable };
