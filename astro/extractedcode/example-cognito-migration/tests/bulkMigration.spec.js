const { test, expect } = require('@playwright/test');
const { execFile } = require('node:child_process');
const { readFile } = require('node:fs/promises');

const FA_URL = 'http://localhost:9011';
const API_KEY = process.env.FA_API_KEY;
const APPLICATION_ID = process.env.FA_APPLICATION_ID;
const TENANT_ID = process.env.FA_TENANT_ID;
const FAKE_COGNITO_URL = process.env.FAKE_COGNITO_URL || 'http://localhost:3200';

const EXPECTED_USERS = [
  { email: 'bulk1@example.com', firstName: 'Bulk', lastName: 'One', verified: true, active: true, id: '11111111-2222-4333-8444-555555555555', mobilePhone: '+15550001111', birthDate: '1990-01-15' },
  { email: 'bulk2@example.com', firstName: 'Bulk', lastName: 'Two', verified: false, active: true, id: null },
  { email: 'bulk3@example.com', firstName: 'Bulk', lastName: 'Three', verified: false, active: false, id: '33333333-4444-4555-8666-777777777777' },
];

function runImport() {
  return new Promise((resolve) => {
    execFile('node', ['/bulk/import.mjs'], {
      cwd: '/work',
      env: {
        ...process.env,
        COGNITO_ENDPOINT: FAKE_COGNITO_URL,
        AWS_ACCESS_KEY_ID: process.env.FAKE_AWS_ACCESS_KEY_ID,
        AWS_SECRET_ACCESS_KEY: process.env.FAKE_AWS_SECRET_ACCESS_KEY,
        USER_POOL_ID: process.env.FAKE_USER_POOL_ID,
      },
    }, (error, stdout, stderr) => resolve({ error, stdout, stderr }));
  });
}

test('bulk import exports, converts, and imports every user', async () => {
  const { error, stdout, stderr } = await runImport();
  expect(`${stdout}\n${stderr}`).toContain('Exported 3 users');
  expect(`${stdout}\n${stderr}`).toContain('Imported 3 users');
  expect(error, stderr).toBeNull();

  const users = (JSON.parse(await readFile('/work/users.json', 'utf8'))).users;
  expect(users).toHaveLength(3);
  // A non-UUID Cognito sub gets a random UUID as the FusionAuth id.
  expect(users[1].id).not.toBe('not-a-uuid');
  expect(users[1].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  // A disabled Cognito user imports as inactive.
  expect(users[2].active).toBe(false);
});

test('imported users exist in FusionAuth', async ({ request }) => {
  for (const expected of EXPECTED_USERS) {
    const found = await request.get(`${FA_URL}/api/user?email=${expected.email}`, {
      headers: { Authorization: API_KEY },
    });
    expect(found.status()).toBe(200, await found.text());
    const user = (await found.json()).user;
    expect(user.email).toBe(expected.email);
    expect(user.username).toBe(expected.email);
    expect(user.firstName).toBe(expected.firstName);
    expect(user.lastName).toBe(expected.lastName);
    expect(user.verified).toBe(expected.verified);
    expect(user.active).toBe(expected.active);
    expect(user.tenantId).toBe(TENANT_ID);
    expect(user.data.migratedFrom).toBe('cognito');
    expect(user.registrations[0].applicationId).toBe(APPLICATION_ID);
    if (expected.id) {
      expect(user.id).toBe(expected.id);
    }
    if (expected.mobilePhone) {
      expect(user.mobilePhone).toBe(expected.mobilePhone);
    }
    if (expected.birthDate) {
      expect(user.birthDate).toBe(expected.birthDate);
    }
  }
});

test('import paginates through ListUsers', async ({ request }) => {
  const calls = await request.get(`${FAKE_COGNITO_URL}/__calls`);
  expect(calls.status()).toBe(200);
  expect((await calls.json()).listUsersCalls).toBeGreaterThanOrEqual(2);
});
