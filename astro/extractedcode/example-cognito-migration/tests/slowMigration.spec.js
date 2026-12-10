const { test, expect } = require('@playwright/test');
const crypto = require('crypto');

// Any verifier works here. The test asserts the login redirect, never the token exchange.
const CODE_CHALLENGE = crypto.createHash('sha256').update('migration-spec-verifier').digest('base64url');

const FA_URL = 'http://localhost:9011';
const API_KEY = process.env.FA_API_KEY;
const APPLICATION_ID = process.env.FA_APPLICATION_ID;
const TENANT_ID = process.env.FA_TENANT_ID;
const FAKE_URL = `http://localhost:${process.env.FAKE_PORT || '3100'}/`;
const FAKE_CONNECTOR_URL = process.env.FAKE_CONNECTOR_URL || FAKE_URL;
const FAKE_AUTH_HEADER = process.env.FAKE_AUTH_HEADER;
const FAKE_LOGIN_ID = process.env.FAKE_LOGIN_ID;
const FAKE_PASSWORD = process.env.FAKE_PASSWORD;

function trackPageDiagnostics(page) {
  const consoleMessages = [];
  const pageErrors = [];
  page.on('console', msg => { consoleMessages.push(`[${msg.type()}] ${msg.text()}`); });
  page.on('pageerror', err => { pageErrors.push(err.message); });
  return async () => {
    console.log('\n=== DEBUG INFO ===');
    console.log('Page URL:', page.url());
    try {
      console.log('Page HTML:', await page.content());
    }
    catch (contentError) {
      console.log('Page HTML: <unavailable, page/context already closed>', contentError.message);
    }
    console.log('\nConsole messages:', consoleMessages);
    console.log('\nPage errors:', pageErrors);
    console.log('=== END DEBUG ===\n');
  };
}

test('fake Lambda answers like the AWS Web Function', async ({ request }) => {
  const good = await request.post(FAKE_URL, {
    headers: { Authorization: FAKE_AUTH_HEADER, 'Content-Type': 'application/json' },
    data: { loginId: FAKE_LOGIN_ID, password: FAKE_PASSWORD },
  });
  expect(good.status()).toBe(200);
  const user = (await good.json()).user;
  expect(user.email).toBe(FAKE_LOGIN_ID);
  expect(user.registrations[0].applicationId).toBe(APPLICATION_ID);

  const bad = await request.post(FAKE_URL, {
    headers: { 'Content-Type': 'application/json' },
    data: {},
  });
  expect(bad.status()).toBe(401);
});

test('create Connector and put its policy first', async ({ request }) => {
  const created = await request.post(`${FA_URL}/api/connector`, {
    headers: { Authorization: API_KEY },
    data: {
      connector: {
        name: 'Cognito migration test',
        type: 'Generic',
        authenticationURL: FAKE_CONNECTOR_URL,
        connectTimeout: 1000,
        readTimeout: 2000,
        headers: { Authorization: FAKE_AUTH_HEADER },
      },
    },
  });
  expect(created.status()).toBe(200, await created.text());
  const connectorId = (await created.json()).connector.id;
  const policy = await request.patch(`${FA_URL}/api/tenant/${TENANT_ID}`, {
    headers: { Authorization: API_KEY },
    data: {
      tenant: {
        connectorPolicies: [{ connectorId, domains: ['*'], migrate: true }],
      },
    },
  });
  expect(policy.status()).toBe(200);

  const app = await request.patch(`${FA_URL}/api/application/${APPLICATION_ID}`, {
    headers: { Authorization: API_KEY },
    data: {
      application: {
        oauthConfiguration: { authorizedRedirectURLs: ['https://example.com'] },
      },
    },
  });
  expect(app.status()).toBe(200);
});

test('Cognito test user migrates on first login', async ({ page, request }) => {
  const dumpDiagnostics = trackPageDiagnostics(page);
  try {
    await page.goto(`${FA_URL}/oauth2/authorize?client_id=${APPLICATION_ID}&response_type=code&redirect_uri=https://example.com&code_challenge=${CODE_CHALLENGE}&code_challenge_method=S256`);
    await page.waitForURL(/localhost:9011/, { timeout: 15000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 });
    await page.getByLabel('Login').fill(FAKE_LOGIN_ID);
    await page.getByLabel('Password').fill(FAKE_PASSWORD);
    await page.getByRole('button', { name: 'Submit' }).click();
    await page.waitForURL(/example\.com\/\?code=/, { timeout: 15000 });
    expect(page.url()).toContain('userState=Authenticated');
  }
  catch (error) {
    await dumpDiagnostics();
    throw error;
  }
  const found = await request.get(`${FA_URL}/api/user?email=${FAKE_LOGIN_ID}`, {
    headers: { Authorization: API_KEY },
  });
  expect(found.status()).toBe(200);
  const user = (await found.json()).user;
  expect(user.email).toBe(FAKE_LOGIN_ID);
  expect(user.data.migratedFrom).toBe('cognito');
});
