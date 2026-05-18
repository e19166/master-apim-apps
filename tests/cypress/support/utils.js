import { ADJECTIVES, NOUNS } from "./mockData/names-const"

export default class Utils {
    static getRandomRange(min = 0, max = 20) {
        return Math.round(Math.random() * (max - min) + min);
    }
    static getRandomDate(res = 1000) {
        return Math.floor(Date.now() / res);

    }
    static getRandomString(length = 8) {
        return Math.random().toString(36).substring(4).substring(0, length);
    }

    static getAppOrigin() {
        return Cypress.config().baseUrl;
    }

    static capFirst(string) {
        return string.charAt(0).toUpperCase() + string.slice(1);
    }

    static generateName() {
        return (
            ADJECTIVES[Utils.getRandomRange(0, ADJECTIVES.length + 1)] +
            "-" +
            NOUNS[Utils.getRandomRange(0, NOUNS.length + 1)]
        )
    }
    static getApiToken() {
        return new Cypress.Promise((resolve, reject) => {
            cy.getCookie('WSO2_AM_TOKEN_1_Default').then((cookieP1) => {
                cy.getCookie('AM_ACC_TOKEN_DEFAULT_P2').then((cookieP2) => {
                    if (!cookieP1?.value || !cookieP2?.value) {
                        reject('Error while extracting token: required auth cookies are missing.');
                        return;
                    }
                    resolve(`${cookieP1.value}${cookieP2.value}`);
                });
            });
        })
    }

    static addAPIfromSwagger(data) {
        let { type, name, version, context, payload } = data;
        type = type || 'rest';
        name = name || Utils.generateName();
        context = context || name.replace(/[^A-Z0-9]/ig, "_");
        version = version || '1.0.0';

        const newPayload = payload || `{"name":"${name}","version":"${version}","context":"${context}","policies":["Unlimited"]}`;
        return new Cypress.Promise((resolve, reject) => {
            try {
                Utils.getApiToken()
                    .then((token) => {
                        const curl = `curl -k -X POST \
                        -H "Content-Type: application/json" \
                        -d '${newPayload}' \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis/import-openapi"`;
                        cy.exec(curl).then(result => {
                            const apiId = JSON.parse(result.stdout);
                            resolve(apiId.id);
                        })
                    })
            } catch (e) {
                reject('Error while creating api');
            }
        })
    };

    static addAPI(data) {
        let { type, name, version, context, payload } = data;
        type = type || 'rest';
        name = name || Utils.generateName();
        context = context || name.replace(/[^A-Z0-9]/ig, "_");
        version = version || '1.0.0';

        const newPayload = payload || `{"name":"${name}","version":"${version}","context":"${context}","policies":["Unlimited"]}`;
        return new Cypress.Promise((resolve, reject) => {
            try {
                Utils.getApiToken()
                    .then((token) => {
                        const curl = `curl -k -X POST \
                        -H "Content-Type: application/json" \
                        -d '${newPayload}' \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis"`;
                        cy.exec(curl).then(result => {
                            cy.log(result.stdout);
                            cy.log(result.stderr);
                            const apiId = JSON.parse(result.stdout);
                            resolve(apiId.id);
                        })
                    })
            } catch (e) {
                reject('Error while creating api');
            }
        })
    };

    static addAPIWithEndpoints(data) {
        let { type, name, version, context, endpoint } = data;
        type = type || 'rest';
        name = name || Utils.generateName();
        context = context || name.replace(/[^A-Z0-9]/ig, "_");
        version = version || '1.0.0';
        endpoint = endpoint || 'https://lh';
        const newPayload = `{"name":"${name}","version":"${version}","context":"${context}","policies":["Unlimited"], "endpointConfig":{"endpoint_type":"http","sandbox_endpoints":{"url":"${endpoint}"},"production_endpoints":{"url":"${endpoint}"}}}`;
        return Utils.addAPI({ ...data, payload: newPayload });
    }

    static publishAPI(apiId) {
        return new Cypress.Promise((resolve, reject) => {
            try {
                Utils.getApiToken()
                    .then((token) => {
                        const curl = `curl -k -X POST \
                        -H "Content-Type: application/json" \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis/change-lifecycle?action=Publish&apiId=${apiId}"`;
                        cy.exec(curl).then(result => {
                            resolve(result.stdout);
                        })
                    })
            } catch (e) {
                reject('Error while publishing api');
            }
        })
    }

    static addRevision(apiId) {
        const payload = `{"description":""}`;

        return new Cypress.Promise((resolve, reject) => {
            try {
                Utils.getApiToken()
                    .then((token) => {
                        const curl = `curl -k -X POST \
                        -H "Content-Type: application/json" \
                        -d '${payload}' \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis/${apiId}/revisions"`;
                        cy.exec(curl).then(result => {
                            var resultJSON = JSON.parse(result.stdout);
                            cy.log(resultJSON);
                            resolve(resultJSON.id);
                        })
                    })
            } catch (e) {
                reject('Error while publishing api');
            }
        })
    }

    static deployRevision(apiId, revisionId) {
        // Derive the vhost from CYPRESS_BASE_URL so the payload matches the
        // gateway environment's actual vhost. The Default env's vhost is computed
        // from `[server] hostname` in deployment.toml — when Jenkins agents bind
        // to $PRIVATE_IP the vhost becomes the IP, not "localhost", and a literal
        // "localhost" payload silently fails to bind, leaving endpointURLs empty
        // (which in turn hides the WSDL widget and #swagger-download-btn on SOAP
        // API devportal pages).
        const vhost = new URL(Cypress.config('baseUrl')).hostname;
        const payload = `[{"name": "Default", "vhost": "${vhost}", "displayOnDevportal": true}]`;

        return new Cypress.Promise((resolve, reject) => {
            try {
                Utils.getApiToken()
                    .then((token) => {
                        const curl = `curl -k -X POST \
                        -H "Content-Type: application/json" \
                        -d '${payload}' \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis/${apiId}/deploy-revision?revisionId=${revisionId}"`;
                        cy.exec(curl).then(result => {
                            resolve(result.stdout);
                        })
                    })
            } catch (e) {
                reject('Error while publishing api');
            }
        })
    }



    static deleteAPI(apiId) {
        // Skip the cleanup if the test never captured an id (attempt 1 of a retry
        // can leave testApiID undefined). The previous implementation wrapped the
        // cy chain in a hand-rolled Cypress.Promise and double-settled, which made
        // Mocha's `done` callback fire twice and surfaced as the 005/02 phantom
        // `after each` failure observed in Runs 28–32.
        if (!apiId) return;
        Cypress.on('uncaught:exception', () => false);
        return Utils.getApiToken().then((token) => {
            const curl = `curl -k -X DELETE \
                        -H "Content-Type: application/json" \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/apis/${apiId}"`;
            return cy.exec(curl, { failOnNonZeroExit: false });
        });
    }

    static deleteAPIProduct(productId) {
        if (!productId) return;
        Cypress.on('uncaught:exception', () => false);
        return Utils.getApiToken().then((token) => {
            const curl = `curl -k -X DELETE \
                        -H "Content-Type: application/json" \
                        -H "Authorization: Bearer ${token}"  "${Cypress.config().baseUrl}/api/am/publisher/v4/api-products/${productId}"`;
            return cy.exec(curl, { failOnNonZeroExit: false });
        });
    }

    static cleanupProductAndApi(productName, apiName) {
        // Build #47 root cause fix: a 013-api-product attempt that fails after
        // creating the API + API Product leaves both behind — afterEach's plain
        // deleteAPI(testApiID) cannot remove the API (APIM blocks deletion while
        // a Product references its resources) and testApiID is usually undefined
        // on the failing attempt anyway. Clean up by NAME, Product first then API,
        // independent of where the test failed or whether an id was captured.
        if (!productName && !apiName) return;
        Cypress.on('uncaught:exception', () => false);
        return Utils.getApiToken().then((token) => {
            const base = `${Cypress.config().baseUrl}/api/am/publisher/v4`;
            const auth = `-H "Authorization: Bearer ${token}"`;
            const deleteAllMatching = (listUrl, path) =>
                cy.exec(`curl -k -s ${auth} "${listUrl}"`, { failOnNonZeroExit: false }).then((res) => {
                    let ids = [];
                    try {
                        ids = (JSON.parse(res.stdout).list || []).map((x) => x.id).filter(Boolean);
                    } catch (e) {
                        // empty/non-JSON body — nothing to delete
                    }
                    const cmd = ids
                        .map((id) => `curl -k -s -o /dev/null -X DELETE ${auth} "${base}/${path}/${id}"`)
                        .join(' ; ') || 'true';
                    return cy.exec(cmd, { failOnNonZeroExit: false });
                });
            // Products must be deleted before the API: APIM refuses to delete an
            // API whose resources are bound to an API Product.
            return deleteAllMatching(
                `${base}/api-products?query=${encodeURIComponent(productName || '')}&limit=50`, 'api-products'
            ).then(() => deleteAllMatching(
                `${base}/apis?query=${encodeURIComponent('name:' + (apiName || ''))}&limit=50`, 'apis'
            ));
        });
    }

    static purgePetstoreArtifacts() {
        // Build #57 root cause fix. petstore-v3.json declares OAuth2 scopes
        // read:pets / write:pets; APIM registers them as LOCAL scopes on the
        // imported API. A second petstore import while another API still owns
        // those scopes fails with 400 "Scope already assigned locally by
        // another API". The scope-holding API survives because its deletion is
        // blocked while an API Product references its resources (or it's a
        // 004/07 leftover). Purge ALL petstore artifacts tenant-wide before
        // each attempt: API Products first (they block API deletion), then the
        // petstore APIs (which frees read:pets / write:pets). Stable handles
        // that survive the per-attempt random suffix:
        //   products -> name starts with 'prodpstest'
        //   apis     -> name starts with 'apipstest' (013 specs override name)
        //               or 'SwaggerPetstore' (004/07 keeps the petstore title)
        Cypress.on('uncaught:exception', () => false);
        return Utils.getApiToken().then((token) => {
            const base = `${Cypress.config().baseUrl}/api/am/publisher/v4`;
            const auth = `-H "Authorization: Bearer ${token}"`;
            const delMatching = (path, query, prefixes) =>
                cy.exec(`curl -k -s ${auth} "${base}/${path}?query=${encodeURIComponent(query)}&limit=50"`, { failOnNonZeroExit: false })
                    .then((res) => {
                        let ids = [];
                        try {
                            ids = (JSON.parse(res.stdout).list || [])
                                .filter((x) => prefixes.some((p) => (x.name || '').startsWith(p)))
                                .map((x) => x.id)
                                .filter(Boolean);
                        } catch (e) {
                            // empty/non-JSON body — nothing to delete
                        }
                        const cmd = ids
                            .map((id) => `curl -k -s -o /dev/null -X DELETE ${auth} "${base}/${path}/${id}"`)
                            .join(' ; ') || 'true';
                        return cy.exec(cmd, { failOnNonZeroExit: false });
                    });
            // Products first: APIM refuses to delete an API whose resources are
            // bound to an API Product.
            return delMatching('api-products', 'prodpstest', ['prodpstest'])
                .then(() => delMatching('apis', 'name:apipstest', ['apipstest']))
                .then(() => delMatching('apis', 'name:SwaggerPetstore', ['SwaggerPetstore']));
        });
    }

    static purgeGatewayPolicies(nameFilter) {
        // Build #52 root cause fix: 022-gateway-policies hardcoded the mapping
        // name and had no teardown, so a failed attempt left "Global policy
        // mapping 1" deployed to the only gateway ("Default"). Subsequent runs
        // then saw the deploy dropdown render "No options" (Default already
        // taken) and timed out. Undeploy from every gateway, then DELETE — by
        // name when given (afterEach), or ALL mappings when not (suite before(),
        // to free "Default" even from orphans of older runs/the old hardcoded
        // name). Independent of where the test failed.
        Cypress.on('uncaught:exception', () => false);
        return Utils.getApiToken().then((token) => {
            const base = `${Cypress.config().baseUrl}/api/am/publisher/v4`;
            const auth = `-H "Authorization: Bearer ${token}"`;
            return cy.exec(`curl -k -s ${auth} "${base}/gateway-policies?limit=50&offset=0"`, { failOnNonZeroExit: false }).then((res) => {
                let mappings = [];
                try {
                    mappings = (JSON.parse(res.stdout).list || []).filter(Boolean);
                } catch (e) {
                    // empty/non-JSON body — nothing to purge
                }
                if (nameFilter) {
                    mappings = mappings.filter((m) => (m.displayName || m.name) === nameFilter);
                }
                const cmds = mappings.flatMap((m) => {
                    const labels = (m.appliedGatewayLabels || ['Default']);
                    // Undeploy from each gateway first: APIM blocks deleting a
                    // mapping that is still deployed. gatewayDeployment:false on
                    // the deploy endpoint is the undeploy operation.
                    const undeployBody = JSON.stringify(labels.map((l) => ({ gatewayLabel: l, gatewayDeployment: false })));
                    const undeploy = `curl -k -s -o /dev/null -X POST ${auth} -H "Content-Type: application/json" -d '${undeployBody}' "${base}/gateway-policies/${m.id}/deploy"`;
                    const del = `curl -k -s -o /dev/null -X DELETE ${auth} "${base}/gateway-policies/${m.id}"`;
                    return [undeploy, del];
                });
                return cy.exec(cmds.join(' ; ') || 'true', { failOnNonZeroExit: false });
            });
        });
    }

    static getUserInfo() {
        return {
            publisher: 'publisher',
            developer: 'developer',
            password: 'test123',
            carbonUsername: 'admin',
            carbonPassword: 'admin',
            tenantUser: 'tenantUser',
            tenant: 'wso2.com',
        }
    }

    static generateRandomNumber() {
        return Math.floor(Math.random() * (100000 - 1 + 1) + 1);
    }

    static getTenantUser(username, domain) {
        return `${username}@${domain}`;
    }
}
