import { useRef, useEffect, useMemo, useState } from "react";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";
import { SELLER_IDENTITY_VERIFICATION_ENABLED, LISTING_PROMOTIONS_ENABLED, SERVICE_PAYMENTS_ENABLED } from "./lib/feature-flags.js";
import SellerPromotions from "./SellerPromotions";
import { filterAdminRecords, buildAdminDailyActivity, buildAdminMarketplacePerformance } from "./lib/admin-filter-utils.js";

const csvCell = value => {
  let text = value == null ? "" : String(value);
  // Prevent user-submitted report text from being interpreted as a spreadsheet formula.
  if (/^\s*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

function createModerationOperationId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readPendingModerationOperation(storageKey) {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    const validId = typeof value?.operationId === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.operationId);
    return validId ? value : null;
  } catch {
    return null;
  }
}

function writePendingModerationOperation(storageKey, value) {
  if (typeof sessionStorage === "undefined") return false;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function hashModerationReason(reason) {
  if (!globalThis.crypto?.subtle || typeof TextEncoder === "undefined") return null;
  try {
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(reason),
    );
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function clearPendingModerationOperation(storageKey) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // A stale session entry is harmless after the operation succeeds.
  }
}

function downloadAdminCsv(filename, rows) {
  const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminDashboard({ language = "EN", user, onClose }) {
  const t = (value) => tr(language, value);
  const dialogRef = useRef(null);
  const dashboardRequestRef = useRef(0);
  const evidenceRequestRef = useRef(0);
  const moderationOperationIdsRef = useRef(new Map());
  const moderationLockRequestRef = useRef(0);
  const currentAdminUserIdRef = useRef(user.id);
  currentAdminUserIdRef.current = user.id;
  useDialogFocus(dialogRef, true);
  const [reports, setReports] = useState([]);
  const [listingReports, setListingReports] = useState([]);
  const [listings, setListings] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [verificationRequests, setVerificationRequests] = useState([]);
  const [riskFlags, setRiskFlags] = useState([]);
  const [adminIds, setAdminIds] = useState([]);
  const [moderation, setModeration] = useState([]);
  const [moderationOperationLocks, setModerationOperationLocks] = useState([]);
  const [moderationLocksReady, setModerationLocksReady] = useState(false);
  const [refreshingModerationLocks, setRefreshingModerationLocks] = useState(false);
  const [evidenceByReport, setEvidenceByReport] = useState({});
  const [expandedEvidence, setExpandedEvidence] = useState("");
  const [evidenceLoading, setEvidenceLoading] = useState("");
  const [logs, setLogs] = useState([]);
  const [tab, setTab] = useState("reports");
  const [search, setSearch] = useState("");
  const [reportStatusFilter, setReportStatusFilter] = useState("all");
  useEffect(() => {
    moderationLockRequestRef.current += 1;
    setModerationOperationLocks([]);
    setModerationLocksReady(false);
    setRefreshingModerationLocks(false);
    evidenceRequestRef.current += 1;
    setEvidenceByReport({});
    setExpandedEvidence("");
    setEvidenceLoading("");
  }, [user.id]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [transactions, setTransactions] = useState([]);
  const [servicePaymentOrders, setServicePaymentOrders] = useState([]);
  const [servicePaymentOrdersReady, setServicePaymentOrdersReady] = useState(false);
  const [paymentOrderStatusFilter, setPaymentOrderStatusFilter] = useState("all");
  const [reconcilingOrderId, setReconcilingOrderId] = useState("");
  const [transactionTrackingReady, setTransactionTrackingReady] = useState(false);
  const [analytics, setAnalytics] = useState({ totalUsers: 0, totalListings: 0, activeListings: 0, newUsers: 0, newListings: 0, activeUsers7d: 0, activeUsers30d: 0, activityTrackingReady: false, daily: [] });
  const marketplacePerformance = useMemo(() => buildAdminMarketplacePerformance(listings), [listings]);
  const transactionPerformance = useMemo(() => {
    const byCurrency = new Map();
    for (const transaction of transactions) {
      const currency = String(transaction.currency || "GEL").toUpperCase();
      const current = byCurrency.get(currency) || { currency, count: 0, gross: 0, commission: 0, sellerNet: 0 };
      current.count += 1;
      current.gross += Number(transaction.gross_amount) || 0;
      current.commission += Number(transaction.commission_amount) || 0;
      current.sellerNet += Number(transaction.seller_net_amount) || 0;
      byCurrency.set(currency, current);
    }
    return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency));
  }, [transactions]);

  function exportAdminReport() {
    const exportedAt = new Date().toISOString();
    const rows = [
      ["GoMarket admin analytics report"],
      ["Exported at (UTC)", exportedAt],
      [],
      ["Marketplace metric", "Value"],
      ["Registered users", analytics.totalUsers],
      ["Total listings", analytics.totalListings],
      ["Active listings", analytics.activeListings],
      ["Verified transaction ledger", transactionTrackingReady ? "Configured" : "Not configured"],
      ["Completed transactions in latest sample", transactions.length],
      ["Verified transaction totals by currency"],
      ["Currency", "Transactions", "Gross volume", "Platform commission", "Seller net"],
      ...transactionPerformance.map(item => [item.currency, item.count, item.gross.toFixed(2), item.commission.toFixed(2), item.sellerNet.toFixed(2)]),
      ["Active listing sample size", marketplacePerformance.sampleSize],
      ["Active listings in sample", marketplacePerformance.activeListings],
      ["Asking prices by currency (not sales or revenue)"],
      ["Currency", "Listings with price", "Average asking price", "Minimum asking price", "Maximum asking price"],
      ...marketplacePerformance.askingPrices.map(item => [item.currency, item.count, item.average.toFixed(2), item.min.toFixed(2), item.max.toFixed(2)]),
      ["Top categories"], ["Category", "Active listings"],
      ...marketplacePerformance.categories.map(item => [item.name, item.count]),
      ["Top cities"], ["City", "Active listings"],
      ...marketplacePerformance.cities.map(item => [item.name, item.count]),
      ["New users · 7 days", analytics.newUsers],
      ["New listings · 7 days", analytics.newListings],
      ["Active users · 7 days", analytics.activityTrackingReady ? analytics.activeUsers7d : "Not configured"],
      ["Active users · 30 days", analytics.activityTrackingReady ? analytics.activeUsers30d : "Not configured"],
      [],
      ["Daily activity"],
      ["Date", "New users", "New listings"],
      ...analytics.daily.map(day => [day.date, day.users, day.listings]),
      [],
      ["User reports"],
      ["Report ID", "Status", "Reason", "Details", "Created at"],
      ...reports.map(report => [
        report.id, report.status, report.reason || report.category || "",
        report.details || report.description || "", report.created_at || ""
      ]),
      [],
      ["Listing reports"],
      ["Report ID", "Status", "Reason", "Details", "Listing", "Created at"],
      ...listingReports.map(report => [
        report.id, report.status, report.reason || report.category || "",
        report.details || report.description || "", report.listings?.title || "", report.created_at || ""
      ])
    ];
    const date = new Date().toISOString().slice(0, 10);
    downloadAdminCsv(`gomarket-admin-report-${date}.csv`, rows);
  }

  async function loadDashboard({ quiet = false } = {}) {
    const requestedUserId = user.id;
    const requestId = ++dashboardRequestRef.current;
    const moderationLockRequestId = ++moderationLockRequestRef.current;
    // A dashboard reload invalidates the previous lock snapshot immediately.
    // Account actions remain blocked until this request supplies a fresh result.
    setModerationLocksReady(false);
    setRefreshingModerationLocks(true);
    if (!quiet) setLoading(true);
    setError("");
    const { data: grant, error: grantError } = await supabase.from("admin_users").select("user_id,role").eq("user_id", requestedUserId).maybeSingle();
    if (dashboardRequestRef.current !== requestId || currentAdminUserIdRef.current !== requestedUserId) return;
    if (grantError || !grant) {
      // Fail closed: never leave previously loaded admin data visible after
      // the grant check fails or administrator access has been revoked.
      setReports([]);
      setListingReports([]);
      setListings([]);
      setSupportTickets([]);
      setBlocks([]);
      setProfiles([]);
      setVerificationRequests([]);
      setRiskFlags([]);
      setAdminIds([]);
      setModeration([]);
      if (
        moderationLockRequestRef.current === moderationLockRequestId
        && currentAdminUserIdRef.current === requestedUserId
      ) {
        setModerationOperationLocks([]);
        setModerationLocksReady(false);
        setRefreshingModerationLocks(false);
      }
      setEvidenceByReport({});
      setLogs([]);
      setTransactions([]);
      setServicePaymentOrders([]);
      setAnalytics({ totalUsers: 0, totalListings: 0, activeListings: 0, newUsers: 0, newListings: 0, activeUsers7d: 0, activeUsers30d: 0, activityTrackingReady: false, daily: [] });
      setError(grantError?.message || t("This account does not have administrator access."));
      setLoading(false);
      onClose?.();
      return;
    }
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - 6);
    const sinceIso = since.toISOString();
    const monthSince = new Date();
    monthSince.setDate(monthSince.getDate() - 30);
    const monthSinceIso = monthSince.toISOString();
    const [reportResult, listingReportResult, listingResult, blockResult, profileResult, adminResult, logResult, supportResult, moderationResult, verificationResult, riskResult, userCountResult, listingCountResult, activeListingCountResult, recentProfileResult, recentListingResult, activeUsers7dResult, activeUsers30dResult, transactionResult, servicePaymentOrderResult] = await Promise.all([
      supabase.from("user_reports").select("*").order("created_at", { ascending: false }),
      supabase.from("listing_reports").select("*, listings(title,user_id)").order("created_at", { ascending: false }),
      supabase.from("listings").select("id,title,price,currency,city,category,status,photo_urls,user_id,created_at,details").order("created_at", { ascending: false }).limit(300),
      supabase.from("user_blocks").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id,display_name,created_at"),
      supabase.from("admin_users").select("user_id,role"),
      supabase.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(100),
      supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.functions.invoke("moderate-user", { body: { action: "list" } }),
      SELLER_IDENTITY_VERIFICATION_ENABLED
        ? supabase.from("seller_verification_requests").select("id,user_id,document_path,document_type,status,submitted_at").order("submitted_at", { ascending: false }).limit(200)
        : Promise.resolve({ data: [], error: null }),
      supabase.from("listing_risk_flags").select("*, listings(title,price,currency,city,category,status)").order("detected_at", { ascending: false }).limit(300),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("listings").select("id", { count: "exact", head: true }),
      supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("profiles").select("created_at").gte("created_at", sinceIso).order("created_at", { ascending: true }).limit(1000),
      supabase.from("listings").select("created_at").gte("created_at", sinceIso).order("created_at", { ascending: true }).limit(1000),
      supabase.from("user_activity").select("user_id", { count: "exact", head: true }).gte("last_seen_at", sinceIso),
      supabase.from("user_activity").select("user_id", { count: "exact", head: true }).gte("last_seen_at", monthSinceIso),
      SERVICE_PAYMENTS_ENABLED
        ? supabase.from("marketplace_transactions").select("id,currency,gross_amount,commission_amount,seller_net_amount,status,completed_at").eq("status", "completed").order("completed_at", { ascending: false }).limit(1000)
        : Promise.resolve({ data: [], error: null }),
      SERVICE_PAYMENTS_ENABLED
        ? supabase.from("service_payment_orders").select("id,user_id,listing_id,service_code,status,currency,amount,merchant_payment_id,provider_payment_id,provider_transaction_id,created_at,updated_at,paid_at,listings(title)").order("created_at", { ascending: false }).limit(500)
        : Promise.resolve({ data: [], error: null })
    ]);
    if (dashboardRequestRef.current !== requestId || currentAdminUserIdRef.current !== requestedUserId) return;
    const failure = reportResult.error || listingReportResult.error || listingResult.error || blockResult.error || profileResult.error || adminResult.error || logResult.error || supportResult.error || moderationResult.error || moderationResult.data?.error || verificationResult.error || riskResult.error || userCountResult.error || listingCountResult.error || activeListingCountResult.error || recentProfileResult.error || recentListingResult.error;
    if (failure) setError(t("Could not load moderation data. Please try again."));
    setReports(reportResult.data || []);
    setListingReports(listingReportResult.data || []);
    setListings(listingResult.data || []);
    setBlocks(blockResult.data || []);
    setProfiles(profileResult.data || []);
    setAdminIds((adminResult.data || []).map(row => row.user_id));
    setLogs(logResult.data || []);
    setSupportTickets(supportResult.data || []);
    setModeration(moderationResult.data?.moderation || []);
    if (
      moderationLockRequestRef.current === moderationLockRequestId
      && currentAdminUserIdRef.current === requestedUserId
    ) {
      setModerationOperationLocks(Array.isArray(moderationResult.data?.operation_locks) ? moderationResult.data.operation_locks : []);
      setModerationLocksReady(!moderationResult.error && !moderationResult.data?.error && Array.isArray(moderationResult.data?.operation_locks));
      setRefreshingModerationLocks(false);
    }
    setVerificationRequests(verificationResult.data || []);
    setRiskFlags(riskResult.data || []);
    setTransactions(transactionResult.error ? [] : (transactionResult.data || []));
    setTransactionTrackingReady(!transactionResult.error);
    setServicePaymentOrders(servicePaymentOrderResult.error ? [] : (servicePaymentOrderResult.data || []));
    setServicePaymentOrdersReady(!servicePaymentOrderResult.error);
    const recentUsers = recentProfileResult.data || [];
    const recentListings = recentListingResult.data || [];
    const daily = buildAdminDailyActivity(
      recentUsers,
      recentListings,
      new Date(),
      language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB"
    );
    setAnalytics({
      totalUsers: userCountResult.count || 0,
      totalListings: listingCountResult.count || 0,
      activeListings: activeListingCountResult.count || 0,
      newUsers: recentUsers.length,
      newListings: recentListings.length,
      activeUsers7d: activeUsers7dResult.error ? 0 : (activeUsers7dResult.count || 0),
      activeUsers30d: activeUsers30dResult.error ? 0 : (activeUsers30dResult.count || 0),
      activityTrackingReady: !activeUsers7dResult.error && !activeUsers30dResult.error,
      daily
    });
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    let refreshTimer;
    let channel;

    loadDashboard();

    const startRealtime = async () => {
      // Only subscribe after confirming this signed-in user has an admin grant.
      const { data: grant, error: grantError } = await supabase
        .from("admin_users")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active || grantError || !grant) return;

      const refreshQuietly = () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          if (active) loadDashboard({ quiet: true });
        }, 350);
      };

      channel = supabase
        .channel(`admin-dashboard-${user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "user_reports" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "listing_reports" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "user_blocks" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, refreshQuietly);
      if (SELLER_IDENTITY_VERIFICATION_ENABLED) {
        channel = channel.on("postgres_changes", { event: "*", schema: "public", table: "seller_verification_requests" }, refreshQuietly);
      }
      channel = channel
        .on("postgres_changes", { event: "*", schema: "public", table: "listing_risk_flags" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "user_moderation" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "admin_audit_logs" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, refreshQuietly)
        .on("postgres_changes", { event: "*", schema: "public", table: "listings" }, refreshQuietly)
        .subscribe();
    };

    startRealtime();

    return () => {
      active = false;
      clearTimeout(refreshTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [user.id, language]);

  const profileMap = useMemo(() => Object.fromEntries(profiles.map(p => [p.id, p])), [profiles]);
  const moderationMap = useMemo(() => Object.fromEntries(moderation.map(row => [row.user_id, row])), [moderation]);
  const pending = reports.filter(r => !r.status || r.status === "open" || r.status === "pending" || r.status === "reviewing").length;
  const resolved = reports.filter(r => r.status === "resolved").length;
  const dismissed = reports.filter(r => r.status === "dismissed").length;
  const filteredReports = filterAdminRecords(reports, {
    query: search,
    status: reportStatusFilter,
    getSearchText: r => `${profileMap[r.reporter_id]?.display_name || r.reporter_id} ${profileMap[r.reported_user_id]?.display_name || r.reported_user_id} ${r.reason} ${r.status}`
  });
  const filteredListingReports = filterAdminRecords(listingReports, {
    query: search,
    status: reportStatusFilter,
    getSearchText: r => `${r.listings?.title || ""} ${profileMap[r.reporter_id]?.display_name || r.reporter_id} ${profileMap[r.listings?.user_id]?.display_name || r.listings?.user_id || ""} ${r.reason} ${r.status} ${r.details || ""}`
  });

  async function reconcileServicePayment(order) {
    if (reconcilingOrderId) return;
    setReconcilingOrderId(order.id);
    setError("");
    setNotice("");
    const { data, error: reconcileError } = await supabase.functions.invoke("reconcile-tbc-service-payment", {
      body: { order_id: order.id }
    });
    setReconcilingOrderId("");
    if (reconcileError || data?.error || !data?.ok) {
      setError(data?.error || reconcileError?.message || t("Could not verify this payment with TBC."));
      return;
    }
    setNotice(`${t("TBC verification complete. Verified status")}: ${data.provider_status} · ${t("Recorded order status")}: ${data.status}${data.changed ? ` · ${t("Order updated")}` : ` · ${t("No status change")}`}`);
    await loadDashboard({ quiet: true });
  }

  async function recordServicePaymentReviewNote(order) {
    const promptValue = window.prompt(t("Add an internal payment investigation note (max 1000 characters):"));
    if (promptValue === null) return;
    const note = promptValue.trim();
    if (!note) return;
    if (note.length > 1000) {
      setError(t("Payment investigation notes must be 1000 characters or fewer."));
      return;
    }
    const { error } = await supabase.rpc("admin_record_service_payment_review_note", {
      p_order_id: order.id,
      p_notes: note,
    });
    if (error) {
      setError(error.message || t("Could not save the payment investigation note."));
      return;
    }
    setNotice(t("Internal payment investigation note saved to the admin audit log."));
    await loadDashboard({ quiet: true });
  }

  async function updateReport(report, status) {
    const { error } = await supabase.rpc("admin_update_user_report", {
      p_report_id: report.id,
      p_status: status,
    });
    if (error) {
      setError(error.message || t("Could not update this moderation record. Please try again."));
      return;
    }
    await loadDashboard();
  }

  async function updateListingReport(report, status) {
    const { error } = await supabase.rpc("admin_update_listing_report", {
      p_report_id: report.id,
      p_status: status,
    });
    if (error) {
      setError(error.message || t("Could not update this moderation record. Please try again."));
      return;
    }
    await loadDashboard();
  }

  async function reviewRiskFlag(flag, status) {
    const note = window.prompt(t("Add an internal review note (optional):"), "");
    if (note === null) return;
    const { error } = await supabase.rpc("admin_review_listing_risk_flag", {
      p_flag_id: flag.id,
      p_status: status,
      p_review_note: note.trim() || null,
    });
    if (error) {
      setError(error.message || t("Could not update this risk flag. Please try again."));
      return;
    }
    setNotice(t(status === "dismissed" ? "Risk flag dismissed." : "Risk flag marked as reviewed."));
    await loadDashboard();
  }

  async function viewReportEvidence(report) {
    if (expandedEvidence === report.id) {
      evidenceRequestRef.current += 1;
      setExpandedEvidence("");
      setEvidenceLoading("");
      return;
    }
    const requestedUserId = user.id;
    const requestId = ++evidenceRequestRef.current;
    const isCurrentRequest = () =>
      evidenceRequestRef.current === requestId &&
      currentAdminUserIdRef.current === requestedUserId;
    setExpandedEvidence(report.id);
    if (evidenceByReport[report.id]) {
      setEvidenceLoading("");
      return;
    }
    if (!report.conversation_id) {
      setEvidenceByReport(prev => ({ ...prev, [report.id]: { error: t("No linked conversation is available for this report.") } }));
      return;
    }
    setEvidenceLoading(report.id);

    // Record privileged evidence access before reading conversation or message content.
    const { error: auditError } = await supabase.rpc("admin_record_report_evidence_view", {
      p_report_id: report.id,
    });
    if (!isCurrentRequest()) return;
    if (auditError) {
      setEvidenceByReport(prev => ({ ...prev, [report.id]: { error: t("Could not record access to chat evidence. The evidence was not displayed.") } }));
      setEvidenceLoading("");
      return;
    }

    const { data: conversation, error: conversationError } = await supabase
      .from("conversations").select("id,listing_id,buyer_id,seller_id,created_at")
      .eq("id", report.conversation_id).maybeSingle();
    if (!isCurrentRequest()) return;
    if (conversationError || !conversation) {
      setEvidenceByReport(prev => ({ ...prev, [report.id]: { error: t("Could not load the reported conversation.") } }));
      setEvidenceLoading("");
      return;
    }
    const { data: messages, error: messagesError } = await supabase
      .from("messages").select("id,sender_id,body,image_url,audio_url,created_at")
      .eq("conversation_id", report.conversation_id).order("created_at", { ascending: true }).limit(200);
    if (!isCurrentRequest()) return;
    if (messagesError) {
      setEvidenceByReport(prev => ({ ...prev, [report.id]: { error: t("Could not load chat evidence.") } }));
    } else {
      let evidenceMessages = messages || [];
      let reportedMessageError = "";
      if (report.message_id && !evidenceMessages.some(message => message.id === report.message_id)) {
        const { data: reportedMessage, error: reportedMessageFetchError } = await supabase
          .from("messages").select("id,sender_id,body,image_url,audio_url,created_at")
          .eq("id", report.message_id).maybeSingle();
        if (!isCurrentRequest()) return;
        if (reportedMessageFetchError) reportedMessageError = t("Could not load the reported message.");
        else if (reportedMessage) {
          evidenceMessages = [...evidenceMessages, reportedMessage].sort((a, b) =>
            new Date(a.created_at) - new Date(b.created_at) || String(a.id).localeCompare(String(b.id))
          );
        }
      }
      if (!isCurrentRequest()) return;
      setEvidenceByReport(prev => ({ ...prev, [report.id]: { conversation, messages: evidenceMessages, reportedMessageError } }));
    }
    if (isCurrentRequest()) setEvidenceLoading("");
  }

  async function moderateListing(listing, status) {
    const actionLabel = status === "hidden" ? t("hide this listing") : t("restore this listing");
    if (!window.confirm(`${t("Are you sure you want to")} ${actionLabel}?\n\n${listing.title}`)) return;
    setError("");
    setNotice("");
    const { data: moderationResult, error: updateError } = await supabase.rpc(
      "admin_moderate_listing",
      { p_listing_id: listing.id, p_status: status },
    );
    if (updateError || !moderationResult) {
      setError(updateError?.message || t("Could not update this listing. Please try again."));
      return;
    }

    const { error: notificationError } = await supabase.from("user_notifications").insert({
      user_id: moderationResult.user_id,
      type: status === "hidden" ? "listing_hidden" : "listing_restored",
      title: status === "hidden" ? "Your listing has been hidden" : "Your listing is visible again",
      body: status === "hidden"
        ? `"${moderationResult.title || listing.title}" is no longer visible on GoMarket. Please contact support if you believe this was a mistake.`
        : `"${moderationResult.title || listing.title}" has been restored and is visible on GoMarket again.`,
      listing_id: listing.id
    });
    if (notificationError) {
      setError(t("Listing moderation and audit were saved, but the seller notification could not be sent."));
    } else {
      setNotice(status === "hidden"
        ? t("Listing hidden from the public marketplace and seller notified.")
        : t("Listing restored to the public marketplace and seller notified."));
    }
    await loadDashboard();
  }

  async function openVerificationDocument(request) {
    const requestedUserId = user.id;
    const { data, error: signedError } = await supabase.storage.from("seller-verification").createSignedUrl(request.document_path, 60);
    if (currentAdminUserIdRef.current !== requestedUserId) return;
    if (signedError || !data?.signedUrl) { setError(t("Could not securely open this document.")); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function reviewVerificationRequest(request, status) {
    const note = window.prompt(t(status === "approved" ? "Optional note for the seller:" : "Explain why this document was not approved:"));
    if (note === null) return;
    if (status === "rejected" && !note.trim()) {
      setError(t("Please provide a reason when rejecting a verification request."));
      return;
    }
    setError("");
    setNotice("");
    const { data: decision, error: updateError } = await supabase.rpc("admin_review_seller_verification", {
      p_request_id: request.id,
      p_status: status,
      p_admin_note: note.trim() || null,
    });
    if (updateError || !decision) {
      setError(updateError?.message || t("Could not update this verification request."));
      return;
    }

    let documentCleanupFailed = false;
    if (decision.document_path) {
      const { error: removeError } = await supabase.storage.from("seller-verification").remove([decision.document_path]);
      if (removeError) {
        documentCleanupFailed = true;
      } else {
        const { error: clearPathError } = await supabase.rpc("admin_clear_seller_verification_document", {
          p_request_id: request.id,
          p_expected_document_path: decision.document_path,
        });
        if (clearPathError) documentCleanupFailed = true;
      }
    }

    const approved = status === "approved";
    const { error: notificationError } = await supabase.from("user_notifications").insert({
      user_id: decision.user_id,
      type: approved ? "identity_verified" : "identity_verification_rejected",
      title: approved ? "Your identity is verified" : "Identity verification needs attention",
      body: approved
        ? "Your GoMarket identity verification has been approved. Your seller profile will show the verified badge."
        : (note.trim() || "Your document could not be approved. You can submit a new document from your seller profile."),
    });
    await loadDashboard({ quiet: true });
    if (notificationError) setError(t("The verification decision and audit entry were saved, but the seller notification could not be sent."));
    else if (documentCleanupFailed) setError(t("Decision and audit entry saved, but the identity document could not be fully removed from private storage."));
    else setNotice(t(approved ? "Seller identity verification approved." : "Verification request rejected and seller notified."));
  }

  async function refreshModerationLocks() {
    const requestedUserId = user.id;
    const requestId = ++moderationLockRequestRef.current;
    const isCurrentRequest = () =>
      moderationLockRequestRef.current === requestId &&
      currentAdminUserIdRef.current === requestedUserId;
    setRefreshingModerationLocks(true);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("moderate-user", {
        body: { action: "list" },
      });
      if (!isCurrentRequest()) return;
      if (invokeError || data?.error || !Array.isArray(data?.operation_locks)) {
        setModerationLocksReady(false);
        setError(data?.error || invokeError?.message || t("Could not refresh moderation lock status."));
        return;
      }
      setModerationOperationLocks(data.operation_locks);
      setModerationLocksReady(true);
    } catch (refreshError) {
      if (!isCurrentRequest()) return;
      setModerationLocksReady(false);
      setError(refreshError?.message || t("Could not refresh moderation lock status."));
    } finally {
      if (isCurrentRequest()) setRefreshingModerationLocks(false);
    }
  }

  async function moderateAccount(target, action, durationHours = null) {
    const requestedAdminId = user.id;
    if (refreshingModerationLocks || !moderationLocksReady) {
      setError(t("Cannot verify moderation locks. Refresh the dashboard before trying again."));
      return;
    }
    const existingLock = moderationOperationLocks.find(lock => lock.target_user_id === target.id);
    if (existingLock) {
      setError(`${t("This account has an unresolved moderation operation. Do not start another action.")} ${t("Operation ID:")} ${existingLock.operation_id} · ${t("Status:")} ${existingLock.state}`);
      return;
    }
    const label = action === "restore" ? t("restore this account") : action === "ban" ? t("permanently ban this account") : t("suspend this account");
    if (!window.confirm(`${t("Are you sure you want to")} ${label}?\n\n${target.display_name || target.id}`)) return;

    // Reuse the exact operation ID after an ambiguous response, including
    // after the admin dashboard is remounted in the same browser tab.
    const operationKey = `${requestedAdminId}:${target.id}:${action}`;
    const storageKey = `gomarket:moderation-operation:${requestedAdminId}:${target.id}:${action}`;
    const pendingOperation = moderationOperationIdsRef.current.get(operationKey)
      || readPendingModerationOperation(storageKey);
    if (pendingOperation?.inFlight) return;

    const reason = action === "restore"
      ? ""
      : pendingOperation?.reason ?? (window.prompt(t("Enter the reason for this moderation action:")) || "").trim();
    if (action !== "restore" && !reason) {
      setError(t("A moderation reason is required."));
      return;
    }

    // Reserve synchronously before hashing or any other await. A second click
    // must observe this reservation instead of minting a competing operation ID.
    const operationId = pendingOperation?.operationId || createModerationOperationId();
    const requestDurationHours = pendingOperation?.durationHours ?? durationHours;
    const reservation = { operationId, reason, durationHours: requestDurationHours, inFlight: true };
    moderationOperationIdsRef.current.set(operationKey, reservation);

    const reasonHash = action === "restore" ? "" : await hashModerationReason(reason);
    if (currentAdminUserIdRef.current !== requestedAdminId) {
      // The admin session changed while hashing; do not send this action using
      // the newly active administrator's Supabase session.
      moderationOperationIdsRef.current.delete(operationKey);
      return;
    }
    if (action !== "restore" && !reasonHash) {
      moderationOperationIdsRef.current.delete(operationKey);
      setError(t("This browser cannot verify the original moderation reason. Do not retry this operation from this device."));
      return;
    }
    if (action !== "restore" && pendingOperation && !pendingOperation.reason && !pendingOperation.reasonHash) {
      moderationOperationIdsRef.current.delete(operationKey);
      setError(t("This pending operation predates reason verification. Check the unresolved moderation operations panel; do not retry it."));
      return;
    }
    if (action !== "restore" && pendingOperation && !pendingOperation.reason && pendingOperation.reasonHash !== reasonHash) {
      moderationOperationIdsRef.current.delete(operationKey);
      setError(t("The reason does not match the original pending operation. Use the original reason; do not create a new operation."));
      return;
    }
    const operationState = reservation;
    moderationOperationIdsRef.current.set(operationKey, operationState);
    const pendingOperationSaved = writePendingModerationOperation(storageKey, {
      operationId,
      durationHours: requestDurationHours,
      reasonHash,
    });
    if (!pendingOperationSaved) {
      moderationOperationIdsRef.current.delete(operationKey);
      setError(t("Could not safely save this moderation operation for retry. Enable session storage before trying again."));
      return;
    }

    setError("");
    setNotice("");
    let invokeResult;
    try {
      invokeResult = await supabase.functions.invoke("moderate-user", {
        body: {
          target_user_id: target.id,
          action,
          duration_hours: requestDurationHours,
          reason,
          operation_id: operationId,
        }
      });
    } catch (invokeError) {
      moderationOperationIdsRef.current.set(operationKey, { ...operationState, inFlight: false });
      await refreshModerationLocks();
      setError(`${invokeError?.message || t("Could not update this account.")} ${t("Operation ID:")} ${operationId}`);
      return;
    }

    const { data, error: invokeError } = invokeResult;
    if (invokeError || data?.error) {
      moderationOperationIdsRef.current.set(operationKey, { ...operationState, inFlight: false });
      await refreshModerationLocks();
      setError(`${data?.error || invokeError?.message || t("Could not update this account.")} ${t("Operation ID:")} ${operationId}`);
      return;
    }
    moderationOperationIdsRef.current.delete(operationKey);
    clearPendingModerationOperation(storageKey);
    setNotice(data?.message || t("Account moderation action completed."));
    await loadDashboard();
  }

  async function updateSupportTicket(ticket, updates) {
    setError("");
    setNotice("");
    const updateReply = Object.prototype.hasOwnProperty.call(updates, "admin_reply");
    const { error } = await supabase.rpc("admin_update_support_ticket", {
      p_ticket_id: ticket.id,
      p_status: updates.status || ticket.status,
      p_update_reply: updateReply,
      p_admin_reply: updateReply ? updates.admin_reply : null,
    });
    if (error) {
      setError(error.message || t("Could not update this support ticket. Please try again."));
      return;
    }
    await loadDashboard();
    setNotice(t("Support action saved to the audit log."));
  }

  async function respondToSupportTicket(ticket) {
    const reply = window.prompt(t("Write your reply to this customer:"), ticket.admin_reply || "");
    if (reply === null) return;
    await updateSupportTicket(ticket, { admin_reply: reply.trim(), status: reply.trim() ? "in_progress" : ticket.status });
  }
  async function recordWarning(report) {
    const enteredNotes = window.prompt(t("Add an internal note about this warning (optional):"));
    if (enteredNotes === null) return;
    const notes = enteredNotes.trim();
    if (notes.length > 1000) {
      setError(t("The internal note must be 1,000 characters or fewer."));
      return;
    }
    const { error } = await supabase.rpc("admin_record_user_warning", {
      p_report_id: report.id,
      p_notes: notes || null,
    });
    if (error) setError(error.message || t("Could not record this warning."));
    else setNotice(t("Warning action recorded in the moderation audit log. No automatic message was sent to the user."));
    await loadDashboard();
  }

  const listingReasonLabel = reason => t(({ scam: "Scam or suspicious activity", counterfeit: "Counterfeit or fake item", prohibited_item: "Prohibited item", misleading: "Misleading information", duplicate: "Duplicate listing", wrong_category: "Wrong category", other: "Other" })[reason] || reason.replaceAll("_", " "));

  return <div className="modal-backdrop admin-backdrop"><section ref={dialogRef} tabIndex={-1} className="modal admin-modal" role="dialog" aria-modal="true" aria-label={t("Admin moderation dashboard")}>
    <div className="modal-heading"><div><span className="eyebrow">{t("GOMARKET CONTROL CENTER")}</span><h2>{t("Admin moderation")}</h2></div><button className="close-button" onClick={onClose} aria-label={t("Close")}>×</button></div>
    {loading ? <p>{t("Loading moderation data…")}</p> : error && reports.length === 0 && blocks.length === 0 ? <div className="admin-error" role="alert">{error}</div> : <>
      {!loading && (!moderationLocksReady || moderationOperationLocks.length > 0) && <section className="admin-error" role="alert">
        <div className="admin-row-top">
          <strong>{moderationLocksReady
            ? `${moderationOperationLocks.length} ${t("Unresolved moderation operations")}`
            : t("Moderation lock status could not be loaded. Refresh the dashboard; do not assume there are no pending operations.")}</strong>
          <button type="button" className="secondary-button" onClick={() => {
            setTab("users");
            refreshModerationLocks();
          }} disabled={refreshingModerationLocks}>
            {refreshingModerationLocks ? t("Refreshing…") : t("Refresh lock status")}
          </button>
        </div>
      </section>}
      <section className="admin-analytics" aria-label={t("Marketplace growth overview")}>
        <div className="admin-analytics-heading"><div><h3>{t("Marketplace growth")}</h3><p>{t("Last 7 days, including today")}</p></div><div className="admin-analytics-actions"><span>{t("Live data")}</span><button type="button" className="admin-export-button" onClick={exportAdminReport}>{t("Export CSV")}</button></div></div>
        <div className="admin-stats admin-growth-stats">
          <article><span>{t("Registered users")}</span><strong>{analytics.totalUsers.toLocaleString()}</strong></article>
          <article><span>{t("Total listings")}</span><strong>{analytics.totalListings.toLocaleString()}</strong></article>
          <article><span>{t("Active listings")}</span><strong>{analytics.activeListings.toLocaleString()}</strong></article>
          <article><span>{t("New users · 7 days")}</span><strong>{analytics.newUsers.toLocaleString()}</strong></article>
          <article><span>{t("New listings · 7 days")}</span><strong>{analytics.newListings.toLocaleString()}</strong></article>
          <article><span>{t("Active users · 7 days")}</span><strong>{analytics.activityTrackingReady ? analytics.activeUsers7d.toLocaleString() : "—"}</strong></article>
          <article><span>{t("Active users · 30 days")}</span><strong>{analytics.activityTrackingReady ? analytics.activeUsers30d.toLocaleString() : "—"}</strong></article>
        </div>
        {!analytics.activityTrackingReady && <p className="admin-analytics-note">{t("Active-user tracking requires the database setup script. Existing marketplace totals remain available.")}</p>}
        <div className="admin-growth-chart">
          <div className="admin-growth-chart-title"><strong>{t("Daily activity")}</strong><span><i className="admin-growth-legend-users" />{t("New users")} <i className="admin-growth-legend-listings" />{t("New listings")}</span></div>
          {analytics.daily.map(day => {
            const max = Math.max(1, ...analytics.daily.flatMap(item => [item.users, item.listings]));
            return <div className="admin-growth-day" key={day.date}><span>{day.label}</span><div className="admin-growth-bars"><i className="admin-growth-users" style={{ height: `${Math.max(3, day.users / max * 100)}%` }} title={`${day.users} ${t("new users")}`} /><i className="admin-growth-listings" style={{ height: `${Math.max(3, day.listings / max * 100)}%` }} title={`${day.listings} ${t("new listings")}`} /></div><small>{day.users + day.listings}</small></div>;
          })}
        </div>
        {SERVICE_PAYMENTS_ENABLED && (
<div className="admin-transaction-ledger">
          <div className="admin-performance-heading">
            <strong>{t("Verified transactions & commission")}</strong>
            <span>{transactionTrackingReady ? t("Latest 1,000 completed records") : t("Database setup required")}</span>
          </div>
          {!transactionTrackingReady ? <p className="admin-analytics-note">{t("Transaction tracking is not configured yet. No advertised listing prices are counted as sales or revenue.")}</p> : transactionPerformance.length ? <>
            <p className="admin-analytics-note">{t("Only completed records written by trusted server-side payment verification are included. Totals are shown separately by currency.")}</p>
            <div className="admin-transaction-grid">
              {transactionPerformance.map(item => <article key={item.currency}>
                <strong>{item.currency}</strong>
                <span>{item.count} {t("completed transactions")}</span>
                <span>{t("Gross volume")}: {item.gross.toLocaleString(undefined,{maximumFractionDigits:2})}</span>
                <span>{t("Platform commission")}: {item.commission.toLocaleString(undefined,{maximumFractionDigits:2})}</span>
                <span>{t("Seller net")}: {item.sellerNet.toLocaleString(undefined,{maximumFractionDigits:2})}</span>
              </article>)}
            </div>
          </> : <p className="admin-analytics-note">{t("No verified completed transactions have been recorded yet.")}</p>}
        </div>
)}
        <div className="admin-performance">
          <div className="admin-performance-heading">
            <strong>{t("Marketplace performance & asking-price snapshot")}</strong>
            <span>{t("Latest 300 listings loaded")}</span>
          </div>
          <p className="admin-analytics-note">{t("Asking prices are seller-set advertised prices, not completed sales, platform revenue, or transaction volume. This snapshot uses the latest listings loaded by the dashboard.")}</p>
          <div className="admin-performance-grid">
            <div>
              <strong>{t("Active listings by category")}</strong>
              {marketplacePerformance.categories.length ? marketplacePerformance.categories.map(item => <div className="admin-performance-row" key={item.name}><span>{item.name}</span><b>{item.count.toLocaleString()}</b></div>) : <small>{t("No active listings in this sample.")}</small>}
            </div>
            <div>
              <strong>{t("Active listings by city")}</strong>
              {marketplacePerformance.cities.length ? marketplacePerformance.cities.map(item => <div className="admin-performance-row" key={item.name}><span>{item.name}</span><b>{item.count.toLocaleString()}</b></div>) : <small>{t("No active listings in this sample.")}</small>}
            </div>
          </div>
          <div className="admin-performance-prices">
            <strong>{t("Asking-price ranges by currency")}</strong>
            {marketplacePerformance.askingPrices.length ? marketplacePerformance.askingPrices.map(item => <div className="admin-performance-price" key={item.currency}>
              <b>{item.currency}</b><span>{item.count} {t("priced active listings")}</span><span>{t("Average")}: {item.average.toLocaleString(undefined,{maximumFractionDigits:2})}</span><span>{t("Range")}: {item.min.toLocaleString(undefined,{maximumFractionDigits:2})}–{item.max.toLocaleString(undefined,{maximumFractionDigits:2})}</span>
            </div>) : <small>{t("No priced active listings in this sample.")}</small>}
          </div>
        </div>
      </section>
      <div className="admin-stats">
        
        <article><span>{t("Hidden listings")}</span><strong>{listings.filter(item => item.status === "hidden").length}</strong></article>
        <article><span>{t("User reports")}</span><strong>{reports.length}</strong></article>
        <article><span>{t("Listing reports")}</span><strong>{listingReports.filter(r => r.status === "open" || r.status === "reviewing").length}</strong></article>
        <article><span>{t("Pending")}</span><strong>{pending}</strong></article>
        <article><span>{t("Resolved")}</span><strong>{resolved}</strong></article>
        <article><span>{t("Dismissed")}</span><strong>{dismissed}</strong></article>
        <article><span>{t("Blocks")}</span><strong>{blocks.length}</strong></article>
      </div>
      <nav className="admin-tabs">
        {SERVICE_PAYMENTS_ENABLED && <button className={tab === "payments" ? "active" : ""} onClick={() => { setTab("payments"); setPaymentOrderStatusFilter("all"); }}>{t("Service payments")} ({servicePaymentOrders.length})</button>}
        {LISTING_PROMOTIONS_ENABLED && <button className={tab === "promotions" ? "active" : ""} onClick={() => setTab("promotions")}>{t("Promotions")}</button>}
        <button className={tab === "reports" ? "active" : ""} onClick={() => { setTab("reports"); setReportStatusFilter("all"); }}>{t("User reports")} ({reports.length})</button>
        <button className={tab === "listingReports" ? "active" : ""} onClick={() => { setTab("listingReports"); setReportStatusFilter("all"); }}>{t("Listing reports")} ({listingReports.length})</button>
        <button className={tab === "listings" ? "active" : ""} onClick={() => setTab("listings")}>{t("Manage listings")} ({listings.length})</button>
        <button className={tab === "blocks" ? "active" : ""} onClick={() => setTab("blocks")}>{t("Blocked users")} ({blocks.length})</button>
        <button className={tab === "users" ? "active" : ""} onClick={() => setTab("users")}>{t("Users")} ({profiles.length})</button>
        {SELLER_IDENTITY_VERIFICATION_ENABLED && <button className={tab === "verification" ? "active" : ""} onClick={() => setTab("verification")}>{t("Identity checks")} ({verificationRequests.filter(r => r.status === "pending").length})</button>}
        <button className={tab === "risk" ? "active" : ""} onClick={() => setTab("risk")}>{t("Risk flags")} ({riskFlags.filter(r => r.status === "open").length})</button>
        <button className={tab === "logs" ? "active" : ""} onClick={() => setTab("logs")}>{t("Audit log")}</button>
        <button className={tab === "support" ? "active" : ""} onClick={() => setTab("support")}>{t("Customer care")} ({supportTickets.filter(t => t.status !== "resolved").length})</button>
      </nav>
      <div className="admin-filter-row"><input className="admin-search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t(tab === "users" ? "Search users by name or ID…" : tab === "listings" ? "Search listings…" : tab === "payments" ? "Search payment orders…" : "Search reports or users…")} />{(tab === "reports" || tab === "listingReports") && <select className="admin-status-filter" aria-label={t("Filter reports by status")} value={reportStatusFilter} onChange={e => setReportStatusFilter(e.target.value)}><option value="all">{t("All statuses")}</option><option value="open">{t("Open")}</option><option value="reviewing">{t("Under review")}</option><option value="resolved">{t("Resolved")}</option><option value="dismissed">{t("Dismissed")}</option></select>}{tab === "payments" && <select className="admin-status-filter" aria-label={t("Filter payment orders by status")} value={paymentOrderStatusFilter} onChange={e => setPaymentOrderStatusFilter(e.target.value)}><option value="all">{t("All statuses")}</option>{["pending","succeeded","failed","expired","cancelled","refunded","partially_refunded"].map(status => <option key={status} value={status}>{t(status.replaceAll("_"," "))}</option>)}</select>}</div>
      {SERVICE_PAYMENTS_ENABLED && tab === "payments" && <section className="admin-payment-reconciliation">
        <div className="admin-performance-heading">
          <strong>{t("GoMarket service payment orders")}</strong>
          <span>{servicePaymentOrdersReady ? t("Latest 500 orders · read only") : t("Database setup required")}</span>
        </div>
        <p className="admin-analytics-note">{t("These are payments for GoMarket-owned services, not buyer-to-seller item payments. Statuses are written by server-side TBC verification. This screen is read-only; do not mark payments successful manually.")}</p>
        {!servicePaymentOrdersReady ? <p className="messages-muted">{t("Service payment orders are not available. Review and apply the paid-service payment setup SQL before enabling this view.")}</p>
          : (() => {
            const filteredOrders = servicePaymentOrders.filter(order => {
              const matchesStatus = paymentOrderStatusFilter === "all" || order.status === paymentOrderStatusFilter;
              const noteText = logs.filter(log => log.action === "service_payment_review_note" && (log.notes || "").startsWith(`Service payment order ${order.id}:`)).map(log => log.notes).join(" ");
              const haystack = [order.id, order.user_id, order.listing_id, order.service_code, order.status, order.provider_payment_id, order.merchant_payment_id, order.listings?.title, noteText].join(" ").toLowerCase();
              return matchesStatus && haystack.includes(search.toLowerCase());
            });
            const locale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";
            const labels = { pending: language === "KA" ? "მოლოდინში" : language === "RU" ? "Ожидает" : "Pending", succeeded: language === "KA" ? "წარმატებული" : language === "RU" ? "Успешно" : "Succeeded", failed: language === "KA" ? "ვერ შესრულდა" : language === "RU" ? "Не удалось" : "Failed", expired: language === "KA" ? "ვადა გავიდა" : language === "RU" ? "Истёк" : "Expired", cancelled: language === "KA" ? "გაუქმებული" : language === "RU" ? "Отменён" : "Cancelled", refunded: language === "KA" ? "დაბრუნებული" : language === "RU" ? "Возвращён" : "Refunded", partially_refunded: language === "KA" ? "ნაწილობრივ დაბრუნებული" : language === "RU" ? "Частичный возврат" : "Partially refunded" };
            return filteredOrders.length ? <div className="admin-list">{filteredOrders.map(order => <article className="admin-row admin-payment-order" key={order.id}>
              <div className="admin-row-main">
                <div className="admin-row-top"><strong>{order.listings?.title || t("Listing unavailable")}</strong><span className={`service-payment-status status-${order.status}`}>{labels[order.status] || order.status}</span></div>
                <p>{order.service_code === "featured_7_days" ? t("Featured listing · 7 days") : order.service_code} · <b>{Number(order.amount).toFixed(2)} {order.currency}</b></p>
                <small>{t("Seller user ID")}: {order.user_id} · {t("Order")}: {order.id}</small>
                <small>{t("Created")}: {new Date(order.created_at).toLocaleString(locale)}{order.paid_at ? ` · ${t("Paid")}: ${new Date(order.paid_at).toLocaleString(locale)}` : ""}</small>
                {order.provider_payment_id && <small>{t("TBC payment ID")}: {order.provider_payment_id}</small>}
                {order.provider_transaction_id && <small>{t("Bank transaction reference")}: {order.provider_transaction_id}</small>}
                <div className="admin-row-actions">
                  <button className="secondary-button" onClick={() => reconcileServicePayment(order)} disabled={!!reconcilingOrderId || !order.provider_payment_id}>
                    {reconcilingOrderId === order.id ? t("Checking TBC…") : t("Refresh from TBC")}
                  </button>
                  <button className="secondary-button" onClick={() => recordServicePaymentReviewNote(order)}>{t("Add internal note")}</button>
                </div>
                {logs.filter(log => log.action === "service_payment_review_note" && (log.notes || "").startsWith(`Service payment order ${order.id}:`)).length > 0 && <div className="admin-evidence admin-payment-notes">
                  <strong>{t("Investigation history")}</strong>
                  {logs.filter(log => log.action === "service_payment_review_note" && (log.notes || "").startsWith(`Service payment order ${order.id}:`)).map(log => <div className="admin-evidence-message" key={log.id}>
                    <small>{profileMap[log.admin_id]?.display_name || log.admin_id} · {new Date(log.created_at).toLocaleString(locale)}</small>
                    <p>{log.notes.slice(`Service payment order ${order.id}:`.length).trim()}</p>
                  </div>)}
                </div>}
              </div>
            </article>)}</div> : <p className="messages-muted">{t("No payment orders match these filters.")}</p>;
          })()}
      </section>}
      {LISTING_PROMOTIONS_ENABLED && tab === "promotions" && <SellerPromotions user={user} language={language} isAdmin />}
      {tab === "reports" && <div className="admin-list">{filteredReports.length ? filteredReports.map(report => <article className="admin-row" key={report.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{profileMap[report.reported_user_id]?.display_name || t("Unknown user")}</strong><span className={`admin-status ${report.status === "open" ? "pending" : (report.status || "pending")}`}>{t(report.status === "open" ? "Pending" : report.status === "resolved" ? "Resolved" : report.status === "dismissed" ? "Dismissed" : report.status === "reviewing" ? "Under review" : "Pending")}</span></div>
          <p><b>{t("Reported by:")}</b> {profileMap[report.reporter_id]?.display_name || t("Unknown user")}</p><p><b>{t("Reason:")}</b> {report.reason}</p><small>{t("Reported user ID:")} {report.reported_user_id} · {new Date(report.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small></div>
        <div className="admin-row-actions"><button className="secondary-button" onClick={() => viewReportEvidence(report)} disabled={!report.conversation_id || evidenceLoading === report.id}>{evidenceLoading === report.id ? t("Loading evidence…") : expandedEvidence === report.id ? t("Hide chat evidence") : t("View chat evidence")}</button><button className="secondary-button" onClick={() => recordWarning(report)}>{t("Record warning")}</button><button className="secondary-button" onClick={() => updateReport(report,"reviewing")} disabled={report.status === "reviewing" || report.status === "resolved" || report.status === "dismissed"}>{t("Mark reviewing")}</button><button className="secondary-button" onClick={() => updateReport(report,"dismissed")} disabled={report.status === "dismissed"}>{t("Dismiss")}</button><button className="primary-button" onClick={() => updateReport(report,"resolved")} disabled={report.status === "resolved"}>{t("Resolve")}</button></div>{expandedEvidence === report.id && <div className="admin-evidence">{evidenceByReport[report.id]?.error ? <p>{evidenceByReport[report.id].error}</p> : evidenceByReport[report.id]?.messages ? <><p><b>{t("Chat evidence")}</b> · {evidenceByReport[report.id].messages.length} {t("messages loaded (maximum 200)")}</p>{evidenceByReport[report.id].messages.map(message => <div className="admin-evidence-message" key={message.id}><small>{profileMap[message.sender_id]?.display_name || message.sender_id} · {new Date(message.created_at).toLocaleString()}</small><p>{message.body || (message.image_url ? t("Image attachment") : message.audio_url ? t("Voice message attachment") : t("Attachment"))}</p></div>)}</> : <p>{t("Loading evidence…")}</p>}</div>}
      </article>) : <p className="messages-muted">{t("No reports match these filters.")}</p>}</div>}
      {tab === "listingReports" && <div className="admin-list">{filteredListingReports.length ? filteredListingReports.map(report => <article className="admin-row" key={report.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{report.listings?.title || t("Listing no longer available")}</strong><span className={`admin-status ${report.status === "open" ? "pending" : report.status}`}>{t(report.status === "open" ? "Open" : report.status === "resolved" ? "Resolved" : report.status === "dismissed" ? "Dismissed" : report.status === "reviewing" ? "Under review" : "Pending")}</span></div>
          <p><b>{t("Reported by:")}</b> {profileMap[report.reporter_id]?.display_name || t("Unknown user")}</p><p><b>{t("Reason:")}</b> {listingReasonLabel(report.reason)}</p>{report.details && <p>{report.details}</p>}<small>{t("Listing owner:")} {profileMap[report.listings?.user_id]?.display_name || t("Unknown seller")} · {t("Listing ID:")} {report.listing_id} · {t("Reported")} {new Date(report.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small></div>
        <div className="admin-row-actions"><button className="secondary-button" onClick={() => updateListingReport(report,"reviewing")} disabled={report.status === "reviewing" || report.status === "resolved" || report.status === "dismissed"}>{t("Mark reviewing")}</button><button className="secondary-button" onClick={() => updateListingReport(report,"dismissed")} disabled={report.status === "dismissed"}>{t("Dismiss")}</button><button className="primary-button" onClick={() => updateListingReport(report,"resolved")} disabled={report.status === "resolved"}>{t("Resolve")}</button></div>
      </article>) : <p className="messages-muted">{t("No listing reports found.")}</p>}</div>}
      {tab === "listings" && <div className="admin-list">{listings.filter(item => `${item.title} ${item.category} ${item.city} ${item.status} ${item.user_id}`.toLowerCase().includes(search.toLowerCase())).map(listing => <article className="admin-row admin-listing-row" key={listing.id}>
        <div className="admin-listing-thumb">{listing.photo_urls?.[0] ? <img src={listing.photo_urls[0]} alt="" /> : <span>📦</span>}</div>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{listing.title}</strong><span className={`admin-status ${listing.status === "active" ? "resolved" : listing.status === "hidden" ? "dismissed" : "pending"}`}>{t(listing.status || "active")}</span></div>
          <p>{listing.category} · {listing.city} · {Number(listing.price || 0).toLocaleString()} ₾</p>
          <small>{t("Seller:")} {profileMap[listing.user_id]?.display_name || listing.user_id} · {new Date(listing.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small>
        </div>
        <div className="admin-row-actions">{listing.status === "active" ? <button className="danger-button" onClick={() => moderateListing(listing,"hidden")}>{t("Hide listing")}</button> : listing.status === "hidden" ? <button className="primary-button" onClick={() => moderateListing(listing,"active")}>{t("Restore listing")}</button> : <span className="admin-footnote">{t("Sold listing")}</span>}</div>
      </article>)}{!listings.length && <p className="messages-muted">{t("No listings found.")}</p>}</div>}
      {tab === "blocks" && <div className="admin-list">{blocks.length ? blocks.map((block,index) => <article className="admin-row" key={index}><div className="admin-row-main"><strong>{profileMap[block.blocked_id]?.display_name || block.blocked_id}</strong><p>{t("Blocked by")} {profileMap[block.blocker_id]?.display_name || block.blocker_id}</p><small>{new Date(block.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small></div></article>) : <p className="messages-muted">{t("No user blocks recorded.")}</p>}</div>}
      {tab === "users" && <>
        <section className="admin-moderation-locks" aria-labelledby="admin-moderation-locks-title">
          <div className="admin-row-top">
            <strong id="admin-moderation-locks-title">{t("Unresolved moderation operations")}</strong>
            <div className="admin-row-actions">
              <span className={`admin-status ${moderationOperationLocks.length ? "pending" : "resolved"}`}>{moderationLocksReady ? moderationOperationLocks.length : "—"}</span>
              <button className="secondary-button" type="button" onClick={refreshModerationLocks} disabled={refreshingModerationLocks}>
                {refreshingModerationLocks ? t("Refreshing…") : t("Refresh lock status")}
              </button>
            </div>
          </div>
          <p className="admin-footnote">{t("These are durable operation locks, not proof that an Auth request has stopped. Do not start another action or retry with a new operation ID while a lock is present.")}</p>
          {!moderationLocksReady
            ? <p className="messages-muted">{t("Moderation lock status could not be loaded. Refresh the dashboard; do not assume there are no pending operations.")}</p>
            : moderationOperationLocks.length
              ? <div className="admin-list">{moderationOperationLocks.map(lock => {
                const locale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";
                const stateLabel = lock.state === "needs_reconciliation" ? t("Needs reconciliation") : lock.state === "reconciling" ? t("Reconciliation in progress") : lock.state === "in_progress" ? t("In progress") : String(lock.state || t("Unknown"));
                const actionLabel = lock.action === "suspend" ? t("Suspend") : lock.action === "ban" ? t("Ban permanently") : lock.action === "restore" ? t("Restore account") : String(lock.action || t("Unknown"));
                return <article className="admin-row" key={`${lock.target_user_id}:${lock.operation_id}`}>
                  <div className="admin-row-main">
                    <div className="admin-row-top"><strong>{actionLabel}</strong><span className="admin-status pending">{stateLabel}</span></div>
                    <small>{t("Target user ID:")} {lock.target_user_id}</small>
                    <small>{t("Operation ID:")} {lock.operation_id}</small>
                    <small>{t("Original admin:")} {lock.admin_id}</small>
                    <small>{t("Started:")} {lock.acquired_at ? new Date(lock.acquired_at).toLocaleString(locale) : "—"} · {t("Updated:")} {lock.updated_at ? new Date(lock.updated_at).toLocaleString(locale) : "—"}</small>
                    {lock.last_error && <p><b>{t("Last error:")}</b> {lock.last_error}</p>}
                  </div>
                </article>;
              })}</div>
              : <p className="messages-muted">{t("No pending moderation operations.")}</p>}
        </section>
        <div className="admin-stats"><article><span>{t("Registered users")}</span><strong>{profiles.length}</strong></article><article><span>{t("Admins")}</span><strong>{adminIds.length}</strong></article><article><span>{t("Users with reports")}</span><strong>{new Set(reports.map(r => r.reported_user_id)).size}</strong></article></div><div className="admin-list">{profiles.filter(p => `${p.display_name || ""} ${p.id}`.toLowerCase().includes(search.toLowerCase())).map(p => { const userListings = listings.filter(item => item.user_id === p.id); const userReports = reports.filter(r => r.reported_user_id === p.id); const userBlocks = blocks.filter(b => b.blocked_id === p.id); const record = moderationMap[p.id]; const expired = record?.status === "suspended" && record.suspended_until && new Date(record.suspended_until) <= new Date(); const restricted = !!record && !expired; const statusLabel = !restricted ? t("Active") : record.status === "permanently_banned" ? t("Permanently banned") : t("Suspended until") + " " + new Date(record.suspended_until).toLocaleString(); return <article className="admin-row" key={p.id}><div className="admin-row-main"><div className="admin-row-top"><strong>{p.display_name || t("GoMarket user")}</strong><span className={`admin-status ${restricted ? "dismissed" : "resolved"}`}>{adminIds.includes(p.id) ? t("Administrator") : statusLabel}</span></div><small>{t("User ID:")} {p.id}</small><p>{t("Listings:")} {userListings.length} ({userListings.filter(item => item.status === "active").length} {t("active")}) · {t("Reports received:")} {userReports.length} · {t("Blocks received:")} {userBlocks.length}</p>{restricted && <p><b>{t("Moderation reason:")}</b> {record.reason}</p>}<small>{t("Joined:")} {p.created_at ? new Date(p.created_at).toLocaleDateString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB") : "—"}</small></div>{!adminIds.includes(p.id) && <div className="admin-row-actions">{restricted ? <button className="primary-button" onClick={() => moderateAccount(p,"restore")}>{t("Restore account")}</button> : <><button className="secondary-button" onClick={() => moderateAccount(p,"suspend",24)}>{t("Suspend 24h")}</button><button className="secondary-button" onClick={() => moderateAccount(p,"suspend",168)}>{t("Suspend 7d")}</button><button className="secondary-button" onClick={() => moderateAccount(p,"suspend",720)}>{t("Suspend 30d")}</button><button className="danger-button" onClick={() => moderateAccount(p,"ban")}>{t("Ban permanently")}</button></>}</div>}</article>; })}{!profiles.length && <p className="messages-muted">{t("No users found.")}</p>}</div></>}
      {tab === "risk" && <div className="admin-list">{riskFlags.filter(flag => `${flag.signal} ${flag.reason} ${flag.status} ${flag.listings?.title || ""} ${profileMap[flag.seller_id]?.display_name || ""}`.toLowerCase().includes(search.toLowerCase())).map(flag => <article className="admin-row" key={flag.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{flag.listings?.title || t("Listing no longer available")}</strong><span className={`admin-status ${flag.status === "open" ? "pending" : flag.status === "dismissed" ? "dismissed" : "resolved"}`}>{t(flag.status === "open" ? "Needs review" : flag.status === "dismissed" ? "Dismissed" : flag.status === "cleared" ? "Automatically cleared" : "Reviewed")}</span></div>
          <p><b>{t("Signal")}:</b> {t(flag.signal.replaceAll("_"," "))} · <b>{t("Severity")}:</b> {t(flag.severity)}</p><p>{flag.reason}</p>
          {flag.listings && <p>{flag.listings.category} · {flag.listings.city} · {Number(flag.listings.price || 0).toLocaleString()} {flag.listings.currency || "GEL"} · {t("Listing status")}: {t(flag.listings.status || "unknown")}</p>}
          <small>{t("Seller")}: {profileMap[flag.seller_id]?.display_name || flag.seller_id} · {t("Detected")}: {new Date(flag.detected_at).toLocaleString()} {flag.review_note ? ` · ${t("Note")}: ${flag.review_note}` : ""}</small></div>
        {flag.status === "open" && <div className="admin-row-actions"><button className="secondary-button" onClick={() => reviewRiskFlag(flag,"dismissed")}>{t("Dismiss false positive")}</button><button className="primary-button" onClick={() => reviewRiskFlag(flag,"reviewed")}>{t("Mark reviewed")}</button></div>}
      </article>)}{!riskFlags.length && <p className="messages-muted">{t("No suspicious listings have been flagged.")}</p>}</div>}
      {SELLER_IDENTITY_VERIFICATION_ENABLED && tab === "verification" && <div className="admin-list">{verificationRequests.filter(r => (r.status === "pending" || tab === "verification") && `${profileMap[r.user_id]?.display_name || ""} ${r.document_type} ${r.status} ${r.user_id}`.toLowerCase().includes(search.toLowerCase())).map(request => <article className="admin-row" key={request.id}>
        <div className="admin-row-main"><div className="admin-row-top"><strong>{profileMap[request.user_id]?.display_name || t("GoMarket seller")}</strong><span className={`admin-status ${request.status === "pending" ? "pending" : request.status === "approved" ? "resolved" : "dismissed"}`}>{t(request.status === "pending" ? "Pending" : request.status === "approved" ? "Approved" : "Rejected")}</span></div>
          <p>{t("Document type")}: {t(request.document_type === "national_id" ? "National identity card" : request.document_type === "residence_permit" ? "Residence permit" : "Passport")}</p><small>{t("Submitted")}: {new Date(request.submitted_at).toLocaleString()} · {request.user_id}</small></div>
        <div className="admin-row-actions">{request.document_path ? <button className="secondary-button" onClick={() => openVerificationDocument(request)}>{t("View private document")}</button> : <span className="admin-footnote">{t("Document deleted after review")}</span>}{request.status === "pending" && <><button className="primary-button" onClick={() => reviewVerificationRequest(request,"approved")}>{t("Approve")}</button><button className="danger-button" onClick={() => reviewVerificationRequest(request,"rejected")}>{t("Reject")}</button></>}</div>
      </article>)}{!verificationRequests.length && <p className="messages-muted">{t("No identity verification requests yet.")}</p>}</div>}
      {tab === "support" && <div className="admin-list">{supportTickets.length ? supportTickets.filter(t => `${t.subject} ${t.email} ${t.message} ${t.category} ${t.status}`.toLowerCase().includes(search.toLowerCase())).map(ticket => <article className="admin-row" key={ticket.id}><div className="admin-row-main"><div className="admin-row-top"><strong>{ticket.subject}</strong><span className={`admin-status ${ticket.status === "open" ? "pending" : ticket.status}`}>{t(ticket.status === "in_progress" ? "In progress" : ticket.status === "resolved" ? "Resolved" : "Open")}</span></div><p><b>{t("From:")}</b> {ticket.email || ticket.user_id}</p><p><b>{t("Topic:")}</b> {t(ticket.category)}</p><p>{ticket.message}</p>{ticket.admin_reply && <div className="support-reply"><b>{t("Previous reply")}</b><p>{ticket.admin_reply}</p></div>}<small>{new Date(ticket.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small></div><div className="admin-row-actions"><button className="secondary-button" onClick={() => respondToSupportTicket(ticket)}>{t("Reply")}</button><button className="primary-button" onClick={() => updateSupportTicket(ticket,{status:"resolved"})} disabled={ticket.status === "resolved"}>{t("Resolve")}</button><button className="secondary-button" onClick={() => updateSupportTicket(ticket,{status:"open"})} disabled={ticket.status === "open"}>{t("Reopen")}</button></div></article>) : <p className="messages-muted">{t("No customer care requests yet.")}</p>}</div>}
      {tab === "logs" && <div className="admin-list">{logs.length ? logs.map(log => <article className="admin-row" key={log.id}><div className="admin-row-main"><strong>{log.action.replaceAll("_"," ")}</strong><p>{log.notes || "—"}</p><small>{t("Target:")} {profileMap[log.target_user_id]?.display_name || log.target_user_id || "—"} · {new Date(log.created_at).toLocaleString(language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB")}</small></div></article>) : <p className="messages-muted">{t("No moderation actions yet.")}</p>}</div>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">✓ {notice}</p>}
      <p className="admin-footnote">{t("Admins can hide listings and suspend, ban, or restore user accounts. These actions are recorded in the audit log.")} {t("Account restrictions block sign-in and token refresh; an already-issued access token may remain valid until it expires.")}</p>
    </>}
  </section></div>;
}
