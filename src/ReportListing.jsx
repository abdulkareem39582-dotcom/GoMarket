import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { getReportSubmissionError } from "./lib/report-submit-error.js";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { translate as tr } from "./i18n";

const reasons = [
  ["scam", "Scam or suspicious activity"],
  ["counterfeit", "Counterfeit or fake item"],
  ["prohibited_item", "Prohibited item"],
  ["misleading", "Misleading information"],
  ["duplicate", "Duplicate listing"],
  ["wrong_category", "Wrong category"],
  ["other", "Other"]
];

export default function ReportListing({ language = "EN", listing, user, onClose, onSubmitted }) {
  const t = (value) => tr(language, value);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, true);
  const [reason, setReason] = useState("scam");
  const reasonLabels = { scam: "Scam or suspicious activity", counterfeit: "Counterfeit or fake item", prohibited_item: "Prohibited item", misleading: "Misleading information", duplicate: "Duplicate listing", wrong_category: "Wrong category", other: "Other" };
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const submitInFlight = useRef(new Set());
  const currentUserIdRef = useRef(user?.id || null);
  currentUserIdRef.current = user?.id || null;
  const [message, setMessage] = useState("");

  useEffect(() => {
    setLoading(false);
    setMessage("");
  }, [user?.id]);

  async function submit(event) {
    event.preventDefault();
    const submittedBy = user?.id;
    const listingId = listing?.id;
    const lockKey = submittedBy && listingId ? `${submittedBy}:${listingId}` : "";
    if (!submittedBy || !listingId || listing.user_id === submittedBy || submitInFlight.current.has(lockKey)) return;
    submitInFlight.current.add(lockKey);
    setLoading(true);
    setMessage("");
    try {
      const { error } = await supabase.from("listing_reports").insert({
        listing_id: listingId,
        reporter_id: submittedBy,
        reason,
        details: details.trim()
      });
      if (currentUserIdRef.current !== submittedBy) return;
      if (error) {
        setMessage(error.code === "23505" ? t("You already have an open report for this listing.") : getReportSubmissionError(error, t));
        return;
      }
      onSubmitted?.();
    } catch {
      if (currentUserIdRef.current === submittedBy) setMessage(t("Could not submit your report. Please try again."));
    } finally {
      submitInFlight.current.delete(lockKey);
      if (currentUserIdRef.current === submittedBy) setLoading(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby="report-listing-title">
      <div className="modal-heading"><div><span className="eyebrow">{t("HELP KEEP GOMARKET SAFE")}</span><h2 id="report-listing-title">{t("Report this listing")}</h2></div><button className="close-button" onClick={onClose} aria-label={t("Close")}>×</button></div>
      <p className="reporting-listing-title">{listing.title}</p>
      <form onSubmit={submit}>
        <label>{t("Why are you reporting this listing?")}
          <select value={reason} onChange={event => setReason(event.target.value)}>{reasons.map(([value]) => <option key={value} value={value}>{t(reasonLabels[value])}</option>)}</select>
        </label>
        <label>{t("Additional information (optional)")}<textarea rows="4" maxLength="1000" value={details} onChange={event => setDetails(event.target.value)} placeholder={t("Tell our moderation team what happened…")} /></label>
        {message && <p className="auth-message" role="alert">{message}</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t("Cancel")}</button><button className="primary-button" type="submit" disabled={loading}>{loading ? t("Submitting…") : t("Submit report")}</button></div>
      </form>
    </section>
  </div>;
}
