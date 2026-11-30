import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";

function initials(name) {
  return (name || "GoMarket user").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "G";
}

export default function SellerProfile({ sellerId, user, onClose, onUpdated }) {
  const isOwn = Boolean(user?.id && user.id === sellerId);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ display_name: "", avatar_url: "", bio: "", location: "" });
  const [phone, setPhone] = useState("");
  const [pendingPhone, setPendingPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);

  async function loadProfile() {
    setLoading(true);
    const { data, error } = await supabase.from("profiles")
      .select("id,display_name,avatar_url,bio,location,phone_verified,created_at")
      .eq("id", sellerId).maybeSingle();
    if (error) setMessage(error.message);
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
      setMessage("Your seller profile has been saved.");
      onUpdated?.(data);
    } catch (error) {
      setMessage(error.message || "Could not save your seller profile.");
    }
    setSaving(false);
  }

  async function sendPhoneCode(event) {
    event.preventDefault();
    const normalized = phone.trim();
    if (!/^\\+[1-9]\\d{7,14}$/.test(normalized)) {
      setMessage("Enter a valid international phone number, including country code (for example +995...).");
      return;
    }

    setPhoneLoading(true);
    setMessage("");
    try {
      // A public profile can still be displayed after a session expires.
      // Check and refresh the real Supabase Auth session before requesting an OTP.
      let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      let session = sessionData?.session;

      if (!session) {
        const refreshed = await supabase.auth.refreshSession();
        if (refreshed.error) throw refreshed.error;
        session = refreshed.data?.session;
      }

      if (!session?.access_token || session.user?.id !== user?.id) {
        setMessage("Your GoMarket login session has expired. Please sign in again, then reopen My Profile to verify your phone.");
        onRequireLogin?.();
        return;
      }

      const { error } = await supabase.auth.updateUser({ phone: normalized });
      if (error) {
        const lower = (error.message || "").toLowerCase();
        if (lower.includes("session") || lower.includes("jwt")) {
          setMessage("Your login session is no longer valid. Please sign out and sign in again before requesting a phone code.");
          onRequireLogin?.();
        } else if (lower.includes("phone") || lower.includes("sms") || lower.includes("provider") || lower.includes("twilio")) {
          setMessage(error.message + " Check that Phone Auth and an SMS provider are enabled in Supabase Dashboard → Authentication → Providers.");
        } else {
          setMessage(error.message || "Could not request a phone verification code.");
        }
        return;
      }

      setPendingPhone(normalized);
      setMessage("Verification code requested. Check your phone and enter the code below.");
    } catch (error) {
      setMessage(error.message || "Could not verify your GoMarket login session. Please sign in again.");
      if ((error.message || "").toLowerCase().includes("session")) onRequireLogin?.();
    } finally {
      setPhoneLoading(false);
    }
  }

  async function verifyPhoneCode(event) {
    event.preventDefault();
    if (!pendingPhone || !/^\\d{6,8}$/.test(otp.trim())) {
      setMessage("Enter the verification code sent to your phone.");
      return;
    }
    setPhoneLoading(true);
    setMessage("");
    try {
      let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      let session = sessionData?.session;
      if (!session) {
        const refreshed = await supabase.auth.refreshSession();
        if (refreshed.error) throw refreshed.error;
        session = refreshed.data?.session;
      }
      if (!session?.access_token || session.user?.id !== user?.id) {
        setMessage("Your GoMarket login session has expired. Sign in again before verifying this code.");
        onRequireLogin?.();
        return;
      }

      const { error } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token: otp.trim(),
        type: "phone_change"
      });
      if (error) {
        setMessage(error.message || "The verification code could not be accepted.");
      } else {
        setMessage("Phone number verified successfully.");
        setPendingPhone("");
        setOtp("");
        await loadProfile();
      }
    } catch (error) {
      setMessage(error.message || "Your login session could not be refreshed. Please sign in again.");
      if ((error.message || "").toLowerCase().includes("session")) onRequireLogin?.();
    } finally {
      setPhoneLoading(false);
    }
  }

  const joined = profile?.created_at ? new Date(profile.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long" }) : "—";

  return <div className="modal-backdrop profile-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal seller-profile-modal" role="dialog" aria-modal="true" aria-labelledby="seller-profile-title">
      <div className="modal-heading">
        <div><span className="eyebrow">{isOwn ? "YOUR SELLER ACCOUNT" : "SELLER INFORMATION"}</span><h2 id="seller-profile-title">{isOwn ? "My profile" : "Seller profile"}</h2></div>
        <button className="close-button" onClick={onClose} aria-label="Close">×</button>
      </div>
      {loading ? <p>Loading seller profile…</p> : !profile ? <p className="auth-message">This seller profile is unavailable.</p> : <>
        <div className="seller-profile-hero">
          {profile.avatar_url ? <img className="seller-avatar" src={profile.avatar_url} alt="" /> : <div className="seller-avatar seller-avatar-fallback">{initials(profile.display_name)}</div>}
          <div className="seller-profile-summary">
            <h3>{profile.display_name || "GoMarket seller"}</h3>
            <div className="seller-badges">
              {profile.phone_verified ? <span className="verification-badge">✓ Phone verified</span> : <span className="unverified-badge">Phone not verified</span>}
              <span className="seller-member-since">Member since {joined}</span>
            </div>
            {profile.location && <p>📍 {profile.location}</p>}
          </div>
        </div>
        {profile.bio && <p className="seller-bio">{profile.bio}</p>}
        {isOwn && <>
          <form className="seller-profile-form" onSubmit={saveProfile}>
            <h3>Edit public profile</h3>
            <label>Display name<input maxLength="60" value={form.display_name} onChange={e => setForm(current => ({ ...current, display_name: e.target.value }))} required /></label>
            <label>Profile photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
                setMessage("Choose a JPG, PNG or WebP image up to 5 MB.");
                event.target.value = "";
                return;
              }
              setAvatarFile(file);
              setForm(current => ({ ...current, avatar_url: "" }));
            }} /><small>JPG, PNG or WebP · maximum 5 MB. {avatarFile ? avatarFile.name : "Choose a clear profile photo."}</small></label>
            <label>City / area<input maxLength="80" placeholder="Batumi" value={form.location} onChange={e => setForm(current => ({ ...current, location: e.target.value }))} /></label>
            <label>About you<textarea rows="3" maxLength="500" placeholder="Tell buyers a little about yourself…" value={form.bio} onChange={e => setForm(current => ({ ...current, bio: e.target.value }))} /></label>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
          </form>
          <div className="phone-verification-panel">
            <h3>Phone verification</h3>
            <p>Your phone number is kept private. Only the verification status is shown publicly.</p>
            {profile.phone_verified ? <span className="verification-badge">✓ Your phone is verified</span> : <>
              {!pendingPhone ? <form onSubmit={sendPhoneCode}>
                <label>Phone number (international format)<input type="tel" inputMode="tel" placeholder="+9955XXXXXXXX" value={phone} onChange={e => setPhone(e.target.value)} required /></label>
                <button className="secondary-button" type="submit" disabled={phoneLoading}>{phoneLoading ? "Sending…" : "Send verification code"}</button>
              </form> : <form onSubmit={verifyPhoneCode}>
                <p>Code sent to {pendingPhone}</p>
                <label>SMS verification code<input inputMode="numeric" autoComplete="one-time-code" maxLength="8" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} required /></label>
                <div className="modal-actions"><button className="secondary-button" type="button" onClick={() => { setPendingPhone(""); setOtp(""); }}>Change number</button><button className="primary-button" type="submit" disabled={phoneLoading}>{phoneLoading ? "Verifying…" : "Verify phone"}</button></div>
              </form>}
              <small>SMS verification only works after a supported SMS provider is configured in Supabase Auth. Provider message fees may apply.</small>
            </>}
          </div>
        </>}
        {message && <p className="auth-message" role="status">{message}</p>}
      </>}
    </section>
  </div>;
}
