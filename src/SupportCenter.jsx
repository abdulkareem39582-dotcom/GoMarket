import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { translate as tr } from "./i18n";

export default function SupportCenter({ language = "EN", user, onClose }) {
  const t = (value) => tr(language, value);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, true);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("General question");
  const [message, setMessage] = useState("");
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submitInFlight = useRef(new Set());
  const currentUserIdRef = useRef(user?.id || null);
  currentUserIdRef.current = user?.id || null;
  const ticketLoadRequest = useRef(0);

  async function loadTickets(requestedUserId = currentUserIdRef.current) {
    const requestId = ++ticketLoadRequest.current;
    if (!requestedUserId) {
      setTickets([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error: loadError } = await supabase.from("support_tickets")
        .select("id,subject,category,message,status,admin_reply,created_at,updated_at")
        .eq("user_id", requestedUserId).order("created_at", { ascending: false }).limit(20);
      if (requestId !== ticketLoadRequest.current || requestedUserId !== currentUserIdRef.current) return;
      setError(loadError ? t("Could not load your support requests. Please try again.") : "");
      setTickets(data || []);
    } catch {
      if (requestId !== ticketLoadRequest.current || requestedUserId !== currentUserIdRef.current) return;
      setError(t("Could not load your support requests. Please try again."));
      setTickets([]);
    } finally {
      if (requestId === ticketLoadRequest.current && requestedUserId === currentUserIdRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    setTickets([]);
    setLoading(Boolean(user?.id));
    setSending(false);
    setError("");
    setSuccess("");
    setSubject("");
    setMessage("");
    void loadTickets();
    return () => { ticketLoadRequest.current += 1; };
  }, [user?.id]);

  async function submitTicket(event) {
    event.preventDefault();
    const submittedBy = user?.id;
    if (!submittedBy || submitInFlight.current.has(submittedBy)) return;
    submitInFlight.current.add(submittedBy);
    setSending(true);
    setError("");
    setSuccess("");
    try {
      const { error: submitError } = await supabase.from("support_tickets").insert({
        user_id: submittedBy,
        email: user.email || "",
        subject: subject.trim(),
        category,
        message: message.trim()
      });
      if (currentUserIdRef.current !== submittedBy) return;
      if (submitError) {
        setError(t("Could not send your support request. Please try again."));
        return;
      }
      setSubject("");
      setMessage("");
      setSuccess(t("Your request has been sent. Our customer care team will review it."));
      await loadTickets(submittedBy);
    } catch {
      if (currentUserIdRef.current === submittedBy) setError(t("Could not send your support request. Please try again."));
    } finally {
      submitInFlight.current.delete(submittedBy);
      if (currentUserIdRef.current === submittedBy) setSending(false);
    }
  }

  const statusLabel = status => status === "in_progress" ? t("In progress") : status === "resolved" ? t("Resolved") : t("Open");

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} className="modal support-modal" role="dialog" aria-modal="true" aria-labelledby="support-title">
      <div className="modal-heading"><div><span className="eyebrow">{t("WE'RE HERE TO HELP")}</span><h2 id="support-title">{t("Customer care")}</h2><p className="support-intro">{t("Tell us what you need help with. You can follow your requests and read our replies here. You can also email us at")} <a href="mailto:gomarket.ge@gmail.com">gomarket.ge@gmail.com</a>.</p></div><button className="close-button" onClick={onClose} aria-label={t("Close")}>×</button></div>
      <form className="support-form" onSubmit={submitTicket}>
        <label>{t("Topic")}<select value={category} onChange={event => setCategory(event.target.value)}><option value="General question">{t("General question")}</option><option value="Account & login">{t("Account & login")}</option><option value="Buying an item">{t("Buying an item")}</option><option value="Selling an item">{t("Selling an item")}</option><option value="Payments & safety">{t("Payments & safety")}</option><option value="Technical problem">{t("Technical problem")}</option></select></label>
        <label>{t("Subject")}<input value={subject} onChange={event => setSubject(event.target.value)} required minLength={3} maxLength={120} placeholder={t("Briefly describe your issue")} /></label>
        <label>{t("How can we help?")}<textarea value={message} onChange={event => setMessage(event.target.value)} required minLength={10} maxLength={3000} rows={4} placeholder={t("Explain the problem and include any useful details…")} /></label>
        <button className="primary-button" type="submit" disabled={sending}>{sending ? t("Sending…") : t("Send to customer care")}</button>
      </form>
      {success && <p className="support-success" role="status">{success}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="support-history"><div className="support-history-heading"><h3>{t("Your support requests")}</h3><button type="button" className="text-button" onClick={loadTickets}>{t("Refresh")}</button></div>
        {loading ? <p className="messages-muted">{t("Loading your requests…")}</p> : tickets.length ? tickets.map(ticket => <article className="support-ticket" key={ticket.id}>
          <div className="support-ticket-top"><strong>{ticket.subject}</strong><span className={`admin-status ${ticket.status === "open" ? "pending" : ticket.status}`}>{statusLabel(ticket.status)}</span></div>
          <small>{t(ticket.category)} · {new Date(ticket.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small><p>{ticket.message}</p>
          {ticket.admin_reply && <div className="support-reply"><b>{t("GoMarket customer care")}</b><p>{ticket.admin_reply}</p></div>}
        </article>) : <p className="messages-muted">{t("You haven't sent a support request yet.")}</p>}
      </div>
    </section>
  </div>;
}
