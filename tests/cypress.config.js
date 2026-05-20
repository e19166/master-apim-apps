const { defineConfig } = require('cypress')
const fs = require('fs')

module.exports = defineConfig({
  chromeWebSecurity: false,
  // Timeouts dropped from 100000 to 30000 for the DS pipeline. A healthy
  // /publisher → /authenticationendpoint/login.do redirect resolves in <1s;
  // 30s leaves 30x slack. Builds 22/24 burned ~3.5h waiting 100s × N times on
  // a slow auth path — exceeding the pipeline's 4h ceiling and starving the
  // in-pod S3 uploader. Lower ceilings cap waste at ~62 min worst-case so
  // runs finish, screenshots upload, and the slowness is still visible as
  // failed specs. Stay on 100s elsewhere (e.g. support-9.3.194.x-full for
  // the all-in-one pipeline) until that environment is independently tuned.
  pageLoadTimeout: 30000,
  defaultCommandTimeout: 30000,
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
    // See pageLoadTimeout comment above — same rationale, same value.
    largeTimeout: 30000,
  },
  e2e: {
    setupNodeEvents(on, config) {
      require('cypress-mochawesome-reporter/plugin')(on)
      // Record failed specs for test.sh's rerun pass. Reads results in-memory
      // because the mochawesome plugin's after:run deletes the .jsons dir.
      on('after:run', (results) => {
        if (!results || !Array.isArray(results.runs)) return;
        const failed = results.runs
          .filter((r) => r && r.stats && r.stats.failures > 0)
          .map((r) => r.spec && (r.spec.relative || r.spec.name))
          .filter(Boolean);
        try {
          fs.writeFileSync('cypress/failed-specs.txt', failed.join(','));
        } catch (e) {
          // Non-fatal: a missing file is treated as "no failures".
          console.error('Failed to write cypress/failed-specs.txt:', e.message);
        }
      });
      // Surface a message on the cypress-run stdout (Jenkins console);
      // cy.log only shows in the Runner UI.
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
