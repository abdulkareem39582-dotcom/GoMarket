import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';

const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const serviceRoleKey = process.env.SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;

for (const [name, value] of Object.entries({
  API_URL: apiUrl,
  ANON_KEY: anonKey,
  SERVICE_ROLE_KEY: serviceRoleKey,
  DB_URL: dbUrl,
})) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}

let userId = null;
const listingId = randomUUID();
const email = `gomarket-photo-api-${randomUUID()}@example.invalid`;
const password = `Gm!${randomBytes(24).toString('base64url')}9`;
let paths = null;
const publicUrl = (path) => `${apiUrl}/storage/v1/object/public/listing-photos/${path}`;
let accessToken = null;
let holder = null;

function psql(sql) {
  const result = spawn('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-X', '-A', '-t', '-q'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    result.stdout.setEncoding('utf8');
    result.stderr.setEncoding('utf8');
    result.stdout.on('data', (chunk) => { stdout += chunk; });
    result.stderr.on('data', (chunk) => { stderr += chunk; });
    result.on('error', reject);
    result.on('close', (code) => {
      if (code !== 0) reject(new Error(`Disposable PostgreSQL operation failed (exit ${code}): ${stderr.slice(0, 1600)}`));
      else resolve(stdout.trim());
    });
    result.stdin.end(sql);
  });
}

async function request(path, { method = 'GET', key = anonKey, bearer, body, contentType = 'application/json', timeoutMs = 10000 } = {}) {
  const headers = { apikey: key };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (body !== undefined && contentType) headers['content-type'] = contentType;
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}

async function createAndLoginUser() {
  const created = await request('/auth/v1/admin/users', {
    method: 'POST',
    key: serviceRoleKey,
    bearer: serviceRoleKey,
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { display_name: 'CI photo API owner' } }),
  });
  if (!created.response.ok || !created.data?.id) {
    throw new Error(`Could not create disposable photo API user (HTTP ${created.response.status}).`);
  }
  userId = created.data.id;
  paths = {
    referenced: `${userId}/referenced.jpg`,
    unreferenced: `${userId}/unreferenced.jpg`,
    positive: `${userId}/positive.jpg`,
  };
  const login = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!login.response.ok || !login.data?.access_token || login.data.user?.id !== userId) {
    throw new Error(`Could not sign in disposable photo API user (HTTP ${login.response.status}).`);
  }
  accessToken = login.data.access_token;
  const claims = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8'));
  if (claims.sub !== userId || claims.role !== 'authenticated') {
    throw new Error('Disposable Storage API access token does not identify the expected authenticated owner.');
  }
  const currentUser = await request('/auth/v1/user', { bearer: accessToken });
  if (!currentUser.response.ok || currentUser.data?.id !== userId) {
    throw new Error(`GoTrue did not validate the disposable owner JWT (HTTP ${currentUser.response.status}).`);
  }
}

async function upload(path) {
  const uploaded = await request(`/storage/v1/object/listing-photos/${path}`, {
    method: 'POST',
    key: serviceRoleKey,
    bearer: serviceRoleKey,
    contentType: 'image/jpeg',
    body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  });
  if (!uploaded.response.ok) {
    throw new Error(`Could not upload disposable Storage object ${path} (HTTP ${uploaded.response.status}).`);
  }
}

async function remove(pathsToRemove, bearer = accessToken) {
  return request('/storage/v1/object/listing-photos', {
    method: 'DELETE',
    bearer,
    body: JSON.stringify({ prefixes: pathsToRemove }),
    timeoutMs: 4000,
  });
}

async function objectExists(path) {
  return (await psql(`select count(*) from storage.objects where bucket_id = 'listing-photos' and name = '${path}';`)) === '1';
}

async function waitForMarker(child, marker, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for Storage race marker ${marker}. Output: ${output.slice(-1000)}`)), timeoutMs);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes(marker)) {
        clearTimeout(timer);
        resolve(output);
      }
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.once('close', (code) => {
      if (code !== 0) {
        clearTimeout(timer);
        reject(new Error(`Photo-reference lock holder exited early (code ${code}): ${output.slice(-1200)}`));
      }
    });
  });
}

async function startAttachLockHolder() {
  const actor = await psql(`
    BEGIN;
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claim.sub = '${userId}';
    SET LOCAL request.jwt.claims = '{"sub":"${userId}","role":"authenticated"}';
    SELECT coalesce(auth.uid()::text, 'null');
    COMMIT;
  `);
  if (actor !== userId) {
    throw new Error(`Disposable PostgreSQL session resolved auth.uid() as ${actor}, not the expected owner.`);
  }

  const visibleListings = await psql(`
    BEGIN;
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claim.sub = '${userId}';
    SET LOCAL request.jwt.claims = '{"sub":"${userId}","role":"authenticated"}';
    SELECT count(*) FROM public.listings WHERE id = '${listingId}'::uuid;
    COMMIT;
  `);
  if (visibleListings !== '1') {
    throw new Error(`Authenticated owner could not see the listing fixture (visible rows: ${visibleListings}).`);
  }

  holder = spawn('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-X', '-A', '-t', '-q'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  holder.stdin.end(`
    BEGIN;
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claim.sub = '${userId}';
    SET LOCAL request.jwt.claims = '{"sub":"${userId}","role":"authenticated"}';
    SELECT 'PHOTO_API_UID=' || coalesce(auth.uid()::text, 'null');
    WITH updated AS (
      UPDATE public.listings
         SET photo_urls = ARRAY['${publicUrl(paths.referenced)}']
       WHERE id = '${listingId}'::uuid
       RETURNING id
    )
    SELECT 'PHOTO_API_UPDATED=' || count(*) FROM updated;
    SELECT 'PHOTO_API_ATTACH_LOCK_HELD';
    SELECT pg_catalog.pg_sleep(6);
    COMMIT;
  `);
  const holderOutput = await waitForMarker(holder, 'PHOTO_API_ATTACH_LOCK_HELD');
  if (!holderOutput.includes('PHOTO_API_UPDATED=1')) {
    throw new Error(`Authenticated listing update did not affect exactly one row. Holder output: ${holderOutput.slice(-1200)}`);
  }

  const attached = await psql(`
    SELECT coalesce(array_to_string(photo_urls, '|'), '<empty>')
    FROM public.listings WHERE id = '${listingId}'::uuid;
  `);
  if (!attached.includes(publicUrl(paths.referenced))) {
    throw new Error(`The authenticated listing transaction did not attach the referenced photo before the Storage API race. Current photo_urls: ${attached}`);
  }

  const predicate = await psql(`
    BEGIN;
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claim.sub = '${userId}';
    SET LOCAL request.jwt.claims = '{"sub":"${userId}","role":"authenticated"}';
    SELECT listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos','${paths.referenced}');
    COMMIT;
  `);
  if (predicate !== 'f') {
    throw new Error(`The reference-delete predicate did not fail closed while the attach lock was held (result: ${predicate}).`);
  }
}

async function cleanup() {
  if (holder && holder.exitCode === null) {
    holder.kill('SIGTERM');
    await new Promise((resolve) => holder.once('close', resolve));
  }
  try { await psql(`DELETE FROM public.listings WHERE id = '${listingId}'::uuid;`); } catch {}
  try {
    if (paths) {
      await request('/storage/v1/object/listing-photos', {
        method: 'DELETE',
        key: serviceRoleKey,
        bearer: serviceRoleKey,
        body: JSON.stringify({ prefixes: Object.values(paths) }),
        timeoutMs: 5000,
      });
    }
  } catch {}
  try {
    if (!userId) return;
    await request(`/auth/v1/admin/users/${userId}`, {
      method: 'DELETE',
      key: serviceRoleKey,
      bearer: serviceRoleKey,
      timeoutMs: 5000,
    });
  } catch {}
}

try {
  await psql(`
    INSERT INTO storage.buckets(id, name, public)
    VALUES ('listing-photos', 'listing-photos', true)
    ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

    DROP POLICY IF EXISTS "CI users can view their own listing photos" ON storage.objects;
    CREATE POLICY "CI users can view their own listing photos"
      ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'listing-photos'
        AND coalesce((storage.foldername(name))[1], '') = auth.uid()::text
      );
  `);

  const storageHealth = await request('/storage/v1/bucket', { key: serviceRoleKey, bearer: serviceRoleKey });
  if (!storageHealth.response.ok) {
    throw new Error(`Local Supabase Storage API is not available (HTTP ${storageHealth.response.status}).`);
  }

  await createAndLoginUser();
  for (const path of Object.values(paths)) await upload(path);

  await psql(`
    INSERT INTO public.listings(id, user_id, title, price, city, category, condition, status, photo_urls)
    VALUES (
      '${listingId}'::uuid, '${userId}'::uuid,
      'Disposable Storage API concurrency fixture', 1, 'Batumi',
      'Electronics', 'Used', 'active', ARRAY[]::text[]
    );
  `);

  await startAttachLockHolder();

  const extraDeletePolicies = await psql(`
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND cmd IN ('DELETE', 'ALL')
      AND policyname <> 'Users delete unreferenced listing photos in their own folder';
  `);
  if (extraDeletePolicies !== '0') {
    throw new Error(`Unexpected permissive Storage DELETE/ALL policy remains beside the candidate guard (${extraDeletePolicies}).`);
  }

  // Exercise two real Storage API multi-object DELETE requests in opposite
  // path orders while the listing transaction owns the referenced photo lock.
  const startedAt = Date.now();
  const [forward, reverse] = await Promise.all([
    remove([paths.referenced, paths.unreferenced]),
    remove([paths.unreferenced, paths.referenced]),
  ]);
  const elapsedMs = Date.now() - startedAt;

  for (const [label, result] of [['forward', forward], ['reverse', reverse]]) {
    if (!result.response.ok) {
      throw new Error(`Storage API ${label} multi-delete failed with HTTP ${result.response.status}: ${JSON.stringify(result.data).slice(0, 500)}`);
    }
  }
  if (elapsedMs >= 4000) {
    throw new Error(`Opposing multi-object Storage deletes did not fail fast under lock contention (${elapsedMs} ms).`);
  }
  if (!(await objectExists(paths.referenced))) {
    throw new Error(`A referenced listing photo was deleted during concurrent multi-object Storage API requests. HTTP ${forward.response.status}/${reverse.response.status}; response bodies: ${JSON.stringify([forward.data, reverse.data]).slice(0, 1200)}`);
  }
  if (await objectExists(paths.unreferenced)) {
    throw new Error('The multi-object Storage API requests did not delete the unreferenced object while retaining the referenced object.');
  }

  await new Promise((resolve, reject) => {
    holder.once('close', (code) => code === 0 ? resolve() : reject(new Error(`Photo-reference lock holder failed (exit ${code}).`)));
  });
  holder = null;

  const stillReferenced = await psql(`
    SELECT CASE WHEN '${publicUrl(paths.referenced)}' = ANY(photo_urls) THEN 'yes' ELSE 'no' END
      FROM public.listings WHERE id = '${listingId}'::uuid;
  `);
  if (stillReferenced !== 'yes' || !(await objectExists(paths.referenced))) {
    throw new Error('The referenced photo did not remain attached and present after the concurrent Storage requests.');
  }

  // A retry after contention must still fail closed for the referenced photo.
  const retry = await remove([paths.referenced, paths.unreferenced]);
  if (!retry.response.ok || !(await objectExists(paths.referenced))) {
    throw new Error(`Storage retry failed or did not preserve the referenced photo (HTTP ${retry.response.status}).`);
  }

  // The ordinary positive path must still allow an unreferenced owner photo to be deleted.
  const positive = await remove([paths.positive]);
  if (!positive.response.ok || await objectExists(paths.positive)) {
    throw new Error(`Storage API could not delete an unreferenced owner photo (HTTP ${positive.response.status}).`);
  }

  process.stdout.write('PASS: Local Supabase Storage API served authenticated multi-object deletes in opposing path orders without waiting on the shared photo lock.\n');
  process.stdout.write('PASS: A referenced listing photo remained present and attached during contention and after retry.\n');
  process.stdout.write('PASS: An unreferenced owner photo remained deletable through the Storage API.\n');
  process.stdout.write(`INFO: Contended Storage API requests completed in ${elapsedMs} ms; HTTP statuses ${forward.response.status}/${reverse.response.status}.\n`);
} finally {
  await cleanup();
}
