import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';

const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const serviceRoleKey = process.env.SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;

for (const [name, value] of Object.entries({ API_URL: apiUrl, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceRoleKey, DB_URL: dbUrl })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}

async function request(path, { method = 'GET', user, key = anonKey, bearer, body, prefer } = {}) {
  const headers = { apikey: key };
  if (user?.token) headers.authorization = `Bearer ${user.token}`;
  else if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (prefer) headers.prefer = prefer;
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
  const email = `gomarket-chat-${label}-${randomUUID()}@example.invalid`;
  const password = `Gm!${randomBytes(24).toString('base64url')}9`;
  const { response, data } = await request('/auth/v1/admin/users', {
    method: 'POST',
    key: serviceRoleKey,
    bearer: serviceRoleKey,
    body: { email, password, email_confirm: true, user_metadata: { display_name: `CI chat ${label}` } },
  });
  if (!response.ok || !data?.id) {
    throw new Error(`Local Supabase Auth could not create the disposable ${label} user (HTTP ${response.status}).`);
  }
  return { id: data.id, email, password, token: null };
}

async function login(user) {
  const { response, data } = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email: user.email, password: user.password },
  });
  if (!response.ok || !data?.access_token || data.user?.id !== user.id) {
    throw new Error(`Local Supabase Auth password login failed for a disposable chat user (HTTP ${response.status}).`);
  }
  user.token = data.access_token;
  return user;
}

function psql(sql) {
  const result = spawnSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-X', '-q'], {
    input: sql,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`Disposable chat fixture setup failed (exit ${result.status}). ${(result.stderr || '').slice(0, 1200)}`);
  }
}

async function rows(path, user, label) {
  const result = await request(path, { user });
  if (!result.response.ok || !Array.isArray(result.data)) {
    throw new Error(`${label}: expected a successful row query, received HTTP ${result.response.status}.`);
  }
  return result.data;
}

function assertIds(actualRows, expectedIds, label) {
  const actual = actualRows.map(row => row.id).sort();
  const expected = [...expectedIds].sort();
  if (actual.length !== expected.length || actual.some((id, index) => id !== expected[index])) {
    throw new Error(`${label}: returned row identities do not match the caller's allowed records.`);
  }
}

function assertDenied(result, label) {
  if (result.response.status !== 401 && result.response.status !== 403) {
    throw new Error(`${label}: expected an authorization denial, received HTTP ${result.response.status}.`);
  }
}

function assertPrivilegeDenied(result, label) {
  if (![400, 401, 403].includes(result.response.status)) {
    throw new Error(`${label}: expected a denied/hidden-column response, received HTTP ${result.response.status}.`);
  }
}

function assertNoRowsOrDenied(result, label) {
  if (!result.response.ok) {
    assertDenied(result, label);
    return;
  }
  if (result.response.status === 204 && result.data === null) return;
  if (!Array.isArray(result.data) || result.data.length !== 0) {
    throw new Error(`${label}: a non-owner received or modified another account's row.`);
  }
}

const sellerA = await login(await createUser('seller-a'));
const buyerA = await login(await createUser('buyer-a'));
const sellerB = await login(await createUser('seller-b'));
const buyerB = await login(await createUser('buyer-b'));
const outsider = await login(await createUser('outsider'));

const listingA = randomUUID();
const listingB = randomUUID();
psql(`
  insert into public.listings (
    id, user_id, title, price, city, category, condition, description, status, currency
  ) values
    ('${listingA}'::uuid, '${sellerA.id}'::uuid, 'Disposable chat listing A', 25, 'Batumi', 'Electronics', 'Used', 'Local RLS test fixture A', 'active', 'GEL'),
    ('${listingB}'::uuid, '${sellerB.id}'::uuid, 'Disposable chat listing B', 35, 'Batumi', 'Electronics', 'Used', 'Local RLS test fixture B', 'active', 'GEL');
`);

async function createConversation(buyer, listingId, seller) {
  const result = await request('/rest/v1/conversations?select=id,listing_id,buyer_id,seller_id', {
    method: 'POST',
    user: buyer,
    body: { listing_id: listingId, buyer_id: buyer.id, seller_id: seller.id },
    prefer: 'return=representation',
  });
  if (!result.response.ok || !Array.isArray(result.data) || result.data.length !== 1 || !result.data[0].id) {
    throw new Error(`A valid buyer could not create a conversation for the seller's active listing (HTTP ${result.response.status}).`);
  }
  return result.data[0].id;
}

async function sendMessage(user, conversationId, body) {
  const result = await request('/rest/v1/messages?select=id,conversation_id,sender_id,read_at', {
    method: 'POST',
    user,
    body: { conversation_id: conversationId, sender_id: user.id, body },
    prefer: 'return=representation',
  });
  if (!result.response.ok || !Array.isArray(result.data) || result.data.length !== 1 || !result.data[0].id) {
    throw new Error(`A conversation participant could not send a message (HTTP ${result.response.status}).`);
  }
  if (result.data[0].read_at !== null) {
    throw new Error('A newly sent message was not initially unread.');
  }
  return result.data[0].id;
}

const conversationA = await createConversation(buyerA, listingA, sellerA);
const conversationB = await createConversation(buyerB, listingB, sellerB);
const buyerMessageA = await sendMessage(buyerA, conversationA, 'Buyer A private conversation message');
const sellerMessageA = await sendMessage(sellerA, conversationA, 'Seller A reply and report evidence');
const buyerMessageB = await sendMessage(buyerB, conversationB, 'Buyer B separate conversation message');

assertIds(await rows('/rest/v1/conversations?select=id', buyerA, 'Buyer A conversations'), [conversationA], 'Buyer A conversation isolation');
assertIds(await rows('/rest/v1/conversations?select=id', sellerA, 'Seller A conversations'), [conversationA], 'Seller A conversation isolation');
assertIds(await rows('/rest/v1/conversations?select=id', buyerB, 'Buyer B conversations'), [conversationB], 'Buyer B conversation isolation');
assertIds(await rows('/rest/v1/conversations?select=id', sellerB, 'Seller B conversations'), [conversationB], 'Seller B conversation isolation');
assertIds(await rows('/rest/v1/conversations?select=id', outsider, 'Outsider conversations'), [], 'Nonparticipant conversation isolation');

const buyerAMessages = await rows('/rest/v1/messages?select=id,conversation_id', buyerA, 'Buyer A messages');
assertIds(buyerAMessages, [buyerMessageA, sellerMessageA], 'Buyer A message isolation');
const sellerBMessages = await rows('/rest/v1/messages?select=id,conversation_id', sellerB, 'Seller B messages');
assertIds(sellerBMessages, [buyerMessageB], 'Seller B message isolation');
assertIds(await rows('/rest/v1/messages?select=id', outsider, 'Outsider messages'), [], 'Nonparticipant message isolation');
process.stdout.write('PASS: Buyer/seller conversation and message reads are isolated by real Auth JWTs.\n');

const crossConversationMessage = await request('/rest/v1/messages', {
  method: 'POST',
  user: buyerB,
  body: { conversation_id: conversationA, sender_id: buyerB.id, body: 'Cross-account message attempt' },
});
assertDenied(crossConversationMessage, 'Nonparticipant message INSERT');

const spoofReadAt = await request('/rest/v1/messages', {
  method: 'POST',
  user: buyerA,
  body: {
    conversation_id: conversationA,
    sender_id: buyerA.id,
    body: 'Attempt to forge recipient read state',
    read_at: new Date().toISOString(),
  },
});
assertDenied(spoofReadAt, 'Client-controlled message read_at INSERT');

const spoofMessageId = await request('/rest/v1/messages', {
  method: 'POST',
  user: buyerA,
  body: {
    id: randomUUID(),
    conversation_id: conversationA,
    sender_id: buyerA.id,
    body: 'Attempt to forge message identity',
  },
});
assertDenied(spoofMessageId, 'Client-controlled message id INSERT');

const forgedConversation = await request('/rest/v1/conversations', {
  method: 'POST',
  user: buyerB,
  body: { listing_id: listingA, buyer_id: buyerA.id, seller_id: sellerA.id },
});
assertDenied(forgedConversation, 'Forged buyer identity on conversation INSERT');
process.stdout.write('PASS: Cross-conversation sends, forged buyer identity, and client-controlled message fields are denied.\n');

const readReceipt = await request(`/rest/v1/messages?id=eq.${buyerMessageA}&select=id,read_at`, {
  method: 'PATCH',
  user: sellerA,
  body: { read_at: new Date().toISOString() },
  prefer: 'return=representation',
});
if (!readReceipt.response.ok || !Array.isArray(readReceipt.data) || readReceipt.data.length !== 1 || !readReceipt.data[0].read_at) {
  throw new Error(`The recipient could not mark the other participant's message as read (HTTP ${readReceipt.response.status}).`);
}

const senderReadReceipt = await request(`/rest/v1/messages?id=eq.${buyerMessageA}&select=id,read_at`, {
  method: 'PATCH',
  user: buyerA,
  body: { read_at: new Date().toISOString() },
  prefer: 'return=representation',
});
assertNoRowsOrDenied(senderReadReceipt, 'Sender attempted to mark their own message as read');
process.stdout.write('PASS: Recipient read receipts work; senders cannot mark their own messages as read.\n');

const crossListingUpdate = await request(`/rest/v1/listings?id=eq.${listingA}&select=id,title`, {
  method: 'PATCH',
  user: sellerB,
  body: { title: 'Cross-account listing takeover' },
  prefer: 'return=representation',
});
assertNoRowsOrDenied(crossListingUpdate, 'Seller B attempted to update Seller A listing');

const crossListingDelete = await request(`/rest/v1/listings?id=eq.${listingA}&select=id`, {
  method: 'DELETE',
  user: sellerB,
  prefer: 'return=representation',
});
assertNoRowsOrDenied(crossListingDelete, 'Seller B attempted to delete Seller A listing');

const ownerUpdate = await request(`/rest/v1/listings?id=eq.${listingA}&select=id,title`, {
  method: 'PATCH',
  user: sellerA,
  body: { title: 'Seller A owner edit verified' },
  prefer: 'return=representation',
});
if (!ownerUpdate.response.ok || !Array.isArray(ownerUpdate.data) || ownerUpdate.data.length !== 1
    || ownerUpdate.data[0].title !== 'Seller A owner edit verified') {
  throw new Error(`A seller could not update their own listing (HTTP ${ownerUpdate.response.status}).`);
}
const listingAfterAttacks = await rows(`/rest/v1/listings?id=eq.${listingA}&select=id,title`, sellerA, 'Owner listing verification');
if (listingAfterAttacks.length !== 1 || listingAfterAttacks[0].title !== 'Seller A owner edit verified') {
  throw new Error('Cross-account listing update/delete changed the seller-owned listing.');
}
process.stdout.write('PASS: Seller listing update/delete is owner-scoped; the legitimate owner path still works.\n');

const ownerProfileUpdate = await request(`/rest/v1/profiles?id=eq.${sellerA.id}&select=id,bio`, {
  method: 'PATCH',
  user: sellerA,
  body: { bio: 'Seller A updated their own profile through a signed JWT.' },
  prefer: 'return=representation',
});
if (!ownerProfileUpdate.response.ok || !Array.isArray(ownerProfileUpdate.data)
    || ownerProfileUpdate.data.length !== 1
    || ownerProfileUpdate.data[0].bio !== 'Seller A updated their own profile through a signed JWT.') {
  throw new Error(`A user could not update their own profile (HTTP ${ownerProfileUpdate.response.status}).`);
}

const crossProfileUpdate = await request(`/rest/v1/profiles?id=eq.${sellerA.id}&select=id,bio`, {
  method: 'PATCH',
  user: sellerB,
  body: { bio: 'Cross-account profile takeover' },
  prefer: 'return=representation',
});
assertNoRowsOrDenied(crossProfileUpdate, 'Seller B attempted to update Seller A profile');

const profileAfterAttack = await rows(`/rest/v1/profiles?id=eq.${sellerA.id}&select=id,bio,identity_verified`, sellerA, 'Seller A profile verification');
if (profileAfterAttack.length !== 1
    || profileAfterAttack[0].bio !== 'Seller A updated their own profile through a signed JWT.'
    || profileAfterAttack[0].identity_verified !== false) {
  throw new Error('Cross-account profile update changed profile data or the trust flag.');
}

const spoofTrustFlag = await request(`/rest/v1/profiles?id=eq.${sellerA.id}`, {
  method: 'PATCH',
  user: sellerA,
  body: { identity_verified: true },
});
assertPrivilegeDenied(spoofTrustFlag, 'Client attempted to set identity_verified');
const profileAfterSpoof = await rows(`/rest/v1/profiles?id=eq.${sellerA.id}&select=id,identity_verified`, sellerA, 'Profile trust flag verification');
if (profileAfterSpoof.length !== 1 || profileAfterSpoof[0].identity_verified !== false) {
  throw new Error('A client was able to change the identity_verified trust flag.');
}

const outsiderProfileBefore = await rows(`/rest/v1/profiles?id=eq.${outsider.id}&select=id,display_name,email_verified,identity_verified`, sellerA, 'Outsider profile before insert attempt');

const forgedProfileInsert = await request('/rest/v1/profiles', {
  method: 'POST',
  user: sellerA,
  body: {
    id: outsider.id,
    display_name: 'Forged profile',
    email_verified: true,
    identity_verified: true,
  },
});
assertPrivilegeDenied(forgedProfileInsert, 'Client attempted direct profile INSERT');
const outsiderProfileAfter = await rows(`/rest/v1/profiles?id=eq.${outsider.id}&select=id,display_name,email_verified,identity_verified`, sellerA, 'Outsider profile after insert attempt');
if (JSON.stringify(outsiderProfileAfter) !== JSON.stringify(outsiderProfileBefore)) {
  throw new Error('A client was able to overwrite a profile through direct INSERT.');
}

const profileDelete = await request(`/rest/v1/profiles?id=eq.${sellerA.id}`, {
  method: 'DELETE',
  user: sellerA,
});
assertPrivilegeDenied(profileDelete, 'Client attempted direct profile DELETE');
const profileAfterDelete = await rows(`/rest/v1/profiles?id=eq.${sellerA.id}&select=id`, sellerA, 'Profile after delete attempt');
if (profileAfterDelete.length !== 1) {
  throw new Error('A client was able to delete a profile.');
}
process.stdout.write('PASS: Profile ownership is enforced; clients cannot create/delete profiles or forge verification flags.\n');

const favorite = await request('/rest/v1/favorites?select=id,user_id,listing_id', {
  method: 'POST',
  user: buyerA,
  body: { user_id: buyerA.id, listing_id: listingB },
  prefer: 'return=representation',
});
if (!favorite.response.ok || !Array.isArray(favorite.data) || favorite.data.length !== 1 || !favorite.data[0].id) {
  throw new Error(`A buyer could not save a favorite (HTTP ${favorite.response.status}).`);
}
const favoriteId = favorite.data[0].id;
assertIds(await rows(`/rest/v1/favorites?id=eq.${favoriteId}&select=id`, buyerA, 'Favorite owner read'), [favoriteId], 'Favorite owner visibility');
assertIds(await rows(`/rest/v1/favorites?id=eq.${favoriteId}&select=id`, buyerB, 'Other buyer favorite read'), [], 'Favorite privacy');

const forgedFavorite = await request('/rest/v1/favorites', {
  method: 'POST',
  user: buyerB,
  body: { user_id: buyerA.id, listing_id: listingA },
});
assertDenied(forgedFavorite, 'Buyer B attempted to create Buyer A favorite');

const crossFavoriteDelete = await request(`/rest/v1/favorites?id=eq.${favoriteId}`, {
  method: 'DELETE',
  user: buyerB,
  prefer: 'return=representation',
});
assertNoRowsOrDenied(crossFavoriteDelete, 'Buyer B attempted to delete Buyer A favorite');

const ownerFavoriteDelete = await request(`/rest/v1/favorites?id=eq.${favoriteId}`, {
  method: 'DELETE',
  user: buyerA,
  prefer: 'return=representation',
});
if (!ownerFavoriteDelete.response.ok) {
  throw new Error(`Favorite owner could not remove their favorite (HTTP ${ownerFavoriteDelete.response.status}).`);
}
assertIds(await rows(`/rest/v1/favorites?id=eq.${favoriteId}&select=id`, buyerA, 'Deleted favorite verification'), [], 'Favorite owner deletion');
process.stdout.write('PASS: Favorites are private and owner-scoped for create, read, and delete.\n');

const report = await request('/rest/v1/user_reports?select=id,reporter_id,reported_user_id,conversation_id,message_id', {
  method: 'POST',
  user: buyerA,
  body: {
    reporter_id: buyerA.id,
    reported_user_id: sellerA.id,
    conversation_id: conversationA,
    reason: 'Seller sent misleading evidence in this conversation',
    message_id: sellerMessageA,
  },
  prefer: 'return=representation',
});
if (!report.response.ok || !Array.isArray(report.data) || report.data.length !== 1 || !report.data[0].id) {
  throw new Error(`A valid participant could not report the other participant's message (HTTP ${report.response.status}).`);
}
const reportId = report.data[0].id;
assertIds(await rows(`/rest/v1/user_reports?id=eq.${reportId}&select=id`, buyerA, 'Report owner read'), [reportId], 'Report owner visibility');
assertIds(await rows(`/rest/v1/user_reports?id=eq.${reportId}&select=id`, sellerA, 'Reported user read'), [], 'Reported user report privacy');

const ownMessageReport = await request('/rest/v1/user_reports', {
  method: 'POST',
  user: buyerA,
  body: {
    reporter_id: buyerA.id,
    reported_user_id: sellerA.id,
    conversation_id: conversationA,
    reason: 'Attempt to use own message as evidence',
    message_id: buyerMessageA,
  },
});
assertDenied(ownMessageReport, 'Reporter attempted to report their own message as evidence');
process.stdout.write('PASS: Chat report evidence validates message authorship; private reports are visible only to the reporter.\n');

// Synthetic Auth users, listings, conversations, messages, and report rows stay
// only in this disposable local stack, which the workflow stops after the run.
