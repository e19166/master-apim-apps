const { defineConfig } = require('cypress')
const fs = require('fs')

module.exports = defineConfig({
  chromeWebSecurity: false,
  pageLoadTimeout: 100000,
  defaultCommandTimeout: 100000,
  screenshotsFolder: 'cypress/screenshots',
  screenshotOnRunFailure: true,
  reporter: 'cypress-multi-reporters',
  reporterOptions: {
    inlineAssets: true,
    reporterEnabled: 'cypress-mochawesome-reporter, mocha-junit-reporter',
    mochaJunitReporterReporterOptions: {
      mochaFile: 'cypress/reports/junit/results-[hash].xml',
    },
    cypressMochawesomeReporterReporterOptions: {
      charts: true,
      reportPageTitle: 'custom-title',
    },
  },
  video: false,
  scrollBehavior: 'nearest',
  retries: {
    runMode: 1,
    openMode: 0,
  },
  env: {
    largeTimeout: 100000,
  },
  e2e: {
    setupNodeEvents(on, config) {
      require('cypress-mochawesome-reporter/plugin')(on)
      // Capture which specs failed in this run, before the mochawesome plugin's
      // own after:run hook deletes cypress/reports/html/.jsons/. tests/test.sh
      // reads this file to decide whether to fire a rerun pass on failed specs.
      // Cypress supports multiple after:run handlers; this one runs alongside
      // the mochawesome plugin's HTML generator without interfering.
      on('after:run', (results) => {
        if (!results || !Array.isArray(results.runs)) return;
        const failed = results.runs
          .filter((r) => r && r.stats && r.stats.failures > 0)
          .map((r) => r.spec && (r.spec.relative || r.spec.name))
          .filter(Boolean);
        try {
          fs.writeFileSync('cypress/failed-specs.txt', failed.join(','));
        } catch (e) {
          // Non-fatal: extract-failed-specs.js treats a missing file as
          // "no failures" and skips the rerun pass.
          console.error('Failed to write cypress/failed-specs.txt:', e.message);
        }
      });
      // Print a message to the cypress-run stdout (the Jenkins pipeline
      // console). cy.log only shows in the Runner UI/screenshots, so a node
      // task is the only way to surface things like a failing API response
      // body in the build log.
      on('task', {
        log(message) {
          console.log(message)
          return null
        },
      })
      require('./cypress/plugins/index.js')(on, config)
      return config
    },
    specPattern: 'cypress/e2e/**/*.cy.{js,jsx,ts,tsx}',
    excludeSpecPattern: [
      '**/externalDevPortals/**/*.cy.js',
      '**/06-solace-broker-integration.cy.js',
      '**/*.cy.skip.js',
    ],
    baseUrl: 'https://localhost:9443',
  },
})
