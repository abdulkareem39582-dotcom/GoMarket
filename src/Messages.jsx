import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";

export default function Messages({ user, initialConversationId, onClose }) {
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(initialConversationId || null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [conversationSearch, setConversationSearch] = useState("");

  async function loadConversations() {
    setLoading(true);
    setError("");

    const { data, error: conversationError } = await supabase
      .from("conversations")
      .select("*")
      .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    if (conversationError) {
      setError(conversationError.message);
      setLoading(false);
      return;
    }

    const rows = data || [];
    const listingIds = [...new Set(rows.map((row) => row.listing_id))];
    const profileIds = [...new Set(rows.flatMap((row) => [row.buyer_id, row.seller_id]))];

    const [{ data: listings }, { data: profiles }, { data: recentMessages }] = await Promise.all([
      listingIds.length ? supabase.from("listings").select("id,title,photo_urls,city,price").in("id", listingIds) : Promise.resolve({ data: [] }),
      profileIds.length ? supabase.from("profiles").select("id,display_name").in("id", profileIds) : Promise.resolve({ data: [] }),
      listingIds.length ? supabase.from("messages").select("id,conversation_id,body,sender_id,created_at").in("conversation_id", rows.map((row) => row.id)).order("created_at", { ascending: false }) : Promise.resolve({ data: [] })
    ]);

    const listingMap = new Map((listings || []).map((item) => [item.id, item]));
    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    const latestByConversation = new Map();
    (recentMessages || []).forEach((message) => {
      if (!latestByConversation.has(message.conversation_id)) latestByConversation.set(message.conversation_id, message);
    });
    const enriched = rows.map((row) => ({
      ...row,
      listing: listingMap.get(row.listing_id) || null,
      otherUserId: row.buyer_id === user.id ? row.seller_id : row.buyer_id,
      otherName: profileMap.get(row.buyer_id === user.id ? row.seller_id : row.buyer_id)?.display_name || "GoMarket user"
    }));

    setConversations(enriched);
    setLoading(false);

    if (initialConversationId) setSelectedId(initialConversationId);
    else if (!selectedId && enriched.length) setSelectedId(enriched[0].id);
  }

  useEffect(() => {
    loadConversations();
  }, [user.id]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }

    let alive = true;
    async function loadMessages() {
      const { data, error: messageError } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", selectedId)
        .order("created_at", { ascending: true });

      if (!alive) return;
      if (messageError) {
        setError(messageError.message);
        return;
      }
      setMessages(data || []);
    }
    loadMessages();

    const channel = supabase
      .channel(`gomarket-chat-${selectedId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${selectedId}`
      }, (payload) => {
        setMessages((current) => current.some((item) => item.id === payload.new.id) ? current : [...current, payload.new]);
      })
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [selectedId]);

  const visibleConversations = useMemo(() => conversations.filter((conversation) => `${conversation.otherName} ${conversation.listing?.title || ""} ${conversation.lastMessage?.body || ""}`.toLowerCase().includes(conversationSearch.toLowerCase())), [conversations, conversationSearch]);

  const selectedConversation = useMemo(
    () => conversations.find((item) => item.id === selectedId) || null,
    [conversations, selectedId]
  );

  async function sendMessage(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !selectedId || sending) return;

    setSending(true);
    setError("");
    const { data, error: sendError } = await supabase
      .from("messages")
      .insert({ conversation_id: selectedId, sender_id: user.id, body })
      .select()
      .single();

    if (sendError) {
      setError(sendError.message);
    } else {
      setMessages((current) => current.some((item) => item.id === data.id) ? current : [...current, data]);
      setDraft("");
    }
    setSending(false);
  }

  return (
    <div className="messages-backdrop">
      <section className="messages-window" role="dialog" aria-modal="true" aria-label="GoMarket messages">
        <header className="messages-header">
          <div><span className="eyebrow">GOMARKET INBOX</span><h2>Messages</h2></div>
          <button className="close-button" onClick={onClose} aria-label="Close messages">×</button>
        </header>
        <div className="messages-layout">
          <aside className="conversation-list">
            {loading ? <p className="messages-muted">Loading conversations…</p> :
              conversations.length === 0 ? <p className="messages-muted">No conversations yet. Open a listing and choose “Message seller”.</p> :
              conversations.map((conversation) => (
                <button key={conversation.id} className={selectedId === conversation.id ? "conversation-item selected" : "conversation-item"} onClick={() => setSelectedId(conversation.id)}>
                  <strong>{conversation.otherName}</strong>
                  <span>{conversation.listing?.title || "Marketplace listing"}</span>
                  <small>{conversation.listing?.city || ""}</small>
                </button>
              ))
            }
          </aside>
          <section className="chat-panel">
            {selectedConversation ? <>
              <div className="chat-title">
                <div><strong>{selectedConversation.otherName}</strong><span>{selectedConversation.listing?.title || "Marketplace listing"}</span></div>
              </div>
              <div className="chat-messages" aria-live="polite">
                {messages.length === 0 ? <p className="messages-muted">Say hello and start the conversation.</p> :
                  messages.map((message) => (
                    <div key={message.id} className={message.sender_id === user.id ? "chat-bubble mine" : "chat-bubble"}>
                      <p>{message.body}</p>
                      <time>{new Date(message.created_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</time>
                    </div>
                  ))
                }
              </div>
              <form className="chat-compose" onSubmit={sendMessage}>
                <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message…" aria-label="Write a message" />
                <button className="primary-button" type="submit" disabled={sending || !draft.trim()}>{sending ? "Sending…" : "Send"}</button>
              </form>
            </> : <div className="messages-empty"><span>💬</span><h3>Your conversations</h3><p>Select a conversation or contact a seller from a listing.</p></div>}
          </section>
        </div>
        {error && <p className="messages-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
