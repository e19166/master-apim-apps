#!/usr/bin/env node
/*
 * Scans cypress-mochawesome-reporter JSON output and prints the comma-separated
 * list of spec files whose run contained one or more failing tests. Empty output
 * means "no failures, no rerun needed". Used by tests/test.sh to drive the
 * pipeline-side rerun pass for intermittent failures (013/03,05,06; 022/00;
 * devportal logout).
 */

const fs = require('fs');
const path = require('path');

const REPORTS_DIR = process.argv[2] || 'cypress/reports/html/.jsons';

function specPathFromResult(result) {
    const raw = result && (result.fullFile || result.file);
    if (!raw) return null;
    // Cypress --spec accepts paths relative to the tests/ working directory.
    // Normalise absolute paths down to "cypress/e2e/..." so the rerun invocation
    // works regardless of where mochawesome wrote the absolute prefix from.
    const idx = raw.indexOf('cypress/e2e/');
    return idx >= 0 ? raw.slice(idx) : raw;
}

function main() {
    if (!fs.existsSync(REPORTS_DIR)) {
        process.exit(0);
    }
    const failed = new Set();
    const entries = fs.readdirSync(REPORTS_DIR).filter((f) => f.endsWith('.json'));
    for (const name of entries) {
        const full = path.join(REPORTS_DIR, name);
        let parsed;
        try {
            parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        } catch (e) {
            process.stderr.write(`extract-failed-specs: could not parse ${full}: ${e.message}\n`);
            continue;
        }
        const failures = parsed && parsed.stats && parsed.stats.failures;
        if (!failures || failures <= 0) continue;
        const spec = specPathFromResult(parsed.results && parsed.results[0]);
        if (spec) failed.add(spec);
    }
    if (failed.size > 0) {
        process.stdout.write(Array.from(failed).join(','));
    }
}

main();
