/*
 * Copyright (c) 2023, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import Utils from "@support/utils";

describe("Gateway Policies", () => {

    const { carbonUsername, carbonPassword } = Utils.getUserInfo();
    // Per-attempt unique name (build #52): the spec hardcoded "Global policy
    // mapping 1" and had no teardown, so a failed attempt left it deployed to
    // the only gateway ("Default"); the next run's deploy dropdown then showed
    // "No options" and timed out. A fresh name per attempt + the purge below
    // break that cascade.
    let policyName;

    // beforeEach (not before): Cypress clears cookies/storage between retry
    // attempts (testIsolation), and a `before` hook does not re-run on retry —
    // so any first-attempt failure left every retry unauthenticated, redirecting
    // cy.visit to the IS login page and failing at `#outlined-required`
    // (build #46). Re-login per attempt, matching every other spec in this suite.
    beforeEach(function () {
        policyName = `${Utils.generateName()}-${Utils.generateRandomNumber()}`;
        cy.loginToPublisher(carbonUsername, carbonPassword);
        // Purge ALL gateway-policy mappings before each attempt. This frees the
        // "Default" gateway even from orphans left by a previous run or the old
        // hardcoded-name spec, so the deploy dropdown always has options.
        Utils.purgeGatewayPolicies();
    })

    afterEach(() => {
        Utils.purgeGatewayPolicies(policyName);
    })

    it("Global Policy Operations", () => {
        // Add policy mapping
        cy.visit(`publisher/global-policies/create`, { timeout: Cypress.env('largeTimeout') });
        // The create page is a route-split bundle — on LAN-IP transport the asset fetch
        // can finish after cy.visit() resolves but before React mounts the form. Without
        // a largeTimeout here the default 4s window expires before `#outlined-required`
        // appears, which is the failure seen in Run_21 (00-gateway-policy.cy.js:32).
        cy.get('#outlined-required', { timeout: Cypress.env('largeTimeout') }).click();
        cy.get('#outlined-required').type(policyName);
        cy.get('#outlined-multiline-static').click();
        cy.get('#outlined-multiline-static').type(`${policyName} description`);
        cy.get('#request-tab').click();
        const dataTransfer = new DataTransfer();
        cy.contains('Add Header', { timeout: Cypress.env('largeTimeout') }).trigger('dragstart', {
            dataTransfer
        });
        cy.contains('Drag and drop policies here').trigger('drop', {
            dataTransfer
        });
        cy.get('#headerName').click();
        cy.get('#headerName').type('RequestHeader');
        cy.get('#headerValue').click();
        cy.get('#headerValue').type('RequestHeaderValue');
        cy.get('[data-testid=policy-attached-details-save]').click();
        cy.get('[data-testid=policy-mapping-save-or-update-button]')
            .should('be.visible')
            .scrollIntoView()
            .click();
        cy.wait(2000);

        // deploy policy mapping to a gateway
        cy.intercept('GET', '**/v4/gateway-policies?offset=0').as('policyList');
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        // Wait for the list fetch so the table renders from fresh server state.
        // Build #46: clicking deploy before the post-save reconcile settled hit a
        // window where the UI re-fired POST /deploy for the already-deployed
        // policy, the server returned 400, and the Deploy button reverted to
        // Mui-disabled — causing element-cannot-be-interacted-with.
        cy.wait('@policyList', { timeout: Cypress.env('largeTimeout') });
        cy.get('td button') // Get all buttons within <td> elements
            .first() // Select the first button found
            .click();
        cy.get('#multi-select').should('exist').should('be.visible');
        cy.get('#multi-select').click();
        // Scope the gateway selection to the open dropdown popup. A bare
        // cy.contains('Default') can match a "Default" deployed-gateway chip
        // already rendered in a table row instead of the dropdown option. The
        // option is guaranteed present now that purgeGatewayPolicies() freed the
        // "Default" gateway in beforeEach (build #52: it showed "No options"
        // because an orphaned policy still held Default).
        cy.get('[role=listbox]').contains('Default').click();
        // Assert the Deploy button is genuinely enabled before clicking. Cypress
        // retries this chain for defaultCommandTimeout, riding out the brief
        // 400 -> disabled flicker. No {force:true}: forcing the click would send
        // a no-op the React disabled handler ignores and reproduce build #46.
        cy.get('[data-testid=policy-mapping-deploy-button]')
            .should('not.have.class', 'Mui-disabled')
            .should('be.enabled')
            .click();
        cy.get('[data-testid=deploy-to-gateway-button]', { timeout: Cypress.env('largeTimeout') }).click();

        // update policy mapping
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        cy.get('[data-testid=policy-mapping-edit-button]').click({force : true});
        cy.wait(10000);
        cy.get('[data-testid=drop-policy-zone-request]').within(() => {
            cy.contains('div', 'AH').click();
        });
        cy.get('#headerValue', { timeout: Cypress.env('largeTimeout') }).click();
        cy.get('[data-testid=policy-attached-details-save]').should('be.disabled');
        const newText = 'RequestHeaderValueNew';
        cy.get('#headerValue').clear().type(newText).should('have.value', newText);
        cy.get('[data-testid=policy-attached-details-save]').should('not.be.disabled');
        cy.get('[data-testid=policy-attached-details-save]').click();
        cy.get('[data-testid=policy-mapping-save-or-update-button]')
            .should('be.visible')
            .scrollIntoView()
            .click();
        cy.wait(2000);
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        cy.get('[data-testid=policy-mapping-edit-button]').click({force : true});
        cy.wait(10000);
        cy.get('[data-testid=drop-policy-zone-request]').within(() => {
            cy.contains('div', 'AH').click();
        });
        cy.get('#headerValue', { timeout: Cypress.env('largeTimeout') }).click();
        cy.get('#headerValue').should('have.value', newText);


        // undeploy policy mapping
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        const gateway = 'Default';
        cy.get(`#gateway-chip-${gateway} svg[class*=MuiChip-deleteIcon]`)
            .should('be.visible')
            .click();
        cy.get('[data-testid=undeploy-from-gateway-button]', { timeout: Cypress.env('largeTimeout') })
            .should('be.visible')
            .click();
        cy.contains('Policy undeployed successfully').should('be.visible');

        //Successful deletion of policy mapping
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        cy.get('[data-testid=policy-mapping-delete-button]').click();
        cy.get('[data-testid=policy-mapping-delete-confirmation-button]', { timeout: Cypress.env('largeTimeout') }).click();
        cy.contains('Policy deleted successfully').should('be.visible');
        cy.visit(`publisher/global-policies`, { timeout: Cypress.env('largeTimeout') });
        cy.contains(policyName).should('not.exist');

        cy.logoutFromPublisher();
    });
})
