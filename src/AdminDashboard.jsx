import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";

export default function AdminDashboard({ user, onClose }) {
  const [reports, setReports] = useState([]);
  const [listingReports, setListingReports] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [tab, setTab] = useState("reports");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    const { data: grant, error: grantError } = await supabase.from("admin_users").select("user_id,role").eq("user_id", user.id).maybeSingle();
    if (grantError || !grant) {
      setError(grantError?.message || "This account does not have administrator access.");
      setLoading(false);
      return;
    }
    const [reportResult, listingReportResult, blockResult, profileResult, logResult] = await Promise.all([
      supabase.from("user_reports").select("*").order("created_at", { ascending: false }),
      supabase.from("listing_reports").select("*, listings(title,user_id)").order("created_at", { ascending: false }),
      supabase.from("user_blocks").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id,display_name,created_at"),
      supabase.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(100)
    ]);
    const failure = reportResult.error || listingReportResult.error || blockResult.error || profileResult.error || logResult.error;
    if (failure) setError(failure.message);
    setReports(reportResult.data || []);
    setListingReports(listingReportResult.data || []);
    setBlocks(blockResult.data || []);
    setProfiles(profileResult.data || []);
    setLogs(logResult.data || []);
    setLoading(false);
  }

  useEffect(() => { loadDashboard(); }, [user.id]);

  const profileMap = useMemo(() => Object.fromEntries(profiles.map(p => [p.id, p])), [profiles]);
  const pending = reports.filter(r => !r.status || r.status === "open" || r.status === "pending").length;
  const resolved = reports.filter(r => r.status === "resolved").length;
  const dismissed = reports.filter(r => r.status === "dismissed").length;
  const filteredReports = reports.filter(r => {
    const reporter = profileMap[r.reporter_id]?.display_name || r.reporter_id;
    const target = profileMap[r.reported_user_id]?.display_name || r.reported_user_id;
    return `${reporter} ${target} ${r.reason} ${r.status}`.toLowerCase().includes(search.toLowerCase());
  });

  async function updateReport(report, status) {
    const { error: updateError } = await supabase.from("user_reports").update({ status }).eq("id", report.id);
    if (updateError) { setError(updateError.message); return; }
    const action = status === "resolved" ? "report_resolved" : "report_dismissed";
    const { error: logError } = await supabase.from("admin_audit_logs").insert({
      admin_id: user.id, report_id: report.id, target_user_id: report.reported_user_id,
      action, notes: `Report marked ${status}`
    });
    if (logError) setError(logError.message);
    await loadDashboard();
  }

  async function updateListingReport(report, status) {
    const { error: updateError } = await supabase.from("listing_reports").update({ status }).eq("id", report.id);
    if (updateError) { setError(updateError.message); return; }
    const action = status === "resolved" ? "listing_report_resolved" : "listing_report_dismissed";
    const { error: logError } = await supabase.from("admin_audit_logs").insert({
      admin_id: user.id,
      target_user_id: report.listings?.user_id || null,
      action,
      notes: `Listing report ${report.id} for "${report.listings?.title || "deleted listing"}" marked ${status}. Reason: ${report.reason}. ${report.details || ""}`
    });
    if (logError) setError(logError.message);
    await loadDashboard();
  }

  async function recordWarning(report) {
    const notes = window.prompt("Add an internal note about this warning (optional):") || "Warning recorded for review";
    const { error: logError } = await supabase.from("admin_audit_logs").insert({
      admin_id: user.id, report_id: report.id, target_user_id: report.reported_user_id,
      action: "warning_recorded", notes
    });
    if (logError) setError(logError.message);
    else setError("Warning action recorded in the moderation audit log. No automatic message was sent to the user.");
    await loadDashboard();
  }

  return <div className="modal-backdrop admin-backdrop"><section className="modal admin-modal" role="dialog" aria-modal="true" aria-label="Admin moderation dashboard">
    <div className="modal-heading"><div><span className="eyebrow">GOMARKET CONTROL CENTER</span><h2>Admin moderation</h2></div><button className="close-button" onClick={onClose} aria-label="Close">×</button></div>
    {loading ? <p>Loading moderation data…</p> : error && reports.length === 0 && blocks.length === 0 ? <div className="admin-error" role="alert">{error}</div> : <>
      <div className="admin-stats">
        <article><span>User reports</span><strong>{reports.length}</strong></article>
        <article><span>Listing reports</span><strong>{listingReports.filter(r => r.status === "open").length}</strong></article>
        <article><span>Pending</span><strong>{pending}</strong></article>
        <article><span>Resolved</span><strong>{resolved}</strong></article>
        <article><span>Dismissed</span><strong>{dismissed}</strong></article>
        <article><span>Blocks</span><strong>{blocks.length}</strong></article>
      </div>
      <nav className="admin-tabs">
        <button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}>User reports ({reports.length})</button>
        <button className={tab === "listingReports" ? "active" : ""} onClick={() => setTab("listingReports")}>Listing reports ({listingReports.length})</button>
        <button className={tab === "blocks" ? "active" : ""} onClick={() => setTab("blocks")}>Blocked users ({blocks.length})</button>
        <button className={tab === "users" ? "active" : ""} onClick={() => setTab("users")}>Users ({profiles.length})</button>
        <button className={tab === "logs" ? "active" : ""} onClick={() => setTab("logs")}>Audit log</button>
      </nav>
      <input className="admin-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reports or users…" />
      {tab === "reports" && <div className="admin-list">{filteredReports.length ? filteredReports.map(report => <article className="admin-row" key={report.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{profileMap[report.reported_user_id]?.display_name || "Unknown user"}</strong><span className={`admin-status ${report.status === "open" ? "pending" : (report.status || "pending")}`}>{report.status === "open" ? "pending" : (report.status || "pending")}</span></div>
          <p><b>Reported by:</b> {profileMap[report.reporter_id]?.display_name || "Unknown user"}</p><p><b>Reason:</b> {report.reason}</p><small>{new Date(report.created_at).toLocaleString()}</small></div>
        <div className="admin-row-actions"><button className="secondary-button" onClick={() => recordWarning(report)}>Record warning</button><button className="secondary-button" onClick={() => updateReport(report,"dismissed")} disabled={report.status === "dismissed"}>Dismiss</button><button className="primary-button" onClick={() => updateReport(report,"resolved")} disabled={report.status === "resolved"}>Resolve</button></div>
      </article>) : <p className="messages-muted">No reports found.</p>}</div>}
      {tab === "listingReports" && <div className="admin-list">{listingReports.length ? listingReports.filter(r => `${r.listings?.title || ""} ${r.reason} ${r.status} ${r.details || ""}`.toLowerCase().includes(search.toLowerCase())).map(report => <article className="admin-row" key={report.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{report.listings?.title || "Listing no longer available"}</strong><span className={`admin-status ${report.status === "open" ? "pending" : report.status}`}>{report.status}</span></div>
          <p><b>Reason:</b> {report.reason.replaceAll("_", " ")}</p>{report.details && <p>{report.details}</p>}<small>Listing owner: {profileMap[report.listings?.user_id]?.display_name || "Unknown seller"} · Reported {new Date(report.created_at).toLocaleString()}</small></div>
        <div className="admin-row-actions"><button className="secondary-button" onClick={() => updateListingReport(report,"dismissed")} disabled={report.status === "dismissed"}>Dismiss</button><button className="primary-button" onClick={() => updateListingReport(report,"resolved")} disabled={report.status === "resolved"}>Resolve</button></div>
      </article>) : <p className="messages-muted">No listing reports found.</p>}</div>}
      {tab === "blocks" && <div className="admin-list">{blocks.length ? blocks.map((block,index) => <article className="admin-row" key={index}><div className="admin-row-main"><strong>{profileMap[block.blocked_id]?.display_name || block.blocked_id}</strong><p>Blocked by {profileMap[block.blocker_id]?.display_name || block.blocker_id}</p><small>{new Date(block.created_at).toLocaleString()}</small></div></article>) : <p className="messages-muted">No user blocks recorded.</p>}</div>}
      {tab === "users" && <div className="admin-list">{profiles.filter(p => `${p.display_name} ${p.id}`.toLowerCase().includes(search.toLowerCase())).map(p => <article className="admin-row" key={p.id}><div className="admin-row-main"><strong>{p.display_name || "GoMarket user"}</strong><small>{p.id}</small><small>Reports received: {reports.filter(r => r.reported_user_id === p.id).length} · Blocks received: {blocks.filter(b => b.blocked_id === p.id).length}</small></div></article>)}</div>}
      {tab === "logs" && <div className="admin-list">{logs.length ? logs.map(log => <article className="admin-row" key={log.id}><div className="admin-row-main"><strong>{log.action.replaceAll("_"," ")}</strong><p>{log.notes || "—"}</p><small>Target: {profileMap[log.target_user_id]?.display_name || log.target_user_id || "—"} · {new Date(log.created_at).toLocaleString()}</small></div></article>) : <p className="messages-muted">No moderation actions yet.</p>}</div>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <p className="admin-footnote">Listing reports can be reviewed and resolved here. Account suspension and permanent bans still require a separate secure server-side moderation action.</p>
    </>}
  </section></div>;
}
