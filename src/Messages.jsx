import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";

export default function Messages({ user, initialConversationId, onClose }) {
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(initialConversationId || null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [conversationSearch, setConversationSearch] = useState("");
  const [contacts, setContacts] = useState({});
  const [otherContact, setOtherContact] = useState(null);
  const [myContact, setMyContact] = useState({ phone: "", whatsapp: "", contact_email: "" });
  const [showContactEditor, setShowContactEditor] = useState(false);
  const [blockedPairs, setBlockedPairs] = useState([]);

  async function loadConversations() {
    setLoading(true);
    const { data, error: conversationError } = await supabase.from("conversations").select("*")
      .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order("created_at", { ascending: false });
    if (conversationError) { setError(conversationError.message); setLoading(false); return; }
    const rows = data || [];
    const ids = rows.map((row) => row.id);
    const userIds = [...new Set(rows.flatMap((row) => [row.buyer_id, row.seller_id]))];
    const [listingResult, profileResult, messageResult, contactResult, blockResult] = await Promise.all([
      rows.length ? supabase.from("listings").select("id,title,city,price").in("id", rows.map((r) => r.listing_id)) : Promise.resolve({data: []}),
      userIds.length ? supabase.from("profiles").select("id,display_name,avatar_url").in("id", userIds) : Promise.resolve({data: []}),
      ids.length ? supabase.from("messages").select("id,conversation_id,body,sender_id,created_at,read_at").in("conversation_id", ids).order("created_at", {ascending:false}) : Promise.resolve({data: []}),
      userIds.length ? supabase.from("user_contact_details").select("user_id,phone,whatsapp,contact_email").in("user_id", userIds) : Promise.resolve({data: []}),
      userIds.length ? supabase.from("user_blocks").select("blocker_id,blocked_id").or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`) : Promise.resolve({data: []})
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
        otherName:profileMap.get(other)?.display_name || "GoMarket user",
        otherAvatar:profileMap.get(other)?.avatar_url || "",
        lastMessage:latest.get(row.id), unreadCount:unread.get(row.id)||0};
    }).sort((a,b)=>new Date(b.lastMessage?.created_at || b.created_at)-new Date(a.lastMessage?.created_at || a.created_at));
    setConversations(enriched);
    setContacts(Object.fromEntries((contactResult.data || []).map(x => [x.user_id,x])));
    setMyContact(contactResult.data?.find(x=>x.user_id===user.id) || {phone:"",whatsapp:"",contact_email:user.email || ""});
    setBlockedPairs(blockResult.data || []);
    setLoading(false);
    if (initialConversationId) setSelectedId(initialConversationId);
    else if (!selectedId && enriched.length) setSelectedId(enriched[0].id);
  }

  useEffect(() => { loadConversations(); }, [user.id]);

  async function markConversationSeen(conversationId, list) {
    const unseen = list.filter(m => m.sender_id !== user.id && !m.read_at).map(m=>m.id);
    if (!unseen.length) return;
    const {error: readError} = await supabase.from("messages").update({read_at:new Date().toISOString()}).in("id",unseen);
    if (readError) setError(readError.message);
    else {
      setMessages(current=>current.map(m=>unseen.includes(m.id)?{...m,read_at:new Date().toISOString()}:m));
      setConversations(current=>current.map(c=>c.id===conversationId?{...c,unreadCount:0}:c));
    }
  }

  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    let alive = true;
    async function fetchMessages() {
      const {data,error:fetchError}=await supabase.from("messages").select("*").eq("conversation_id",selectedId).order("created_at",{ascending:true});
      if (!alive) return;
      if (fetchError) {setError(fetchError.message);return;}
      const hydrated=await Promise.all((data||[]).map(async m=>{
        if (!m.image_url) return m;
        const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(m.image_url,3600);
        return {...m,signedImage:signed?.signedUrl || ""};
      }));
      if (!alive) return;
      setMessages(hydrated);
      await markConversationSeen(selectedId,data||[]);
    }
    fetchMessages();
    const channel=supabase.channel(`gomarket-chat-${selectedId}`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`conversation_id=eq.${selectedId}`},async payload=>{
        let next=payload.new;
        if(next.image_url){const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(next.image_url,3600);next={...next,signedImage:signed?.signedUrl||""};}
        setMessages(current=>current.some(m=>m.id===next.id)?current:[...current,next]);
        if(next.sender_id!==user.id) await markConversationSeen(selectedId,[next]);
        loadConversations();
      }).subscribe();
    return ()=>{alive=false;supabase.removeChannel(channel);};
  },[selectedId]);

  const selected = useMemo(()=>conversations.find(c=>c.id===selectedId)||null,[conversations,selectedId]);
  const visible = conversations.filter(c=>`${c.otherName} ${c.listing?.title||""} ${c.lastMessage?.body||""}`.toLowerCase().includes(conversationSearch.toLowerCase()));
  const otherParticipantId = selected
    ? (selected.buyer_id === user.id ? selected.seller_id : selected.buyer_id)
    : null;

  useEffect(() => {
    let active = true;
    setOtherContact(null);
    if (!otherParticipantId || otherParticipantId === user.id) return () => { active = false; };
    async function loadOtherContact() {
      const { data, error: contactError } = await supabase
        .from("user_contact_details")
        .select("user_id,phone,whatsapp,contact_email")
        .eq("user_id", otherParticipantId)
        .maybeSingle();
      if (!active) return;
      if (contactError) setError(contactError.message);
      setOtherContact(data && data.user_id !== user.id ? data : null);
    }
    loadOtherContact();
    return () => { active = false; };
  }, [otherParticipantId, user.id]);

  const blocked = selected ? blockedPairs.some(x => (x.blocker_id===user.id && x.blocked_id===selected.otherUserId) || (x.blocked_id===user.id && x.blocker_id===selected.otherUserId)) : false;

  async function sendMessage(event) {
    event.preventDefault();
    if ((!draft.trim() && !photo) || !selectedId || sending || blocked) return;
    setSending(true);setError("");
    let imagePath=null;
    try {
      if(photo){
        if(!["image/jpeg","image/png","image/webp"].includes(photo.type)||photo.size>5*1024*1024) throw new Error("Choose a JPG, PNG or WebP image under 5 MB.");
        const path=`${user.id}/${selectedId}/${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
        const {error:uploadError}=await supabase.storage.from("chat-photos").upload(path,photo,{contentType:photo.type,upsert:false});
        if(uploadError) throw uploadError;
        imagePath=path;
      }
      const {data,error:sendError}=await supabase.from("messages").insert({conversation_id:selectedId,sender_id:user.id,body:draft.trim()||"📷 Photo",image_url:imagePath}).select().single();
      if(sendError) throw sendError;
      let next=data;
      if(imagePath){const {data:signed}=await supabase.storage.from("chat-photos").createSignedUrl(imagePath,3600);next={...data,signedImage:signed?.signedUrl||""};}
      setMessages(current=>current.some(m=>m.id===next.id)?current:[...current,next]);setDraft("");setPhoto(null);loadConversations();
    } catch(e){if(imagePath) await supabase.storage.from("chat-photos").remove([imagePath]);setError(e.message||"Could not send message.");}
    finally{setSending(false);}
  }

  async function saveContact(event){
    event.preventDefault();
    const payload={user_id:user.id,phone:myContact.phone.trim(),whatsapp:myContact.whatsapp.trim(),contact_email:myContact.contact_email.trim()};
    const {error:saveError}=await supabase.from("user_contact_details").upsert(payload,{onConflict:"user_id"});
    if(saveError)setError(saveError.message);else{setContacts(current=>({...current,[user.id]:payload}));setShowContactEditor(false);}
  }

  async function reportUser(){
    const reason=window.prompt("Tell us why you are reporting this user (spam, scam, harassment, etc.):");
    if(!reason?.trim())return;
    const {error:reportError}=await supabase.from("user_reports").insert({reporter_id:user.id,reported_user_id:selected.otherUserId,conversation_id:selected.id,reason:reason.trim()});
    setError(reportError?reportError.message:"Report submitted. Thank you for helping keep GoMarket safe.");
  }

  async function blockUser(){
    if(!window.confirm(`Block ${selected.otherName}? You will no longer be able to exchange messages in this conversation.`))return;
    const {error:blockError}=await supabase.from("user_blocks").upsert({blocker_id:user.id,blocked_id:selected.otherUserId},{onConflict:"blocker_id,blocked_id"});
    if(blockError)setError(blockError.message);else{setBlockedPairs(current=>[...current,{blocker_id:user.id,blocked_id:selected.otherUserId}]);setError("User blocked. Messaging is disabled for this conversation.");}
  }

  return <div className="messages-backdrop"><section className="messages-window" role="dialog" aria-modal="true" aria-label="GoMarket messages">
    <header className="messages-header"><div><span className="eyebrow">GOMARKET INBOX</span><h2>Messages</h2></div><button className="close-button" onClick={onClose} aria-label="Close messages">×</button></header>
    <div className="messages-layout"><aside className="conversation-list">
      <input className="conversation-search" value={conversationSearch} onChange={e=>setConversationSearch(e.target.value)} placeholder="Search chats…"/>
      {loading?<p className="messages-muted">Loading conversations…</p>:visible.length===0?<p className="messages-muted">No conversations yet.</p>:visible.map(c=><button key={c.id} className={selectedId===c.id?"conversation-item selected":"conversation-item"} onClick={()=>setSelectedId(c.id)}>
        <span className="conversation-avatar">{c.otherAvatar?<img src={c.otherAvatar} alt="" />:(c.otherName||"G").trim().charAt(0).toUpperCase()}</span><span className="conversation-preview"><strong>{c.otherName}{c.unreadCount>0&&<i className="unread-badge">{c.unreadCount>99?"99+":c.unreadCount}</i>}</strong><small>{c.lastMessage?.body||c.listing?.title||"Start the conversation"}</small></span>
      </button>)}
    </aside><section className="chat-panel">{selected?<><div className="chat-title">
      <div className="chat-person"><span className="chat-person-avatar">{selected.otherAvatar?<img src={selected.otherAvatar} alt="" />:(selected.otherName||"G").trim().charAt(0).toUpperCase()}</span><div className="chat-person-details"><strong>{selected.otherName}</strong><span>{selected.listing?.title||"Marketplace listing"} · {selected.listing?.city||""}</span></div></div>
      <div className="chat-tools"><button type="button" onClick={()=>setShowContactEditor(v=>!v)}>Edit my contact</button><button type="button" onClick={reportUser}>Report</button><button type="button" className="danger-button" onClick={blockUser}>Block</button></div>
      {<div className="contact-card"><b>{selected.buyer_id === user.id ? "Seller’s contact details" : "Buyer’s contact details"}</b>{otherContact?.phone&&<a href={`tel:${otherContact.phone}`}>Phone: {otherContact.phone}</a>}{otherContact?.whatsapp&&<a href={`https://wa.me/${otherContact.whatsapp.replace(/\D/g,"")}`} target="_blank" rel="noreferrer">WhatsApp: {otherContact.whatsapp}</a>}{otherContact?.contact_email&&<a href={`mailto:${otherContact.contact_email}`}>Email: {otherContact.contact_email}</a>}{!otherContact&&<span>This person has not shared contact details yet.</span>}</div>}
      {showContactEditor&&<form className="contact-editor" onSubmit={saveContact}><input placeholder="Phone number" value={myContact.phone||""} onChange={e=>setMyContact(v=>({...v,phone:e.target.value}))}/><input placeholder="WhatsApp number (with country code)" value={myContact.whatsapp||""} onChange={e=>setMyContact(v=>({...v,whatsapp:e.target.value}))}/><input type="email" placeholder="Contact email" value={myContact.contact_email||""} onChange={e=>setMyContact(v=>({...v,contact_email:e.target.value}))}/><button className="primary-button">Save contact details</button></form>}
    </div><div className="chat-messages" aria-live="polite">{messages.length===0?<p className="messages-muted">Say hello and start the conversation.</p>:messages.map(m=><div key={m.id} className={m.sender_id===user.id?"chat-bubble mine":"chat-bubble"}>
      {m.image_url&&m.signedImage&&<a href={m.signedImage} target="_blank" rel="noreferrer"><img className="chat-photo" src={m.signedImage} alt="Shared chat attachment"/></a>}
      {m.body&&m.body!=="📷 Photo"&&<p>{m.body}</p>}<time>{new Date(m.created_at).toLocaleString([],{dateStyle:"short",timeStyle:"short"})}{m.sender_id===user.id?(m.read_at?" · Seen":" · Sent"):""}</time>
    </div>)}</div><form className="chat-compose" onSubmit={sendMessage}>
      <label className="chat-photo-picker" title="Attach photo">＋<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/></label>
      <input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4000} placeholder={blocked?"Messaging blocked":"Write a message…"} aria-label="Write a message" disabled={blocked}/>
      <button className="primary-button" type="submit" disabled={sending||blocked||(!draft.trim()&&!photo)}>{sending?"Sending…":"Send"}</button>
    </form>{photo&&<p className="messages-muted">Photo selected: {photo.name} <button onClick={()=>setPhoto(null)} type="button">Remove</button></p>}</>:<div className="messages-empty"><span>💬</span><h3>Your conversations</h3><p>Select a conversation or contact a seller from a listing.</p></div>}</section></div>
    {error&&<p className="messages-error" role="alert">{error}</p>}
  </section></div>;
}
