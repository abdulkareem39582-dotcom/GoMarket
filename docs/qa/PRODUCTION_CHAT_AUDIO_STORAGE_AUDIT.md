# GoMarket chat-audio storage audit

**Checked:** 2026-12-19  
**Scope:** Read-only inspection of staging and production database/storage metadata, plus a source review of chat voice upload, playback and deletion. No production objects or messages were changed.

## Bucket controls

Both staging and production have a private `chat-audio` bucket configured with a 10 MiB file limit and allowed audio MIME types WAV, WebM, OGG, MP4 and MPEG. Both environments have matching Storage RLS policies:
- Conversation participants can download audio only while they are allowed participants in that conversation.
- Uploads require the signed-in user's own storage folder and participation in the conversation.
- Deletes are restricted to the uploader's own folder.

## Message-to-object integrity

| Check | Staging | Production |
|---|---:|---:|
| Messages with an audio reference | 0 | 8 |
| Referenced audio objects found in `storage.objects` | 0 | 8 |
| Referenced audio objects missing | 0 | 0 |
| Sender-folder mismatches | 0 | 0 |
| Conversation-folder mismatches | 0 | 0 |
| Referenced objects with non-audio MIME metadata | 0 | 0 |

All eight production voice-message references point to existing private-bucket objects. Every path's first segment matches the message sender ID and its second segment matches the conversation ID. The eight referenced messages use seven WAV recordings and one legacy WebM recording. The current client normalizes legacy WebM/OGG to WAV when browser decoding is available and otherwise leaves the original blob for native browser playback.

## Unreferenced production objects

The production `chat-audio` bucket currently contains 18 objects in total (17 WAV and one WebM). Ten WAV objects, totaling approximately 10.6 MB, are not referenced by any row in `public.messages`. Their creation dates are between 2026-11-30 and 2026-12-01; none is older than 30 days as of this audit.

The client deletes an audio object after its message row has been successfully deleted, using best-effort Storage cleanup. The ten unreferenced objects may be leftovers from earlier test/deletion flows or previous client versions. This audit did not inspect audio contents and did not delete anything. Keep the objects private; review retention and backups before any cleanup. Do not delete production audio without explicit approval.

## Code review and remaining acceptance test

The current `src/Messages.jsx` flow:
1. uploads a WAV file to the sender/conversation path in the private bucket;
2. inserts the message row with the object path;
3. downloads through the signed-in Supabase session, relying on Storage RLS;
4. creates a local object URL for the custom player;
5. hydrates history and Realtime messages with the same authenticated loader;
6. supports retry after a download/playback failure; and
7. removes the object after a sender deletes the message, only after the row deletion succeeds.

Automated regression tests cover the upload/insert sequence, both-participant history hydration, Realtime hydration, retry, object-URL lifecycle and orphan cleanup after failed sends. The current CI run also passes the browser smoke test. These are not proof of audible playback in two real authenticated browser sessions.

**Still required:** use two separate signed-in staging accounts on current preview commit `b1859729bafa1609fabb216c2922ae53863f1ddb`. Record a fresh message from account A; verify A can play it immediately and after reload; verify B can play it after Realtime delivery and after reload; then repeat with B as sender. Confirm playback on Android Chrome and iPhone/iPad Safari. Test the existing legacy WebM message only if it is safe and appropriate to use for acceptance. Record any exact browser/device error before changing playback code.


## Chat-photo storage check

The private `chat-photos` bucket is configured in both environments with a 5 MiB limit and JPG/JPEG, PNG and WebP MIME types. Its participant-aware read, own-folder upload and uploader-only delete policies are present in both environments.

At the time of this audit, neither staging nor production contains a message with `image_url`, and both chat-photo buckets contain zero objects. There are therefore no existing chat-photo references to validate and no real attachment history to use for acceptance testing.

The client helper `src/lib/chat-photo.js` checks the 5 MiB limit, allowed MIME type, matching file signature and (when supported) successful image decoding before upload. `tests/chat-photo-validation.test.js` covers valid JPG/PNG/WebP signatures, spoofed MIME types, empty/oversized files, invalid decoding and environments without `createImageBitmap`.

**Still required:** send a real JPG, PNG and WebP between two staging accounts; verify both participants can view them after reload; verify an unrelated account cannot download; verify a blocked participant loses access; verify oversized and spoofed files are rejected; and verify deletion removes the correct object without affecting shared references.
