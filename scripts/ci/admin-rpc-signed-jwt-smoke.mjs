import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';

const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const serviceRoleKey = process.env.SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;

for (const [name, value] of Object.entries({ API_URL: apiUrl, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceRoleKey, DB_URL: dbUrl })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}

const functions = [
  ['admin_update_user_report', { p_report_id: null, p_status: null }],
  ['admin_update_listing_report', { p_report_id: null, p_status: null }],
  ['admin_review_listing_risk_flag', { p_flag_id: null, p_status: null, p_review_note: null }],
  ['admin_review_seller_verification', { p_request_id: null, p_status: null, p_admin_note: null }],
  ['admin_clear_seller_verification_document', { p_request_id: null, p_expected_document_path: null }],
  ['admin_record_report_evidence_view', { p_report_id: null }],
  ['admin_moderate_listing', { p_listing_id: null, p_status: null }],
  ['admin_update_support_ticket', { p_ticket_id: null, p_status: null, p_update_reply: null, p_admin_reply: null }],
  ['admin_record_user_warning', { p_report_id: null, p_notes: null }],
  ['admin_record_service_payment_review_note', { p_order_id: null, p_notes: null }],
];

const ids = { admin: null, reporter: null, target: null, report: randomUUID() };
const users = [];

function psql(sql) {
  const result = spawnSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-X', '-q'], {
    input: sql,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`Disposable PostgreSQL fixture operation failed (exit ${result.status}). ${(result.stderr || '').slice(0, 1200)}`);
  }
}

async function request(path, { method = 'GET', key = anonKey, bearer, body } = {}) {
  const headers = { apikey: key };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${apiUrl}${path}`, {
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

async function createUser(label) {
  const email = `gomarket-${label}-${randomUUID()}@example.invalid`;
  const password = `Gm!${randomBytes(24).toString('base64url')}9`;
  const { response, data } = await request('/auth/v1/admin/users', {
    method: 'POST',
    key: serviceRoleKey,
    bearer: serviceRoleKey,
    body: { email, password, email_confirm: true, user_metadata: { display_name: `CI ${label}` } },
  });
  if (!response.ok || !data?.id) {
    throw new Error(`Local Supabase Auth could not create the disposable ${label} user (HTTP ${response.status}).`);
  }
  const user = { id: data.id, email, password };
  users.push(user);
  return user;
}

async function login(user) {
  const { response, data } = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email: user.email, password: user.password },
  });
  if (!response.ok || !data?.access_token || data.user?.id !== user.id) {
    throw new Error(`Local Supabase Auth password login failed for the disposable test user (HTTP ${response.status}).`);
  }
  user.refreshToken = data.refresh_token;
  return data.access_token;
}

function decodeBase32(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = value.toUpperCase().replace(/=+$/g, '');
  let bits = '';
  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('The synthetic TOTP secret is not valid Base32.');
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) bytes.push(parseInt(bits.slice(offset, offset + 8), 2));
  return Buffer.from(bytes);
}

function totpCode(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

async function rpc(name, args, { key = anonKey, bearer } = {}) {
  return request(`/rest/v1/rpc/${name}`, { method: 'POST', key, bearer, body: args });
}

function assertDenied(result, label, allowNotFound = false) {
  const status = result.response.status;
  const allowed = status === 401 || status === 403 || (allowNotFound && status === 404);
  if (!allowed) {
    throw new Error(`${label}: expected an authorization denial, received HTTP ${status}.`);
  }
}

function assertAdminInputRejected(result, label) {
  if (result.response.status !== 400 && result.response.status !== 422) {
    throw new Error(`${label}: expected the authorized RPC to reach argument validation, received HTTP ${result.response.status}.`);
  }
}

const admin = await createUser('admin');
const reporter = await createUser('reporter');
const target = await createUser('target');
ids.admin = admin.id;
ids.reporter = reporter.id;
ids.target = target.id;

const adminToken = await login(admin);
const reporterToken = await login(reporter);

const mfaEnrollment = await request('/auth/v1/factors', {
  method: 'POST',
  bearer: adminToken,
  body: { factor_type: 'totp', friendly_name: 'GoMarket CLI dump smoke' },
});
if (!mfaEnrollment.response.ok || !mfaEnrollment.data?.id || !mfaEnrollment.data?.totp?.secret) {
  throw new Error(`Local Auth could not enroll a disposable TOTP factor for the CLI dump smoke (HTTP ${mfaEnrollment.response.status}).`);
}
const factorId = mfaEnrollment.data.id;
const factorChallenge = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', bearer: adminToken, body: {} });
if (!factorChallenge.response.ok || !factorChallenge.data?.id) throw new Error('Local Auth could not challenge the synthetic TOTP factor (HTTP ' + factorChallenge.response.status + ').');
const factorVerify = await request('/auth/v1/factors/' + factorId + '/verify', { method: 'POST', bearer: adminToken, body: { challenge_id: factorChallenge.data.id, code: totpCode(mfaEnrollment.data.totp.secret) } });
if (!factorVerify.response.ok || !factorVerify.data?.refresh_token) throw new Error('Local Auth could not verify the synthetic TOTP factor and issue a refreshed session (HTTP ' + factorVerify.response.status + ').');
admin.refreshToken = factorVerify.data.refresh_token;
const fixturePath = process.env.AUTH_RESTORE_FIXTURE_FILE;
if (!fixturePath) throw new Error('Missing AUTH_RESTORE_FIXTURE_FILE for the disposable Auth restore test.');
writeFileSync(fixturePath, JSON.stringify({ userId: admin.id, email: admin.email, password: admin.password, refreshToken: admin.refreshToken, factorId, totpSecret: mfaEnrollment.data.totp.secret }), { mode: 0o600 });
process.stdout.write('PASS: A synthetic TOTP MFA factor was enrolled, verified, and prepared for restore-runtime testing.\\n');

psql(`
  begin;
  insert into public.admin_users(user_id) values ('${ids.admin}'::uuid);
  select set_config('request.jwt.claim.sub', '${ids.reporter}', true);
  select set_config('request.jwt.claims', '{"sub":"${ids.reporter}","role":"authenticated"}', true);
  insert into public.user_reports(id, reporter_id, reported_user_id, reason, status)
  values ('${ids.report}'::uuid, '${ids.reporter}'::uuid, '${ids.target}'::uuid,
    'Disposable signed-JWT authorization smoke test', 'open');
  commit;
  notify pgrst, 'reload schema';
  select pg_sleep(2);
`);

for (const [name, args] of functions) {
  const result = await rpc(name, args, { bearer: adminToken });
  assertAdminInputRejected(result, `Administrator JWT on ${name}`);
}
process.stdout.write('PASS: Auth-issued administrator JWT reaches all 10 admin RPCs after membership validation.\n');

for (const [name, args] of functions) {
  const result = await rpc(name, args, { bearer: reporterToken });
  assertDenied(result, `Authenticated non-admin on ${name}`);
}
process.stdout.write('PASS: Auth-issued non-admin JWT is denied by all 10 admin RPCs.\n');

for (const [name, args] of functions) {
  const result = await rpc(name, args);
  assertDenied(result, `Anonymous caller on ${name}`, true);
}
process.stdout.write('PASS: Anonymous PostgREST requests are denied for all 10 admin RPCs.\n');

for (const [name, args] of functions) {
  const result = await rpc(name, args, { key: serviceRoleKey, bearer: serviceRoleKey });
  assertDenied(result, `service_role caller on ${name}`, true);
}
process.stdout.write('PASS: service_role is denied for all 10 browser-facing admin RPCs.\n');

const forgedPayload = Buffer.from(JSON.stringify({
  iss: 'supabase', role: 'authenticated', sub: ids.admin, aud: 'authenticated',
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300,
})).toString('base64url');
const forgedHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const forgedUnsigned = `${forgedHeader}.${forgedPayload}`;
const forgedToken = `${forgedUnsigned}.${createHmac('sha256', 'not-the-local-supabase-jwt-secret').update(forgedUnsigned).digest('base64url')}`;
const forged = await rpc('admin_update_user_report', {
  p_report_id: ids.report,
  p_status: 'reviewing',
}, { bearer: forgedToken });
assertDenied(forged, 'Forged administrator JWT');
process.stdout.write('PASS: A forged JWT claiming the administrator identity is rejected at the API boundary.\n');

const positive = await rpc('admin_update_user_report', {
  p_report_id: ids.report,
  p_status: 'reviewing',
}, { bearer: adminToken });
if (!positive.response.ok) {
  throw new Error(`Administrator RPC write failed with HTTP ${positive.response.status}.`);
}
psql(`
  do $verify_admin_rpc$
  begin
    if (select status from public.user_reports where id = '${ids.report}'::uuid) <> 'reviewing' then
      raise exception 'Signed administrator RPC did not update the report';
    end if;
    if (select count(*) from public.admin_audit_logs
        where admin_id = '${ids.admin}'::uuid
          and report_id = '${ids.report}'::uuid
          and action = 'report_marked_reviewing') <> 1 then
      raise exception 'Signed administrator RPC did not create exactly one audit event';
    end if;
  end
  $verify_admin_rpc$;
`);
process.stdout.write('PASS: Auth-issued administrator JWT completed a real RPC mutation and exactly one audit write.\n');

// Test users and rows remain only in this disposable local stack. The workflow
// stops that stack after the test; audit rows are intentionally never deleted.
