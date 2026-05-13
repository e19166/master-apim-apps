#!/usr/bin/env node
/*
 * Two-phase JSON-file shuffler that supports the pipeline-side rerun pass in
 * tests/test.sh.
 *
 * --phase pre-rerun
 *   1. Move every mochawesome_*.json from cypress/reports/html/.jsons/ into
 *      cypress/reports/html/.jsons-firstpass/ so the upcoming `cypress run
 *      --spec <failed>` invocation starts with an empty live directory and its
 *      own JSONs do not clobber the first-pass survivors.
 *   2. Within .jsons-firstpass/, delete the JSONs that correspond to specs
 *      which failed — those specs are about to be retried and the rerun's
 *      result will be authoritative.
 *
 * --phase post-rerun
 *   Copy every remaining .jsons-firstpass/*.json back into .jsons/ with a
 *   `first_` prefix to avoid filename collisions with the rerun's mochawesome
 *   output. The merge step then sees: (rerun results for failed specs) +
 *   (first-pass results for everything that did not fail).
 */

const fs = require('fs');
const path = require('path');

const JSONS_DIR = path.join('cypress', 'reports', 'html', '.jsons');
const STASH_DIR = path.join('cypress', 'reports', 'html', '.jsons-firstpass');

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function listJsons(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
}

function hasFailures(filePath) {
    try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return Boolean(parsed && parsed.stats && parsed.stats.failures > 0);
    } catch (e) {
        process.stderr.write(`prepare-rerun-jsons: could not parse ${filePath}: ${e.message}\n`);
        return false;
    }
}

function preRerun() {
    ensureDir(STASH_DIR);
    // Clear any leftover stash from a prior aborted run.
    for (const f of listJsons(STASH_DIR)) {
        fs.unlinkSync(path.join(STASH_DIR, f));
    }
    const files = listJsons(JSONS_DIR);
    for (const f of files) {
        fs.renameSync(path.join(JSONS_DIR, f), path.join(STASH_DIR, f));
    }
    // Drop the JSONs that represent failing specs — they're about to be retried.
    let removed = 0;
    for (const f of listJsons(STASH_DIR)) {
        const full = path.join(STASH_DIR, f);
        if (hasFailures(full)) {
            fs.unlinkSync(full);
            removed++;
        }
    }
    process.stdout.write(
        `prepare-rerun-jsons: stashed ${files.length} first-pass JSONs, ` +
        `dropped ${removed} failing-spec JSONs (will be replaced by rerun results)\n`
    );
}

function postRerun() {
    if (!fs.existsSync(STASH_DIR)) return;
    ensureDir(JSONS_DIR);
    let copied = 0;
    for (const f of listJsons(STASH_DIR)) {
        const target = path.join(JSONS_DIR, `first_${f}`);
        fs.renameSync(path.join(STASH_DIR, f), target);
        copied++;
    }
    // Stash dir is now empty; remove it for tidiness.
    try {
        fs.rmdirSync(STASH_DIR);
    } catch (_) {
        // Non-fatal if the directory is not empty for some reason.
    }
    process.stdout.write(
        `prepare-rerun-jsons: merged ${copied} first-pass survivor JSONs back into ${JSONS_DIR}\n`
    );
}

function main() {
    const phaseFlagIndex = process.argv.indexOf('--phase');
    const phase = phaseFlagIndex >= 0 ? process.argv[phaseFlagIndex + 1] : null;
    if (phase === 'pre-rerun') {
        preRerun();
    } else if (phase === 'post-rerun') {
        postRerun();
    } else {
        process.stderr.write('Usage: prepare-rerun-jsons.js --phase pre-rerun|post-rerun\n');
        process.exit(2);
    }
}

main();
