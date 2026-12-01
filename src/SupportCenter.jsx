import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";

export default function SupportCenter({ user, onClose }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("General question");
  const [message, setMessage] = useState("");
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadTickets() {
    if (!user?.id) return;
    setLoading(true);
    const { data, error: loadError } = await supabase.from("support_tickets")
      .select("id,subject,category,message,status,admin_reply,created_at,updated_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
    if (loadError) setError(loadError.message);
    setTickets(data || []);
    setLoading(false);
  }

  useEffect(() => { loadTickets(); }, [user?.id]);

  async function submitTicket(event) {
    event.preventDefault();
    setSending(true);
    setError("");
    setSuccess("");
    const { error: submitError } = await supabase.from("support_tickets").insert({
      user_id: user.id,
      email: user.email || "",
      subject: subject.trim(),
      category,
      message: message.trim()
    });
    setSending(false);
    if (submitError) { setError(submitError.message); return; }
    setSubject("");
    setMessage("");
    setSuccess("Your request has been sent. Our customer care team will review it.");
    await loadTickets();
  }

  const statusLabel = status => status === "in_progress" ? "In progress" : status === "resolved" ? "Resolved" : "Open";

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal support-modal" role="dialog" aria-modal="true" aria-labelledby="support-title">
      <div className="modal-heading"><div><span className="eyebrow">WE'RE HERE TO HELP</span><h2 id="support-title">Customer care</h2><p className="support-intro">Tell us what you need help with. You can follow your requests and read our replies here. You can also email us at <a href="mailto:gomarket.ge@gmail.com">gomarket.ge@gmail.com</a>.</p></div><button className="close-button" onClick={onClose} aria-label="Close">×</button></div>
      <form className="support-form" onSubmit={submitTicket}>
        <label>Topic<select value={category} onChange={event => setCategory(event.target.value)}><option>General question</option><option>Account & login</option><option>Buying an item</option><option>Selling an item</option><option>Payments & safety</option><option>Technical problem</option></select></label>
        <label>Subject<input value={subject} onChange={event => setSubject(event.target.value)} required minLength={3} maxLength={120} placeholder="Briefly describe your issue" /></label>
        <label>How can we help?<textarea value={message} onChange={event => setMessage(event.target.value)} required minLength={10} maxLength={3000} rows={4} placeholder="Explain the problem and include any useful details…" /></label>
        <button className="primary-button" type="submit" disabled={sending}>{sending ? "Sending…" : "Send to customer care"}</button>
      </form>
      {success && <p className="support-success" role="status">{success}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="support-history"><div className="support-history-heading"><h3>Your support requests</h3><button type="button" className="text-button" onClick={loadTickets}>Refresh</button></div>
        {loading ? <p className="messages-muted">Loading your requests…</p> : tickets.length ? tickets.map(ticket => <article className="support-ticket" key={ticket.id}>
          <div className="support-ticket-top"><strong>{ticket.subject}</strong><span className={`admin-status ${ticket.status === "open" ? "pending" : ticket.status}`}>{statusLabel(ticket.status)}</span></div>
          <small>{ticket.category} · {new Date(ticket.created_at).toLocaleString()}</small><p>{ticket.message}</p>
          {ticket.admin_reply && <div className="support-reply"><b>GoMarket customer care</b><p>{ticket.admin_reply}</p></div>}
        </article>) : <p className="messages-muted">You haven't sent a support request yet.</p>}
      </div>
    </section>
  </div>;
}
