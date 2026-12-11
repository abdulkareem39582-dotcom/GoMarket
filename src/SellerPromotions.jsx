import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";

const locale = language => language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";

export default function SellerPromotions({ user, listings = [], language = "EN", isAdmin = false, onOpenListing, onOpenSellerProfile }) {
  const t = value => tr(language, value);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const [adminStatusFilter, setAdminStatusFilter] = useState("pending");
  const [adminSortOrder, setAdminSortOrder] = useState("oldest");
  const [adminSearch, setAdminSearch] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [approvingId, setApprovingId] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [hasMoreAdminRows, setHasMoreAdminRows] = useState(false);
  const [loadingMoreAdminRows, setLoadingMoreAdminRows] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingSellerId, setCheckingSellerId] = useState("");
  const [otherPendingCounts, setOtherPendingCounts] = useState({});
  const [otherPendingErrors, setOtherPendingErrors] = useState({});
  const lastExpiryRefresh = useRef(0);
  const loadSequence = useRef(0);
  const actionLock = useRef(null);
  const loadMoreLock = useRef(null);
  const sessionSequence = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  async function attachSellerProfiles(promotionRows) {
    if (!isAdmin || !promotionRows?.length) return promotionRows || [];
    const sellerIds = [...new Set(promotionRows.map(row => row.seller_id).filter(Boolean))];
    if (!sellerIds.length) return promotionRows;
    try {
      const { data: profiles } = await supabase.from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", sellerIds);
      const profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
      return promotionRows.map(row => ({ ...row, sellerProfile: profileMap.get(row.seller_id) || null }));
    } catch {
      // Keep the moderation queue usable if optional profile enrichment fails.
      return promotionRows;
    }
  }

  async function load({ silent = false, refresh = false } = {}) {
    const sequence = ++loadSequence.current;
    if (refresh) {
      setRefreshing(true);
      setError("");
    } else {
      setRefreshing(false);
      if (!silent) {
        setLoading(true);
        setError("");
      }
    }
    try {
      let query = supabase.from("listing_promotions")
        .select("id,listing_id,seller_id,promotion_type,status,requested_at,reviewed_at,reviewed_by,starts_at,expires_at,admin_note,listings(*)")
        .order("requested_at", { ascending: false })
        .order("id", { ascending: false });
      if (!isAdmin) query = query.eq("seller_id", user.id);
      const pageSize = isAdmin ? 200 : 100;
      const { data, error: loadError } = await query.range(0, pageSize - 1);
      if (sequence !== loadSequence.current) return;
      if (loadError) {
        if (!silent) {
          setError(t("Could not load promotion requests. Apply the GoMarket promotions migration if it has not been applied."));
          if (!refresh) setRows([]);
        }
      } else {
        const enrichedRows = await attachSellerProfiles(data || []);
        if (sequence !== loadSequence.current) return;
        setRows(enrichedRows);
        if (isAdmin) setHasMoreAdminRows((data || []).length === 200);
      }
    } catch {
      if (sequence === loadSequence.current && !silent) {
        setError(t("Could not load promotion requests. Apply the GoMarket promotions migration if it has not been applied."));
        if (!refresh) setRows([]);
      }
    } finally {
      if (sequence === loadSequence.current) {
        if (refresh) setRefreshing(false);
        else if (!silent) setLoading(false);
      }
    }
  }

  useEffect(() => {
    ++sessionSequence.current;
    actionLock.current = null;
    loadMoreLock.current = null;
    setBusyId("");
    setRows([]);
    setHasMoreAdminRows(false);
    setCheckingSellerId("");
    setOtherPendingCounts({});
    setOtherPendingErrors({});
    setLoadingMoreAdminRows(false);
    setError("");
    setNotice("");
    if (user?.id) {
      setLoading(true);
      load();
    } else {
      setLoading(false);
      setBusyId("");
    }
    return () => {
      ++loadSequence.current;
    };
  }, [user?.id, isAdmin]);

  useEffect(() => {
    const hasExpiredActivePromotion = rows.some(row => row.status === "active" && row.expires_at && new Date(row.expires_at).getTime() <= clock);
    if (!isAdmin && user?.id && hasExpiredActivePromotion && clock - lastExpiryRefresh.current >= 5 * 60_000) {
      lastExpiryRefresh.current = clock;
      load({ silent: true });
    }
  }, [clock, rows, user?.id, isAdmin]);

  async function loadMoreAdminRows() {
    if (!isAdmin || loadMoreLock.current || !hasMoreAdminRows) return;
    const pageToken = {};
    const sequence = loadSequence.current;
    const session = sessionSequence.current;
    const offset = rows.length;
    loadMoreLock.current = pageToken;
    setLoadingMoreAdminRows(true);
    try {
      const { data, error: pageError } = await supabase.from("listing_promotions")
        .select("id,listing_id,seller_id,promotion_type,status,requested_at,reviewed_at,reviewed_by,starts_at,expires_at,admin_note,listings(title)")
        .order("requested_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + 199);
      if (sequence !== loadSequence.current || session !== sessionSequence.current) return;
      if (pageError) {
        setError(t("Could not load more promotion requests."));
        return;
      }
      const pageRows = await attachSellerProfiles(data || []);
      if (sequence !== loadSequence.current || session !== sessionSequence.current) return;
      setRows(current => {
        const existingIds = new Set(current.map(row => row.id));
        return [...current, ...pageRows.filter(row => !existingIds.has(row.id))];
      });
      setHasMoreAdminRows(pageRows.length === 200);
    } catch {
      if (sequence === loadSequence.current && session === sessionSequence.current) setError(t("Could not load more promotion requests."));
    } finally {
      if (loadMoreLock.current === pageToken) {
        loadMoreLock.current = null;
        if (session === sessionSequence.current) setLoadingMoreAdminRows(false);
      }
    }
  }

  async function requestPromotion(listing) {
    if (actionLock.current) return;
    const actionToken = {};
    const actionSession = sessionSequence.current;
    actionLock.current = actionToken;
    setBusyId(listing.id); setError(""); setNotice("");
    try {
      const { error: insertError } = await supabase.from("listing_promotions").insert({
        listing_id: listing.id, seller_id: user.id, promotion_type: "featured", status: "pending"
      });
      if (actionSession !== sessionSequence.current) return;
      if (insertError) {
        if (insertError.code === "23505") {
          setNotice(t("This ad already has a pending or active promotion. The latest status has been refreshed."));
          await load();
        } else {
          setError(t("Could not submit this promotion request."));
        }
      } else {
        setNotice(t("Promotion request sent for administrator review."));
        await load();
      }
    } catch {
      if (actionSession === sessionSequence.current) setError(t("Could not submit this promotion request."));
    } finally {
      if (actionLock.current === actionToken) {
        actionLock.current = null;
        setBusyId("");
      }
    }
  }

  async function checkOtherPendingRequests(row) {
    if (!isAdmin || !row?.seller_id || checkingSellerId) return;
    const actionSession = sessionSequence.current;
    setCheckingSellerId(row.seller_id);
    setOtherPendingErrors(current => ({ ...current, [row.id]: "" }));
    try {
      const { count, error: countError } = await supabase.from("listing_promotions")
        .select("id", { count: "exact", head: true })
        .eq("seller_id", row.seller_id)
        .eq("status", "pending")
        .neq("id", row.id);
      if (actionSession !== sessionSequence.current) return;
      if (countError) throw countError;
      setOtherPendingCounts(current => ({ ...current, [row.id]: count || 0 }));
    } catch {
      if (actionSession === sessionSequence.current) {
        setOtherPendingErrors(current => ({ ...current, [row.id]: t("Could not check other requests.") }));
      }
    } finally {
      if (actionSession === sessionSequence.current) setCheckingSellerId("");
    }
  }

  async function review(row, decision, adminNote = "") {
    if (actionLock.current) return;
    const actionToken = {};
    const actionSession = sessionSequence.current;
    actionLock.current = actionToken;
    setBusyId(row.id); setError(""); setNotice("");
    try {
      const approved = decision === "active";
      const now = new Date();
      const { data: updatedPromotion, error: updateError } = await supabase.from("listing_promotions").update({
        status: decision,
        reviewed_at: now.toISOString(),
        reviewed_by: user.id,
        admin_note: approved ? null : (adminNote.trim().slice(0, 500) || null),
        starts_at: approved ? now.toISOString() : null,
        expires_at: approved ? new Date(now.getTime() + 7 * 86400000).toISOString() : null
      }).eq("id", row.id).eq("status", "pending").select("id").maybeSingle();
      if (actionSession !== sessionSequence.current) return;
      if (updateError) {
        setError(t("Could not update this promotion request."));
      } else if (!updatedPromotion) {
        setNotice(t("This request was already reviewed by another administrator. The latest status has been refreshed."));
        await load();
      } else {
        setNotice(t(approved ? "Promotion approved for seven days." : "Promotion request rejected."));
        setRejectingId("");
        setApprovingId("");
        setRejectionReason("");
        await load();
      }
    } catch {
      if (actionSession === sessionSequence.current) setError(t("Could not update this promotion request."));
    } finally {
      if (actionLock.current === actionToken) {
        actionLock.current = null;
        setBusyId("");
      }
    }
  }

  const listingById = Object.fromEntries(listings.map(item => [String(item.id), item]));
  const statusLabel = status => t(({ pending: "Pending review", active: "Featured", rejected: "Rejected", expired: "Expired", cancelled: "Cancelled" })[status] || status);
  const promotionHistory = rows.filter(row => row.status !== "pending" && !(row.status === "active" && row.expires_at && new Date(row.expires_at).getTime() > Date.now()));
  const pendingPromotionCount = rows.filter(row => row.status === "pending").length;
  const pendingCountScope = hasMoreAdminRows ? t("Among the latest 200 loaded requests") : t("Across all loaded requests");
  const adminFilteredRows = rows.filter(row => {
    if (adminStatusFilter !== "all" && row.status !== adminStatusFilter) return false;
    const term = adminSearch.trim().toLocaleLowerCase();
    if (!term) return true;
    return [row.listings?.title, row.sellerProfile?.display_name, row.seller_id, row.listing_id, row.status]
      .some(value => String(value || "").toLocaleLowerCase().includes(term));
  }).sort((a, b) => {
    const aTime = new Date(a.requested_at).getTime();
    const bTime = new Date(b.requested_at).getTime();
    const safeA = Number.isFinite(aTime) ? aTime : 0;
    const safeB = Number.isFinite(bTime) ? bTime : 0;
    return adminSortOrder === "oldest" ? safeA - safeB : safeB - safeA;
  });
  const formatWaitingTime = value => {
    const requestedAt = new Date(value).getTime();
    if (!Number.isFinite(requestedAt)) return "";
    const totalMinutes = Math.max(0, Math.floor((clock - requestedAt) / 60_000));
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return days + t("d") + " " + hours + t("h");
    if (hours > 0) return hours + t("h") + " " + minutes + t("m");
    return minutes + t("m");
  };
  const formatDate = value => value ? new Date(value).toLocaleDateString(locale(language)) : "";
  const formatRemaining = value => {
    const milliseconds = new Date(value).getTime() - clock;
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return t("Expired");
    const totalMinutes = Math.ceil(milliseconds / 60_000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return days + t("d") + " " + hours + t("h") + " " + t("remaining");
    if (hours > 0) return hours + t("h") + " " + minutes + t("m") + " " + t("remaining");
    return minutes + t("m") + " " + t("remaining");
  };

  return <section className="promotion-panel">
    <div className="promotion-panel-heading"><div><h3>{t(isAdmin ? "Seller promotion requests" : "Promote your ad")}</h3><p>{t(isAdmin ? "Review free featured placement requests from sellers." : "Request a free seven-day featured badge. GoMarket administrators review every request.")}</p></div><span className="promotion-free-label">{t("Free")}</span></div>
    {error && <p className="promotion-message error" role="alert">{error}</p>}
    {notice && <p className="promotion-message" role="status">{notice}</p>}
    {loading ? <p className="promotion-muted">{t("Loading promotion requests…")}</p> : isAdmin ? (
      <>
        <section className="promotion-pending-summary" aria-live="polite" aria-label={t("Pending promotion requests")}>
          <div><span>{t("Pending promotion requests")}</span><strong>{pendingPromotionCount}</strong></div>
          <small>{pendingCountScope}</small>
          <button type="button" className="promotion-refresh-button" onClick={() => load({ refresh: true })} disabled={refreshing || loadingMoreAdminRows}>
            {refreshing ? t("Refreshing…") : t("Refresh requests")}
          </button>
        </section>
        <div className="promotion-admin-filters">
          <input type="search" aria-label={t("Search promotion requests")} placeholder={t("Search by ad title, seller name or ID")} value={adminSearch} onChange={event => setAdminSearch(event.target.value)} />
          <select aria-label={t("Filter promotion status")} value={adminStatusFilter} onChange={event => setAdminStatusFilter(event.target.value)}>
            <option value="pending">{t("Pending review")}</option>
            <option value="all">{t("All statuses")}</option>
            <option value="active">{t("Featured")}</option>
            <option value="rejected">{t("Rejected")}</option>
            <option value="expired">{t("Expired")}</option>
            <option value="cancelled">{t("Cancelled")}</option>
          </select>
          <select aria-label={t("Sort by request date")} value={adminSortOrder} onChange={event => setAdminSortOrder(event.target.value)}>
            <option value="oldest">{t("Oldest first")}</option>
            <option value="newest">{t("Newest first")}</option>
          </select>
        </div>
        {adminFilteredRows.length ? <div className="promotion-rows">{adminFilteredRows.map(row => <article className="promotion-row" key={row.id}>
          <div><strong>{row.listings?.title || row.listing_id}</strong>{row.listings && onOpenListing && <button type="button" className="promotion-view-listing" onClick={() => onOpenListing(row.listings)}>{t("View listing details")}</button>}<div className="promotion-seller"><span className="promotion-seller-avatar">{row.sellerProfile?.avatar_url ? <img src={row.sellerProfile.avatar_url} alt="" /> : (row.sellerProfile?.display_name || "S").trim().charAt(0).toUpperCase()}</span><span className="promotion-seller-details"><strong>{onOpenSellerProfile ? <button type="button" className="promotion-seller-profile-link" aria-label={t("Open seller profile")} onClick={() => onOpenSellerProfile(row.seller_id)}>{row.sellerProfile?.display_name || t("Seller")}</button> : (row.sellerProfile?.display_name || t("Seller"))}</strong><small>{row.seller_id} · {new Date(row.requested_at).toLocaleString(locale(language))}</small>{row.status === "pending" && <small className="promotion-waiting-time">{t("Waiting")}: {formatWaitingTime(row.requested_at)}</small>}{isAdmin && row.status === "pending" && <div className="promotion-other-pending"><button type="button" className="promotion-other-pending-check" disabled={Boolean(checkingSellerId)} onClick={() => checkOtherPendingRequests(row)}>{checkingSellerId === row.seller_id ? t("Checking…") : t("Check other pending requests")}</button>{Object.prototype.hasOwnProperty.call(otherPendingCounts, row.id) && <small className={otherPendingCounts[row.id] > 0 ? "has-other-pending" : ""} role="status">{otherPendingCounts[row.id] > 0 ? t("Other pending requests: {count}").replace("{count}", String(otherPendingCounts[row.id])) : t("No other pending requests")}</small>}{otherPendingErrors[row.id] && <small role="alert">{otherPendingErrors[row.id]}</small>}</div>}</span></div><span className={`promotion-status ${row.status}`}>{statusLabel(row.status)}</span></div>
          {row.status === "pending" && <div className="promotion-actions"><button type="button" className="primary-button" disabled={busyId === row.id} onClick={() => { setApprovingId(approvingId === row.id ? "" : row.id); setRejectingId(""); setRejectionReason(""); }}>{t("Approve for 7 days")}</button><button type="button" className="secondary-button" disabled={busyId === row.id} onClick={() => { setRejectingId(rejectingId === row.id ? "" : row.id); setApprovingId(""); setRejectionReason(""); }}>{t("Reject")}</button></div>}
          {approvingId === row.id && <div className="promotion-confirmation" role="group" aria-label={t("Confirm approval")}><p>{t("Confirm approval details")}</p><div><button type="button" className="primary-button" disabled={busyId === row.id} onClick={() => review(row, "active")}>{t("Confirm approval")}</button><button type="button" className="secondary-button" onClick={() => setApprovingId("")}>{t("Cancel")}</button></div></div>}
          {rejectingId === row.id && <div className="promotion-rejection-form"><p className="promotion-confirmation-copy">{t("Confirm rejection details")}</p><label htmlFor={"promotion-reason-" + row.id}>{t("Reason for rejection (optional)")}</label><textarea id={"promotion-reason-" + row.id} rows={2} maxLength={500} value={rejectionReason} onChange={event => setRejectionReason(event.target.value)} placeholder={t("Explain what the seller should improve…")} /><div><button type="button" className="primary-button" disabled={busyId === row.id} onClick={() => review(row, "rejected", rejectionReason)}>{t("Confirm rejection")}</button><button type="button" className="secondary-button" onClick={() => { setRejectingId(""); setRejectionReason(""); }}>{t("Cancel")}</button></div></div>}
        </article>)}</div> : <p className="promotion-muted">{t(rows.length ? "No promotion requests match your filters." : "No promotion requests.")}</p>}
        {hasMoreAdminRows && <button type="button" className="secondary-button promotion-load-more" disabled={loadingMoreAdminRows} onClick={loadMoreAdminRows}>{t(loadingMoreAdminRows ? "Loading more…" : "Load more requests")}</button>}

      </>
    ) : (
      <>
        <div className="promotion-listings">{listings.filter(item => item.status === "active").map(item => {
          const request = rows.find(row => String(row.listing_id) === String(item.id) && (row.status === "pending" || row.status === "active"));
          const expiredAwaitingSync = request?.status === "active" && request.expires_at && new Date(request.expires_at).getTime() <= clock;
          return <article className="promotion-row" key={item.id}><div><strong>{item.title}</strong><small>{t("Featured placement lasts seven days after approval.")}</small>{request && <span className={`promotion-status ${request.status}`}>{expiredAwaitingSync ? t("Expiry processing") : statusLabel(request.status)}{request.status === "active" && request.expires_at ? <><span className="promotion-countdown" aria-live="off">{formatRemaining(request.expires_at)}</span><small>{t("Until")} {new Date(request.expires_at).toLocaleDateString(locale(language))}</small></> : ""}</span>}</div><button type="button" className="secondary-button" disabled={Boolean(request) || busyId === item.id} onClick={() => requestPromotion(item)}>{busyId === item.id ? t("Sending…") : request ? t(expiredAwaitingSync ? "Expiry processing" : request.status === "active" ? "Featured" : "Pending review") : t("Request free feature")}</button></article>;
        })}</div>
        {!listings.some(item => item.status === "active") && <p className="promotion-muted">{t("You need an active ad before requesting promotion.")}</p>}
        <div className="promotion-history">
          <h4>{t("Promotion history")}</h4>
          {promotionHistory.length ? <div className="promotion-rows">{promotionHistory.map(row => (
            <article className="promotion-history-row" key={row.id}>
              <div><strong>{row.listings?.title || listingById[String(row.listing_id)]?.title || t("Listing unavailable")}</strong>
                <span className={"promotion-status " + row.status}>{statusLabel(row.status)}</span>
              </div>
              <small>{t("Requested")}: {formatDate(row.requested_at)}{row.starts_at ? " · " + t("Started") + ": " + formatDate(row.starts_at) : ""}{row.expires_at ? " · " + t("Ended") + ": " + formatDate(row.expires_at) : ""}</small>
              {row.status === "rejected" && <div className="promotion-rejection-guidance">
                {row.admin_note ? <p className="promotion-rejection-note"><strong>{t("Admin feedback")}:</strong> {row.admin_note}</p> : <p className="promotion-rejection-note">{t("The administrator did not leave a specific reason. Review your ad and the promotion rules before trying again.")}</p>}
                <p>{t("Review the feedback, make any needed changes to your ad, then resubmit while the ad is active.")}</p>
              </div>}
              {row.status === "rejected" && (listingById[String(row.listing_id)] || row.listings)?.status === "active" && <button type="button" className="secondary-button promotion-resubmit" disabled={busyId === row.listing_id} onClick={() => requestPromotion(listingById[String(row.listing_id)] || row.listings)}>{t(busyId === row.listing_id ? "Sending…" : "Resubmit promotion request")}</button>}
            </article>
          ))}</div> : <p className="promotion-muted">{t("No previous promotions yet.")}</p>}
        </div>
      </>
    )}
  </section>;
}
