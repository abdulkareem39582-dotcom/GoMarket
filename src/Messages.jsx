import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { translate as tr } from "./i18n";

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
    const channels = Math.min(decoded.numberOfChannels, 2);
    const frames = decoded.length;
    const bytesPerSample = 2;
    const blockAlign = channels * bytesPerSample;
    const buffer = new ArrayBuffer(44 + frames * blockAlign);
    const view = new DataView(buffer);
    const write = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    write(0, "RIFF"); view.setUint32(4, 36 + frames * blockAlign, true);
    write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, channels, true);
    view.setUint32(24, decoded.sampleRate, true);
    view.setUint32(28, decoded.sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
    write(36, "data"); view.setUint32(40, frames * blockAlign, true);
    const channelData = Array.from({ length: channels }, (_, channel) => decoded.getChannelData(channel));
    let offset = 44;
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = Math.max(-1, Math.min(1, channelData[channel][frame]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([buffer], { type: "audio/wav" });
  } finally {
    await context.close();
  }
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
  const playableBlob = data.type === contentType
    ? data
    : new Blob([data], { type: contentType });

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

function ChatAudioPlayer({ src, label = "Voice message", activeAudioRef, onRetry }) {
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

  useEffect(() => () => {
    const audio = audioRef.current;
    if (audio) { audio.pause(); audio.removeAttribute("src"); audio.load(); }
    if (activeAudioRef?.current === audio) activeAudioRef.current = null;
  }, [src, activeAudioRef]);

  return (
    <div className="gomarket-audio-player" aria-label={label}>
      <button type="button" className="gomarket-audio-play" onClick={togglePlayback} disabled={playbackError} aria-label={playing ? "Pause voice message" : "Play voice message"}>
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
          aria-label="Voice message playback position"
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
      {playbackError && <div className="gomarket-audio-error"><small>Audio could not be played.</small>{onRetry && <button type="button" onClick={onRetry}>Retry</button>}</div>}
    </div>
  );
}


export default function Messages({ language = "EN", user, initialConversationId, onClose, onOpenSellerProfile }) {
  const t = (value) => tr(language, value);
  const themeOptions = [
    { id: "teal", label: t("GoMarket Teal"), bg: "#e7f5f1", mine: "#0d9488", theirs: "#ffffff" },
    { id: "blue", label: t("Ocean Blue"), bg: "#eaf3ff", mine: "#2878c8", theirs: "#ffffff" },
    { id: "purple", label: t("Lavender"), bg: "#f1edff", mine: "#7656c8", theirs: "#ffffff" },
    { id: "rose", label: t("Rose"), bg: "#fff0f3", mine: "#d94f78", theirs: "#ffffff" },
    { id: "orange", label: t("GoMarket Orange"), bg: "#fff3e8", mine: "#ea580c", theirs: "#ffffff" },
    { id: "green", label: t("Forest Green"), bg: "#edf5e9", mine: "#4d8b45", theirs: "#ffffff" },
    { id: "navy", label: t("GoMarket Navy"), bg: "#edf1f7", mine: "#0f172a", theirs: "#ffffff" },
    { id: "dark", label: t("Midnight"), bg: "#18232e", mine: "#075e54", theirs: "#293947" },
    { id: "classic", label: t("Classic"), bg: "#f1f3f5", mine: "#dce2e8", theirs: "#ffffff" }
  ];
  const validThemeIds = new Set(themeOptions.map(theme => theme.id));
  const [globalTheme, setGlobalTheme] = useState(() => {
    try {
      const cached = localStorage.getItem("gomarket-chat-theme");
      return validThemeIds.has(cached) ? cached : "teal";
    } catch { return "teal"; }
  });
  const [chatThemes, setChatThemes] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem("gomarket-chat-themes") || "{}");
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
    const savedGlobal = metadata.chat_theme;
    const savedByChat = metadata.chat_themes_by_id;
    if (validThemeIds.has(savedGlobal)) setGlobalTheme(savedGlobal);
    if (savedByChat && typeof savedByChat === "object" && !Array.isArray(savedByChat)) {
      const safeEntries = Object.entries(savedByChat)
        .filter(([, themeId]) => validThemeIds.has(themeId))
        .slice(-30);
      setChatThemes(Object.fromEntries(safeEntries));
    }
  }, [user?.id]);

  async function persistChatThemePreferences(nextGlobal, nextByChat) {
    try {
      localStorage.setItem("gomarket-chat-theme", nextGlobal);
      localStorage.setItem("gomarket-chat-themes", JSON.stringify(nextByChat));
    } catch {}
    const { error: preferenceError } = await supabase.auth.updateUser({
      data: {
        ...(user?.user_metadata || {}),
        chat_theme: nextGlobal,
        chat_themes_by_id: Object.fromEntries(Object.entries(nextByChat).slice(-30))
      }
    });
    if (preferenceError) setError(t("Your theme was changed on this device but could not sync to your account."));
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
    try { localStorage.setItem("gomarket-chat-theme", globalTheme); } catch {}
  }, [globalTheme]);
  useEffect(() => {
    try { localStorage.setItem("gomarket-chat-themes", JSON.stringify(chatThemes)); } catch {}
  }, [chatThemes]);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(true);
  const [conversationLoadError, setConversationLoadError] = useState("");
  const [messageHistoryLoading, setMessageHistoryLoading] = useState(false);
  const [messageHistoryError, setMessageHistoryError] = useState("");
  const [messageHistoryRetry, setMessageHistoryRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const [deletingMessageId, setDeletingMessageId] = useState(null);
  const [error, setError] = useState("");
  const [conversationSearch, setConversationSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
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

  const [contacts, setContacts] = useState({});
  const [otherContact, setOtherContact] = useState(null);
  const [myContact, setMyContact] = useState({ phone: "", whatsapp: "", contact_email: "" });
  const [showContactEditor, setShowContactEditor] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [blockedPairs, setBlockedPairs] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [showBlockedUsers, setShowBlockedUsers] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voicePreview, setVoicePreview] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingDurationRef = useRef(0);
  const recordingTimerRef = useRef(null);
  const recordingStreamRef = useRef(null);
  const recordingCancelledRef = useRef(false);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const componentMountedRef = useRef(true);
  const activeAudioRef = useRef(null);
  useEffect(() => {
    componentMountedRef.current = true;
    return () => { componentMountedRef.current = false; };
  }, []);
  const [notificationsEnabled, setNotificationsEnabled] = useState(typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted");
  const typingChannelRef = useRef(null);
  const typingTimerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  async function loadConversations() {
    setLoading(true);
    setConversationLoadError("");
    const { data, error: conversationError } = await supabase.from("conversations").select("*")
      .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order("created_at", { ascending: false });
    if (conversationError) {
      setConversations([]);
      setConversationLoadError(t("Could not load conversations. Please try again."));
      setLoading(false);
      return;
    }
    const rows = data || [];
    const ids = rows.map((row) => row.id);
    const userIds = [...new Set(rows.flatMap((row) => [row.buyer_id, row.seller_id]))];
    const [listingResult, profileResult, messageResult, contactResult] = await Promise.all([
      rows.length ? supabase.from("listings").select("id,title,city,price").in("id", rows.map((r) => r.listing_id)) : Promise.resolve({data: []}),
      userIds.length ? supabase.from("profiles").select("id,display_name,avatar_url,identity_verified").in("id", userIds) : Promise.resolve({data: []}),
      ids.length ? supabase.from("messages").select("id,conversation_id,body,sender_id,created_at,read_at").in("conversation_id", ids).order("created_at", {ascending:false}) : Promise.resolve({data: []}),
      userIds.length ? supabase.from("user_contact_details").select("user_id,phone,whatsapp,contact_email").in("user_id", userIds) : Promise.resolve({data: []})
    ]);
    const listingMap = new Map((listingResult.data || []).map(x => [x.id,x]));
    const profileMap = new Map((profileResult.data || []).map(x => [x.id,x]));
    const latest = new Map();
    const unread = new Map();
    (messageResult.data || []).forEach(m => {
      if (!latest.has(m.conversation_id)) latest.set(m.conversation_id,m);
      if (m.sender_id !== user.id && !m.read_at) unread.set(m.conversation_id,(unread.get(m.conversation_id)||0)+1);
    });
    const enriched = rows.map(row => {
      const other = row.buyer_id === user.id ? row.seller_id : row.buyer_id;
      return {...row, listing:listingMap.get(row.listing_id), otherUserId:other,
        otherName:profileMap.get(other)?.display_name || t("GoMarket user"),
        otherAvatar:profileMap.get(other)?.avatar_url || "",
        otherIdentityVerified:Boolean(profileMap.get(other)?.identity_verified),
        lastMessage:latest.get(row.id), unreadCount:unread.get(row.id)||0};
    }).sort((a,b)=>new Date(b.lastMessage?.created_at || b.created_at)-new Date(a.lastMessage?.created_at || a.created_at));
    setConversations(enriched);
    setContacts(Object.fromEntries((contactResult.data || []).map(x => [x.user_id,x])));
    setMyContact(contactResult.data?.find(x=>x.user_id===user.id) || {phone:"",whatsapp:"",contact_email:user.email || ""});
    setLoading(false);
    if (initialConversationId) {
      if (enriched.some(conversation => conversation.id === initialConversationId)) {
        setSelectedId(initialConversationId);
      } else {
        setSelectedId(null);
        setConversationLoadError(t("This conversation is unavailable or you no longer have access to it."));
      }
    }
  }

  async function loadBlockRelationships() {
    const { data, error: blockError } = await supabase.from("user_blocks")
      .select("blocker_id,blocked_id")
      .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);
    if (blockError) {
      setError(t("Could not load your blocked users. Please try again."));
      return;
    }
    const rows = data || [];
    setBlockedPairs(rows);
    const blockedIds = rows.filter(row => row.blocker_id === user.id).map(row => row.blocked_id);
    if (!blockedIds.length) {
      setBlockedUsers([]);
      return;
    }
    const { data: profiles, error: profileError } = await supabase.from("profiles")
      .select("id,display_name,avatar_url")
      .in("id", blockedIds);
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
  }

  useEffect(() => { loadConversations(); }, [user.id]);
  useEffect(() => { loadBlockRelationships(); }, [user.id]);
  useEffect(() => {
    if (!photo) { setPhotoPreviewUrl(""); return; }
    const url = URL.createObjectURL(photo);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  useEffect(() => { setReplyingTo(null); }, [selectedId]);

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
  useEffect(() => () => {
    messagesRef.current.forEach(message => {
      if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
    });
  }, []);

  async function markConversationSeen(conversationId, list) {
    const unseen = list.filter(m => m.sender_id !== user.id && !m.read_at).map(m=>m.id);
    if (!unseen.length) return;
    const {error: readError} = await supabase.from("messages").update({read_at:new Date().toISOString()}).in("id",unseen);
    if (readError) setError(t("Could not update message status. Please try again."));
    else {
      setMessages(current=>current.map(m=>unseen.includes(m.id)?{...m,read_at:new Date().toISOString()}:m));
      setConversations(current=>current.map(c=>c.id===conversationId?{...c,unreadCount:0}:c));
    }
  }

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      setMessageHistoryError("");
      setMessageHistoryLoading(false);
      return;
    }
    let alive = true;
    async function fetchMessages() {
      setMessageHistoryLoading(true);
      setMessageHistoryError("");
      try {
        const {data,error:fetchError}=await supabase.from("messages").select("*").eq("conversation_id",selectedId).order("created_at",{ascending:true});
        if (fetchError) throw fetchError;
        const hydrated=await Promise.all((data||[]).map(async m=>{
          const next = {...m};
          if (m.image_url) {
            const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(m.image_url,3600);
            next.signedImage = signed?.signedUrl || "";
          }
          if (m.audio_url) {
            try { next.signedAudio = await loadChatAudio(m.audio_url); }
            catch (audioError) { next.audioLoadError = t(audioError.message || t("Could not load voice recording.")); }
          }
          return next;
        }));
        if (!alive) {
          hydrated.forEach(message => {
            if (message.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(message.signedAudio);
          });
          return;
        }
        setMessages(hydrated);
        const messageIds = hydrated.map(message => message.id);
        if (messageIds.length) {
          const { data: reactionRows } = await supabase.from("message_reactions")
            .select("id,message_id,user_id,reaction").in("message_id", messageIds);
          if (!alive) return;
          const grouped = {};
          (reactionRows || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
          setReactions(grouped);
        } else setReactions({});
        if (!alive) return;
        await markConversationSeen(selectedId,data||[]);
      } catch (historyError) {
        if (alive) setMessageHistoryError(t("Could not load messages. Please try again."));
      } finally {
        if (alive) setMessageHistoryLoading(false);
      }
    }
    fetchMessages();
    const channel=supabase.channel(`gomarket-chat-${selectedId}`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`conversation_id=eq.${selectedId}`},async payload=>{
        let next={...payload.new};
        if(next.image_url){const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(next.image_url,3600);next.signedImage=signed?.signedUrl||"";}
        if(next.audio_url){try { next.signedAudio = await loadChatAudio(next.audio_url); } catch (audioError) { next.audioLoadError = audioError.message || "Could not load voice recording."; }}
        if (!alive) {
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
        if(deletedId) setMessages(current=>current.filter(message=>message.id!==deletedId));
        loadConversations();
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"message_reactions"},async()=>{
        const ids = messagesRef.current.map(message => message.id);
        if (!alive || !ids.length) return;
        const { data } = await supabase.from("message_reactions").select("id,message_id,user_id,reaction").in("message_id",ids);
        if (!alive) return;
        const grouped = {};
        (data || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
        setReactions(grouped);
      }).subscribe();
    return ()=>{alive=false;supabase.removeChannel(channel);};
  },[selectedId,messageHistoryRetry]);

  const selected = useMemo(()=>conversations.find(c=>c.id===selectedId)||null,[conversations,selectedId]);

  const otherParticipantId = selected
    ? (selected.buyer_id === user.id ? selected.seller_id : selected.buyer_id)
    : null;

  useEffect(() => {
    if (!selectedId || !otherParticipantId) { setIsOnline(false); setIsTyping(false); return; }
    const channel = supabase.channel("gomarket-presence-" + selectedId, {
      config: { presence: { key: user.id } }
    });
    typingChannelRef.current = channel;
    const updatePresence = () => {
      const entries = Object.values(channel.presenceState()).flat();
      setIsOnline(entries.some(entry => entry.user_id === otherParticipantId));
    };
    channel
      .on("presence", { event: "sync" }, updatePresence)
      .on("presence", { event: "join" }, updatePresence)
      .on("presence", { event: "leave" }, updatePresence)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.user_id === otherParticipantId) {
          setIsTyping(Boolean(payload.typing));
          if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
          if (payload.typing) typingTimerRef.current = window.setTimeout(() => setIsTyping(false), 2600);
        }
      })
      .subscribe(async status => {
        if (status === "SUBSCRIBED") {
          await channel.track({ user_id: user.id, online_at: new Date().toISOString() });
          updatePresence();
        }
      });
    return () => {
      typingChannelRef.current = null;
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      supabase.removeChannel(channel);
      setIsTyping(false);
    };
  }, [selectedId, otherParticipantId, user.id]);

  async function handleDraftChange(value) {
    setDraft(value);
    const channel = typingChannelRef.current;
    if (!channel || !selectedId) return;
    await channel.send({ type: "broadcast", event: "typing", payload: { user_id: user.id, typing: Boolean(value.trim()) } });
  }

  async function enableNotifications() {
    if (!("Notification" in window)) { setError(t("This browser does not support desktop notifications.")); return; }
    const permission = await Notification.requestPermission();
    setNotificationsEnabled(permission === "granted");
    if (permission !== "granted") setError(t("Notifications are blocked by your browser. You can enable them in site settings."));
  }

  async function startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError(t("Voice recording is not supported. Please use an updated browser over HTTPS."));
      return;
    }
    const recordingForChat = selectedId;
    recordingCancelledRef.current = false;
    try {
      setError("");
      if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
      setVoicePreview(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      // Permission prompts can resolve after the user has switched chats or closed the drawer.
      if (!componentMountedRef.current || selectedIdRef.current !== recordingForChat) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      recordingStreamRef.current = stream;
      const mimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
      const mimeType = mimeCandidates.find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = event => {
        if (event.data?.size) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = event => {
        recordingCancelledRef.current = true;
        stream.getTracks().forEach(track => track.stop());
        recordingStreamRef.current = null;
        if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        mediaRecorderRef.current = null;
        setRecording(false);
        setError(event.error?.message || t("Microphone recording failed. Check microphone permissions."));
      };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (recordingStreamRef.current === stream) recordingStreamRef.current = null;
        if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
        if (componentMountedRef.current) setRecording(false);
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (recordingCancelledRef.current || selectedIdRef.current !== recordingForChat) return;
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
          if (!componentMountedRef.current) { URL.revokeObjectURL(previewUrl); return; }
          setVoicePreview(current => {
            if (current?.url !== previewUrl) return current;
            URL.revokeObjectURL(previewUrl);
            return { blob: wav, url: URL.createObjectURL(wav), type: "audio/wav", seconds, preparing: false };
          });
        }).catch(() => setVoicePreview(current => current?.url === previewUrl
          ? { ...current, preparing: false, conversionError: t("Could not prepare this recording for playback. Please record again.") }
          : current));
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
      setRecording(false);
      setError(e.name === "NotAllowedError" ? t("Please allow microphone access in your browser to record a voice message.") : t(e.message || t("Could not access your microphone.")));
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

  async function retryChatAudio(message) {
    if (!message?.audio_url) return;
    setMessages(current => current.map(item => item.id === message.id ? { ...item, audioLoading: true, audioLoadError: "" } : item));
    try {
      const signedAudio = await loadChatAudio(message.audio_url);
      setMessages(current => current.map(item => {
        if (item.id !== message.id) return item;
        if (item.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(item.signedAudio);
        return { ...item, signedAudio, audioLoading: false, audioLoadError: "" };
      }));
    } catch (audioError) {
      setMessages(current => current.map(item => item.id === message.id ? { ...item, audioLoading: false, audioLoadError: audioError.message || t("Could not load voice recording.") } : item));
    }
  }

  async function sendVoiceMessage() {
    if (!voicePreview || !selectedId || voiceBusy || blocked) return;
    setVoiceBusy(true);
    setError("");
    let audioPath = null;
    let messageInserted = false;
    try {
      if (voicePreview.preparing) throw new Error(t("Please wait until the voice preview is ready."));
      if (voicePreview.conversionError) throw new Error(voicePreview.conversionError);
      const extension = "wav";
      audioPath = user.id + "/" + selectedId + "/" + Date.now() + "." + extension;
      const { error: uploadError } = await supabase.storage.from("chat-audio").upload(audioPath, voicePreview.blob, { contentType: "audio/wav", upsert: false });
      if (uploadError) throw uploadError;
      const { data, error: sendError } = await supabase.from("messages").insert({ conversation_id: selectedId, sender_id: user.id, body: "🎤 Voice message", audio_url: audioPath }).select().single();
      if (sendError) throw sendError;
      messageInserted = true;
      // Persisting the message is the send operation. A temporary playback
      // download failure must never delete an already-sent recording.
      let next = { ...data };
      try { next.signedAudio = await loadChatAudio(audioPath); }
      catch (audioError) { next.audioLoadError = audioError.message || t("Could not load voice recording."); }
      setMessages(current => {
        const existing = current.find(message => message.id === data.id);
        if (existing?.signedAudio?.startsWith("blob:")) URL.revokeObjectURL(existing.signedAudio);
        return existing
          ? current.map(message => message.id === data.id ? { ...message, ...next } : message)
          : [...current, next];
      });
      URL.revokeObjectURL(voicePreview.url);
      setVoicePreview(null);
      loadConversations();
    } catch (e) {
      if (audioPath && !messageInserted) await supabase.storage.from("chat-audio").remove([audioPath]);
      setError(getChatUploadError(e, t, e.message || t("Could not send voice message.")));
    } finally { setVoiceBusy(false); }
  }

  function discardVoiceMessage() {
    recordingCancelledRef.current = true;
    if (voicePreview?.url) URL.revokeObjectURL(voicePreview.url);
    setVoicePreview(null);
  }
  const visible = conversations.filter(c=>(!unreadOnly || c.unreadCount > 0) && `${c.otherName} ${c.listing?.title||""} ${c.lastMessage?.body||""}`.toLowerCase().includes(conversationSearch.toLowerCase()));
  const blockedByMe = selected ? blockedPairs.some(x => x.blocker_id === user.id && x.blocked_id === selected.otherUserId) : false;
  const blockedByOther = selected ? blockedPairs.some(x => x.blocker_id === selected.otherUserId && x.blocked_id === user.id) : false;
  const blocked = blockedByMe || blockedByOther;

  // Only request the selected participant's contact details, and never while
  // either participant has blocked the other. Do not preload private contacts
  // for every person in the inbox.
  useEffect(() => {
    let active = true;
    setOtherContact(null);
    setShowContactDetails(false);
    setShowContactEditor(false);
    if (!otherParticipantId || otherParticipantId === user.id || blocked) {
      return () => { active = false; };
    }
    async function loadOtherContact() {
      const { data, error: contactError } = await supabase
        .from("user_contact_details")
        .select("user_id,phone,whatsapp,contact_email")
        .eq("user_id", otherParticipantId)
        .maybeSingle();
      if (!active) return;
      if (contactError) setError(t("Could not load contact details. Please try again."));
      setOtherContact(data && data.user_id === otherParticipantId && data.user_id !== user.id ? data : null);
    }
    loadOtherContact();
    return () => { active = false; };
  }, [otherParticipantId, user.id, blocked]);

  async function sendMessage(event) {
    event.preventDefault();
    if ((!draft.trim() && !photo) || !selectedId || sending || blocked) return;
    const draftRisk = detectChatSafetyRisk(draft);
    if (draftRisk === "code" && !window.confirm(t("This message may contain a password or verification code. Never share these with anyone. Send anyway?"))) return;
    if ((draftRisk === "deposit" || draftRisk === "transfer") && !window.confirm(t("This message mentions advance payment or money transfers. Never pay before seeing the item and verifying the seller. Send anyway?"))) return;
    setSending(true);setError("");
    let imagePath=null;
    let messageInserted = false;
    try {
      if(photo){
        if(!["image/jpeg","image/png","image/webp"].includes(photo.type)||photo.size>5*1024*1024) throw new Error(t("Choose a JPG, PNG or WebP image under 5 MB."));
        const path=`${user.id}/${selectedId}/${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
        const {error:uploadError}=await supabase.storage.from("chat-photos").upload(path,photo,{contentType:photo.type,upsert:false});
        if(uploadError) throw uploadError;
        imagePath=path;
      }
      const {data,error:sendError}=await supabase.from("messages").insert({conversation_id:selectedId,sender_id:user.id,body:draft.trim()||"📷 Photo",image_url:imagePath,reply_to_id:replyingTo?.id||null}).select().single();
      if(sendError) throw sendError;
      messageInserted = true;
      let next=data;
      if(imagePath){const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(imagePath,3600);next={...data,signedImage:signed?.signedUrl||""};}
      setMessages(current=>current.some(m=>m.id===next.id)?current:[...current,next]);setDraft("");setPhoto(null);setReplyingTo(null);loadConversations();
    } catch(e){if(imagePath && !messageInserted) await supabase.storage.from("chat-photos").remove([imagePath]);setError(getChatUploadError(e, t, t("Could not send message. Please try again.")));}
    finally{setSending(false);}
  }

  async function toggleReaction(message, reaction) {
    if (!message?.id || !selectedId || blocked) return;
    const current = (reactions[message.id] || []).find(row => row.user_id === user.id && row.reaction === reaction);
    if (current) {
      const { error: removeError } = await supabase.from("message_reactions").delete().eq("id", current.id).eq("user_id", user.id);
      if (removeError) { setError(t("Could not update reaction. Please try again.")); return; }
    } else {
      const { error: addError } = await supabase.from("message_reactions").insert({ message_id: message.id, user_id: user.id, reaction });
      if (addError && addError.code !== "23505") { setError(t("Could not update reaction. Please try again.")); return; }
    }
    const ids = messages.map(item => item.id);
    if (ids.length) {
      const { data } = await supabase.from("message_reactions").select("id,message_id,user_id,reaction").in("message_id", ids);
      const grouped = {};
      (data || []).forEach(row => { (grouped[row.message_id] ||= []).push(row); });
      setReactions(grouped);
    }
  }

  async function deleteMessage(message){
    if(!message || message.sender_id!==user.id || deletingMessageId) return;
    if(!window.confirm(t("Delete this message for everyone?"))) return;
    setDeletingMessageId(message.id);
    setError("");
    try {
      // Delete the message row first. Removing the object first could leave a
      // visible message pointing to a missing attachment if the row delete fails.
      const {data:deletedMessage,error:deleteError}=await supabase
        .from("messages")
        .delete()
        .eq("id",message.id)
        .eq("sender_id",user.id)
        .select("id")
        .maybeSingle();
      if(deleteError) throw deleteError;
      if(!deletedMessage) throw new Error("Message was not deleted.");

      setMessages(current=>current.filter(item=>item.id!==message.id));
      loadConversations();

      // Storage cleanup is best-effort after the message is safely deleted.
      const cleanupTasks=[];
      if(message.image_url) cleanupTasks.push(supabase.storage.from("chat-photos").remove([message.image_url]));
      if(message.audio_url) cleanupTasks.push(supabase.storage.from("chat-audio").remove([message.audio_url]));
      const cleanupResults=await Promise.allSettled(cleanupTasks);
      const cleanupFailure=cleanupResults.find(result=>result.status==="rejected" || result.value?.error);
      const cleanupError=cleanupFailure?.status==="rejected" ? cleanupFailure.reason : cleanupFailure?.value?.error;
      if(cleanupFailure){
        console.warn("GoMarket chat attachment cleanup failed after message deletion.",cleanupError);
        setError(t("Message deleted, but an attachment could not be removed. Please contact support."));
      }
    } catch(deleteError) {
      setError(t("Could not delete this message. Please try again."));
    } finally {
      setDeletingMessageId(null);
    }
  }

  async function saveContact(event){
    event.preventDefault();
    const payload={user_id:user.id,phone:myContact.phone.trim(),whatsapp:myContact.whatsapp.trim(),contact_email:myContact.contact_email.trim()};
    const {error:saveError}=await supabase.from("user_contact_details").upsert(payload,{onConflict:"user_id"});
    if(saveError)setError(t("Could not save your contact details. Please try again."));else{setContacts(current=>({...current,[user.id]:payload}));setShowContactEditor(false);}
  }

  async function reportUser(){
    if (!selected?.otherUserId || selected.otherUserId === user.id) return;
    const reason = window.prompt(t("Tell us why you are reporting this user (spam, scam, harassment, etc.):"));
    if (reason === null) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      setError(t("Please enter a report reason between 3 and 1000 characters."));
      return;
    }
    const { error: reportError } = await supabase.from("user_reports").insert({
      reporter_id: user.id,
      reported_user_id: selected.otherUserId,
      conversation_id: selected.id,
      reason: cleanReason
    });
    setError(reportError
      ? t("Could not submit your report. Please try again.")
      : t("Report submitted. Thank you for helping keep GoMarket safe."));
  }

  async function blockUser(){
    if (!selected?.otherUserId || selected.otherUserId === user.id || blockedByMe) return;
    if (!window.confirm(`${t("Block")} ${selected.otherName}? ${t("You will no longer be able to exchange messages in this conversation.")}`)) return;
    const { error: blockError } = await supabase.from("user_blocks")
      .upsert({ blocker_id: user.id, blocked_id: selected.otherUserId }, { onConflict: "blocker_id,blocked_id" });
    if (blockError) {
      setError(t("Could not block this user. Please try again."));
    } else {
      setBlockedPairs(current => current.some(row => row.blocker_id === user.id && row.blocked_id === selected.otherUserId)
        ? current
        : [...current, { blocker_id: user.id, blocked_id: selected.otherUserId }]);
      setBlockedUsers(current => current.some(person => person.id === selected.otherUserId)
        ? current
        : [...current, { id: selected.otherUserId, name: selected.otherName, avatar: selected.otherAvatar || "" }]);
      setError(t("User blocked. Messaging is disabled for this conversation."));
    }
  }

  async function unblockUser(targetUserId = selected?.otherUserId){
    if (!targetUserId || !blockedPairs.some(row => row.blocker_id === user.id && row.blocked_id === targetUserId)) return;
    const { error: unblockError } = await supabase.from("user_blocks").delete()
      .eq("blocker_id", user.id)
      .eq("blocked_id", targetUserId);
    if (unblockError) {
      setError(t("Could not unblock this user. Please try again."));
    } else {
      setBlockedPairs(current => current.filter(row =>
        !(row.blocker_id === user.id && row.blocked_id === targetUserId)
      ));
      setBlockedUsers(current => current.filter(person => person.id !== targetUserId));
      setError(t("User unblocked. You can message each other again unless they have blocked you."));
      void loadConversations();
    }
  }

  return <div className="messages-backdrop"><section className="messages-window" role="dialog" aria-modal="true" aria-label={t("Messages")}>
    <header className={selected ? "messages-header chat-open-header" : "messages-header"}><div><span className="eyebrow">{t("GOMARKET INBOX")}</span><h2>{t("Messages")}</h2></div><div className="messages-header-actions"><div className="messages-global-theme-wrap"><button type="button" className="messages-global-theme-button" onClick={()=>setShowGlobalThemePicker(v=>!v)} aria-expanded={showGlobalThemePicker} aria-label={t("Default chat theme")}>◐ <span>{t("Default theme")}</span></button>{showGlobalThemePicker&&<div className="messages-global-theme-picker"><strong>{t("Default theme for all chats")}</strong><p>{t("Choose the starting look for every conversation. Individual chats can still have their own theme.")}</p><div className="chat-theme-swatches">{themeOptions.map(theme=><button type="button" key={theme.id} className={globalTheme===theme.id?"active":""} onClick={()=>{chooseChatTheme(theme.id,true);setShowGlobalThemePicker(false);}}><span style={{background:theme.bg}}><i style={{background:theme.mine}}/><i style={{background:theme.theirs}}/></span>{t(theme.label)}</button>)}</div></div>}</div><button type="button" className="messages-global-theme-button" onClick={()=>setShowBlockedUsers(value=>!value)} aria-expanded={showBlockedUsers}>{t("Blocked users")}</button><button className="close-button" onClick={onClose} aria-label={t("Messages")}>×</button></div></header>
    {showBlockedUsers&&<div className="messages-blocked-users-panel" style={{padding:"12px 18px",borderBottom:"1px solid var(--border-color, #e5e7eb)",background:"var(--surface, #fff)"}}><strong>{t("People you blocked")}</strong>{blockedUsers.length===0?<p>{t("You have not blocked anyone.")}</p>:blockedUsers.map(person=><div key={person.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"8px 0"}}><span style={{display:"flex",alignItems:"center",gap:8}}>{person.avatar?<img src={person.avatar} alt="" style={{width:32,height:32,borderRadius:"50%",objectFit:"cover"}}/>:<span aria-hidden="true">👤</span>}<span>{person.name}</span></span><button type="button" className="secondary-button" onClick={()=>unblockUser(person.id)}>{t("Unblock")}</button></div>)}</div>}
    <div className={selected ? "messages-layout chat-only" : "messages-layout conversation-only"}><aside className="conversation-list">
      <input className="conversation-search" value={conversationSearch} onChange={e=>setConversationSearch(e.target.value)} placeholder={t("Search chats…")}/><div className="conversation-filters"><button type="button" className={!unreadOnly?"active":""} onClick={()=>setUnreadOnly(false)}>{t("All chats")}</button><button type="button" className={unreadOnly?"active":""} onClick={()=>setUnreadOnly(true)}>{t("Unread")}{conversations.reduce((sum,c)=>sum+c.unreadCount,0)>0&&<i>{conversations.reduce((sum,c)=>sum+c.unreadCount,0)}</i>}</button></div>
      {conversationLoadError && <p className="messages-error" role="status">{conversationLoadError}</p>}{loading?<p className="messages-muted">{t("Loading conversations…")}</p>:visible.length===0?<p className="messages-muted">{t("No conversations yet.")}</p>:visible.map(c=><button key={c.id} className={selectedId===c.id?"conversation-item selected":"conversation-item"} onClick={()=>setSelectedId(c.id)}>
        <span className="conversation-avatar">{c.otherAvatar?<img src={c.otherAvatar} alt="" />:(c.otherName||"G").trim().charAt(0).toUpperCase()}</span><span className="conversation-preview"><strong>{c.otherName}{c.otherIdentityVerified&&<VerifiedBadge language={language} />}{c.unreadCount>0&&<i className="unread-badge">{c.unreadCount>99?"99+":c.unreadCount}</i>}</strong><time className="conversation-time">{new Date(c.lastMessage?.created_at||c.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time><small>{c.lastMessage?.body||c.listing?.title||"Start the conversation"}</small></span>
      </button>)}
    </aside>{!selected&&<section className="chat-panel chat-empty-panel" aria-label={t("Conversation preview")}><div className="messages-empty"><span>💬</span><h3>{t("Your conversations")}</h3><p>{t("Choose a conversation to open your chat.")}</p></div></section>}{selected&&<section className="chat-panel" data-chat-theme={activeTheme.id} style={{"--chat-wallpaper":activeTheme.bg,"--chat-mine":activeTheme.mine,"--chat-theirs":activeTheme.theirs}}><div className="chat-title">
      <div className="chat-titlebar"><button type="button" className="chat-back-button" onClick={()=>setSelectedId(null)} aria-label={t("Back to conversations")}>‹ <span>{t("Back")}</span></button><button type="button" className="chat-person chat-person-profile-button" onClick={() => onOpenSellerProfile?.(selected.otherUserId)} aria-label={t("Open seller profile")}><span className="chat-person-avatar">{selected.otherAvatar?<img src={selected.otherAvatar} alt="" />:(selected.otherName||"G").trim().charAt(0).toUpperCase()}</span><span className="chat-person-details"><strong>{selected.otherName}{selected.otherIdentityVerified&&<VerifiedBadge language={language} />}</strong><span className={isOnline?"presence-online":""}>{isTyping?t("typing…"):isOnline?t("online"):t("offline")} · {selected.listing?.title||t("Marketplace listing")}</span><small>{t("View seller profile")}</small></span></button>
      <div className="chat-menu-wrap"><button type="button" className="chat-theme-button" onClick={()=>setShowThemePicker(v=>!v)} aria-expanded={showThemePicker}>{t("Theme")}</button><button type="button" className="chat-menu-button" aria-label={t("Conversation options")} aria-expanded={showChatMenu} onClick={()=>setShowChatMenu(v=>!v)}>⋮</button>{showChatMenu&&<div className="chat-menu" role="dialog" aria-label={t("Conversation options")}><div className="chat-menu-heading"><strong>{t("Conversation options")}</strong><button type="button" className="chat-menu-close" onClick={()=>setShowChatMenu(false)} aria-label={t("Close menu")} title={t("Close")}>×</button></div>
        <button type="button" onClick={()=>{enableNotifications();setShowChatMenu(false);}}>{notificationsEnabled?t("Notifications on"):t("Enable notifications")}</button>
        <button type="button" onClick={()=>{setShowContactEditor(v=>!v);setShowChatMenu(false);}}>{t("Edit my contact")}</button>
        <button type="button" onClick={()=>{reportUser();setShowChatMenu(false);}}>{t("Report user")}</button>
        {blockedByMe
          ? <button type="button" className="danger-button" onClick={()=>{unblockUser();setShowChatMenu(false);}}>{t("Unblock user")}</button>
          : blockedByOther
            ? <button type="button" disabled>{t("This user has blocked you")}</button>
            : <button type="button" className="danger-button" onClick={()=>{blockUser();setShowChatMenu(false);}}>{t("Block user")}</button>}
      </div>}</div>
      {showThemePicker&&<div className="chat-theme-picker"><strong>{t("Personal chat theme")}</strong><div className="chat-theme-swatches">{themeOptions.map(theme=><button type="button" key={theme.id} className={activeTheme.id===theme.id?"active":""} onClick={()=>chooseChatTheme(theme.id)}><span style={{background:theme.bg}}><i style={{background:theme.mine}}/><i style={{background:theme.theirs}}/></span>{t(theme.label)}</button>)}</div><button type="button" className="chat-theme-global" onClick={()=>{chooseChatTheme(activeTheme.id,true);setShowThemePicker(false);}}>{t("Apply this theme to all chats")}</button><button type="button" className="chat-theme-global" onClick={()=>{resetSelectedChatTheme();setShowThemePicker(false);}}>{t("Use default theme for this chat")}</button></div>}
    </div>
    <button type="button" className="contact-details-toggle" onClick={()=>setShowContactDetails(v=>!v)}>{showContactDetails?t("Hide contact details"):t("View contact details")} <span>{showContactDetails?"−":"+"}</span></button>
    {showContactDetails&&<div className="contact-card"><b>{selected.buyer_id === user.id ? t("Seller’s contact details") : t("Buyer’s contact details")}</b>{otherContact?.phone&&<a href={`tel:${otherContact.phone}`}>{t("Phone")}: {otherContact.phone}</a>}{otherContact?.whatsapp&&<a href={`https://wa.me/${otherContact.whatsapp.replace(/\D/g,"")}`} target="_blank" rel="noreferrer">{t("WhatsApp")}: {otherContact.whatsapp}</a>}{otherContact?.contact_email&&<a href={`mailto:${otherContact.contact_email}`}>{t("Email")}: {otherContact.contact_email}</a>}{!otherContact&&<span>{t("This person has not shared contact details yet.")}</span>}</div>}
      {showContactEditor&&<form className="contact-editor" onSubmit={saveContact}><input placeholder={t("Phone number")} value={myContact.phone||""} onChange={e=>setMyContact(v=>({...v,phone:e.target.value}))}/><input placeholder={t("WhatsApp number (with country code)")} value={myContact.whatsapp||""} onChange={e=>setMyContact(v=>({...v,whatsapp:e.target.value}))}/><input type="email" placeholder={t("Contact email")} value={myContact.contact_email||""} onChange={e=>setMyContact(v=>({...v,contact_email:e.target.value}))}/><button className="primary-button">{t("Save contact details")}</button></form>}
    </div>{blockedByMe&&<p className="chat-block-status" role="status">{t("You blocked this user. Unblock them from Conversation options to resume messaging.")}</p>}{blockedByOther&&<p className="chat-block-status" role="status">{t("This user has blocked you. Messaging is unavailable.")}</p>}<div className="chat-messages" aria-live="polite">{messageHistoryLoading?<p className="messages-muted">{t("Loading messages…")}</p>:messageHistoryError?<div className="messages-empty" role="status"><p>{messageHistoryError}</p><button type="button" className="secondary-button" onClick={() => setMessageHistoryRetry(current => current + 1)}>{t("Retry")}</button></div>:null}<aside className="chat-safety-banner"><span>🛡️</span><div><strong>{t("Stay safe on GoMarket")}</strong><p>{t("Never share passwords or verification codes. Don’t pay deposits before seeing the item. Be cautious with bank transfers and crypto.")}</p></div></aside>{messageHistoryLoading||messageHistoryError?null:messages.length===0?<p className="messages-muted">{t("Say hello and start the conversation.")}</p>:messages.map(m=><div key={m.id} className={(m.sender_id===user.id?"chat-bubble mine":"chat-bubble") + (m.body && /^[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]+$/u.test(m.body) ? " sticker-message" : "")}>
      {m.reply_to_id&&<div className="chat-reply-quote"><strong>{t("Replying to")}</strong><span>{messages.find(item=>item.id===m.reply_to_id)?.body||t("Original message")}</span></div>}
      {m.image_url&&m.signedImage&&<button type="button" className="chat-photo-open" onClick={()=>setPreviewImage(m.signedImage)}><img className="chat-photo" src={m.signedImage} alt={t("Shared chat attachment")}/></button>}
      {m.audio_url&&(m.signedAudio||m.audioLoadError||m.audioLoading)&&<div className="chat-audio-wrap">{m.signedAudio?<ChatAudioPlayer src={m.signedAudio} label={t("Voice message")} activeAudioRef={activeAudioRef} onRetry={() => retryChatAudio(m)} />:<><small>{m.audioLoading?t("Loading voice message…"):m.audioLoadError}</small>{m.audioLoadError&&<button type="button" className="chat-audio-retry" onClick={() => retryChatAudio(m)}>{t("Retry")}</button>}</>}<small>{t("Voice message")}</small></div>}
      {m.body&&m.body!=="📷 Photo"&&m.body!=="🎤 Voice message"&&<><p>{m.body}</p>{m.sender_id!==user.id&&detectChatSafetyRisk(m.body)&&<aside className="chat-message-warning"><strong>⚠ {t("Safety warning")}</strong><span>{detectChatSafetyRisk(m.body)==="code"?t("Never share passwords or one-time verification codes."):detectChatSafetyRisk(m.body)==="deposit"?t("Do not send deposits before seeing the item and verifying the seller."):t("Use caution with transfers or cryptocurrency. Never send money to an unverified person.")}</span></aside>}</>}<div className="chat-message-actions"><button type="button" className="chat-reply-button" onClick={()=>setReplyingTo(m)}>{t("Reply")}</button><button type="button" className="chat-reaction-toggle" aria-label={t("Choose reaction")} aria-expanded={reactionMenuFor===m.id} onClick={()=>setReactionMenuFor(current=>current===m.id?null:m.id)}>☺</button>{reactionMenuFor===m.id&&<div className="chat-reaction-quick">{reactionChoices.map(emoji=><button key={emoji} type="button" aria-label={t("React")} onClick={()=>{toggleReaction(m,emoji);setReactionMenuFor(null);}}>{emoji}</button>)}</div>}</div>{(reactions[m.id]||[]).length>0&&<div className="chat-reaction-summary">{[...new Set((reactions[m.id]||[]).map(row=>row.reaction))].map(emoji=><button type="button" key={emoji} className={(reactions[m.id]||[]).some(row=>row.user_id===user.id&&row.reaction===emoji)?"selected":""} onClick={()=>toggleReaction(m,emoji)}>{emoji} {(reactions[m.id]||[]).filter(row=>row.reaction===emoji).length}</button>)}</div>}{m.sender_id===user.id&&<button type="button" className="chat-message-delete" onClick={()=>deleteMessage(m)} disabled={deletingMessageId===m.id} aria-label={t("Delete message")} title={deletingMessageId===m.id?t("Deleting…"):t("Delete message")}><span aria-hidden="true">{deletingMessageId===m.id?"…":"🗑"}</span></button>}<time className="chat-message-meta"><span>{new Date(m.created_at).toLocaleString([],{dateStyle:"short",timeStyle:"short"})}</span>{m.sender_id===user.id&&<span className={m.read_at?"chat-read-status seen":"chat-read-status"}>{m.read_at?t("Seen"):t("Sent")}</span>}</time>
    </div>)}</div><form className="chat-compose" onSubmit={sendMessage}>{replyingTo&&<div className="chat-replying"><span><strong>{t("Replying to")} {replyingTo.sender_id===user.id?t("You"):selected.otherName}</strong><small>{replyingTo.body|| (replyingTo.image_url?t("Photo"):t("Voice message"))}</small></span><button type="button" onClick={()=>setReplyingTo(null)} aria-label={t("Cancel reply")}>×</button></div>}
      <label className="chat-photo-picker" title={t("Attach photo")}>＋<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/></label>
      <button type="button" className="chat-emoji-toggle" title={t("Stickers and emoji")} aria-label={t("Open stickers and emoji")} aria-expanded={showEmojiPicker} onClick={()=>setShowEmojiPicker(v=>!v)}>🌟</button>
      <input value={draft} onChange={e=>handleDraftChange(e.target.value)} maxLength={4000} placeholder={blocked?t("Messaging blocked"):t("Write a message…")} aria-label={t("Write a message…")} disabled={blocked}/>
      <button type="button" className={recording?"voice-record-button recording":"voice-record-button"} onClick={recording?stopVoiceRecording:startVoiceRecording} disabled={blocked||voiceBusy||Boolean(voicePreview)} aria-label={recording?t("Stop recording"):t("Record voice message")}>{recording?"■":voiceBusy?"…":"🎤"}</button>
      <button className="primary-button" type="submit" disabled={sending||blocked||(!draft.trim()&&!photo)}>{sending?t("Sending…"):t("Send")}</button>
    </form>
    {showEmojiPicker&&<div className="chat-emoji-picker sticker-picker" role="group" aria-label={t("Sticker packs")}>
      <div className="sticker-picker-heading"><div><strong>{t("Sticker packs")}</strong><span>{t("Tap a sticker to add it to your message")}</span></div><button type="button" className="sticker-picker-close" onClick={()=>setShowEmojiPicker(false)} aria-label={t("Close stickers")} title={t("Close")}>×</button></div>
      <div className="sticker-pack-tabs">{Object.keys(stickerPacks).map(pack=><button key={pack} type="button" className={activeStickerPack===pack?"active":""} onClick={()=>setActiveStickerPack(pack)}>{t(pack)}</button>)}</div>
      <div className="sticker-pack-grid">{(stickerPacks[activeStickerPack]||[]).map((emoji,index)=><button key={emoji} type="button" className={"sticker-tile sticker-tile-"+(index%6)} aria-label={t("Add sticker")+": "+emoji} title={t("Add sticker")} onClick={()=>setDraft(value=>value+emoji)}><span>{emoji}</span></button>)}</div>
    </div>}
    {recording&&<p className="voice-recording-status">● {t("Recording…")} {recordingSeconds}s <button type="button" onClick={stopVoiceRecording}>{t("Stop")}</button></p>}
    {voicePreview&&<div className="voice-preview"><span>{t("Preview voice message")} ({voicePreview.seconds}s)</span>{voicePreview.preparing&&<small>{t("Preparing audio…")}</small>}{voicePreview.conversionError&&<small>{voicePreview.conversionError}</small>}<ChatAudioPlayer src={voicePreview.url} label={t("Preview voice message")} activeAudioRef={activeAudioRef} /><button type="button" onClick={discardVoiceMessage}>{t("Discard")}</button><button type="button" className="primary-button" onClick={sendVoiceMessage} disabled={voiceBusy||voicePreview.preparing||Boolean(voicePreview.conversionError)}>{voiceBusy?t("Sending…"):t("Send voice")}</button></div>}
    {photo&&<div className="chat-selected-photo"><img src={photoPreviewUrl} alt={t("Photo preview")}/><span>{photo.name}</span><button onClick={()=>setPhoto(null)} type="button">{t("Remove")}</button></div>}</section>}</div>
    {previewImage&&<div className="chat-image-lightbox" role="dialog" aria-modal="true" onClick={()=>setPreviewImage("")}><button type="button" onClick={()=>setPreviewImage("")} aria-label={t("Close photo")}>×</button><img src={previewImage} alt={t("Shared chat attachment")} onClick={event=>event.stopPropagation()}/></div>}
    {error&&<p className="messages-error" role="alert">{error}</p>}
  </section></div>;
}
