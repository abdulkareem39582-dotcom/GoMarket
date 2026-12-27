import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";
import { encodeAudioBufferToWav } from "./lib/chat-audio";
import { USER_REPORT_REASONS, validateReportPayload } from "./lib/seller-trust-utils.js";
import { validateChatPhoto } from "./lib/chat-photo";

function getChatUploadError(error, t, fallback) {
  const message = String(error?.message || "");
  if (message.includes("You have reached the chat attachment upload limit")) {
    return t("You've reached the upload limit for this chat attachment type. Please try again after 24 hours.");
  }
  return fallback;
}

function detectChatSafetyRisk(value = "") {
  const text = String(value).toLocaleLowerCase();
  const includesAny = phrases => phrases.some(phrase => text.includes(phrase));
  if (/\b(otp|one[- ]time password|verification code|login code|security code|password)\b/i.test(text)
      || includesAny(["пароль", "код подтверждения", "код из смс", "одноразовый код", "ერთჯერადი კოდი", "დადასტურების კოდი", "პაროლი"])) return "code";
  if (/\b(deposit|advance payment|pay first|send money first|upfront payment)\b/i.test(text)
      || includesAny(["залог", "предоплата", "переведите деньги до", "წინასწარ გადახდა", "წინასწარი გადახდა", "საწყისი გადახდა"])) return "deposit";
  if (/\b(western union|moneygram|crypto(?:currency)?|bitcoin|usdt|bank transfer|wire transfer)\b/i.test(text)
      || includesAny(["перевод на карту", "криптовалюта", "საბანკო გადარიცხვა", "კრიპტო"])) return "transfer";
  return "";
}

async function convertAudioToWav(blob) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("This browser cannot prepare voice playback. Please update Chrome or Edge.");
  const context = new AudioContextClass();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    return encodeAudioBufferToWav(decoded);
  } finally {
    await context.close();
  }
}

async function captureChatCleanupAccessToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error("Please sign in again before sending an attachment.");
  return accessToken;
}

async function cleanupChatAttachmentWithToken(bucket, path, accessToken) {
  const { data, error } = await supabase.functions.invoke("cleanup-chat-attachments", {
    body: { bucket, path },
    // Preserve the uploading account's RLS identity if the app session changes
    // while the attachment is being uploaded.
    headers: { Authorization: "Bearer " + accessToken }
  });
  if (error) throw error;
  if (data?.deleted !== true) throw new Error("The temporary chat attachment was not confirmed as deleted.");
}

async function loadChatAudio(path) {
  // Download through the signed-in user's session so Storage RLS checks the
  // conversation participant on every load. A local object URL also avoids
  // relying on the browser's direct playback of a remote signed URL.
  const { data, error } = await supabase.storage
    .from("chat-audio")
    .download(path);
  if (error) throw error;
  if (!(data instanceof Blob) || !data.size) {
    throw new Error("The voice recording could not be downloaded or is empty.");
  }

  const extension = String(path).split(".").pop()?.toLowerCase();
  const fallbackType = ({
    wav: "audio/wav",
    webm: "audio/webm",
    ogg: "audio/ogg",
    mp4: "audio/mp4",
    m4a: "audio/mp4",
    mp3: "audio/mpeg"
  })[extension] || "audio/wav";
  const contentType = data.type && data.type !== "application/octet-stream"
    ? data.type
    : fallbackType;
  let playableBlob = data.type === contentType
    ? data
    : new Blob([data], { type: contentType });

  // Older messages may still use WebM or OGG from earlier recorder versions.
  // Normalize them when this browser can decode the source, while preserving
  // the original file as a fallback for browsers with native format support.
  if (contentType.startsWith("audio/webm") || contentType.startsWith("audio/ogg")) {
    try {
      playableBlob = await convertAudioToWav(playableBlob);
    } catch {
      // Keep the original blob so native WebM/OGG playback can still work.
    }
  }

  return URL.createObjectURL(playableBlob);
}


function VerifiedBadge({ language = "EN" }) {
  const labels = {
    EN: "GoMarket identity verified",
    KA: "GoMarket-ის მიერ პირადობა დადასტურებულია",
    RU: "Личность подтверждена GoMarket"
  };
  const label = labels[language] || labels.EN;
  return <span className="gomarket-verified-badge" role="img" aria-label={label} title={label}>✓</span>;
}

function formatAudioTime(value = 0) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function ChatAudioPlayer({ src, label = "Voice message", activeAudioRef, onRetry, errorLabel = "Audio could not be played.", retryLabel = "Retry", playLabel = "Play voice message", pauseLabel = "Pause voice message", positionLabel = "Voice message playback position" }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(false);
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.load();
    }
  }, [src]);

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || playbackError) return;
    if (audio.paused) {
      try {
        const previousAudio = activeAudioRef?.current;
        if (previousAudio && previousAudio !== audio) {
          previousAudio.pause();
          previousAudio.currentTime = 0;
        }
        activeAudioRef.current = audio;
        await audio.play();
      } catch {
        if (activeAudioRef?.current === audio) activeAudioRef.current = null;
        setPlaybackError(true);
        setPlaying(false);
      }
    } else {
      audio.pause();
    }
  }

  function seek(event) {
    const audio = audioRef.current;
    const nextTime = Number(event.target.value);
    if (!audio || !Number.isFinite(nextTime)) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  // Revoke each blob URL when its source is replaced or the player unmounts.
  // React may already have assigned the replacement src before this cleanup,
  // so only clear the media element when it still points at the old source.
  useEffect(() => () => {
    const audio = audioRef.current;
    if (audio && audio.getAttribute("src") === src) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
    if (activeAudioRef?.current === audio) activeAudioRef.current = null;
  }, [activeAudioRef, src]);

  return (
    <div className="gomarket-audio-player" aria-label={label}>
      <button type="button" className="gomarket-audio-play" onClick={togglePlayback} disabled={playbackError} aria-label={playing ? pauseLabel : playLabel}>
        {playing ? "Ⅱ" : "▶"}
      </button>
      <div className="gomarket-audio-track">
        <input
          type="range"
          min="0"
          max={Math.max(duration, 0.1)}
          step="0.1"
          value={Math.min(currentTime, duration || 0)}
          onChange={seek}
          aria-label={positionLabel}
          disabled={!duration || playbackError}
          style={{ "--audio-progress": duration ? (currentTime / duration) * 100 + "%" : "0%" }}
        />
        <span className="gomarket-audio-time">{formatAudioTime(currentTime)} / {formatAudioTime(duration)}</span>
      </div>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onDurationChange={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={event => setCurrentTime(event.currentTarget.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrentTime(0); if (activeAudioRef?.current === audioRef.current) activeAudioRef.current = null; }}
        onError={() => { setPlaybackError(true); setPlaying(false); }}
      />
      {playbackError && <div className="gomarket-audio-error"><small>{errorLabel}</small>{onRetry && <button type="button" onClick={onRetry}>{retryLabel}</button>}</div>}
    </div>
  );
}


export default function Messages({ language = "EN", user, initialConversationId, onClose, onOpenSellerProfile }) {
  const t = (value) => tr(language, value);
  // Keep device-side theme preferences isolated between accounts sharing a browser.
  const themeStorageKey = user?.id || "guest";
  const themeOptions = [
    { id: "teal", label: t("GoMarket Teal"), bg: "#e7f5f1", mine: "#0d9488", mineText: "#101820", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "blue", label: t("Ocean Blue"), bg: "#eaf3ff", mine: "#2878c8", mineText: "#ffffff", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "purple", label: t("Lavender"), bg: "#f1edff", mine: "#7656c8", mineText: "#ffffff", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "rose", label: t("Rose"), bg: "#fff0f3", mine: "#d94f78", mineText: "#101820", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "orange", label: t("GoMarket Orange"), bg: "#fff3e8", mine: "#ea580c", mineText: "#101820", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "green", label: t("Forest Green"), bg: "#edf5e9", mine: "#4d8b45", mineText: "#07110b", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "navy", label: t("GoMarket Navy"), bg: "#edf1f7", mine: "#0f172a", mineText: "#ffffff", theirs: "#ffffff", theirsText: "#20352a" },
    { id: "dark", label: t("Midnight"), bg: "#18232e", mine: "#075e54", mineText: "#f3f6f8", theirs: "#293947", theirsText: "#f3f6f8" },
    { id: "classic", label: t("Classic"), bg: "#f1f3f5", mine: "#dce2e8", mineText: "#101820", theirs: "#ffffff", theirsText: "#20352a" }
  ];
  const validThemeIds = new Set(themeOptions.map(theme => theme.id));
  const themeSaveQueueRef = useRef(Promise.resolve());
  const [globalTheme, setGlobalTheme] = useState(() => {
    try {
      const cached = localStorage.getItem(`gomarket-chat-theme:${themeStorageKey}`);
      return validThemeIds.has(cached) ? cached : "teal";
    } catch { return "teal"; }
  });
  const [chatThemes, setChatThemes] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem(`gomarket-chat-themes:${themeStorageKey}`) || "{}");
      return cached && typeof cached === "object" && !Array.isArray(cached) ? cached : {};
    } catch { return {}; }
  });
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showGlobalThemePicker, setShowGlobalThemePicker] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(initialConversationId || null);
  const activeThemeId = chatThemes[selectedId] || globalTheme;
  const activeTheme = themeOptions.find(theme => theme.id === activeThemeId) || themeOptions[0];

  useEffect(() => {
    const metadata = user?.user_metadata || {};
    let deviceGlobal = "teal";
    let deviceByChat = {};
    try {
      const cachedGlobal = localStorage.getItem(`gomarket-chat-theme:${themeStorageKey}`);
      if (validThemeIds.has(cachedGlobal)) deviceGlobal = cachedGlobal;
      const cachedByChat = JSON.parse(localStorage.getItem(`gomarket-chat-themes:${themeStorageKey}`) || "{}");
      if (cachedByChat && typeof cachedByChat === "object" && !Array.isArray(cachedByChat)) {
        deviceByChat = Object.fromEntries(Object.entries(cachedByChat)
          .filter(([, themeId]) => validThemeIds.has(themeId)).slice(-30));
      }
    } catch {}
    const savedGlobal = metadata.chat_theme;
    const savedByChat = metadata.chat_themes_by_id;
    setGlobalTheme(validThemeIds.has(savedGlobal) ? savedGlobal : deviceGlobal);
    const safeEntries = savedByChat && typeof savedByChat === "object" && !Array.isArray(savedByChat)
      ? Object.entries(savedByChat).filter(([, themeId]) => validThemeIds.has(themeId)).slice(-30)
      : Object.entries(deviceByChat);
    setChatThemes(Object.fromEntries(safeEntries));
  }, [user?.id]);

  async function persistChatThemePreferences(nextGlobal, nextByChat) {
    try {
      localStorage.setItem(`gomarket-chat-theme:${themeStorageKey}`, nextGlobal);
      localStorage.setItem(`gomarket-chat-themes:${themeStorageKey}`, JSON.stringify(nextByChat));
    } catch {}
    if (!user?.id) return;

    // Serialize writes and read the latest auth metadata before merging theme fields.
    // The user-ID guard prevents a queued write from leaking into a newly signed-in account.
    themeSaveQueueRef.current = themeSaveQueueRef.current.catch(() => {}).then(async () => {
      const { data: { user: currentUser }, error: userError } = await supabase.auth.getUser();
      if (userError || !currentUser || currentUser.id !== user.id) {
        if (componentMountedRef.current) setError(t("Your theme was changed on this device but could not sync to your account."));
        return;
      }
      const { error: preferenceError } = await supabase.auth.updateUser({
        data: {
          ...(currentUser.user_metadata || {}),
          chat_theme: nextGlobal,
          chat_themes_by_id: Object.fromEntries(Object.entries(nextByChat).slice(-30))
        }
      });
      if (preferenceError && componentMountedRef.current) setError(t("Your theme was changed on this device but could not sync to your account."));
    });
    await themeSaveQueueRef.current;
  }

  function chooseChatTheme(themeId, applyEverywhere = false) {
    if (!validThemeIds.has(themeId)) return;
    if (applyEverywhere) {
      setGlobalTheme(themeId);
      setChatThemes({});
      void persistChatThemePreferences(themeId, {});
    } else if (selectedId) {
      const next = { ...chatThemes, [selectedId]: themeId };
      const capped = Object.fromEntries(Object.entries(next).slice(-30));
      setChatThemes(capped);
      void persistChatThemePreferences(globalTheme, capped);
    }
  }

  function resetSelectedChatTheme() {
    if (!selectedId) return;
    const next = { ...chatThemes };
    delete next[selectedId];
    setChatThemes(next);
    void persistChatThemePreferences(globalTheme, next);
  }

  useEffect(() => {
    try { localStorage.setItem(`gomarket-chat-theme:${themeStorageKey}`, globalTheme); } catch {}
  }, [globalTheme]);
  useEffect(() => {
    try { localStorage.setItem(`gomarket-chat-themes:${themeStorageKey}`, JSON.stringify(chatThemes)); } catch {}
  }, [chatThemes]);
  const [messages, setMessages] = useState([]);
  const [draftsByConversation, setDraftsByConversation] = useState({});
  const draft = draftsByConversation[selectedId] || "";
  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(true);
  const [conversationLoadError, setConversationLoadError] = useState("");
  const [messageHistoryLoading, setMessageHistoryLoading] = useState(false);
  const [messageHistoryError, setMessageHistoryError] = useState("");
  const [messageHistoryRetry, setMessageHistoryRetry] = useState(0);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [olderMessagesLoading, setOlderMessagesLoading] = useState(false);
  const [olderMessagesError, setOlderMessagesError] = useState("");
  const pendingHistoryScrollRef = useRef(null);
  const messageHistoryPageSize = 50;
  const [sendingConversationIds, setSendingConversationIds] = useState([]);
  const [deletingMessageId, setDeletingMessageId] = useState(null);
  const [reportingMessageId, setReportingMessageId] = useState(null);
  const [error, setError] = useState("");
  const [conversationSearch, setConversationSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showHiddenConversations, setShowHiddenConversations] = useState(false);
  const hiddenConversationUserIdRef = useRef(user.id);
  const [hiddenConversationIds, setHiddenConversationIds] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(`gomarket-hidden-chats:${user?.id || "guest"}`) || "[]"); return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : []; }
    catch { return []; }
  });
  const [replyingTo, setReplyingTo] = useState(null);
  const [reactions, setReactions] = useState({});
  const [reactionMenuFor, setReactionMenuFor] = useState(null);
  const [previewImage, setPreviewImage] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const reactionChoices = ["👍","❤️","😂","😮","😢","👏"];
  const stickerPacks = {
    "Quick reactions": ["👍","👎","👏","🙌","🙏","🤝","💪","🔥","💯","✨","👀","👌"],
    "Love": ["❤️","🧡","💛","💚","💙","💜","😍","🥰","😘","🫶","💋","🌹"],
    "Funny": ["😂","🤣","😜","🤪","😎","🤔","🙄","😭","🥹","🤗","😴","🤭"],
    "Celebrate": ["🎉","🥳","🎂","🎁","🏆","🌟","💐","🎊","🍾","⭐","❤️‍🔥","🚀"]
  };
  const [activeStickerPack, setActiveStickerPack] = useState("Quick reactions");

  const [otherContact, setOtherContact] = useState(null);
  const [myContact, setMyContact] = useState({ phone: "", whatsapp: "", contact_email: "" });
  const [showContactEditor, setShowContactEditor] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [blockedPairs, setBlockedPairs] = useState([]);
  const [blockRelationshipsLoaded, setBlockRelationshipsLoaded] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [showBlockedUsers, setShowBlockedUsers] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceBusyConversationIds, setVoiceBusyConversationIds] = useState([]);
  const [voicePreview, setVoicePreview] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const sending = sendingConversationIds.includes(selectedId);
  const voiceBusy = voiceBusyConversationIds.includes(selectedId);
  const recordingDurationRef = useRef(0);
  const recordingTimerRef = useRef(null);
  const recordingStreamRef = useRef(null);
  const recordingCancelledRef = useRef(false);
  const selectedIdRef = useRef(selectedId);
  const initialConversationHandledRef = useRef(false);
  const previousUserIdRef = useRef(user.id);
  const currentUserIdRef = useRef(user.id);
  currentUserIdRef.current = user.id;
  selectedIdRef.current = selectedId;
  const conversationLoadSequenceRef = useRef(0);
  const componentMountedRef = useRef(true);
  const activeAudioRef = useRef(null);
  const dialogRef = useRef(null);
  const keyboardOverlayStateRef = useRef({});
  const chatMessagesRef = useRef(null);
  const shouldAutoScrollRef = useRef(true);
  useEffect(() => {
    componentMountedRef.current = true;
    return () => { componentMountedRef.current = false; };
  }, []);
  const [notificationsEnabled, setNotificationsEnabled] = useState(typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted");
  const typingChannelRef = useRef(null);
  const typingTimerRef = useRef(null);
  const typingBroadcastTimerRef = useRef(null);
  const isBroadcastingTypingRef = useRef(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  async function loadConversations({ silent = false } = {}) {
    const requestedUserId = user.id;
    // A callback retained by the previous account must not alter the new
    // account's loading/error state or invalidate its active inbox request.
    if (currentUserIdRef.current !== requestedUserId) return;
    const requestId = ++conversationLoadSequenceRef.current;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && requestId === conversationLoadSequenceRef.current;
    if (!silent) setLoading(true);
    setConversationLoadError("");

    try {
      const pageSize = 500;
      const rows = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error: conversationError } = await supabase.from("conversations").select("*")
          .or(`buyer_id.eq.${requestedUserId},seller_id.eq.${requestedUserId}`)
          .order("created_at", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (!isCurrentRequest()) return;
        if (conversationError) throw conversationError;
        rows.push(...(data || []));
        if (!data || data.length < pageSize) break;
      }
      if (!isCurrentRequest()) return;

      const ids = rows.map(row => row.id);
      const userIds = [...new Set(rows.flatMap(row => [row.buyer_id, row.seller_id]))];
      const listingIds = [...new Set(rows.map(row => row.listing_id).filter(Boolean))];
      const listingMap = new Map();
      const profileMap = new Map();

      for (let index = 0; index < listingIds.length; index += 100) {
        const batch = listingIds.slice(index, index + 100);
        const { data, error } = await supabase.from("listings")
          .select("id,title,city,price").in("id", batch);
        if (!isCurrentRequest()) return;
        if (error) throw error;
        (data || []).forEach(row => listingMap.set(row.id, row));
      }
      for (let index = 0; index < userIds.length; index += 100) {
        const batch = userIds.slice(index, index + 100);
        const { data, error } = await supabase.from("profiles")
          .select("id,display_name,avatar_url,identity_verified").in("id", batch);
        if (!isCurrentRequest()) return;
        if (error) throw error;
        (data || []).forEach(row => profileMap.set(row.id, row));
      }

      const { data: ownContact, error: contactError } = await supabase.from("user_contact_details")
        .select("user_id,phone,whatsapp,contact_email").eq("user_id", requestedUserId).maybeSingle();
      if (!isCurrentRequest()) return;
      if (contactError) throw contactError;

      const latest = new Map();
      const unread = new Map();
      for (let index = 0; index < ids.length; index += 100) {
        const conversationIds = ids.slice(index, index + 100);
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase.from("messages")
            .select("id,conversation_id,body,sender_id,created_at,read_at")
            .in("conversation_id", conversationIds)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + pageSize - 1);
          if (!isCurrentRequest()) return;
          if (error) throw error;
          (data || []).forEach(message => {
            if (!latest.has(message.conversation_id)) latest.set(message.conversation_id, message);
          });
          if (conversationIds.every(id => latest.has(id)) || !data || data.length < pageSize) break;
        }

        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase.from("messages")
            .select("conversation_id")
            .in("conversation_id", conversationIds)
            .neq("sender_id", requestedUserId)
            .is("read_at", null)
            .range(offset, offset + pageSize - 1);
          if (!isCurrentRequest()) return;
          if (error) throw error;
          (data || []).forEach(message => {
            unread.set(message.conversation_id, (unread.get(message.conversation_id) || 0) + 1);
          });
          if (!data || data.length < pageSize) break;
        }
        if (!isCurrentRequest()) return;
      }

      const enriched = rows.map(row => {
        const other = row.buyer_id === requestedUserId ? row.seller_id : row.buyer_id;
        return {
          ...row,
          listing: listingMap.get(row.listing_id),
          otherUserId: other,
          otherName: profileMap.get(other)?.display_name || t("GoMarket user"),
          otherAvatar: profileMap.get(other)?.avatar_url || "",
          otherIdentityVerified: Boolean(profileMap.get(other)?.identity_verified),
          lastMessage: latest.get(row.id),
          unreadCount: unread.get(row.id) || 0
        };
      }).sort((a, b) => new Date(b.lastMessage?.created_at || b.created_at) - new Date(a.lastMessage?.created_at || a.created_at));

      if (!isCurrentRequest()) return;
      setConversations(enriched);
      setMyContact(ownContact || { phone: "", whatsapp: "", contact_email: user.email || "" });
      setLoading(false);
      if (initialConversationId && !initialConversationHandledRef.current) {
        initialConversationHandledRef.current = true;
        if (enriched.some(conversation => conversation.id === initialConversationId)) {
          setSelectedId(initialConversationId);
        } else {
          setSelectedId(null);
          setConversationLoadError(t("This conversation is unavailable or you no longer have access to it."));
        }
      }
    } catch (conversationError) {
      if (!isCurrentRequest()) return;
      setConversationLoadError(t("Could not load conversations. Please try again."));
      if (!silent) setConversations([]);
      setLoading(false);
    }
  }
  useEffect(() => {
    if (previousUserIdRef.current === user.id) return;
    previousUserIdRef.current = user.id;
    // Invalidate requests started by the previous account before clearing its UI.
    conversationLoadSequenceRef.current += 1;
    messagesRef.current.forEach(message => {
      if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
    });
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
    setConversations([]);
    setSelectedId(null);
    setMessages([]);
    setReactions({});
    setReactionMenuFor(null);
    setReplyingTo(null);
    setDraftsByConversation({});
    setPhoto(null);
    setPreviewImage("");
    setVoicePreview(null);
    setRecording(false);
    setSendingConversationIds([]);
    setVoiceBusyConversationIds([]);
    setDeletingMessageId(null);
    setOtherContact(null);
    setMyContact({ phone: "", whatsapp: "", contact_email: user.email || "" });
    setShowContactDetails(false);
    setShowContactEditor(false);
    setShowChatMenu(false);
    setBlockedPairs([]);
    setBlockRelationshipsLoaded(false);
    setBlockedUsers([]);
    setShowBlockedUsers(false);
    setHiddenConversationIds(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(`gomarket-hidden-chats:${user.id}`) || "[]");
        return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : [];
      } catch { return []; }
    });
    setShowHiddenConversations(false);
    setUnreadOnly(false);
    setConversationSearch("");
    setError("");
    setConversationLoadError("");
    setMessageHistoryError("");
    setLoading(true);
    initialConversationHandledRef.current = false;
  }, [user.id]);
  useEffect(() => { loadConversations(); }, [user.id]);
  async function loadBlockRelationships() {
    const requestedUserId = user.id;
    const isCurrentAccount = () => currentUserIdRef.current === requestedUserId;
    try {
      const { data, error: blockError } = await supabase.from("user_blocks")
        .select("blocker_id,blocked_id")
        .or(`blocker_id.eq.${requestedUserId},blocked_id.eq.${requestedUserId}`);
      if (!isCurrentAccount()) return;
      if (blockError) {
        setError(t("Could not load your blocked users. Please try again."));
        return;
      }
      const rows = data || [];
      setBlockedPairs(rows);
      setBlockRelationshipsLoaded(true);
      const blockedIds = rows.filter(row => row.blocker_id === requestedUserId).map(row => row.blocked_id);
      if (!blockedIds.length) {
        setBlockedUsers([]);
        return;
      }
      const { data: profiles, error: profileError } = await supabase.from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", blockedIds);
      if (!isCurrentAccount()) return;
      if (profileError) {
        setBlockedUsers(blockedIds.map(id => ({ id, name: t("GoMarket user"), avatar: "" })));
        return;
      }
      const profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
      setBlockedUsers(blockedIds.map(id => ({
        id,
        name: profileMap.get(id)?.display_name || t("GoMarket user"),
        avatar: profileMap.get(id)?.avatar_url || ""
      })));
    } catch {
      if (isCurrentAccount()) setError(t("Could not load your blocked users. Please try again."));
    }
  }

  useEffect(() => { loadBlockRelationships(); }, [user.id]);
  useEffect(() => {
    if (hiddenConversationUserIdRef.current !== user.id) {
      hiddenConversationUserIdRef.current = user.id;
      return;
    }
    try { localStorage.setItem(`gomarket-hidden-chats:${user.id}`, JSON.stringify(hiddenConversationIds)); } catch {}
  }, [hiddenConversationIds, user.id]);
  function hideSelectedConversation() {
    if (!selectedId || !window.confirm(t("Hide this conversation from your inbox on this device? The other person will keep the chat and its messages."))) return;
    setHiddenConversationIds(current => current.includes(selectedId) ? current : [...current, selectedId]);
    setSelectedId(null); setShowChatMenu(false);
  }
  function restoreConversation(conversationId) { setHiddenConversationIds(current => current.filter(id => id !== conversationId)); }

  // Refresh unread counts and latest-message previews when any other chat changes.
  // The selected conversation already has its own realtime listener below.
  useEffect(() => {
    const channel = supabase.channel("gomarket-inbox-updates-" + user.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, payload => {
        if (currentUserIdRef.current !== user.id) return;
        const changed = payload.eventType === "DELETE" ? payload.old : payload.new;
        const conversationId = changed?.conversation_id;
        if (!conversationId || conversationId === selectedIdRef.current) return;
        // The first message can arrive before its new conversation is in the inbox snapshot.
        // Refresh participant-visible conversations so the chat appears without a reload.
        void loadConversations({ silent: true });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversations" }, payload => {
        if (currentUserIdRef.current !== user.id) return;
        const conversation = payload.new;
        if (conversation && [conversation.buyer_id, conversation.seller_id].includes(user.id)) {
          void loadConversations({ silent: true });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "user_blocks" }, payload => {
        if (currentUserIdRef.current !== user.id) return;
        const changed = payload.eventType === "DELETE" ? payload.old : payload.new;
        if (changed?.blocker_id === user.id || changed?.blocked_id === user.id) {
          void loadBlockRelationships();
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user.id]);

  useEffect(() => {
    if (!photo) { setPhotoPreviewUrl(""); return; }
    const url = URL.createObjectURL(photo);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  useEffect(() => { setReplyingTo(null); setPhoto(null); setPreviewImage(""); shouldAutoScrollRef.current = true; }, [selectedId]);

  // Keep the page behind the inbox still; restore the exact prior styles on close.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, []);

  // A chat switch, hidden tab, or drawer unmount discards any in-progress
  // recording and releases every microphone track immediately.
  useEffect(() => {
    const discardActiveRecording = () => {
      recordingCancelledRef.current = true;
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch {}
      }
      recordingStreamRef.current?.getTracks().forEach(track => track.stop());
      recordingStreamRef.current = null;
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
      if (componentMountedRef.current) {
        setRecording(false);
        setVoicePreview(current => {
          if (current?.url) URL.revokeObjectURL(current.url);
          return null;
        });
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) discardActiveRecording();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      discardActiveRecording();
    };
  }, [selectedId]);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const messagesByConversationRef = useRef(new Map());
  useEffect(() => {
    if (selectedId) messagesByConversationRef.current.set(selectedId, messages);
  }, [selectedId, messages]);
  useEffect(() => () => {
    // Read the snapshot saved under this effect's conversation ID. A ref to
    // the current messages array may already point at the next chat by cleanup.
    const previousMessages = messagesByConversationRef.current.get(selectedId) || [];
    previousMessages.forEach(message => {
      if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
    });
    messagesByConversationRef.current.delete(selectedId);
  }, [selectedId]);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  async function markConversationSeen(conversationId, list) {
    const requestedUserId = user.id;
    const isCurrentConversation = () => componentMountedRef.current
      && currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    const unseen = list.filter(message => message.conversation_id === conversationId
      && message.sender_id !== requestedUserId && !message.read_at).map(message => message.id);
    if (!unseen.length || !isCurrentConversation()) return;

    // Keep each update bounded and scoped to the conversation, using one
    // timestamp so all receipts in this batch are consistent.
    const readAt = new Date().toISOString();
    try {
      for (let index = 0; index < unseen.length; index += 100) {
        if (!isCurrentConversation()) return;
        const batch = unseen.slice(index, index + 100);
        const { error: readError } = await supabase.from("messages")
          .update({ read_at: readAt })
          .eq("conversation_id", conversationId)
          .in("id", batch)
          .neq("sender_id", requestedUserId)
          .is("read_at", null);
        if (!isCurrentConversation()) return;
        if (readError) {
          setError(t("Could not update message status. Please try again."));
          return;
        }
      }
    } catch {
      if (isCurrentConversation()) {
        setError(t("Could not update message status. Please try again."));
      }
      return;
    }

    if (!isCurrentConversation()) return;
    const seenIds = new Set(unseen);
    setMessages(current => current.map(message =>
      seenIds.has(message.id) && !message.read_at
        ? { ...message, read_at: readAt }
        : message
    ));
    setConversations(current => current.map(conversation =>
      conversation.id === conversationId
        ? { ...conversation, unreadCount: 0 }
        : conversation
    ));
  }

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      setMessageHistoryError("");
      setMessageHistoryLoading(false);
      setHasOlderMessages(false);
      setOlderMessagesLoading(false);
      setOlderMessagesError("");
      pendingHistoryScrollRef.current = null;
      return;
    }
    let alive = true;
    const requestedUserId = user.id;
    const isActive = () => alive && currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === selectedId;
    async function fetchMessages() {
      setMessageHistoryLoading(true);
      setMessageHistoryError("");
      setHasOlderMessages(false);
      setOlderMessagesLoading(false);
      setOlderMessagesError("");
      pendingHistoryScrollRef.current = null;
      try {
        const {data: newestFirst,error:fetchError}=await supabase.from("messages").select("*").eq("conversation_id",selectedId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(messageHistoryPageSize);
        if (fetchError) throw fetchError;
        const data = [...(newestFirst || [])].reverse();
        if (!isActive()) return;
        setHasOlderMessages((newestFirst || []).length === messageHistoryPageSize);
        const hydrated=await Promise.all(data.map(async m=>{
          const next = {...m};
          if (m.image_url) {
            try {
              const { data: signed, error: imageError } = await supabase.storage.from("chat-photos").createSignedUrl(m.image_url, 3600);
              if (imageError || !signed?.signedUrl) throw imageError || new Error(t("Could not load shared photo."));
              next.signedImage = signed.signedUrl;
            } catch (imageError) {
              console.warn("GoMarket could not load a chat photo.", imageError);
              next.imageLoadError = t("Could not load shared photo.");
            }
          }
          if (m.audio_url) {
            try { next.signedAudio = await loadChatAudio(m.audio_url); }
            catch (audioError) { next.audioLoadError = t(audioError.message || t("Could not load voice recording.")); }
          }
          return next;
        }));
        if (!isActive()) {
          hydrated.forEach(message => {
            if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
          });
          return;
        }
        // Realtime INSERT events can arrive while the initial snapshot is
        // loading. Preserve those messages rather than replacing them.
        const historyIds = new Set(hydrated.map(message => message.id));
        const liveMessages = messagesRef.current.filter(message =>
          message.conversation_id === selectedId && !historyIds.has(message.id)
        );
        const completeHistory = [...hydrated, ...liveMessages].sort((a, b) =>
          new Date(a.created_at) - new Date(b.created_at) || String(a.id).localeCompare(String(b.id))
        );
        setMessages(completeHistory);
        const messageIds = completeHistory.map(message => message.id);
        if (messageIds.length) {
          const { data: reactionRows } = await supabase.from("message_reactions")
            .select("id,message_id,user_id,reaction").in("message_id", messageIds);
          if (!isActive()) return;
          const grouped = {};
          (reactionRows || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
          setReactions(grouped);
        } else setReactions({});
        if (!isActive()) return;
        await markConversationSeen(selectedId,completeHistory);
      } catch (historyError) {
        if (isActive()) setMessageHistoryError(t("Could not load messages. Please try again."));
      } finally {
        if (isActive()) setMessageHistoryLoading(false);
      }
    }
    fetchMessages();
    const channel=supabase.channel(`gomarket-chat-${selectedId}`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`conversation_id=eq.${selectedId}`},async payload=>{
        let next={...payload.new};
        if (next.image_url) {
          try {
            const { data: signed, error: imageError } = await supabase.storage.from("chat-photos").createSignedUrl(next.image_url, 3600);
            if (imageError || !signed?.signedUrl) throw imageError || new Error(t("Could not load shared photo."));
            next.signedImage = signed.signedUrl;
          } catch (imageError) {
            next.imageLoadError = t("Could not load shared photo.");
          }
        }
        if(next.audio_url){try { next.signedAudio = await loadChatAudio(next.audio_url); } catch (audioError) { next.audioLoadError = audioError.message || "Could not load voice recording."; }}
        if (!isActive()) {
          if (next.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(next.signedAudio);
          return;
        }
        setMessages(current=>{
          if(current.some(m=>m.id===next.id)){
            if(next.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(next.signedAudio);
            return current;
          }
          return [...current,next];
        });
        if (next.sender_id !== user.id && document.hidden && "Notification" in window && Notification.permission === "granted") {
          try {
            const notification = new Notification(t("New message on GoMarket"), {
              body: t("Open GoMarket to read your new message."),
              tag: `gomarket-chat-${selectedId}`
            });
            notification.onclick = () => {
              window.focus();
              notification.close();
            };
          } catch {}
        }
        if(next.sender_id!==user.id) {
          await markConversationSeen(selectedId,[next]);
        }
        loadConversations();
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"messages",filter:`conversation_id=eq.${selectedId}`},payload=>{
        const updated=payload.new;
        if (!updated?.id || updated.read_at == null) return;
        setMessages(current=>current.map(message=>
          message.id===updated.id?{...message,read_at:updated.read_at}:message
        ));
        loadConversations();
      })
      .on("postgres_changes",{event:"DELETE",schema:"public",table:"messages",filter:`conversation_id=eq.${selectedId}`},payload=>{
        const deletedId=payload.old?.id;
        if(deletedId) {
          const deletedMessage = messagesRef.current.find(message => message.id === deletedId);
          if (deletedMessage?.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(deletedMessage.signedAudio);
          setMessages(current=>current.filter(message=>message.id!==deletedId));
        }
        loadConversations();
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"message_reactions"},async()=>{
        const ids = messagesRef.current.map(message => message.id);
        if (!alive || !ids.length) return;
        const { data } = await supabase.from("message_reactions").select("id,message_id,user_id,reaction").in("message_id",ids);
        if (!isActive()) return;
        const grouped = {};
        (data || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
        setReactions(grouped);
      }).subscribe();
    return ()=>{alive=false;supabase.removeChannel(channel);};
  },[selectedId,messageHistoryRetry,user.id]);

  async function loadOlderMessages() {
    if (!selectedId || olderMessagesLoading || !hasOlderMessages || !messages.length) return;
    const conversationId = selectedId;
    const requestedUserId = user.id;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    const oldest = messages[0];
    const container = chatMessagesRef.current;
    const scrollSnapshot = container ? { scrollHeight: container.scrollHeight, scrollTop: container.scrollTop } : null;
    setOlderMessagesLoading(true);
    setOlderMessagesError("");
    let hydratedForCleanup = [];
    try {
      const { data, error: fetchError } = await supabase.from("messages").select("*")
        .eq("conversation_id", conversationId)
        .or(`created_at.lt.${oldest.created_at},and(created_at.eq.${oldest.created_at},id.lt.${oldest.id})`)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(messageHistoryPageSize);
      if (fetchError) throw fetchError;
      const olderRows = data || [];
      const hydrated = await Promise.all(olderRows.map(async message => {
        const next = { ...message };
        if (message.image_url) {
          try {
            const { data: signed, error: imageError } = await supabase.storage.from("chat-photos").createSignedUrl(message.image_url, 3600);
            if (imageError || !signed?.signedUrl) throw imageError || new Error(t("Could not load shared photo."));
            next.signedImage = signed.signedUrl;
          } catch (imageError) {
            next.imageLoadError = t("Could not load shared photo.");
          }
        }
        if (message.audio_url) {
          try { next.signedAudio = await loadChatAudio(message.audio_url); }
          catch (audioError) { next.audioLoadError = t(audioError.message || t("Could not load voice recording.")); }
        }
        return next;
      }));
      hydratedForCleanup = hydrated;
      if (!isCurrentRequest()) {
        hydrated.forEach(message => { if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio); });
        hydratedForCleanup = [];
        return;
      }
      const messageIds = hydrated.map(message => message.id);
      if (messageIds.length) {
        const { data: reactionRows, error: reactionError } = await supabase.from("message_reactions")
          .select("id,message_id,user_id,reaction").in("message_id", messageIds);
        if (!isCurrentRequest()) {
          hydrated.forEach(message => { if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio); });
          hydratedForCleanup = [];
          return;
        }
        if (reactionError) throw reactionError;
        const grouped = {};
        (reactionRows || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
        setReactions(current => ({ ...current, ...grouped }));
      }
      if (!isCurrentRequest()) {
        hydrated.forEach(message => { if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio); });
        hydratedForCleanup = [];
        return;
      }
      if (scrollSnapshot) pendingHistoryScrollRef.current = { ...scrollSnapshot, conversationId };
      const olderInChronologicalOrder = hydrated.reverse();
      setMessages(current => {
        const existingIds = new Set(current.map(message => message.id));
        return [...olderInChronologicalOrder.filter(message => !existingIds.has(message.id)), ...current];
      });
      setHasOlderMessages(olderRows.length === messageHistoryPageSize);
      hydratedForCleanup = [];
    } catch (historyError) {
      hydratedForCleanup.forEach(message => { if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio); });
      if (isCurrentRequest()) setOlderMessagesError(t("Could not load older messages. Please try again."));
    } finally {
      if (isCurrentRequest()) setOlderMessagesLoading(false);
    }
  }

  const selected = useMemo(()=>conversations.find(c=>c.id===selectedId)||null,[conversations,selectedId]);

  // Preserve the visible message anchor when older history is prepended.
  useEffect(() => {
    const container = chatMessagesRef.current;
    const pending = pendingHistoryScrollRef.current;
    if (container && pending && pending.conversationId === selectedId) {
      pendingHistoryScrollRef.current = null;
      requestAnimationFrame(() => {
        if (selectedIdRef.current !== pending.conversationId || !chatMessagesRef.current) return;
        const current = chatMessagesRef.current;
        current.scrollTop = pending.scrollTop + (current.scrollHeight - pending.scrollHeight);
      });
      return;
    }
    // Follow incoming messages only while the reader is already near the bottom.
    if (!container || messageHistoryLoading || messageHistoryError || !shouldAutoScrollRef.current) return;
    container.scrollTo({ top: container.scrollHeight, behavior: messages.length > 1 ? "smooth" : "auto" });
  }, [messages, messageHistoryLoading, messageHistoryError, selectedId]);

  const otherParticipantId = selected
    ? (selected.buyer_id === user.id ? selected.seller_id : selected.buyer_id)
    : null;

  useEffect(() => {
    if (!selectedId || !otherParticipantId) { setIsOnline(false); setIsTyping(false); return; }
    const requestedUserId = user.id;
    const conversationId = selectedId;
    let alive = true;
    const isActive = () => alive && currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    const channel = supabase.channel("gomarket-presence-" + conversationId, {
      config: { presence: { key: requestedUserId } }
    });
    typingChannelRef.current = channel;
    const updatePresence = () => {
      if (!isActive()) return;
      const entries = Object.values(channel.presenceState()).flat();
      setIsOnline(entries.some(entry => entry.user_id === otherParticipantId));
    };
    channel
      .on("presence", { event: "sync" }, updatePresence)
      .on("presence", { event: "join" }, updatePresence)
      .on("presence", { event: "leave" }, updatePresence)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!isActive() || payload?.user_id !== otherParticipantId) return;
        setIsTyping(Boolean(payload.typing));
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        if (payload.typing) typingTimerRef.current = window.setTimeout(() => {
          if (isActive()) setIsTyping(false);
        }, 2600);
      })
      .subscribe(async status => {
        if (!isActive() || status !== "SUBSCRIBED") return;
        await channel.track({ user_id: requestedUserId, online_at: new Date().toISOString() });
        if (!isActive()) return;
        updatePresence();
      });
    return () => {
      alive = false;
      if (typingChannelRef.current === channel) typingChannelRef.current = null;
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (typingBroadcastTimerRef.current) window.clearTimeout(typingBroadcastTimerRef.current);
      const wasTyping = isBroadcastingTypingRef.current;
      isBroadcastingTypingRef.current = false;
      if (wasTyping) {
        void channel.send({ type: "broadcast", event: "typing", payload: { user_id: requestedUserId, typing: false } })
          .finally(() => { void supabase.removeChannel(channel); });
      } else {
        void supabase.removeChannel(channel);
      }
      setIsTyping(false);
    };
  }, [selectedId, otherParticipantId, user.id]);

  function handleDraftChange(value) {
    setDraftsByConversation(current => ({ ...current, [selectedId]: value }));
    const channel = typingChannelRef.current;
    if (!channel || !selectedId) return;
    if (typingBroadcastTimerRef.current) window.clearTimeout(typingBroadcastTimerRef.current);
    const typing = Boolean(value.trim());
    if (typing && !isBroadcastingTypingRef.current) {
      isBroadcastingTypingRef.current = true;
      void channel.send({ type: "broadcast", event: "typing", payload: { user_id: user.id, typing: true } });
    }
    if (!typing && isBroadcastingTypingRef.current) {
      isBroadcastingTypingRef.current = false;
      void channel.send({ type: "broadcast", event: "typing", payload: { user_id: user.id, typing: false } });
      return;
    }
    if (typing) {
      typingBroadcastTimerRef.current = window.setTimeout(() => {
        if (typingChannelRef.current !== channel || !isBroadcastingTypingRef.current) return;
        isBroadcastingTypingRef.current = false;
        void channel.send({ type: "broadcast", event: "typing", payload: { user_id: user.id, typing: false } });
      }, 1800);
    }
  }

  function stopTypingIndicator() {
    const channel = typingChannelRef.current;
    if (typingBroadcastTimerRef.current) {
      window.clearTimeout(typingBroadcastTimerRef.current);
      typingBroadcastTimerRef.current = null;
    }
    if (!channel || !isBroadcastingTypingRef.current) return;
    isBroadcastingTypingRef.current = false;
    void channel.send({ type: "broadcast", event: "typing", payload: { user_id: user.id, typing: false } });
  }

  async function enableNotifications() {
    const requestedUserId = user.id;
    const isCurrentAccount = () => componentMountedRef.current
      && currentUserIdRef.current === requestedUserId;
    if (!isCurrentAccount()) return;
    if (!("Notification" in window)) {
      setError(t("This browser does not support desktop notifications."));
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (!isCurrentAccount()) return;
      setNotificationsEnabled(permission === "granted");
      if (permission !== "granted") {
        setError(t("Notifications are blocked by your browser. You can enable them in site settings."));
      }
    } catch {
      if (isCurrentAccount()) {
        setError(t("Could not enable notifications. Please check your browser settings."));
      }
    }
  }

  async function startVoiceRecording() {
    const recordingForUser = user.id;
    const recordingForChat = selectedId;
    const isCurrentRecording = () => componentMountedRef.current
      && currentUserIdRef.current === recordingForUser
      && selectedIdRef.current === recordingForChat;
    if (!isCurrentRecording()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError(t("Voice recording is not supported. Please use an updated browser over HTTPS."));
      return;
    }
    recordingCancelledRef.current = false;
    try {
      setError("");
      if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
      setVoicePreview(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      // Permission prompts can resolve after the user or conversation has changed.
      if (!isCurrentRecording()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      recordingStreamRef.current = stream;
      const mimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
      const mimeType = mimeCandidates.find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = event => {
        if (isCurrentRecording() && event.data?.size) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = event => {
        recordingCancelledRef.current = true;
        stream.getTracks().forEach(track => track.stop());
        if (recordingStreamRef.current === stream) recordingStreamRef.current = null;
        if (mediaRecorderRef.current === recorder) {
          if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
          mediaRecorderRef.current = null;
        }
        if (isCurrentRecording()) {
          setRecording(false);
          setError(event.error?.message || t("Microphone recording failed. Check microphone permissions."));
        }
      };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (recordingStreamRef.current === stream) recordingStreamRef.current = null;
        if (mediaRecorderRef.current === recorder) {
          if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
          mediaRecorderRef.current = null;
        }
        if (!isCurrentRecording()) {
          if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
          audioChunksRef.current = [];
          return;
        }
        setRecording(false);
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (recordingCancelledRef.current) return;
        const type = recorder.mimeType || chunks[0]?.type || "audio/webm";
        const blob = new Blob(chunks, { type });
        if (!blob.size) {
          setError(t("No audio was captured. Please check your microphone and try again."));
          return;
        }
        const previewUrl = URL.createObjectURL(blob);
        const seconds = Math.min(120, recordingDurationRef.current);
        setVoicePreview({ blob, url: previewUrl, type, seconds, preparing: true });
        convertAudioToWav(blob).then(wav => {
          if (!isCurrentRecording()) { URL.revokeObjectURL(previewUrl); return; }
          setVoicePreview(current => {
            if (current?.url !== previewUrl) return current;
            URL.revokeObjectURL(previewUrl);
            return { blob: wav, url: URL.createObjectURL(wav), type: "audio/wav", seconds, preparing: false };
          });
        }).catch(() => {
          if (!isCurrentRecording()) { URL.revokeObjectURL(previewUrl); return; }
          setVoicePreview(current => current?.url === previewUrl
            ? { ...current, preparing: false, conversionError: t("Could not prepare this recording for playback. Please record again.") }
            : current);
        });
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      recordingDurationRef.current = 0;
      setRecordingSeconds(0);
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = window.setInterval(() => {
        const nextDuration = Math.min(120, recordingDurationRef.current + 1);
        recordingDurationRef.current = nextDuration;
        setRecordingSeconds(nextDuration);
        if (nextDuration >= 120) {
          if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
          if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
        }
      }, 1000);
      setRecording(true);
    } catch (e) {
      recordingStreamRef.current?.getTracks().forEach(track => track.stop());
      recordingStreamRef.current = null;
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
      mediaRecorderRef.current = null;
      if (isCurrentRecording()) {
        setRecording(false);
        setError(e.name === "NotAllowedError" ? t("Please allow microphone access in your browser to record a voice message.") : t(e.message || t("Could not access your microphone.")));
      }
    }
  }

  function stopVoiceRecording() {
    recordingCancelledRef.current = false;
    if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
    if (mediaRecorderRef.current?.state === "recording") {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    // onstop owns track release so the final dataavailable chunk is retained.
    setRecording(false);
  }

  function cancelVoiceRecording() {
    recordingCancelledRef.current = true;
    if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); }
      catch {
        recordingStreamRef.current?.getTracks().forEach(track => track.stop());
        recordingStreamRef.current = null;
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];
      }
    } else {
      recordingStreamRef.current?.getTracks().forEach(track => track.stop());
      recordingStreamRef.current = null;
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
    }
    setRecording(false);
    setRecordingSeconds(0);
  }

  async function retryChatPhoto(message) {
    const requestedUserId = user.id;
    const conversationId = selectedIdRef.current;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!message?.image_url || !conversationId || message.imageLoading || !isCurrentRequest()) return;
    setMessages(current => current.map(item => item.id === message.id
      ? { ...item, imageLoading: true, imageLoadError: "" }
      : item));
    try {
      const { data: signed, error: imageError } = await supabase.storage
        .from("chat-photos")
        .createSignedUrl(message.image_url, 3600);
      if (imageError || !signed?.signedUrl) {
        throw imageError || new Error(t("Could not load shared photo."));
      }
      if (!isCurrentRequest()) return;
      setMessages(current => current.map(item => item.id === message.id
        ? { ...item, signedImage: signed.signedUrl, imageLoading: false, imageLoadError: "" }
        : item));
    } catch (imageError) {
      if (!isCurrentRequest()) return;
      setMessages(current => current.map(item => item.id === message.id
        ? { ...item, imageLoading: false, imageLoadError: t("Could not load shared photo.") }
        : item));
    }
  }

  async function retryChatAudio(message) {
    const requestedUserId = user.id;
    const conversationId = selectedIdRef.current;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!message?.audio_url || !conversationId || !isCurrentRequest()) return;
    setMessages(current => current.map(item => item.id === message.id ? { ...item, audioLoading: true, audioLoadError: "" } : item));
    let signedAudio = "";
    try {
      signedAudio = await loadChatAudio(message.audio_url);
      if (!isCurrentRequest()) {
        URL.revokeObjectURL(signedAudio);
        return;
      }
      setMessages(current => {
        if (!current.some(item => item.id === message.id)) {
          URL.revokeObjectURL(signedAudio);
          return current;
        }
        return current.map(item => {
          if (item.id !== message.id) return item;
          if (item.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(item.signedAudio);
          return { ...item, signedAudio, audioLoading: false, audioLoadError: "" };
        });
      });
    } catch (audioError) {
      if (signedAudio.startsWith("blob:")) URL.revokeObjectURL(signedAudio);
      if (!isCurrentRequest()) return;
      setMessages(current => current.map(item => item.id === message.id ? { ...item, audioLoading: false, audioLoadError: audioError.message || t("Could not load voice recording.") } : item));
    }
  }

  async function sendVoiceMessage() {
    const conversationId = selectedId;
    const preview = voicePreview;
    if (!preview || !conversationId || voiceBusy || blocked) return;
    stopTypingIndicator();
    setVoiceBusyConversationIds(current => current.includes(conversationId) ? current : [...current, conversationId]);
    setError("");
    let audioPath = null;
    let cleanupAccessToken = null;
    let audioUploaded = false;
    let messageInserted = false;
    try {
      if (currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId) {
        throw new Error(t("Your account or conversation changed. Please try sending again."));
      }
      if (preview.preparing) throw new Error(t("Please wait until the voice preview is ready."));
      if (preview.conversionError) throw new Error(preview.conversionError);
      cleanupAccessToken = await captureChatCleanupAccessToken();
      const extension = "wav";
      const uniqueName = window.crypto?.randomUUID?.() || (Date.now() + "-" + Math.random().toString(36).slice(2));
      audioPath = user.id + "/" + conversationId + "/" + uniqueName + "." + extension;
      const { error: uploadError } = await supabase.storage.from("chat-audio").upload(audioPath, preview.blob, { contentType: "audio/wav", upsert: false });
      if (uploadError) throw uploadError;
      audioUploaded = true;
      // Do not send a voice message through a session that changed mid-upload.
      if (currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId) {
        throw new Error(t("Your account or conversation changed. Please try sending again."));
      }
      const { data, error: sendError } = await supabase.from("messages").insert({ conversation_id: conversationId, sender_id: user.id, body: "🎤 Voice message", audio_url: audioPath }).select().single();
      if (sendError) throw sendError;
      messageInserted = true;
      // Persisting the message is the send operation. A temporary playback
      // download failure must never delete an already-sent recording.
      let next = { ...data };
      try { next.signedAudio = await loadChatAudio(audioPath); }
      catch (audioError) { next.audioLoadError = audioError.message || t("Could not load voice recording."); }
      if (currentUserIdRef.current === user.id && selectedIdRef.current === conversationId) {
        setMessages(current => {
          const existing = current.find(message => message.id === data.id);
          if (existing?.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(existing.signedAudio);
          return existing
            ? current.map(message => message.id === data.id ? { ...message, ...next } : message)
            : [...current, next];
        });
        setVoicePreview(current => {
          if (current?.url === preview.url) {
            URL.revokeObjectURL(current.url);
            return null;
          }
          return current;
        });
      } else if (preview.url) {
        URL.revokeObjectURL(preview.url);
      }
      if (selectedIdRef.current === conversationId) stopTypingIndicator();
      loadConversations();
    } catch (e) {
      let cleanupFailed = false;
      if (audioPath && audioUploaded && !messageInserted) {
        try {
          await cleanupChatAttachmentWithToken("chat-audio", audioPath, cleanupAccessToken);
        } catch (cleanupError) {
          cleanupFailed = true;
          console.warn("GoMarket could not remove an unsent voice upload.", cleanupError);
        }
      }
      if (currentUserIdRef.current === user.id && selectedIdRef.current === conversationId) {
        setError(cleanupFailed
          ? t("The voice upload failed and its temporary audio could not be removed. Please contact support.")
          : getChatUploadError(e, t, e.message || t("Could not send voice message.")));
      }
    } finally {
      if (currentUserIdRef.current === user.id) {
        setVoiceBusyConversationIds(current => current.filter(id => id !== conversationId));
      }
    }
  }

  function discardVoiceMessage() {
    recordingCancelledRef.current = true;
    if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
    setVoicePreview(null);
  }
  const visible = conversations.filter(c => hiddenConversationIds.includes(c.id) === showHiddenConversations && (!showHiddenConversations ? (!unreadOnly || c.unreadCount > 0) : true) && `${c.otherName} ${c.listing?.title||""} ${c.lastMessage?.body||""}`.toLowerCase().includes(conversationSearch.toLowerCase()));
  const blockedByMe = selected ? blockedPairs.some(x => x.blocker_id === user.id && x.blocked_id === selected.otherUserId) : false;
  const blockedByOther = selected ? blockedPairs.some(x => x.blocker_id === selected.otherUserId && x.blocked_id === user.id) : false;
  const blocked = blockedByMe || blockedByOther;

  // If either participant blocks the other, close the active chat immediately
  // and discard its private snapshot and pending attachment previews.
  useEffect(() => {
    if (!blocked) return;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
    setSelectedId(null);
    setMessages([]);
    setReactions({});
    setReactionMenuFor(null);
    setReplyingTo(null);
    setOtherContact(null);
    setShowContactDetails(false);
    setShowContactEditor(false);
    setPhoto(null);
    setPreviewImage("");
    setVoicePreview(null);
  }, [blocked, voicePreview]);

  // Fetch private contact details only for the selected, unblocked conversation.
  useEffect(() => {
    let active = true;
    const requestedUserId = user.id;
    const requestedParticipantId = otherParticipantId;
    const isCurrentRequest = () => active
      && currentUserIdRef.current === requestedUserId
      && otherParticipantId === requestedParticipantId;
    setOtherContact(null);
    setShowContactDetails(false);
    setShowContactEditor(false);
    if (!blockRelationshipsLoaded || !requestedParticipantId || requestedParticipantId === requestedUserId || blocked) {
      return () => { active = false; };
    }
    async function loadOtherContact() {
      try {
        const { data, error: contactError } = await supabase
          .from("user_contact_details")
          .select("user_id,phone,whatsapp,contact_email")
          .eq("user_id", requestedParticipantId)
          .maybeSingle();
        if (!isCurrentRequest()) return;
        if (contactError) setError(t("Could not load contact details. Please try again."));
        setOtherContact(data && data.user_id === requestedParticipantId && data.user_id !== requestedUserId ? data : null);
      } catch {
        if (isCurrentRequest()) setError(t("Could not load contact details. Please try again."));
      }
    }
    loadOtherContact();
    return () => { active = false; };
  }, [otherParticipantId, user.id, blocked, blockRelationshipsLoaded]);

  async function sendMessage(event) {
    event.preventDefault();
    const conversationId = selectedId;
    const draftToSend = draft;
    const photoToSend = photo;
    const replyToSend = replyingTo;
    if ((!draftToSend.trim() && !photoToSend) || !conversationId || sending || blocked) return;
    stopTypingIndicator();
    const draftRisk = detectChatSafetyRisk(draftToSend);
    if (draftRisk === "code" && !window.confirm(t("This message may contain a password or verification code. Never share these with anyone. Send anyway?"))) return;
    if ((draftRisk === "deposit" || draftRisk === "transfer") && !window.confirm(t("This message mentions advance payment or money transfers. Never pay before seeing the item and verifying the seller. Send anyway?"))) return;
    setSendingConversationIds(current => current.includes(conversationId) ? current : [...current, conversationId]);setError("");
    let imagePath=null;
    let cleanupAccessToken = null;
    let messageInserted = false;
    try {
      if (currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId) {
        throw new Error(t("Your account or conversation changed. Please try sending again."));
      }
      if(photoToSend){
        cleanupAccessToken = await captureChatCleanupAccessToken();
        const extension = await validateChatPhoto(photoToSend, t);
        const uniqueName = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const path = `${user.id}/${conversationId}/${uniqueName}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("chat-photos").upload(path, photoToSend, { contentType: photoToSend.type, upsert: false });
        if (uploadError) throw uploadError;
        imagePath = path;
        // The session may have changed while Storage was uploading. Never
        // insert a message using the newly active account for an old draft.
        if (currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId) {
          throw new Error(t("Your account or conversation changed. Please try sending again."));
        }
      }
      const {data,error:sendError}=await supabase.from("messages").insert({conversation_id:conversationId,sender_id:user.id,body:draftToSend.trim()||"📷 Photo",image_url:imagePath,reply_to_id:replyToSend?.id||null}).select().single();
      if(sendError) throw sendError;
      messageInserted = true;
      let next = { ...data };
      if (imagePath) {
        try {
          const { data: signed, error: imageError } = await supabase.storage.from("chat-photos").createSignedUrl(imagePath, 3600);
          if (imageError || !signed?.signedUrl) throw imageError || new Error(t("Could not load shared photo."));
          next.signedImage = signed.signedUrl;
        } catch (imageError) {
          next.imageLoadError = t("Could not load shared photo.");
        }
      }
      if (currentUserIdRef.current === user.id && selectedIdRef.current === conversationId) setMessages(current=>current.some(m=>m.id===next.id)?current:[...current,next]);
      setDraftsByConversation(current=>{
        if (currentUserIdRef.current !== user.id || current[conversationId] !== draftToSend) return current;
        const next={...current};delete next[conversationId];return next;
      });
      if (currentUserIdRef.current === user.id && selectedIdRef.current === conversationId) {
        if (photoToSend) setPhoto(current => current === photoToSend ? null : current);
        setReplyingTo(current => (current?.id || null) === (replyToSend?.id || null) ? null : current);
        stopTypingIndicator();
      }
      if (currentUserIdRef.current === user.id) loadConversations();
    } catch (e) {
      let cleanupFailed = false;
      if (imagePath && !messageInserted) {
        try {
          await cleanupChatAttachmentWithToken("chat-photos", imagePath, cleanupAccessToken);
        } catch (cleanupError) {
          cleanupFailed = true;
          console.warn("GoMarket could not remove an unsent chat photo.", cleanupError);
        }
      }
      if (currentUserIdRef.current === user.id && selectedIdRef.current === conversationId) {
        setError(cleanupFailed
          ? t("The photo upload failed and its temporary file could not be removed. Please contact support.")
          : getChatUploadError(e, t, t("Could not send message. Please try again.")));
      }
    }
    finally {
      if (currentUserIdRef.current === user.id) {
        setSendingConversationIds(current => current.filter(id => id !== conversationId));
      }
    }
  }

  async function toggleReaction(message, reaction) {
    const requestedUserId = user.id;
    const conversationId = selectedId;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!message?.id || !conversationId || message.conversation_id !== conversationId || blocked || !isCurrentRequest()) return;
    try {
      const current = (reactions[message.id] || []).find(row => row.user_id === requestedUserId && row.reaction === reaction);
      if (current) {
        const { error: removeError } = await supabase.from("message_reactions").delete().eq("id", current.id).eq("user_id", requestedUserId);
        if (!isCurrentRequest()) return;
        if (removeError) { setError(t("Could not update reaction. Please try again.")); return; }
      } else {
        const { error: addError } = await supabase.from("message_reactions").insert({ message_id: message.id, user_id: requestedUserId, reaction });
        if (!isCurrentRequest()) return;
        if (addError && addError.code !== "23505") { setError(t("Could not update reaction. Please try again.")); return; }
      }
      const ids = messagesRef.current.filter(item => item.conversation_id === conversationId).map(item => item.id);
      if (ids.length) {
        const { data, error: refreshError } = await supabase.from("message_reactions").select("id,message_id,user_id,reaction").in("message_id", ids);
        if (!isCurrentRequest()) return;
        if (refreshError) { setError(t("Could not update reaction. Please try again.")); return; }
        const grouped = {};
        (data || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
        setReactions(grouped);
      }
    } catch {
      if (isCurrentRequest()) setError(t("Could not update reaction. Please try again."));
    }
  }

  async function deleteMessage(message){
    const requestedUserId = user.id;
    if(!message || message.sender_id!==requestedUserId || currentUserIdRef.current!==requestedUserId || deletingMessageId) return;
    if(!window.confirm(t("Delete this message for everyone?"))) return;
    setDeletingMessageId(message.id);
    setError("");
    try {
      // Preserve the sender's original RLS identity so a session switch during
      // the row deletion cannot strand the now-unreferenced attachment.
      const cleanupAccessToken = (message.image_url || message.audio_url)
        ? await captureChatCleanupAccessToken()
        : null;
      if (currentUserIdRef.current !== requestedUserId) return;

      // Delete the message row first. Removing the object first could leave a
      // visible message pointing to a missing attachment if the row delete fails.
      const {data:deletedMessage,error:deleteError}=await supabase
        .from("messages")
        .delete()
        .eq("id",message.id)
        .eq("sender_id",requestedUserId)
        .select("id")
        .maybeSingle();
      if(deleteError) throw deleteError;
      if(!deletedMessage) throw new Error("Message was not deleted.");

      // Never write an old account's private result into the newly active inbox.
      if (currentUserIdRef.current === requestedUserId) {
        if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
        setMessages(current=>current.filter(item=>item.id!==message.id));
        loadConversations();
      }

      // Best-effort cleanup uses the original sender JWT even after account
      // switching. Storage RLS still authorizes each individual object delete.
      const cleanupTasks=[];
      if(message.image_url) cleanupTasks.push(cleanupChatAttachmentWithToken("chat-photos", message.image_url, cleanupAccessToken));
      if(message.audio_url) cleanupTasks.push(cleanupChatAttachmentWithToken("chat-audio", message.audio_url, cleanupAccessToken));
      const cleanupResults=await Promise.allSettled(cleanupTasks);
      const cleanupFailure=cleanupResults.find(result=>result.status==="rejected");
      const cleanupError=cleanupFailure?.status==="rejected" ? cleanupFailure.reason : null;
      if(cleanupFailure){
        console.warn("GoMarket chat attachment cleanup failed after message deletion.",cleanupError);
        if (currentUserIdRef.current === requestedUserId) {
          setError(t("Message deleted, but an attachment could not be removed. Please contact support."));
        }
      }
    } catch(deleteError) {
      if (currentUserIdRef.current === requestedUserId) {
        setError(t("Could not delete this message. Please try again."));
      }
    } finally {
      if (currentUserIdRef.current === requestedUserId) setDeletingMessageId(null);
    }
  }

  async function saveContact(event){
    event.preventDefault();
    const requestedUserId = user.id;
    if (currentUserIdRef.current !== requestedUserId) return;
    const payload={user_id:requestedUserId,phone:myContact.phone.trim(),whatsapp:myContact.whatsapp.trim(),contact_email:myContact.contact_email.trim()};
    try {
      const {error:saveError}=await supabase.from("user_contact_details").upsert(payload,{onConflict:"user_id"});
      if (currentUserIdRef.current !== requestedUserId) return;
      if(saveError)setError(t("Could not save your contact details. Please try again."));else{setShowContactEditor(false);}
    } catch {
      if (currentUserIdRef.current === requestedUserId) {
        setError(t("Could not save your contact details. Please try again."));
      }
    }
  }

  async function reportUser() {
    const requestedUserId = user.id;
    const conversationId = selected?.id;
    const targetUserId = selected?.otherUserId;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!conversationId || !targetUserId || targetUserId === requestedUserId
      || !isCurrentRequest() || blocked) return;
    const choices = USER_REPORT_REASONS.map((value, index) => (index + 1) + ". " + value).join("\n");
    const answer = window.prompt(t("Choose a report reason by number:") + "\n" + choices);
    if (!answer?.trim() || !isCurrentRequest()) return;
    const index = Number(answer.trim()) - 1;
    const reason = Number.isInteger(index) ? USER_REPORT_REASONS[index] : null;
    const validation = validateReportPayload({ targetId: targetUserId, reporterId: requestedUserId, reason }, USER_REPORT_REASONS);
    if (!validation.valid) { setError(t("Please choose a valid report reason.")); return; }
    try {
      const { error: reportError } = await supabase.from("user_reports").insert({
        reporter_id: requestedUserId,
        reported_user_id: targetUserId,
        conversation_id: conversationId,
        reason: validation.value.reason
      });
      if (!isCurrentRequest()) return;
      setError(reportError
        ? t("Could not submit your report. Please try again.")
        : t("Report submitted. Thank you for helping keep GoMarket safe."));
    } catch {
      if (isCurrentRequest()) setError(t("Could not submit your report. Please try again."));
    }
  }

  async function reportMessage(message) {
    const requestedUserId = user.id;
    const conversationId = selected?.id;
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!message?.id || !conversationId || blocked || message.sender_id === requestedUserId
      || message.conversation_id !== conversationId || reportingMessageId || !isCurrentRequest()) return;
    const reason = window.prompt(t("Tell us why you are reporting this message:"));
    if (reason === null || !isCurrentRequest()) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      setError(t("Please enter a report reason between 3 and 1000 characters."));
      return;
    }
    setReportingMessageId(message.id);
    try {
      const { error: reportError } = await supabase.from("user_reports").insert({
        reporter_id: requestedUserId,
        reported_user_id: message.sender_id,
        conversation_id: conversationId,
        message_id: message.id,
        reason: cleanReason
      });
      if (!isCurrentRequest()) return;
      setError(reportError
        ? reportError.code === "23505"
          ? t("You already reported this message.")
          : t("Could not submit your report. Please try again.")
        : t("Message report submitted. Thank you for helping keep GoMarket safe."));
    } catch {
      if (isCurrentRequest()) setError(t("Could not submit your report. Please try again."));
    } finally {
      if (isCurrentRequest()) setReportingMessageId(null);
    }
  }

  async function blockUser(){
    const requestedUserId = user.id;
    const conversationId = selected?.id;
    const targetUserId = selected?.otherUserId;
    const targetName = selected?.otherName;
    const targetAvatar = selected?.otherAvatar || "";
    const isCurrentRequest = () => currentUserIdRef.current === requestedUserId
      && selectedIdRef.current === conversationId;
    if (!conversationId || !targetUserId || targetUserId === requestedUserId
      || blockedByMe || !isCurrentRequest()) return;
    if (!window.confirm(`${t("Block")} ${targetName}? ${t("You will no longer be able to exchange messages in this conversation.")}`) || !isCurrentRequest()) return;
    try {
      const { error: blockError } = await supabase.from("user_blocks")
        .upsert({ blocker_id: requestedUserId, blocked_id: targetUserId }, { onConflict: "blocker_id,blocked_id" });
      if (!isCurrentRequest()) return;
      if (blockError) {
        setError(t("Could not block this user. Please try again."));
      } else {
        setBlockedPairs(current => current.some(row => row.blocker_id === requestedUserId && row.blocked_id === targetUserId)
          ? current
          : [...current, { blocker_id: requestedUserId, blocked_id: targetUserId }]);
        setBlockedUsers(current => current.some(person => person.id === targetUserId)
          ? current
          : [...current, { id: targetUserId, name: targetName, avatar: targetAvatar }]);
        setOtherContact(null);
        setShowContactDetails(false);
        setShowContactEditor(false);
        setError(t("User blocked. Messaging is disabled for this conversation."));
      }
    } catch {
      if (isCurrentRequest()) setError(t("Could not block this user. Please try again."));
    }
  }

  async function unblockUser(targetUserId = selected?.otherUserId){
    const requestedUserId = user.id;
    const isCurrentAccount = () => currentUserIdRef.current === requestedUserId;
    if (!targetUserId || !isCurrentAccount()
      || !blockedPairs.some(row => row.blocker_id === requestedUserId && row.blocked_id === targetUserId)) return;
    try {
      const { error: unblockError } = await supabase.from("user_blocks").delete()
        .eq("blocker_id", requestedUserId)
        .eq("blocked_id", targetUserId);
      if (!isCurrentAccount()) return;
      if (unblockError) {
        setError(t("Could not unblock this user. Please try again."));
      } else {
        setBlockedPairs(current => current.filter(row =>
          !(row.blocker_id === requestedUserId && row.blocked_id === targetUserId)
        ));
        setBlockedUsers(current => current.filter(person => person.id !== targetUserId));
        setError(t("User unblocked. You can message each other again unless they have blocked you."));
        void loadConversations();
      }
    } catch {
      if (isCurrentAccount()) setError(t("Could not unblock this user. Please try again."));
    }
  }

  // Keep keyboard focus inside the inbox and let Escape close the topmost panel.
  // State is read from a ref so opening a picker does not reset keyboard focus.
  keyboardOverlayStateRef.current = {
    previewImage, showEmojiPicker, showChatMenu, showThemePicker,
    showGlobalThemePicker, voicePreview, photo, showContactEditor,
    onClose, discardVoiceMessage, setPhoto, setShowContactEditor,
    setPreviewImage, setShowEmojiPicker, setShowChatMenu,
    setShowThemePicker, setShowGlobalThemePicker
  };
  useEffect(() => {
    const previousActiveElement = document.activeElement;
    dialogRef.current?.focus();
    const handleDialogKeyDown = event => {
      const state = keyboardOverlayStateRef.current;
      if (event.key === "Escape") {
        event.preventDefault();
        if (state.previewImage) state.setPreviewImage("");
        else if (state.showEmojiPicker) state.setShowEmojiPicker(false);
        else if (state.showChatMenu) state.setShowChatMenu(false);
        else if (state.showThemePicker) state.setShowThemePicker(false);
        else if (state.showGlobalThemePicker) state.setShowGlobalThemePicker(false);
        else if (state.voicePreview) state.discardVoiceMessage();
        else if (state.photo) state.setPhoto(null);
        else if (state.showContactEditor) state.setShowContactEditor(false);
        else state.onClose?.();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )].filter(element => element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      document.removeEventListener("keydown", handleDialogKeyDown);
      if (previousActiveElement?.isConnected) previousActiveElement.focus();
    };
  }, []);

  // Do not render the previous account's inbox during the render-to-effect
  // window after the authenticated user prop changes. The account-change effect
  // below clears private chat state; this gate prevents even one stale frame.
  if (previousUserIdRef.current !== user.id) {
    return <div className="messages-backdrop"><section className="messages-window" role="status" aria-live="polite">{t("Loading conversations…")}</section></div>;
  }

  return <div className="messages-backdrop"><section ref={dialogRef} tabIndex={-1} className="messages-window" role="dialog" aria-modal="true" aria-label={t("Messages")}>
    <header className={selected ? "messages-header chat-open-header" : "messages-header"}><div><span className="eyebrow">{t("GOMARKET INBOX")}</span><h2>{t("Messages")}</h2></div><div className="messages-header-actions"><div className="messages-global-theme-wrap"><button type="button" className="messages-global-theme-button" onClick={()=>setShowGlobalThemePicker(v=>!v)} aria-expanded={showGlobalThemePicker} aria-label={t("Default chat theme")}>◐ <span>{t("Default theme")}</span></button>{showGlobalThemePicker&&<div className="messages-global-theme-picker"><strong>{t("Default theme for all chats")}</strong><p>{t("Choose the starting look for every conversation. Individual chats can still have their own theme.")}</p><div className="chat-theme-swatches">{themeOptions.map(theme=><button type="button" key={theme.id} className={globalTheme===theme.id?"active":""} aria-pressed={globalTheme===theme.id} onClick={()=>{chooseChatTheme(theme.id,true);setShowGlobalThemePicker(false);}}><span style={{background:theme.bg}}><i style={{background:theme.mine}}/><i style={{background:theme.theirs}}/></span>{t(theme.label)}</button>)}</div></div>}</div><button type="button" className="messages-global-theme-button" onClick={()=>setShowBlockedUsers(value=>!value)} aria-expanded={showBlockedUsers} aria-controls="messages-blocked-users-panel">{t("People you blocked")}</button><button className="close-button" onClick={onClose} aria-label={t("Close messages")} title={t("Close messages")}>×</button></div></header>
    {showBlockedUsers&&<div id="messages-blocked-users-panel" className="messages-blocked-users-panel" style={{padding:"12px 18px",borderBottom:"1px solid var(--border-color, #e5e7eb)",background:"var(--surface, #fff)"}}><strong>{t("People you blocked")}</strong>{blockedUsers.length===0?<p>{t("You have not blocked anyone.")}</p>:blockedUsers.map(person=><div key={person.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"8px 0"}}><span style={{display:"flex",alignItems:"center",gap:8}}>{person.avatar?<img src={person.avatar} alt="" style={{width:32,height:32,borderRadius:"50%",objectFit:"cover"}}/>:<span aria-hidden="true">👤</span>}<span>{person.name}</span></span><button type="button" className="secondary-button" onClick={()=>unblockUser(person.id)}>{t("Unblock")}</button></div>)}</div>}
    <div className={selected ? "messages-layout chat-only" : "messages-layout conversation-only"}><aside className="conversation-list">
      <input type="search" className="conversation-search" aria-label={t("Search conversations")} value={conversationSearch} onChange={e=>setConversationSearch(e.target.value)} placeholder={t("Search chats…")}/><div className="conversation-filters"><button type="button" className={!showHiddenConversations&&!unreadOnly?"active":""} aria-pressed={!showHiddenConversations&&!unreadOnly} onClick={()=>{setShowHiddenConversations(false);setUnreadOnly(false);}}>{t("All chats")}</button><button type="button" className={!showHiddenConversations&&unreadOnly?"active":""} aria-pressed={!showHiddenConversations&&unreadOnly} onClick={()=>{setShowHiddenConversations(false);setUnreadOnly(true);}}>{t("Unread")}{conversations.reduce((sum,c)=>sum+c.unreadCount,0)>0&&<i>{conversations.reduce((sum,c)=>sum+c.unreadCount,0)}</i>}</button><button type="button" className={showHiddenConversations?"active":""} aria-pressed={showHiddenConversations} onClick={()=>{setShowHiddenConversations(true);setUnreadOnly(false);}}>{t("Hidden")} {hiddenConversationIds.length>0&&<i>{hiddenConversationIds.length}</i>}</button></div>
      {conversationLoadError && <p className="messages-error" role="status">{conversationLoadError}</p>}{loading?<p className="messages-muted">{t("Loading conversations…")}</p>:visible.length===0?<p className="messages-muted">{showHiddenConversations?t("No hidden conversations."):t("No conversations yet.")}</p>:visible.map(c=><button type="button" key={c.id} className={selectedId===c.id?"conversation-item selected":"conversation-item"} aria-current={selectedId===c.id?"true":undefined} onClick={()=>showHiddenConversations?restoreConversation(c.id):setSelectedId(c.id)}>
        <span className="conversation-avatar">{c.otherAvatar?<img src={c.otherAvatar} alt="" />:(c.otherName||"G").trim().charAt(0).toUpperCase()}</span><span className="conversation-preview"><strong>{c.otherName}{c.otherIdentityVerified&&<VerifiedBadge language={language} />}{c.unreadCount>0&&<i className="unread-badge">{c.unreadCount>99?"99+":c.unreadCount}</i>}</strong><time className="conversation-time">{new Date(c.lastMessage?.created_at||c.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time><small>{c.lastMessage?.body||c.listing?.title||"Start the conversation"}</small></span>
        {showHiddenConversations&&<small className="conversation-restore-hint">{t("Click to restore")}</small>}
      </button>)}
    </aside>{!selected&&<section className="chat-panel chat-empty-panel" aria-label={t("Conversation preview")}><div className="messages-empty"><span>💬</span><h3>{t("Your conversations")}</h3><p>{t("Choose a conversation to open your chat.")}</p></div></section>}{selected&&<section className="chat-panel" data-chat-theme={activeTheme.id} style={{"--chat-wallpaper":activeTheme.bg,"--chat-mine":activeTheme.mine,"--chat-theirs":activeTheme.theirs,"--chat-mine-text":activeTheme.mineText,"--chat-theirs-text":activeTheme.theirsText}}><div className="chat-title">
      <div className="chat-titlebar"><button type="button" className="chat-back-button" onClick={()=>setSelectedId(null)} aria-label={t("Back to conversations")}>‹ <span>{t("Back")}</span></button><button type="button" className="chat-person chat-person-profile-button" onClick={() => onOpenSellerProfile?.(selected.otherUserId)} aria-label={t("Open seller profile")}><span className="chat-person-avatar">{selected.otherAvatar?<img src={selected.otherAvatar} alt="" />:(selected.otherName||"G").trim().charAt(0).toUpperCase()}</span><span className="chat-person-details"><strong>{selected.otherName}{selected.otherIdentityVerified&&<VerifiedBadge language={language} />}</strong><span className={isOnline?"presence-online":""}>{isTyping?t("typing…"):isOnline?t("online"):t("offline")} · {selected.listing?.title||t("Marketplace listing")}</span><small>{t("View seller profile")}</small></span></button>
      <div className="chat-menu-wrap"><button type="button" className="chat-theme-button" onClick={()=>setShowThemePicker(v=>!v)} aria-expanded={showThemePicker}>{t("Theme")}</button><button type="button" className="chat-menu-button" aria-label={t("Conversation options")} aria-expanded={showChatMenu} onClick={()=>setShowChatMenu(v=>!v)}>⋮</button>{showChatMenu&&<div className="chat-menu" role="dialog" aria-label={t("Conversation options")}><div className="chat-menu-heading"><strong>{t("Conversation options")}</strong><button type="button" className="chat-menu-close" onClick={()=>setShowChatMenu(false)} aria-label={t("Close menu")} title={t("Close")}>×</button></div>
        <button type="button" onClick={()=>{enableNotifications();setShowChatMenu(false);}}>{notificationsEnabled?t("Notifications on"):t("Enable notifications")}</button>
        <button type="button" aria-expanded={showContactEditor} onClick={()=>{setShowContactEditor(v=>!v);setShowChatMenu(false);}}>{t("Edit my contact")}</button>
        <button type="button" onClick={()=>{reportUser();setShowChatMenu(false);}}>{t("Report user")}</button>
        <button type="button" className="danger-button" onClick={hideSelectedConversation}>{t("Hide conversation")}</button>
        {blockedByMe
          ? <button type="button" className="danger-button" onClick={()=>{unblockUser();setShowChatMenu(false);}}>{t("Unblock user")}</button>
          : blockedByOther
            ? <button type="button" disabled>{t("This user has blocked you")}</button>
            : <button type="button" className="danger-button" onClick={()=>{blockUser();setShowChatMenu(false);}}>{t("Block user")}</button>}
      </div>}</div>
      {showThemePicker&&<div className="chat-theme-picker"><strong>{t("Personal chat theme")}</strong><div className="chat-theme-swatches">{themeOptions.map(theme=><button type="button" key={theme.id} className={activeTheme.id===theme.id?"active":""} aria-pressed={activeTheme.id===theme.id} onClick={()=>chooseChatTheme(theme.id)}><span style={{background:theme.bg}}><i style={{background:theme.mine}}/><i style={{background:theme.theirs}}/></span>{t(theme.label)}</button>)}</div><button type="button" className="chat-theme-global" onClick={()=>{chooseChatTheme(activeTheme.id,true);setShowThemePicker(false);}}>{t("Apply this theme to all chats")}</button><button type="button" className="chat-theme-global" onClick={()=>{resetSelectedChatTheme();setShowThemePicker(false);}}>{t("Use default theme for this chat")}</button></div>}
    </div>
    <button type="button" className="contact-details-toggle" aria-expanded={showContactDetails} onClick={()=>setShowContactDetails(v=>!v)}>{showContactDetails?t("Hide contact details"):t("View contact details")} <span>{showContactDetails?"−":"+"}</span></button>
    {showContactDetails&&<div className="contact-card"><b>{selected.buyer_id === user.id ? t("Seller’s contact details") : t("Buyer’s contact details")}</b>{otherContact?.phone&&<a href={`tel:${otherContact.phone}`}>{t("Phone")}: {otherContact.phone}</a>}{otherContact?.whatsapp&&<a href={`https://wa.me/${otherContact.whatsapp.replace(/\D/g,"")}`} target="_blank" rel="noreferrer">{t("WhatsApp")}: {otherContact.whatsapp}</a>}{otherContact?.contact_email&&<a href={`mailto:${otherContact.contact_email}`}>{t("Email")}: {otherContact.contact_email}</a>}{!otherContact&&<span>{t("This person has not shared contact details yet.")}</span>}</div>}
      {showContactEditor&&<form className="contact-editor" onSubmit={saveContact}><input aria-label={t("Phone number")} placeholder={t("Phone number")} value={myContact.phone||""} onChange={e=>setMyContact(v=>({...v,phone:e.target.value}))}/><input aria-label={t("WhatsApp number (with country code)")} placeholder={t("WhatsApp number (with country code)")} value={myContact.whatsapp||""} onChange={e=>setMyContact(v=>({...v,whatsapp:e.target.value}))}/><input type="email" aria-label={t("Contact email")} placeholder={t("Contact email")} value={myContact.contact_email||""} onChange={e=>setMyContact(v=>({...v,contact_email:e.target.value}))}/><button className="primary-button">{t("Save contact details")}</button></form>}
    </div>{blockedByMe&&<p className="chat-block-status" role="status">{t("You blocked this user. Unblock them from Conversation options to resume messaging.")}</p>}{blockedByOther&&<p className="chat-block-status" role="status">{t("This user has blocked you. Messaging is unavailable.")}</p>}<div className="chat-messages" ref={chatMessagesRef} role="log" aria-label={t("Chat messages")} aria-live="polite" aria-relevant="additions text" onScroll={event => { const element = event.currentTarget; shouldAutoScrollRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120; }}>{!messageHistoryLoading&&!messageHistoryError&&hasOlderMessages&&<div className="chat-history-pagination"><button type="button" className="secondary-button" onClick={loadOlderMessages} disabled={olderMessagesLoading}>{olderMessagesLoading?t("Loading older messages…"):t("Load older messages")}</button>{olderMessagesError&&<p className="messages-error" role="status">{olderMessagesError}</p>}</div>}{messageHistoryLoading?<p className="messages-muted">{t("Loading messages…")}</p>:messageHistoryError?<div className="messages-empty" role="status"><p>{messageHistoryError}</p><button type="button" className="secondary-button" onClick={() => setMessageHistoryRetry(current => current + 1)}>{t("Retry")}</button></div>:null}<aside className="chat-safety-banner"><span>🛡️</span><div><strong>{t("Stay safe on GoMarket")}</strong><p>{t("Never share passwords or verification codes. Don’t pay deposits before seeing the item. Be cautious with bank transfers and crypto.")}</p></div></aside>{messageHistoryLoading||messageHistoryError?null:messages.length===0?<p className="messages-muted">{t("Say hello and start the conversation.")}</p>:messages.map(m=><div key={m.id} className={(m.sender_id===user.id?"chat-bubble mine":"chat-bubble") + (m.body && /^[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]+$/u.test(m.body) ? " sticker-message" : "")}>
      {m.reply_to_id&&<div className="chat-reply-quote"><strong>{t("Replying to")}</strong><span>{messages.find(item=>item.id===m.reply_to_id)?.body||t("Original message")}</span></div>}
      {m.image_url&&(m.signedImage||m.imageLoadError||m.imageLoading)&&<div className="chat-photo-attachment">{m.signedImage?<button type="button" className="chat-photo-open" onClick={()=>setPreviewImage(m.signedImage)}><img className="chat-photo" src={m.signedImage} alt={t("Shared chat attachment")} onError={()=>setMessages(current=>current.map(item=>item.id===m.id?{...item,signedImage:"",imageLoadError:t("Could not load shared photo.")}:item))}/></button>:<div className="chat-photo-load-error"><small>{m.imageLoading?t("Loading shared photo…"):m.imageLoadError}</small>{m.imageLoadError&&<button type="button" className="chat-audio-retry" aria-label={t("Retry loading shared photo")} onClick={()=>retryChatPhoto(m)}>{t("Retry")}</button>}</div>}</div>}
      {m.audio_url&&(m.signedAudio||m.audioLoadError||m.audioLoading)&&<div className="chat-audio-wrap">{m.signedAudio?<ChatAudioPlayer src={m.signedAudio} label={t("Voice message")} activeAudioRef={activeAudioRef} onRetry={() => retryChatAudio(m)} errorLabel={t("Audio could not be played.")} retryLabel={t("Retry")} playLabel={t("Play voice message")} pauseLabel={t("Pause voice message")} positionLabel={t("Voice message playback position")} />:<><small>{m.audioLoading?t("Loading voice message…"):m.audioLoadError}</small>{m.audioLoadError&&<button type="button" className="chat-audio-retry" onClick={() => retryChatAudio(m)}>{t("Retry")}</button>}</>}<small>{t("Voice message")}</small></div>}
      {m.body&&m.body!=="📷 Photo"&&m.body!=="🎤 Voice message"&&<><p>{m.body}</p>{m.sender_id!==user.id&&detectChatSafetyRisk(m.body)&&<aside className="chat-message-warning"><strong>⚠ {t("Safety warning")}</strong><span>{detectChatSafetyRisk(m.body)==="code"?t("Never share passwords or one-time verification codes."):detectChatSafetyRisk(m.body)==="deposit"?t("Do not send deposits before seeing the item and verifying the seller."):t("Use caution with transfers or cryptocurrency. Never send money to an unverified person.")}</span></aside>}</>}<div className="chat-message-actions"><button type="button" className="chat-reply-button" onClick={()=>setReplyingTo(m)}>{t("Reply")}</button>{m.sender_id!==user.id&&<button type="button" className="chat-reply-button chat-message-report" onClick={()=>reportMessage(m)} disabled={reportingMessageId===m.id}>{reportingMessageId===m.id?t("Submitting…"):t("Report message")}</button>}<button type="button" className="chat-reaction-toggle" aria-label={t("Choose reaction")} aria-expanded={reactionMenuFor===m.id} onClick={()=>setReactionMenuFor(current=>current===m.id?null:m.id)}>☺</button>{reactionMenuFor===m.id&&<div className="chat-reaction-quick">{reactionChoices.map(emoji=><button key={emoji} type="button" aria-label={t("React")+": "+emoji} onClick={()=>{toggleReaction(m,emoji);setReactionMenuFor(null);}}>{emoji}</button>)}</div>}</div>{(reactions[m.id]||[]).length>0&&<div className="chat-reaction-summary">{[...new Set((reactions[m.id]||[]).map(row=>row.reaction))].map(emoji=><button type="button" key={emoji} className={(reactions[m.id]||[]).some(row=>row.user_id===user.id&&row.reaction===emoji)?"selected":""} aria-label={t("React")+": "+emoji} aria-pressed={(reactions[m.id]||[]).some(row=>row.user_id===user.id&&row.reaction===emoji)} onClick={()=>toggleReaction(m,emoji)}>{emoji} {(reactions[m.id]||[]).filter(row=>row.reaction===emoji).length}</button>)}</div>}{m.sender_id===user.id&&<button type="button" className="chat-message-delete" onClick={()=>deleteMessage(m)} disabled={deletingMessageId===m.id} aria-label={deletingMessageId===m.id?t("Deleting message"):t("Delete message")} aria-busy={deletingMessageId===m.id} title={deletingMessageId===m.id?t("Deleting…"):t("Delete message")}><span className={deletingMessageId===m.id?"chat-delete-spinner":"chat-delete-icon"} aria-hidden="true">{deletingMessageId===m.id?"":<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>}</span></button>}<time className="chat-message-meta"><span>{new Date(m.created_at).toLocaleString([],{dateStyle:"short",timeStyle:"short"})}</span>{m.sender_id===user.id&&<span className={m.read_at?"chat-read-status seen":"chat-read-status"}>{m.read_at?t("Seen"):t("Sent")}</span>}</time>
    </div>)}</div><form className="chat-compose" onSubmit={sendMessage}>{replyingTo&&<div className="chat-replying"><span><strong>{t("Replying to")} {replyingTo.sender_id===user.id?t("You"):selected.otherName}</strong><small>{replyingTo.body|| (replyingTo.image_url?t("Photo"):t("Voice message"))}</small></span><button type="button" onClick={()=>setReplyingTo(null)} aria-label={t("Cancel reply")}>×</button></div>}
      <label className="chat-photo-picker" title={t("Attach photo")}>＋<input type="file" aria-label={t("Attach photo")} accept="image/jpeg,image/png,image/webp" disabled={blocked} onChange={e=>{setPhoto(e.target.files?.[0]||null);e.target.value="";}}/></label>
      <button type="button" className="chat-emoji-toggle" title={t("Stickers and emoji")} aria-label={t("Open stickers and emoji")} aria-expanded={showEmojiPicker} onClick={()=>setShowEmojiPicker(v=>!v)}>🌟</button>
      <input value={draft} onChange={e=>handleDraftChange(e.target.value)} onBlur={stopTypingIndicator} maxLength={4000} enterKeyHint="send" autoCapitalize="sentences" placeholder={blocked?t("Messaging blocked"):t("Write a message…")} aria-label={t("Write a message…")} disabled={blocked}/>
      <button type="button" className={recording?"voice-record-button recording":"voice-record-button"} onClick={recording?stopVoiceRecording:startVoiceRecording} disabled={blocked||voiceBusy||Boolean(voicePreview)} aria-pressed={recording} aria-label={recording?t("Stop recording"):t("Record voice message")}>{recording?"■":voiceBusy?"…":"🎤"}</button>
      <button className="primary-button" type="submit" disabled={sending||blocked||(!draft.trim()&&!photo)}>{sending?t("Sending…"):t("Send")}</button>
    </form>
    {showEmojiPicker&&<div className="chat-emoji-picker sticker-picker" role="group" aria-label={t("Sticker packs")}>
      <div className="sticker-picker-heading"><div><strong>{t("Sticker packs")}</strong><span>{t("Tap a sticker to add it to your message")}</span></div><button type="button" className="sticker-picker-close" onClick={()=>setShowEmojiPicker(false)} aria-label={t("Close stickers")} title={t("Close")}>×</button></div>
      <div className="sticker-pack-tabs">{Object.keys(stickerPacks).map(pack=><button key={pack} type="button" className={activeStickerPack===pack?"active":""} aria-pressed={activeStickerPack===pack} onClick={()=>setActiveStickerPack(pack)}>{t(pack)}</button>)}</div>
      <div className="sticker-pack-grid">{(stickerPacks[activeStickerPack]||[]).map((emoji,index)=><button key={emoji} type="button" className={"sticker-tile sticker-tile-"+(index%6)} aria-label={t("Add sticker")+": "+emoji} title={t("Add sticker")} onClick={()=>setDraftsByConversation(current=>({...current,[selectedId]:(current[selectedId]||"")+emoji}))}><span>{emoji}</span></button>)}</div>
    </div>}
    {recording&&<p className="voice-recording-status">● {t("Recording…")} {recordingSeconds}s <button type="button" onClick={stopVoiceRecording}>{t("Stop")}</button><button type="button" onClick={cancelVoiceRecording}>{t("Cancel recording")}</button></p>}
    {voicePreview&&<div className="voice-preview"><span>{t("Preview voice message")} ({voicePreview.seconds}s)</span>{voicePreview.preparing&&<small>{t("Preparing audio…")}</small>}{voicePreview.conversionError&&<small>{voicePreview.conversionError}</small>}<ChatAudioPlayer src={voicePreview.url} label={t("Preview voice message")} activeAudioRef={activeAudioRef} errorLabel={t("Audio could not be played.")} retryLabel={t("Retry")} playLabel={t("Play voice message")} pauseLabel={t("Pause voice message")} positionLabel={t("Voice message playback position")} /><button type="button" onClick={discardVoiceMessage}>{t("Discard")}</button><button type="button" className="primary-button" onClick={sendVoiceMessage} disabled={voiceBusy||voicePreview.preparing||Boolean(voicePreview.conversionError)}>{voiceBusy?t("Sending…"):t("Send voice")}</button></div>}
    {photo&&<div className="chat-selected-photo"><img src={photoPreviewUrl} alt={t("Photo preview")}/><span>{photo.name}</span><button onClick={()=>setPhoto(null)} type="button">{t("Remove")}</button></div>}</section>}</div>
    {previewImage&&<div className="chat-image-lightbox" role="dialog" aria-modal="true" aria-label={t("Photo preview")} onClick={()=>setPreviewImage("")}><button type="button" onClick={()=>setPreviewImage("")} aria-label={t("Close photo")}>×</button><img src={previewImage} alt={t("Shared chat attachment")} onClick={event=>event.stopPropagation()}/></div>}
    {error&&<p className="messages-error" role="alert">{error}</p>}
  </section></div>;
}
