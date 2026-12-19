import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("inbox subscribes to message changes outside the selected conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /gomarket-inbox-updates-/);
  assert.match(messages, /event: "\*", schema: "public", table: "messages"/);
  assert.match(messages, /conversationId === selectedIdRef\.current/);
  assert.doesNotMatch(messages, /conversationsRef\.current\.some\(conversation => conversation\.id === conversationId\)/, "new conversations must not be discarded before the inbox refresh");
});

test("background conversation changes silently refresh latest message and unread totals", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /async function loadConversations\(\{ silent = false \} = \{\}\)/);
  assert.match(messages, /if \(!silent\) setLoading\(true\)/);
  assert.match(messages, /void loadConversations\(\{ silent: true \}\)/);
  assert.match(messages, /unreadCount:\s*unread\.get\(row\.id\)\s*\|\|\s*0/);
  assert.match(messages, /lastMessage:\s*latest\.get\(row\.id\)/);
});

test("inbox realtime subscription is cleaned up on unmount", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /return \(\) => \{ supabase\.removeChannel\(channel\); \};\s*\}, \[user\.id\]\);/);
});

test("overlapping inbox refreshes cannot overwrite a newer result", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const conversationLoadSequenceRef = useRef\(0\)/);
  assert.match(messages, /const requestId = \+\+conversationLoadSequenceRef\.current/);
  assert.ok((messages.match(/requestId !== conversationLoadSequenceRef.current/g) || []).length >= 2);
});

test("signed audio object URLs are released from the conversation being left", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const messagesByConversationRef = useRef\(new Map\(\)\)/);
  assert.match(messages, /messagesByConversationRef\.current\.set\(selectedId, messages\)/);
  assert.match(messages, /const previousMessages = messagesByConversationRef\.current\.get\(selectedId\) \|\| \[\]/);
  assert.match(messages, /previousMessages\.forEach\(message => \{[\s\S]*?URL\.revokeObjectURL\(message\.signedAudio\)/);
  const cleanupStart = messages.indexOf("useEffect(() => () => {", messages.indexOf("const messagesByConversationRef"));
  const cleanupEnd = messages.indexOf("}, [selectedId]);", cleanupStart);
  const conversationCleanup = messages.slice(cleanupStart, cleanupEnd);
  assert.doesNotMatch(conversationCleanup, /messagesRef\.current\.forEach\(message => \{/);
  assert.match(messages, /messagesRef\.current\.forEach\(message => \{/);
  assert.match(messages, /if \(message\.signedAudio\?\.startsWith\("blob:"\)\) URL\.revokeObjectURL\(message\.signedAudio\);\s*setMessages\(current=>current\.filter\(item=>item\.id!==message\.id\)\)/);
});


test("remote message deletion revokes its signed audio object URL", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const deletedMessage = messagesRef\.current\.find\(message => message\.id === deletedId\)/);
  assert.match(messages, /if \(deletedMessage\?\.signedAudio\?\.startsWith\("blob:"\)\) URL\.revokeObjectURL\(deletedMessage\.signedAudio\)/);
});

test("audio cleanup uses a snapshot keyed to the conversation captured by the effect", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /useEffect\(\(\) => \{\s*if \(selectedId\) messagesByConversationRef\.current\.set\(selectedId, messages\);\s*\}, \[selectedId, messages\]\)/);
  assert.match(messages, /useEffect\(\(\) => \(\) => \{[\s\S]*?get\(selectedId\)[\s\S]*?\}, \[selectedId\]\)/);
});


test("message delete control has an accessible icon and visible in-progress state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(messages, /className="chat-message-delete"[\s\S]*?aria-busy=\{deletingMessageId===m\.id\}/);
  assert.match(messages, /className=\{deletingMessageId===m\.id\?"chat-delete-spinner":"chat-delete-icon"\}/);
  assert.match(styles, /\.chat-message-delete:focus-visible/);
  assert.match(styles, /\.chat-delete-spinner/);
});


test("hiding a conversation is private to this device and supports restoring it", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /gomarket-hidden-chats:\$\{user\.id\}/);
  assert.match(messages, /setHiddenConversationIds/);
  assert.match(messages, /function hideSelectedConversation/);
  assert.match(messages, /The other person will keep the chat and its messages/);
  assert.match(messages, /function restoreConversation/);
  assert.match(messages, /showHiddenConversations\?restoreConversation\(c\.id\):setSelectedId\(c\.id\)/);
  assert.match(messages, /t\("Hide conversation"\)/);
  assert.match(messages, /t\("Hidden"\)/);
});


test("chat history loads the newest page first and exposes older-message pagination", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /messageHistoryPageSize = 50/);
  assert.match(messages, /order\("created_at",\{ascending:false\}\)\.order\("id",\{ascending:false\}\)\.limit\(messageHistoryPageSize\)/);
  assert.match(messages, /const data = \[\.\.\.\(newestFirst \|\| \[\]\)\]\.reverse\(\)/);
  assert.match(messages, /function loadOlderMessages\(\)/);
  assert.match(messages, /created_at\.lt\.\$\{oldest\.created_at\},and\(created_at\.eq\.\$\{oldest\.created_at\},id\.lt\.\$\{oldest\.id\}\)/);
  assert.match(messages, /t\("Load older messages"\)/);
  assert.match(messages, /t\("Loading older messages…"\)/);
});

test("loading older chat messages preserves the reader scroll anchor", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /pendingHistoryScrollRef\.current = \{ \.\.\.scrollSnapshot, conversationId \}/);
  assert.match(messages, /current\.scrollTop = pending\.scrollTop \+ \(current\.scrollHeight - pending\.scrollHeight\)/);
  assert.match(messages, /if \(container && pending && pending\.conversationId === selectedId\)/);
  assert.match(messages, /olderMessagesError&&<p className="messages-error" role="status">/);
});
