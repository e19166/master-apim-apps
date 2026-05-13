#!/usr/bin/env node
/*
 * Prints the comma-separated list of spec files that failed in the most recent
 * cypress run. Source of truth is cypress/failed-specs.txt, written by the
 * after:run callback registered in cypress.config.js (see setupNodeEvents).
 * Empty stdout means "no failures, no rerun needed". Used by tests/test.sh to
 * drive the pipeline-side rerun pass for intermittent failures (013/03,05,06;
 * 022/00; devportal logout).
 *
 * Implementation note: an earlier version of this script scanned
 * cypress/reports/html/.jsons/*.json directly, but the cypress-mochawesome-reporter
 * plugin's after:run hook removes that directory before this script can run.
 * The cypress after:run callback receives the run results in-process and is
 * therefore the only reliable place to capture the failure list.
 */

const fs = require('fs');

const SOURCE = process.argv[2] || 'cypress/failed-specs.txt';

if (!fs.existsSync(SOURCE)) {
    // No file => no failures captured (or cypress never ran). Either way,
    // there is nothing to retry.
    process.exit(0);
}

const contents = fs.readFileSync(SOURCE, 'utf8').trim();
if (contents) {
    process.stdout.write(contents);
}
