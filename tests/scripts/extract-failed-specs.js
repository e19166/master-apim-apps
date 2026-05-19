#!/usr/bin/env node
/*
 * Prints the comma-separated specs that failed last cypress run, read from
 * cypress/failed-specs.txt (written by the after:run callback in
 * cypress.config.js). Empty stdout => no rerun needed. Used by tests/test.sh.
 */

const fs = require('fs');

const SOURCE = process.argv[2] || 'cypress/failed-specs.txt';

if (!fs.existsSync(SOURCE)) {
    // No file => nothing to retry.
    process.exit(0);
}

const contents = fs.readFileSync(SOURCE, 'utf8').trim();
if (contents) {
    process.stdout.write(contents);
}
