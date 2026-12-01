import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";

function initials(name) {
  return (name || "GoMarket user").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "G";
}

export default function SellerProfile({ language = "EN", sellerId, user, onClose, onUpdated }) {
  const t = (value) => tr(language, value);
  const isOwn = Boolean(user?.id && user.id === sellerId);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ display_name: "", avatar_url: "", bio: "", location: "" });
  const [avatarFile, setAvatarFile] = useState(null);

  async function loadProfile() {
    setLoading(true);
    const { data, error } = await supabase.from("profiles")
      .select("id,display_name,avatar_url,bio,location,phone_verified,created_at")
      .eq("id", sellerId).maybeSingle();
    if (error) setMessage(t("Could not load this seller profile. Please try again."));
    setProfile(data || null);
    if (data) setForm({
      display_name: data.display_name || "",
      avatar_url: data.avatar_url || "",
      bio: data.bio || "",
      location: data.location || ""
    });
    setLoading(false);
  }

  useEffect(() => { loadProfile(); }, [sellerId]);

  async function saveProfile(event) {
    event.preventDefault();
    if (!isOwn || saving) return;
    setSaving(true);
    setMessage("");
    let avatarUrl = form.avatar_url.trim() || null;
    try {
      if (avatarFile) {
        const extension = avatarFile.type === "image/png" ? "png" : avatarFile.type === "image/webp" ? "webp" : "jpg";
        const path = `${user.id}/profile-avatar-${Date.now()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("listing-photos")
          .upload(path, avatarFile, { cacheControl: "3600", upsert: false, contentType: avatarFile.type });
        if (uploadError) throw uploadError;
        avatarUrl = supabase.storage.from("listing-photos").getPublicUrl(path).data.publicUrl;
      }
      const { data, error } = await supabase.from("profiles")
        .update({
          display_name: form.display_name.trim(),
          avatar_url: avatarUrl,
          bio: form.bio.trim(),
          location: form.location.trim()
        })
        .eq("id", user.id)
        .select("id,display_name,avatar_url,bio,location,phone_verified,created_at")
        .single();
      if (error) throw error;
      setProfile(data);
      setForm(current => ({ ...current, avatar_url: data.avatar_url || "" }));
      setAvatarFile(null);
      setMessage(t("Your seller profile has been saved."));
      onUpdated?.(data);
    } catch (error) {
      setMessage(t("Could not save your seller profile. Please try again."));
    }
    setSaving(false);
  }

  const joined = profile?.created_at ? new Date(profile.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long" }) : "—";

  return <div className="modal-backdrop profile-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal seller-profile-modal" role="dialog" aria-modal="true" aria-labelledby="seller-profile-title">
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
              {profile.phone_verified && <span className="verification-badge">✓ {t("Phone verified")}</span>}
              <span className="seller-member-since">{t("Member since")} {joined}</span>
            </div>
            {profile.location && <p>📍 {profile.location}</p>}
          </div>
        </div>
        {profile.bio && <p className="seller-bio">{profile.bio}</p>}
        {isOwn && <>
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
        </>}
        {message && <p className="auth-message" role="status">{message}</p>}
      </>}
    </section>
  </div>;
}
