/*
 * Copyright (c) 2024, WSO2 LLC (http://www.wso2.org) All Rights Reserved.
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import Utils from "@support/utils";

describe("Try Out for subscription-disabled API", () => {
    const { publisher, developer, password } = Utils.getUserInfo();

    const apiVersion = '1.0.0';
    let apiName;
    let testApiId;

    it("Try Out modal skips subscribe step for DefaultSubscriptionless API", () => {
        cy.loginToPublisher(publisher, password);
        apiName = Utils.generateName();
        const apiContext = apiName;
        const payload = `{"name":"${apiName}","version":"${apiVersion}","context":"${apiContext}","policies":["DefaultSubscriptionless"],"endpointConfig":{"endpoint_type":"http","sandbox_endpoints":{"url":"https://lh"},"production_endpoints":{"url":"https://lh"}}}`;

        Utils.addAPI({ name: apiName, version: apiVersion, payload }).then((apiId) => {
            testApiId = apiId;
            Utils.publishAPI(apiId).then(() => {
                cy.logoutFromPublisher();
                cy.loginToDevportal(developer, password);
                cy.visit(`/devportal/apis/${apiId}/overview?tenant=carbon.super`);
                cy.get('button[aria-label="Try Out the API"]', { timeout: 30000 }).should('be.visible').click();
                cy.get('[role="status"]', { timeout: 15000 }).should('be.visible');
                cy.contains('API subscribed to DefaultApplication').should('not.exist');
                cy.contains('Getting ready to generate keys', { timeout: 30000 }).should('exist');
                cy.contains('Consumer key and secret', { timeout: 30000 }).should('exist');
                cy.get('button[aria-label="Go to Try Out page"]', { timeout: Cypress.env('largeTimeout') }).should('be.visible').click();
                cy.url({ timeout: Cypress.env('largeTimeout') }).should('include', '/api-console');
            });
        });
    });

    afterEach(() => {
        Utils.deleteAPI(testApiId);
    });
});
