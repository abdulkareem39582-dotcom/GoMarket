import { useRef, useState } from "react";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";
import { LISTING_REPORT_REASONS, validateReportPayload } from "./lib/seller-trust-utils.js";

const reasons = [
  ["scam", "Scam or suspicious activity"],
  ["counterfeit", "Counterfeit or fake item"],
  ["prohibited_item", "Prohibited item"],
  ["misleading", "Misleading information"],
  ["duplicate", "Duplicate listing"],
  ["wrong_category", "Wrong category"],
  ["harassment", "Harassment or abusive behaviour"],
  ["other", "Other"]
];

export default function ReportListing({ language = "EN", listing, user, onClose, onSubmitted }) {
  const t = (value) => tr(language, value);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, true);
  const [reason, setReason] = useState("scam");
  const reasonLabels = { scam: "Scam or suspicious activity", counterfeit: "Counterfeit or fake item", prohibited_item: "Prohibited item", misleading: "Misleading information", duplicate: "Duplicate listing", wrong_category: "Wrong category", harassment: "Harassment or abusive behaviour", other: "Other" };
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (!user?.id || !listing?.id || listing.user_id === user.id || loading) return;
    const validation = validateReportPayload({ targetId: listing.id, reporterId: user.id, reason, details }, LISTING_REPORT_REASONS);
    if (!validation.valid) { setMessage(t("Please check the report details and try again.")); return; }
    setLoading(true);
    setMessage("");
    try {
      const { error } = await supabase.from("listing_reports").insert({
        listing_id: listing.id,
        reporter_id: user.id,
        reason,
        details: validation.value.details
      });
      if (error) {
        setMessage(error.code === "23505" ? t("You already have an open report for this listing.") : t("Could not submit your report. Please try again."));
        return;
      }
      onSubmitted?.();
    } catch {
      setMessage(t("Could not submit your report. Please try again."));
    } finally {
      setLoading(false);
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
