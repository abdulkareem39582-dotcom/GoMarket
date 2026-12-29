import { useRef, useEffect, useState } from "react";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";

function initials(name) {
  return (name || "GoMarket user").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "G";
}

export default function SellerProfile({ language = "EN", sellerId, user, onClose, onUpdated, onListingSelect, onRequireLogin }) {
  const t = (value) => tr(language, value);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, true);
  const isOwn = Boolean(user?.id && user.id === sellerId);
  const profileRequestId = useRef(0);
  const profileSaveRequestId = useRef(0);
  const currentProfileContextRef = useRef({ sellerId, userId: user?.id || null });
  currentProfileContextRef.current = { sellerId, userId: user?.id || null };
  const sellerListingsRequestId = useRef(0);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ display_name: "", avatar_url: "", bio: "", location: "" });
  const [avatarFile, setAvatarFile] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [soldListingsCount, setSoldListingsCount] = useState(0);
  const [sellerListings, setSellerListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(true);
  const [eligibleChats, setEligibleChats] = useState([]);
  const [reviewConversation, setReviewConversation] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const reviewSubmitInFlightRef = useRef(false);
  const currentReviewContextRef = useRef({ sellerId, reviewerId: user?.id || null });
  currentReviewContextRef.current = { sellerId, reviewerId: user?.id || null };
  const [reviewLoadError, setReviewLoadError] = useState(false);
  const [reviewEligibilityLoading, setReviewEligibilityLoading] = useState(true);
  const [verificationRequest, setVerificationRequest] = useState(null);
  const [verificationFile, setVerificationFile] = useState(null);
  const [verificationType, setVerificationType] = useState("passport");
  const [verificationSubmitting, setVerificationSubmitting] = useState(false);
  const verificationSubmitInFlightRef = useRef(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followError, setFollowError] = useState("");
  const followMutationInFlightRef = useRef(false);
  const followLoadRequestRef = useRef(0);
  const verificationRequestId = useRef(0);
  const reviewsRequestId = useRef(0);
  const soldCountRequestId = useRef(0);
  const eligibleChatsRequestId = useRef(0);


  async function loadFollowState() {
    const requestId = ++followLoadRequestRef.current;
    const requestedSellerId = sellerId;
    const requestedUserId = user?.id || null;
    setFollowError("");
    try {
      const [{ data: followRow, error: followError }, { data: count, error: countError }] = await Promise.all([
        requestedUserId && !isOwn
          ? supabase.from("seller_follows").select("id").eq("follower_id", requestedUserId).eq("seller_id", requestedSellerId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase.rpc("get_seller_follower_count", { p_seller_id: requestedSellerId })
      ]);
      if (requestId !== followLoadRequestRef.current) return;
      if (followError || countError) {
        setFollowError(t("Could not load follow information. Please try again."));
        return;
      }
      setIsFollowing(Boolean(followRow));
      setFollowerCount(Number(count || 0));
    } catch {
      if (requestId === followLoadRequestRef.current) {
        setFollowError(t("Could not load follow information. Please try again."));
      }
    }
  }

  async function toggleFollowSeller() {
    if (!user?.id || isOwn || followMutationInFlightRef.current) return;
    followMutationInFlightRef.current = true;
    const requestedUserId = user.id;
    const requestedSellerId = sellerId;
    const shouldFollow = !isFollowing;
    setFollowLoading(true);
    setFollowError("");
    try {
      const result = shouldFollow
        ? await supabase.from("seller_follows").insert({ follower_id: requestedUserId, seller_id: requestedSellerId })
        : await supabase.from("seller_follows").delete().eq("follower_id", requestedUserId).eq("seller_id", requestedSellerId);
      if (user?.id !== requestedUserId || sellerId !== requestedSellerId) return;
      if (result.error && !(shouldFollow && result.error.code === "23505")) {
        setFollowError(t("Could not update your followed sellers. Please try again."));
        return;
      }
      await loadFollowState();
    } catch {
      if (user?.id === requestedUserId && sellerId === requestedSellerId) {
        setFollowError(t("Could not update your followed sellers. Please try again."));
      }
    } finally {
      followMutationInFlightRef.current = false;
      setFollowLoading(false);
    }
  }

  async function loadVerificationRequest() {
    const requestId = ++verificationRequestId.current;
    if (!isOwn) { setVerificationRequest(null); return; }
    try {
      const { data } = await supabase.from("seller_verification_requests").select("id,status,document_type,submitted_at,reviewed_at,admin_note").eq("user_id", user.id).order("submitted_at", { ascending: false }).limit(1).maybeSingle();
      if (requestId === verificationRequestId.current) setVerificationRequest(data || null);
    } catch {
      if (requestId === verificationRequestId.current) setVerificationRequest(null);
    }
  }

  async function submitVerificationRequest(event) {
    event.preventDefault();
    if (!isOwn || !verificationFile || verificationSubmitInFlightRef.current) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(verificationFile.type) || verificationFile.size <= 0 || verificationFile.size > 5 * 1024 * 1024) {
      setMessage(t("Choose a JPG, PNG, WebP or PDF document up to 5 MB."));
      return;
    }

    verificationSubmitInFlightRef.current = true;
    const ownerId = user.id;
    const requestedSellerId = sellerId;
    const requestedFile = verificationFile;
    const requestedType = verificationType;
    const isCurrentContext = () =>
      currentReviewContextRef.current.reviewerId === ownerId &&
      currentReviewContextRef.current.sellerId === requestedSellerId &&
      requestedSellerId === ownerId;
    setVerificationSubmitting(true);
    setMessage("");

    const extension = requestedFile.type === "application/pdf" ? "pdf" : requestedFile.type === "image/png" ? "png" : requestedFile.type === "image/webp" ? "webp" : "jpg";
    const path = `${ownerId}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    let uploaded = false;
    let submitted = false;
    let cleanupAttempted = false;
    const cleanupUnsubmittedUpload = async () => {
      if (!uploaded || submitted || cleanupAttempted) return;
      cleanupAttempted = true;
      try {
        const { error: cleanupError } = await supabase.storage.from("seller-verification").remove([path]);
        if (cleanupError) console.warn("GoMarket could not clean up an unsubmitted verification document.");
      } catch {
        console.warn("GoMarket could not clean up an unsubmitted verification document.");
      }
    };

    try {
      const { error: uploadError } = await supabase.storage.from("seller-verification").upload(path, requestedFile, {
        cacheControl: "0", upsert: false, contentType: requestedFile.type
      });
      if (uploadError) {
        if (isCurrentContext()) {
          const uploadMessage = String(uploadError.message || "");
          setMessage(uploadMessage.includes("You have reached the identity document upload limit")
            ? t("You have reached the identity document upload limit. Please try again in 24 hours.")
            : t("Could not upload your document. Please try again."));
        }
        return;
      }
      uploaded = true;

      if (!isCurrentContext()) {
        await cleanupUnsubmittedUpload();
        return;
      }

      const { error: insertError } = await supabase.from("seller_verification_requests").insert({
        user_id: ownerId, document_path: path, document_type: requestedType
      });
      if (insertError) {
        await cleanupUnsubmittedUpload();
        if (isCurrentContext()) {
          setMessage(insertError.code === "23505"
            ? t("You already have a verification request waiting for review.")
            : t("Could not submit your verification request. Please try again."));
        }
        return;
      }

      submitted = true;
      if (isCurrentContext()) {
        setVerificationFile(null);
        setMessage(t("Your identity verification request was submitted securely for review."));
        await loadVerificationRequest();
      }
    } catch {
      await cleanupUnsubmittedUpload();
      if (isCurrentContext()) setMessage(t("Could not submit your verification request. Please try again."));
    } finally {
      verificationSubmitInFlightRef.current = false;
      setVerificationSubmitting(false);
    }
  }

  async function loadProfile() {
    const requestId = ++profileRequestId.current;
    setLoading(true);
    try {
      const { data, error } = await supabase.from("profiles")
        .select("id,display_name,avatar_url,bio,location,phone_verified,email_verified,identity_verified,created_at")
        .eq("id", sellerId).maybeSingle();
      if (requestId !== profileRequestId.current) return;
      if (error) setMessage(t("Could not load this seller profile. Please try again."));
      setProfile(data || null);
      if (data) setForm({
        display_name: data.display_name || "",
        avatar_url: data.avatar_url || "",
        bio: data.bio || "",
        location: data.location || ""
      });
    } catch {
      if (requestId === profileRequestId.current) {
        setProfile(null);
        setMessage(t("Could not load this seller profile. Please try again."));
      }
    } finally {
      if (requestId === profileRequestId.current) setLoading(false);
    }
  }


  async function loadSellerListings() {
    const requestId = ++sellerListingsRequestId.current;
    setListingsLoading(true);
    try {
      const rows = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from("listings")
          .select("*")
          .eq("user_id", sellerId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (requestId !== sellerListingsRequestId.current) return;
        if (error) throw error;
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      if (requestId !== sellerListingsRequestId.current) return;
      const now = Date.now();
      const visibleRows = rows.filter(item =>
        !item.expires_at || new Date(item.expires_at).getTime() > now
      );
      setSellerListings(visibleRows.map(item => ({
        ...item,
        emoji: ({ Electronics: "📱", Vehicles: "🚗", "Real Estate": "🏠", "Home & Garden": "🛋️", Fashion: "👕", Jobs: "💼" })[item.category] || "📦"
      })));
    } catch {
      if (requestId === sellerListingsRequestId.current) setSellerListings([]);
    } finally {
      if (requestId === sellerListingsRequestId.current) setListingsLoading(false);
    }
  }

  async function loadSoldListingsCount() {
    const requestId = ++soldCountRequestId.current;
    try {
      const { count, error } = await supabase.from("listings")
        .select("id", { count: "exact", head: true })
        .eq("user_id", sellerId)
        .eq("status", "sold");
      if (requestId === soldCountRequestId.current) setSoldListingsCount(error ? 0 : (count || 0));
    } catch {
      if (requestId === soldCountRequestId.current) setSoldListingsCount(0);
    }
  }

  async function loadReviews() {
    const requestId = ++reviewsRequestId.current;
    try {
      const rows = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from("seller_reviews")
          .select("id,reviewer_id,listing_id,conversation_id,rating,comment,created_at")
          .eq("seller_id", sellerId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (requestId !== reviewsRequestId.current) return;
        if (error) throw error;
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) break;
      }

      const reviewerIds = [...new Set(rows.map(row => row.reviewer_id))];
      const reviewerMap = {};
      for (let offset = 0; offset < reviewerIds.length; offset += 100) {
        const batch = reviewerIds.slice(offset, offset + 100);
        const { data: people, error } = await supabase.from("profiles")
          .select("id,display_name,avatar_url").in("id", batch);
        if (requestId !== reviewsRequestId.current) return;
        if (!error) (people || []).forEach(person => { reviewerMap[person.id] = person; });
      }
      if (requestId === reviewsRequestId.current) setReviews(rows.map(row => ({ ...row, reviewer: reviewerMap[row.reviewer_id] || null })));
    } catch {
      if (requestId === reviewsRequestId.current) setReviews([]);
    }
  }

  async function loadEligibleChats() {
    const requestId = ++eligibleChatsRequestId.current;
    setReviewEligibilityLoading(true);
    if (!user?.id || isOwn) {
      setEligibleChats([]);
      setReviewEligibilityLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.from("conversations")
        .select("id,listing_id,listings!inner(id,title,status)")
        .eq("seller_id", sellerId).eq("buyer_id", user.id).eq("listings.status", "sold");
      if (requestId !== eligibleChatsRequestId.current) return;
      if (error) {
        setEligibleChats([]);
        setReviewLoadError(true);
        return;
      }
      setReviewLoadError(false);
      const reviewed = new Set(reviews.map(review => review.conversation_id));
      setEligibleChats((data || []).filter(chat => !reviewed.has(chat.id)));
    } catch {
      if (requestId === eligibleChatsRequestId.current) {
        setEligibleChats([]);
        setReviewLoadError(true);
      }
    } finally {
      if (requestId === eligibleChatsRequestId.current) setReviewEligibilityLoading(false);
    }
  }

  async function submitReview(event) {
    event.preventDefault();
    if (!user?.id || !reviewConversation || reviewSubmitInFlightRef.current) return;
    const chat = eligibleChats.find(item => item.id === reviewConversation);
    if (!chat) return;
    const submitContext = { sellerId, reviewerId: user.id };
    reviewSubmitInFlightRef.current = true;
    setReviewSaving(true);
    setMessage("");
    try {
      const { error } = await supabase.from("seller_reviews").insert({
        seller_id: submitContext.sellerId, reviewer_id: submitContext.reviewerId, listing_id: chat.listing_id,
        conversation_id: chat.id, rating: reviewRating, comment: reviewComment.trim()
      });
      const contextIsCurrent = currentReviewContextRef.current.sellerId === submitContext.sellerId
        && currentReviewContextRef.current.reviewerId === submitContext.reviewerId;
      if (!contextIsCurrent) return;
      if (error) {
        if (error.code === "23505") {
          setMessage(t("You have already reviewed this completed conversation."));
          setEligibleChats(current => current.filter(item => item.id !== chat.id));
        } else if (error.code === "42501") {
          setMessage(t("Review permission was denied. Please refresh and try again."));
        } else {
          setMessage(t("Your review could not be saved. Please check your connection and try again."));
        }
        return;
      }
      setMessage(t("Your review has been published. Thank you!"));
      setEligibleChats(current => current.filter(item => item.id !== chat.id));
      setReviewConversation("");
      setReviewRating(5);
      setReviewComment("");
      await loadReviews();
    } catch (error) {
      if (currentReviewContextRef.current.sellerId === submitContext.sellerId
        && currentReviewContextRef.current.reviewerId === submitContext.reviewerId) {
        console.warn("Could not submit seller review:", error);
        setMessage(t("Your review could not be saved. Please check your connection and try again."));
      }
    } finally {
      reviewSubmitInFlightRef.current = false;
      setReviewSaving(false);
    }
  }

  useEffect(() => {
    loadFollowState();
    return () => {
      followLoadRequestRef.current += 1;
      profileRequestId.current += 1;
      sellerListingsRequestId.current += 1;
      verificationRequestId.current += 1;
      reviewsRequestId.current += 1;
      soldCountRequestId.current += 1;
      eligibleChatsRequestId.current += 1;
    };
  }, [sellerId, user?.id]);
  useEffect(() => {
    profileSaveRequestId.current += 1;
    setSaving(false);
  }, [sellerId, user?.id]);
  useEffect(() => { loadProfile(); }, [sellerId]);
  useEffect(() => { loadVerificationRequest(); }, [sellerId, user?.id]);
  useEffect(() => { loadReviews(); }, [sellerId]);
  useEffect(() => { loadSoldListingsCount(); }, [sellerId]);
  useEffect(() => { loadSellerListings(); }, [sellerId]);
  useEffect(() => { loadEligibleChats(); }, [sellerId, user?.id, reviews.length]);

  async function saveProfile(event) {
    event.preventDefault();
    if (!isOwn || saving || !user?.id) return;
    const ownerId = user.id;
    const requestedSellerId = sellerId;
    const requestId = ++profileSaveRequestId.current;
    const contextIsCurrent = () =>
      requestId === profileSaveRequestId.current &&
      currentProfileContextRef.current.userId === ownerId &&
      currentProfileContextRef.current.sellerId === requestedSellerId;
    setSaving(true);
    setMessage("");
    let avatarUrl = form.avatar_url.trim() || null;
    try {
      if (avatarFile && (
        !["image/jpeg", "image/png", "image/webp"].includes(avatarFile.type) ||
        avatarFile.size <= 0 || avatarFile.size > 5 * 1024 * 1024
      )) {
        throw new Error("Invalid profile image");
      }
      if (avatarFile) {
        const extension = avatarFile.type === "image/png" ? "png" : avatarFile.type === "image/webp" ? "webp" : "jpg";
        const path = `${ownerId}/profile-avatar-${Date.now()}-${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("listing-photos")
          .upload(path, avatarFile, { cacheControl: "3600", upsert: false, contentType: avatarFile.type });
        if (uploadError) throw uploadError;
        if (!contextIsCurrent()) return;
        avatarUrl = supabase.storage.from("listing-photos").getPublicUrl(path).data.publicUrl;
      }
      const { data, error } = await supabase.from("profiles")
        .update({
          display_name: form.display_name.trim(),
          avatar_url: avatarUrl,
          bio: form.bio.trim(),
          location: form.location.trim()
        })
        .eq("id", ownerId)
        .select("id,display_name,avatar_url,bio,location,phone_verified,email_verified,identity_verified,created_at")
        .single();
      if (!contextIsCurrent()) return;
      if (error) throw error;
      setProfile(data);
      setForm(current => ({ ...current, avatar_url: data.avatar_url || "" }));
      setAvatarFile(null);
      setMessage(t("Your seller profile has been saved."));
      onUpdated?.(data);
    } catch {
      if (contextIsCurrent()) setMessage(t("Could not save your seller profile. Please try again."));
    } finally {
      if (contextIsCurrent()) setSaving(false);
    }
  }

  const profileCompletionItems = [
    { key: "name", label: t("Add a clear display name"), complete: Boolean(form.display_name.trim()) },
    { key: "photo", label: t("Add a profile photo"), complete: Boolean(avatarFile || form.avatar_url.trim()) },
    { key: "location", label: t("Add your city or area"), complete: Boolean(form.location.trim()) },
    { key: "bio", label: t("Write a short introduction"), complete: Boolean(form.bio.trim()) }
  ];
  const profileCompletionCount = profileCompletionItems.filter(item => item.complete).length;
  const profileCompletionPercent = Math.round(profileCompletionCount / profileCompletionItems.length * 100);
  const averageRating = reviews.length ? reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length : 0;
  const ratingBreakdown = [5, 4, 3, 2, 1].map(stars => ({
    stars,
    count: reviews.filter(review => Number(review.rating) === stars).length
  }));
  const isWellReviewed = reviews.length >= 3 && averageRating >= 4.5;
  const joinedDate = profile?.created_at ? new Date(profile.created_at) : null;
  const joined = joinedDate ? joinedDate.toLocaleDateString(undefined, { year: "numeric", month: "long" }) : "—";
  const accountAgeDays = joinedDate ? Math.max(0, Math.floor((Date.now() - joinedDate.getTime()) / 86400000)) : null;
  const accountAgeLabel = accountAgeDays === null ? "—" : accountAgeDays < 30 ? t("New account") : accountAgeDays < 365 ? t("{count} months").replace("{count}", String(Math.max(1, Math.floor(accountAgeDays / 30)))) : t("{count} years").replace("{count}", String(Math.floor(accountAgeDays / 365)));

  return <div className="modal-backdrop profile-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} className="modal seller-profile-modal" role="dialog" aria-modal="true" aria-labelledby="seller-profile-title">
      <div className="modal-heading">
        <div><span className="eyebrow">{isOwn ? t("YOUR SELLER ACCOUNT") : t("SELLER INFORMATION")}</span><h2 id="seller-profile-title">{isOwn ? t("My profile") : t("Seller profile")}</h2></div>
        <button className="close-button" onClick={onClose} aria-label={t("Close")}>×</button>
      </div>
      {loading ? <p>{t("Loading seller profile…")}</p> : !profile ? <p className="auth-message">{t("This seller profile is unavailable.")}</p> : <>
        <div className="seller-profile-hero">
          {profile.avatar_url ? <img className="seller-avatar" src={profile.avatar_url} alt="" /> : <div className="seller-avatar seller-avatar-fallback">{initials(profile.display_name)}</div>}
          <div className="seller-profile-summary">
            <h3>{profile.display_name || t("GoMarket seller")}</h3>
            <div className="seller-badges">
              {profile.email_verified && <span className="verification-badge" title={t("This seller confirmed access to their email address.")}>✓ {t("Email verified")}</span>}{profile.identity_verified && <span className="verification-badge" title={t("GoMarket reviewed this seller’s identity document.")}>✓ {t("Identity verified")}</span>}{profile.phone_verified && <span className="verification-badge" title={t("This seller has completed phone verification.")}>✓ {t("Phone verified")}</span>}
              {isWellReviewed && <span className="top-seller-badge" title={t("Based on at least 3 buyer reviews averaging 4.5 stars or higher. Reviews require a GoMarket conversation about a listing marked sold; payment and delivery are not independently verified.")}>★ {t("Well reviewed")}</span>}
              <span className="seller-member-since">{t("Member since")} {joined}</span>
            </div>
            {profile.location && <p>📍 {profile.location}</p>}
          </div>
        </div>
        {!isOwn && <div className="seller-follow-actions">
          <div><strong>{followerCount.toLocaleString()} {t("followers")}</strong><small>{t("Get updates when this seller posts new listings.")}</small></div>
          <button type="button" className={isFollowing ? "seller-follow-button following" : "seller-follow-button"} onClick={user?.id ? toggleFollowSeller : onRequireLogin} disabled={followLoading}>{followLoading ? t("Please wait…") : user?.id ? (isFollowing ? "✓ " + t("Following") : "+ " + t("Follow seller")) : t("Log in to follow")}</button>
        </div>}
        {followError && <p className="seller-follow-error" role="status">{followError}</p>}
        {profile.bio && <p className="seller-bio">{profile.bio}</p>}
        <section className="seller-trust-overview" aria-label={t("Seller trust overview")}>
          <h3>{t("Seller trust overview")}</h3>
          <div className="seller-trust-indicators">
            <div className="seller-trust-indicator"><span>{t("Identity check")}</span><strong className={profile.identity_verified ? "is-confirmed" : ""}>{profile.identity_verified ? "✓ " + t("Verified") : t("Not verified")}</strong></div>
            <div className="seller-trust-indicator"><span>{t("Account age")}</span><strong>{accountAgeLabel}</strong><small>{t("Member since")} {joined}</small></div>
            <div className="seller-trust-indicator"><span>{t("Buyer feedback")}</span><strong>{reviews.length ? "★ " + averageRating.toFixed(1) + " / 5" : t("No reviews yet")}</strong><small>{reviews.length} {t("reviews")}</small></div>
          </div>
          <p>{t("These are separate trust indicators, not a guarantee. Reviews relate to chats about listings marked sold; GoMarket cannot independently confirm payment or delivery.")}</p>
        </section>
        <aside className="seller-safety-note"><strong>🛡️ {t("Buyer safety")}</strong><p>{t("Meet in a public place, inspect the item before paying, and never share passwords or one-time codes. Avoid advance payments to people you do not know.")}</p><small>{t("Keep your conversations on GoMarket and report suspicious listings or messages.")}</small></aside>
        <section className="seller-public-listings">
          <div className="seller-public-listings-heading">
            <div><h3>{t("Active listings")}</h3><p>{t("Items this seller currently has for sale.")}</p></div>
            <span>{sellerListings.length}</span>
          </div>
          {listingsLoading ? <p className="seller-listings-empty">{t("Loading listings…")}</p> : sellerListings.length ? <div className="seller-listings-grid">
            {sellerListings.map(item => <button type="button" className="seller-listing-card" key={item.id} onClick={() => onListingSelect?.(item)}>
              <span className="seller-listing-image">{item.photo_urls?.[0] ? <img src={item.photo_urls[0]} alt={item.title} loading="lazy" /> : <span>{item.emoji}</span>}</span>
              <span className="seller-listing-info">
                <strong>{item.title}</strong>
                <b>{item.category === "Jobs" ? (item.details?.salaryMin || item.details?.salaryMax ? [item.details.salaryMin, item.details.salaryMax].filter(Boolean).join("–") + " ₾" : t("Salary negotiable")) : Number(item.price || 0).toLocaleString() + " ₾"}</b>
                <small>📍 {item.city || t("Georgia")} · {new Date(item.created_at).toLocaleDateString()}</small>
              </span>
              <span className="seller-listing-arrow" aria-hidden="true">›</span>
            </button>)}
          </div> : <p className="seller-listings-empty">{t("This seller has no active listings right now.")}</p>}
        </section>
        <section className="seller-reviews-section">
          <div className="seller-reviews-heading">
            <h3>{t("Seller ratings & reviews")}</h3>
            <span className="seller-rating-summary">
              {reviews.length ? <><strong>★ {averageRating.toFixed(1)}</strong> · {reviews.length} {t("reviews")}</> : t("No seller reviews yet.")}
            </span>
          </div>
          <div className="seller-reputation-stats" aria-label={t("Seller performance summary")}>
            <div className="seller-reputation-stat"><strong>{soldListingsCount}</strong><span>{t("Listings marked sold")}</span></div>
            <div className="seller-reputation-stat"><strong>{reviews.length}</strong><span>{t("Buyer reviews")}</span></div>
            <div className="seller-reputation-stat"><strong>{reviews.length ? averageRating.toFixed(1) : "—"}</strong><span>{t("Average rating")}</span></div>
          </div>
          {reviews.length > 0 && <div className="seller-rating-breakdown" aria-label={t("Rating breakdown")}>
            {ratingBreakdown.map(item => <div className="seller-rating-breakdown-row" key={item.stars}>
              <span>{item.stars} ★</span>
              <span className="seller-rating-track"><span style={{ width: `${reviews.length ? item.count / reviews.length * 100 : 0}%` }} /></span>
              <small>{item.count}</small>
            </div>)}
          </div>}
          {isWellReviewed ? <p className="seller-top-criteria seller-top-criteria-earned">★ {t("Well reviewed: at least 3 buyer reviews and a 4.5+ average rating.")}</p> : <p className="seller-top-criteria">{t("Well reviewed badge criteria")}: {t("At least 3 buyer reviews and a 4.5+ average rating.")}</p>}
          <p className="seller-review-disclaimer">{t("Reviews are linked to a GoMarket conversation about a listing marked sold. GoMarket does not independently verify payment, delivery or item condition.")}</p>
          {reviews.length > 0 && <div className="seller-reviews-list">
            {reviews.map(review => <article className="seller-review-card" key={review.id}>
              <div className="seller-review-topline">
                <strong>{review.reviewer?.display_name || t("Buyer")}</strong>
                <span className="seller-review-stars" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
                <time>{new Date(review.created_at).toLocaleDateString()}</time>
              </div>
              {review.comment && <p>{review.comment}</p>}
            </article>)}
          </div>}
          {user?.id && !isOwn && <div className="seller-review-form-wrap">
            <div className="seller-review-form-heading"><div><h4>{t("Review this seller")}</h4><p>{t("Your feedback helps other buyers shop with confidence.")}</p></div><span className="seller-review-verified">{t("Sold-listing review")}</span></div>
            {reviewEligibilityLoading ? <p className="seller-review-hint">{t("Checking eligible sold listings…")}</p> : reviewLoadError ? <p className="seller-review-hint" role="status">{t("We couldn't check eligible sold listings. Please refresh and try again.")}</p> : eligibleChats.length > 0 ? <form className="seller-review-form" onSubmit={submitReview}>
              <label>{t("Sold listing")}
                <select value={reviewConversation} onChange={event => setReviewConversation(event.target.value)} required>
                  <option value="">{t("Select a sold listing")}</option>
                  {eligibleChats.map(chat => <option key={chat.id} value={chat.id}>{chat.listings?.title || t("Sold listing")}</option>)}
                </select>
              </label>
              <fieldset className="seller-star-picker">
                <legend>{t("How was your experience?")}</legend>
                <div className="seller-star-buttons" role="group" aria-label={t("Choose a rating from 1 to 5 stars")}>
                  {[1,2,3,4,5].map(value => <button key={value} type="button" className={value <= reviewRating ? "selected" : ""} onClick={() => setReviewRating(value)} aria-label={t("{count} stars").replace("{count}", String(value))} aria-pressed={reviewRating === value}>★</button>)}
                </div>
                <span className="seller-rating-caption">{t(["","Poor","Fair","Good","Very good","Excellent"][reviewRating])}</span>
              </fieldset>
              <label>{t("Comment (optional)")}
                <textarea rows="3" maxLength="1000" value={reviewComment} onChange={event => setReviewComment(event.target.value)} placeholder={t("Share your experience with this seller…")} />
                <small>{reviewComment.length}/1000</small>
              </label>
              <button className="primary-button seller-review-submit" type="submit" disabled={reviewSaving || !reviewConversation}>{reviewSaving ? t("Submitting…") : t("Publish review")}</button>
            </form> : <p className="seller-review-hint">{t(reviews.some(review => review.reviewer_id === user.id) ? "You've reviewed all eligible sold listings with this seller." : "You can review this seller after chatting about a listing that is marked as sold.")}</p>}
            {message && <p className="seller-review-status" role="status">{message}</p>}
          </div>}
        </section>
        {isOwn && <>
          <section className="seller-profile-completion" aria-label={t("Profile completion")}>
            <div className="seller-profile-completion-heading">
              <div><h3>{t("Make your profile stand out")}</h3><p>{t("A complete profile helps buyers know who they are contacting.")}</p></div>
              <strong>{profileCompletionPercent}%</strong>
            </div>
            <div className="seller-profile-progress" role="progressbar" aria-valuenow={profileCompletionPercent} aria-valuemin="0" aria-valuemax="100" aria-label={t("Profile completion")}>
              <span style={{ width: `${profileCompletionPercent}%` }} />
            </div>
            <ul>
              {profileCompletionItems.map(item => <li key={item.key} className={item.complete ? "complete" : ""}>
                <span aria-hidden="true">{item.complete ? "✓" : "○"}</span>{item.label}
              </li>)}
            </ul>
          </section>
          <form className="seller-profile-form" onSubmit={saveProfile}>
            <h3>{t("Edit public profile")}</h3>
            <label>{t("Display name")}<input maxLength="60" value={form.display_name} onChange={e => setForm(current => ({ ...current, display_name: e.target.value }))} required /></label>
            <label>{t("Profile photo")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
                setMessage(t("Choose a JPG, PNG or WebP image up to 5 MB."));
                event.target.value = "";
                return;
              }
              setAvatarFile(file);
              setForm(current => ({ ...current, avatar_url: "" }));
            }} /><small>{t("JPG, PNG or WebP · maximum 5 MB.")} {avatarFile ? avatarFile.name : t("Choose a clear profile photo.")}</small></label>
            <label>{t("City / area")}<input maxLength="80" placeholder={t("Batumi")} value={form.location} onChange={e => setForm(current => ({ ...current, location: e.target.value }))} /></label>
            <label>{t("About you")}<textarea rows="3" maxLength="500" placeholder={t("Tell buyers a little about yourself…")} value={form.bio} onChange={e => setForm(current => ({ ...current, bio: e.target.value }))} /></label>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? t("Saving…") : t("Save profile")}</button>
          </form>
          <div className="phone-verification-panel">
            <h3>{t("Phone verification (optional)")}</h3>
            <p>{t("Phone verification is temporarily unavailable. You can continue using GoMarket with your email-verified account. No phone number is required.")}</p>
          </div>

          <section className="phone-verification-panel seller-identity-verification">
            <h3>{t("Identity verification")}</h3>
            <p>{t("Optional identity checks help buyers build trust. Your document is stored privately and can only be viewed by you and authorised GoMarket administrators.")}</p>
            {verificationRequest && <p className="seller-review-hint">{t("Request status")}: <strong>{t(verificationRequest.status === "approved" ? "Approved" : verificationRequest.status === "rejected" ? "Not approved" : "Under review")}</strong>{verificationRequest.admin_note ? <> · {verificationRequest.admin_note}</> : null}</p>}
            {profile.identity_verified ? <p className="seller-review-hint">✓ {t("Your identity has been verified.")}</p> : verificationRequest?.status === "pending" ? <p className="seller-review-hint">{t("Your document is waiting for administrator review.")}</p> : <form onSubmit={submitVerificationRequest}>
              <label>{t("Document type")}<select value={verificationType} onChange={event => setVerificationType(event.target.value)}><option value="passport">{t("Passport")}</option><option value="national_id">{t("National identity card")}</option><option value="residence_permit">{t("Residence permit")}</option></select></label>
              <label>{t("Upload identity document")}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={event => setVerificationFile(event.target.files?.[0] || null)} required /><small>{t("JPG, PNG, WebP or PDF · maximum 5 MB.")}</small></label>
              <p className="seller-review-hint">{t("By submitting, you consent to GoMarket administrators reviewing this document for identity verification. Do not submit if you do not agree.")}</p>
              <button className="primary-button" type="submit" disabled={verificationSubmitting || !verificationFile}>{verificationSubmitting ? t("Submitting…") : t("Submit for verification")}</button>
            </form>}
          </section>
        </>}
        {isOwn && message && <p className="auth-message" role="status">{message}</p>}
      </>}
    </section>
  </div>;
}
