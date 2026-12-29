import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';

const apiUrl = process.env.RESTORE_API_URL;
const anonKey = process.env.RESTORE_ANON_KEY;
const fixturePath = process.env.AUTH_RESTORE_FIXTURE_FILE;
for (const [name, value] of Object.entries({ RESTORE_API_URL: apiUrl, RESTORE_ANON_KEY: anonKey, AUTH_RESTORE_FIXTURE_FILE: fixturePath })) {
  if (!value) throw new Error('Missing required environment variable: ' + name);
}
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));

async function request(path, { method = 'GET', bearer, body } = {}) {
  const headers = { apikey: anonKey };
  if (bearer) headers.authorization = 'Bearer ' + bearer;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(apiUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  return { response, data };
}

function decodeBase32(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = value.toUpperCase().replace(/=+$/g, '');
  let bits = '';
  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('Restored TOTP secret is not valid Base32.');
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) {
    bytes.push(parseInt(bits.slice(offset, offset + 8), 2));
  }
  return Buffer.from(bytes);
}

function totpCode(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const refreshed = await request('/auth/v1/token?grant_type=refresh_token', {
  method: 'POST',
  body: { refresh_token: fixture.refreshToken },
});
assert(refreshed.response.ok && refreshed.data?.user?.id === fixture.userId && refreshed.data?.access_token,
  'Restored source refresh token was not accepted by GoTrue (HTTP ' + refreshed.response.status + ').');
process.stdout.write('PASS: GoTrue accepted a pre-backup refresh token after clean-target restore.\n');

const login = await request('/auth/v1/token?grant_type=password', {
  method: 'POST',
  body: { email: fixture.email, password: fixture.password },
});
assert(login.response.ok && login.data?.user?.id === fixture.userId && login.data?.access_token,
  'Restored password hash did not authenticate through GoTrue (HTTP ' + login.response.status + ').');
process.stdout.write('PASS: GoTrue authenticated the restored user using the restored password hash.\n');

const challenge = await request('/auth/v1/factors/' + fixture.factorId + '/challenge', {
  method: 'POST',
  bearer: login.data.access_token,
  body: {},
});
assert(challenge.response.ok && challenge.data?.id,
  'GoTrue could not challenge the restored TOTP factor (HTTP ' + challenge.response.status + ').');

const verify = await request('/auth/v1/factors/' + fixture.factorId + '/verify', {
  method: 'POST',
  bearer: login.data.access_token,
  body: { challenge_id: challenge.data.id, code: totpCode(fixture.totpSecret) },
});
assert(verify.response.ok && verify.data?.access_token,
  'GoTrue could not verify the restored TOTP factor (HTTP ' + verify.response.status + ').');
const claims = JSON.parse(Buffer.from(verify.data.access_token.split('.')[1], 'base64url').toString('utf8'));
assert(claims.sub === fixture.userId && claims.aal === 'aal2',
  'Restored MFA verification did not issue an aal2 JWT for the restored user.');
process.stdout.write('PASS: GoTrue challenged and verified the restored TOTP factor, issuing an aal2 JWT.\n');

const adminGrant = await request('/rest/v1/admin_users?select=user_id&user_id=eq.' + encodeURIComponent(fixture.userId), {
  bearer: verify.data.access_token,
});
assert(adminGrant.response.ok && Array.isArray(adminGrant.data)
  && adminGrant.data.length === 1 && adminGrant.data[0].user_id === fixture.userId,
  'PostgREST did not authorize the restored administrator row using the newly issued JWT (HTTP ' + adminGrant.response.status + ').');
process.stdout.write('PASS: PostgREST served the restored administrator membership under the restored user's aal2 JWT.\n');
