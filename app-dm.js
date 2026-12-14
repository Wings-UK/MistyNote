
// ── Rebuild chat composer to Snap-style bar (MP · input · voice · emoji · gallery) ──
function rebuildChatComposer(force) {
  const bar = document.getElementById('chat-input-bar');
  if (!bar) return;
  // Bump version so deploy always rewires the live DOM (fixes stuck gallery mode)
  if (!force && bar.dataset.composerV4 === '1') {
    // still re-sync send state
    if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
    return;
  }
  bar.dataset.composerV4 = '1';
  delete bar.dataset.composerV3;

  const tray = document.getElementById('chat-extras-tray');
  if (tray) tray.style.display = 'none';

  let row = bar.querySelector('.chat-input-bar-row');
  if (!row) {
    row = document.createElement('div');
    row.className = 'chat-input-bar-row';
    bar.appendChild(row);
  }

  row.innerHTML = [
    '<button type="button" class="chat-mp-fab" id="chat-mp-fab" aria-label="Send MP">',
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">',
    '<path d="M12 2v20M7 7h7.5a3.5 3.5 0 010 7H9a3.5 3.5 0 000 7h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '</svg></button>',
    '<div class="chat-input-wrap" id="chat-input-wrap">',
    '<textarea id="chat-input-field" class="chat-input-field" placeholder="Send a chat" rows="1"></textarea>',
    '<button type="button" class="chat-voice-btn" id="chat-voice-btn" aria-label="Voice note">',
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">',
    '<rect x="4" y="8" width="2.2" height="8" rx="1.1" fill="currentColor"/>',
    '<rect x="8.5" y="5" width="2.2" height="14" rx="1.1" fill="currentColor"/>',
    '<rect x="13" y="7" width="2.2" height="10" rx="1.1" fill="currentColor"/>',
    '<rect x="17.5" y="9" width="2.2" height="6" rx="1.1" fill="currentColor"/>',
    '</svg></button></div>',
    '<button type="button" class="chat-side-btn" id="dm-emoji-btn" aria-label="Emoji">',
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    '</svg></button>',
    '<button type="button" class="chat-side-btn chat-action-btn" id="chat-action-btn" data-mode="gallery" aria-label="Gallery">',
    '<span class="chat-action-icon chat-action-gallery" aria-hidden="true">',
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '<rect x="3" y="5" width="14" height="14" rx="2"/><path d="M7 19h12a2 2 0 002-2V7"/>',
    '<circle cx="9" cy="10" r="1.5" fill="currentColor" stroke="none"/><path d="M7 15l3-3 2 2 3-4 3 5"/>',
    '</svg></span>',
    '<span class="chat-action-icon chat-action-send" aria-hidden="true">',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    '</span></button>',
    '<input type="file" id="chat-media-input" accept="image/*,video/*" style="display:none">'
  ].join('');

  // Wire events in JS (reliable; no stale inline handlers)
  const field = document.getElementById('chat-input-field');
  const actionBtn = document.getElementById('chat-action-btn');
  const mediaInput = document.getElementById('chat-media-input');
  const emojiBtn = document.getElementById('dm-emoji-btn');
  const voiceBtn = document.getElementById('chat-voice-btn');
  const mpBtn = document.getElementById('chat-mp-fab');

  if (field) {
    field._typingWired = false;
    field.addEventListener('input', function() {
      if (typeof chatInputResize === 'function') chatInputResize(field);
      syncChatActionBtn();
    });
    field.addEventListener('keydown', function(e) {
      if (typeof chatInputKeydown === 'function') chatInputKeydown(e);
    });
    if (typeof wireChatTyping === 'function') wireChatTyping();
  }

  if (actionBtn) {
    actionBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      chatActionBtnTap();
    });
  }
  if (mediaInput) {
    mediaInput.addEventListener('change', function() {
      if (typeof chatImageSelected === 'function') chatImageSelected(mediaInput);
    });
  }
  if (emojiBtn) {
    emojiBtn.addEventListener('click', function(e) {
      e.preventDefault();
      openStickerPicker('dm');
    });
  }
  if (voiceBtn) {
    voiceBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (typeof chatRecordVoice === 'function') chatRecordVoice();
    });
  }
  if (mpBtn) {
    mpBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (typeof chatSendMP === 'function') chatSendMP();
    });
  }

  syncChatActionBtn();
}

function chatActionBtnTap() {
  try {
    const field = document.getElementById('chat-input-field');
    const hasText = !!(field && String(field.value || '').trim());
    const hasMedia = !!(typeof chatPendingImage !== 'undefined' && chatPendingImage);
    if (hasText || hasMedia) {
      syncChatActionBtn();
      chatSend();
      return;
    }
    const btn = document.getElementById('chat-action-btn');
    if (btn && btn.dataset.mode === 'send') {
      chatSend();
      return;
    }
    const input = document.getElementById('chat-media-input');
    if (input) { input.multiple = true; input.click(); }
  } catch (err) {
    console.error('[chatActionBtnTap]', err);
    if (typeof showToast === 'function') showToast('Send failed — try again');
  }
}

/** Gallery ↔ Send: text or pending image → send mode; else gallery */
function syncChatActionBtn() {
  const input = document.getElementById('chat-input-field');
  const btn = document.getElementById('chat-action-btn');
  if (!btn) return;
  const hasText = !!(input && String(input.value || '').trim());
  const hasMedia = !!(typeof chatPendingImage !== 'undefined' && chatPendingImage);
  const sendMode = hasText || hasMedia;
  btn.dataset.mode = sendMode ? 'send' : 'gallery';
  btn.classList.toggle('is-send', sendMode);
  btn.setAttribute('aria-label', sendMode ? 'Send' : 'Gallery');
}
function syncChatSendBtn() { syncChatActionBtn(); }


/* ═══════════════════════════════════════════
   MISTYNOTE — app-dm.js
   Messaging, conversations, typing indicators,
   online status, DM gift modal (Send MP)
   Requires: app-core.js, app-wallet.js
═══════════════════════════════════════════ */
// ══════════════════════════════════════════
// MESSAGING
// ══════════════════════════════════════════
// ── State ──
let activeChatId       = null;  // current conversation id
let activeChatUserId   = null;  // the other user's id
let activeChatUser     = null;  // the other user's profile object
let msgRealtimeSub     = null;  // realtime subscription
let msgTypingTimer     = null;
let msgInboxLoaded     = false;
let chatPendingImage   = null;

/* ── Paid chat (Option 1: free until creator replies; per conversation) ── */
let paidChatState = {
  hostEnabled: false,
  engaged: false,
  hostId: null,
  rates: { text: 0.01, photo: 0.05, voice: 0.10, video: 0.20 },
  confirmed: false, // fan confirmed first paid send this session
};

function paidChatFeeForType(type) {
  const t = String(type || 'text').toLowerCase();
  const r = paidChatState.rates || {};
  if (t === 'image' || t === 'photo') return Number(r.photo || 0.05);
  if (t === 'voice' || t === 'audio') return Number(r.voice || 0.10);
  if (t === 'video') return Number(r.video || 0.20);
  return Number(r.text || 0.01);
}

function paidChatReset() {
  paidChatState.hostEnabled = false;
  paidChatState.engaged = false;
  paidChatState.hostId = null;
  paidChatState.confirmed = false;
  const b = document.getElementById('paid-chat-banner');
  if (b) b.remove();
}

async function paidChatLoadState(convId, otherUserId) {
  paidChatReset();
  if (!convId || !otherUserId || !currentUser) return;
  // If I am the host, no fan banner (I earn, I don't pay)
  try {
    const { data, error } = await supabase.rpc('paid_chat_state', {
      p_conversation_id: convId,
      p_other_user_id: otherUserId,
    });
    if (error) {
      console.warn('[paid-chat] state', error);
      return;
    }
    const st = data || {};
    paidChatState.hostEnabled = !!st.host_enabled;
    paidChatState.engaged = !!st.engaged;
    paidChatState.hostId = otherUserId;
    if (st.rates) paidChatState.rates = Object.assign({}, paidChatState.rates, st.rates);
    paidChatRenderBanner();
  } catch (e) {
    console.warn('[paid-chat] state', e);
  }
}

function paidChatRenderBanner() {
  const page = document.getElementById('page-chat');
  if (!page) return;
  let b = document.getElementById('paid-chat-banner');
  if (!paidChatState.hostEnabled || (currentUser && paidChatState.hostId === currentUser.id)) {
    if (b) b.remove();
    return;
  }
  if (!b) {
    b = document.createElement('div');
    b.id = 'paid-chat-banner';
    b.className = 'paid-chat-banner';
    const header = page.querySelector('.chat-header, .page-header, #chat-header') || page.firstElementChild;
    if (header && header.parentNode) header.parentNode.insertBefore(b, header.nextSibling);
    else page.insertBefore(b, page.firstChild);
  }
  const r = paidChatState.rates;
  if (!paidChatState.engaged) {
    b.className = 'paid-chat-banner free';
    b.innerHTML = '<span class="pcb-title">Paid chat · Free until they reply</span>' +
      '<span class="pcb-sub">After they reply: Text ' + r.text + ' · Photo ' + r.photo + ' · Voice ' + r.voice + ' · Video ' + r.video + ' MP</span>';
  } else {
    b.className = 'paid-chat-banner active';
    b.innerHTML = '<span class="pcb-title">Paid chat active</span>' +
      '<span class="pcb-sub">Text ' + r.text + ' · Photo ' + r.photo + ' · Voice ' + r.voice + ' · Video ' + r.video + ' MP per send</span>';
  }
}

/** Returns true if OK to send; false if blocked. Charges when required. */
async function paidChatEnsureCharge(msgType) {
  if (!paidChatState.hostEnabled || !paidChatState.hostId) return true;
  if (!currentUser || paidChatState.hostId === currentUser.id) return true;
  if (!paidChatState.engaged) return true; // Option 1: free until reply

  const fee = paidChatFeeForType(msgType);
  if (!paidChatState.confirmed) {
    const ok = confirm('This chat is paid. Sending costs ' + fee + ' MP. Continue?');
    if (!ok) return false;
    paidChatState.confirmed = true;
  }

  const clientRef = 'pcs-' + (activeChatId || '') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  try {
    const { data, error } = await supabase.rpc('paid_chat_charge_send', {
      p_conversation_id: activeChatId,
      p_host_id: paidChatState.hostId,
      p_msg_type: msgType,
      p_client_ref: clientRef,
    });
    if (error) {
      const msg = (error.message || '') + '';
      if (msg.indexOf('INSUFFICIENT') >= 0) {
        showToast('Not enough MP · Top up to send');
      } else {
        showToast(error.message || 'Could not charge');
      }
      return false;
    }
    if (data && data.charged) {
      if (typeof syncWalletBalance === 'function') try { syncWalletBalance(); } catch (e) {}
      // subtle
      try { showToast('−' + Number(data.amount).toFixed(2) + ' MP'); } catch (e) {}
    }
    return true;
  } catch (e) {
    const msg = (e && e.message) || '';
    if (String(msg).indexOf('INSUFFICIENT') >= 0) showToast('Not enough MP · Top up to send');
    else showToast('Could not charge');
    return false;
  }
}

async function paidChatMarkMyEngagement() {
  // I am the host and I just sent → mark engaged for fans
  if (!activeChatId || !currentUser) return;
  try {
    const me = currentProfile || {};
    const active = (typeof isVerificationActive === 'function')
      ? isVerificationActive(me)
      : !!(me.is_verified && me.verified_until && new Date(me.verified_until) > new Date());
    if (!me.paid_chat_enabled || !active) return;
    await supabase.rpc('paid_chat_mark_engagement', {
      p_conversation_id: activeChatId,
      p_host_id: currentUser.id,
    });
  } catch (e) {
    console.warn('[paid-chat] mark engagement', e);
  }
}

async function paidChatUnlockMessage(msgId) {
  if (!msgId) return;
  try {
    const { data, error } = await supabase.rpc('paid_chat_unlock_media', { p_message_id: msgId });
    if (error) {
      if (String(error.message || '').indexOf('INSUFFICIENT') >= 0) showToast('Not enough MP');
      else showToast(error.message || 'Unlock failed');
      return;
    }
    if (typeof syncWalletBalance === 'function') try { syncWalletBalance(); } catch (e) {}
    showToast('Unlocked');
    // Reload message row UI
    const row = document.querySelector('.chat-msg-row[data-msg-id="' + msgId + '"]');
    if (row) {
      row.querySelectorAll('.paid-lock-overlay').forEach(function(el) { el.remove(); });
      row.classList.remove('media-locked');
      const img = row.querySelector('.chat-bubble-img, .chat-photo-grid img, video');
      if (img) img.style.filter = '';
      const play = row.querySelector('.vn-play');
      if (play) play.removeAttribute('disabled');
    }
  } catch (e) {
    showToast('Unlock failed');
  }
}
window.paidChatUnlockMessage = paidChatUnlockMessage;

  // { file, dataUrl } — MUST exist before chatSend
let chatReplyTo        = null;  // { id, senderName, content, mediaUrl }
let chatEditTarget     = null;  // { id, originalContent } — text edit in progress
// ── Helpers ──
function msgTimeSince(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000;
  if (diff < 60)      return 'now';
  if (diff < 3600)    return Math.floor(diff / 60) + 'm';
  if (diff < 86400)   return Math.floor(diff / 3600) + 'h';
  if (diff < 604800)  return Math.floor(diff / 86400) + 'd';
  return new Date(iso).toLocaleDateString('en-GB', { day:'numeric', month:'short' });
}
function msgFormatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
}
// ── Get or create conversation between current user and another user ──
async function getOrCreateConversation(otherUserId) {
  return msgGetOrCreateConversation(otherUserId);
}
async function msgGetOrCreateConversation(otherUserId) {
  if (!currentUser) return null;
  // Check if conversation already exists between these two users
  const { data: myConvs } = await supabase
    .from('conversation_participants')
    .select('conversation_id')
    .eq('user_id', currentUser.id);
  if (myConvs?.length) {
    const myConvIds = myConvs.map(r => r.conversation_id);
    const { data: sharedConvs } = await supabase
      .from('conversation_participants')
      .select('conversation_id')
      .eq('user_id', otherUserId)
      .in('conversation_id', myConvIds);
    if (sharedConvs?.length) {
      return sharedConvs[0].conversation_id;
    }
  }
  // Create conversation — insert with created_by so RLS can validate
  const { data: conv, error: convErr } = await supabase
    .from('conversations')
    .insert({ created_by: currentUser.id })
    .select('id')
    .single();
  if (convErr) {
    console.error('Conv create error:', convErr.message, convErr.code);
    return null;
  }
  if (!conv) return null;
  // Insert self as participant
  const { error: p1Err } = await supabase
    .from('conversation_participants')
    .insert({ conversation_id: conv.id, user_id: currentUser.id });
  if (p1Err) {
    console.error('Participant 1 error:', p1Err.message);
    return null;
  }
  // Insert other participant
  const { error: p2Err } = await supabase
    .from('conversation_participants')
    .insert({ conversation_id: conv.id, user_id: otherUserId });
  if (p2Err) {
    console.error('Participant 2 error:', p2Err.message);
    // Still return conv — other user joins when they open
  }
  return conv.id;
}
// ── Update the DM notification dot on the feed header ──
function updateDmDot(totalUnread) {
  const dot = document.getElementById('dm-dot');
  if (!dot) return;
  if (totalUnread > 0) {
    dot.style.display = 'flex';
    dot.textContent   = totalUnread > 9 ? '9+' : String(totalUnread);
  } else {
    dot.style.display = 'none';
    dot.textContent   = '';
  }
}

// ── Check unread DMs on startup — runs as soon as user is authenticated ──
// This mirrors how app-notif.js shows its badge immediately on load,
// without requiring the user to open the inbox first.
async function checkUnreadDmsOnStartup() {
  if (!currentUser) return;
  try {
    // Get conversation IDs I'm in
    const { data: myParts } = await supabase
      .from('conversation_participants')
      .select('conversation_id, last_read_at')
      .eq('user_id', currentUser.id);
    if (!myParts?.length) return;

    const convIds = myParts.map(r => r.conversation_id);
    const readMap = {};
    myParts.forEach(r => { readMap[r.conversation_id] = r.last_read_at; });

    // Count messages sent by others after my last_read_at
    const { data: unreadMsgs } = await supabase
      .from('messages')
      .select('conversation_id, created_at')
      .in('conversation_id', convIds)
      .neq('sender_id', currentUser.id)
      .is('deleted_at', null);

    let total = 0;
    (unreadMsgs || []).forEach(m => {
      const readAt = readMap[m.conversation_id];
      if (!readAt || new Date(m.created_at) > new Date(readAt)) total++;
    });

    updateDmDot(total);

    // Also subscribe to new incoming messages so the dot updates in real-time
    // even if the user never opens the inbox
    supabase
      .channel('dm-dot-realtime')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=in.(${convIds.join(',')})`,
      }, payload => {
        if (payload.new?.sender_id === currentUser.id) return;
        const dot = document.getElementById('dm-dot');
        const current = parseInt(dot?.textContent) || 0;
        updateDmDot(current + 1);
      })
      .subscribe();
  } catch (e) {
    console.warn('[DM] startup unread check failed:', e);
  }
}

// Fire as soon as Supabase is ready and user is authenticated
window.addEventListener('supabase-ready', () => {
  // Wait briefly for currentUser to be set by app-core.js auth flow
  const tryCheck = (attempts = 0) => {
    if (window.currentUser) {
      checkUnreadDmsOnStartup();
    } else if (attempts < 20) {
      setTimeout(() => tryCheck(attempts + 1), 300);
    }
  };
  tryCheck();
});
// ── Open DM from anywhere in the app ──
async function openDM(userId) {
  if (!currentUser) { showToast('Sign in to send messages'); return; }
  if (userId === currentUser.id) { showToast("You can't message yourself"); return; }
  // Own account restricted?
  if (typeof isAccountRestricted === 'function' && isAccountRestricted(typeof currentProfile !== 'undefined' ? currentProfile : null)) {
    showToast('Your account is restricted');
    return;
  }
  const { data: user } = await supabase
    .from('users')
    .select('id,username,avatar,bio,location,is_suspended,suspended_until,suspension_reason,is_deactivated')
    .eq('id', userId)
    .maybeSingle();
  if (!user) { showToast('User not found'); return; }
  if (typeof isAccountRestricted === 'function' && isAccountRestricted(user)) {
    showToast(typeof accountRestrictionMessage === 'function' ? accountRestrictionMessage(user) : 'This account is restricted');
    return;
  }
  const convId = await msgGetOrCreateConversation(userId);
  if (!convId) { showToast('Could not open chat'); return; }
  openChat(convId, user);
}
// ── Open messages inbox (from feed header DM button) ──
function openMessagesInbox() {
  msgInboxLoaded = false; // always refresh list for live unread/previews
  slideTo('messages', () => {
    loadMessages();
  });
}
// ── Load inbox ──
async function loadMessages() {
  if (!currentUser) return;
  if (msgInboxLoaded) return;
  msgInboxLoaded = true;
  const list  = document.getElementById('msg-inbox-list');
  const empty = document.getElementById('msg-inbox-empty');
  if (!list) return;
  list.innerHTML = '<div class="chat-loading"><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div></div>';
  // Get conversations I'm part of
  const { data: myParts } = await supabase
    .from('conversation_participants')
    .select('conversation_id, last_read_at')
    .eq('user_id', currentUser.id);
  if (!myParts?.length) {
    list.innerHTML = '';
    if (empty) empty.style.display = 'block';
    return;
  }
  const convIds = myParts.map(r => r.conversation_id);
  const readMap = {};
  myParts.forEach(r => readMap[r.conversation_id] = r.last_read_at);
  // Get conversations with last message info
  const { data: convs } = await supabase
    .from('conversations')
    .select('id, last_message, last_message_at, last_message_type, updated_at')
    .in('id', convIds)
    .order('updated_at', { ascending: false });
  if (!convs?.length) {
    list.innerHTML = '';
    if (empty) empty.style.display = 'block';
    return;
  }
  // Get other participants for each conversation
  const { data: allParts } = await supabase
    .from('conversation_participants')
    .select('conversation_id, user_id, user:users(id,username,avatar,location,is_verified,verified_until)')
    .in('conversation_id', convIds)
    .neq('user_id', currentUser.id);
  const partMap = {};
  (allParts || []).forEach(p => { partMap[p.conversation_id] = p.user; });
  // Count unread messages — only messages after my last_read_at
  const { data: unreadMsgs } = await supabase
    .from('messages')
    .select('conversation_id, created_at')
    .in('conversation_id', convIds)
    .neq('sender_id', currentUser.id)
    .is('deleted_at', null);
  const unreadMap = {};
  (unreadMsgs || []).forEach(m => {
    const readAt = readMap[m.conversation_id];
    if (!readAt || new Date(m.created_at) > new Date(readAt)) {
      unreadMap[m.conversation_id] = (unreadMap[m.conversation_id] || 0) + 1;
    }
  });
  // Update the DM dot on the feed header
  const totalUnread = Object.values(unreadMap).reduce((a, b) => a + b, 0);
  updateDmDot(totalUnread);
  list.innerHTML = '';
  if (empty) empty.style.display = 'none';
  // Subscribe to real-time inbox updates
  subscribeToInbox(convIds);
  convs.forEach(conv => {
    const otherUser = partMap[conv.id];
    if (!otherUser) return;
    const unread  = unreadMap[conv.id] || 0;
    const preview = conv.last_message || 'Start a conversation';
    const timeStr = conv.last_message_at ? msgTimeSince(conv.last_message_at) : '';
    const row = document.createElement('div');
    row.className = 'msg-conv-row';
    row.dataset.convId = conv.id;
    // Active indicator: green dot if last message within 5 minutes
    const lastMsgMs = conv.last_message_at ? Date.now() - new Date(conv.last_message_at).getTime() : Infinity;
    const isActive  = lastMsgMs < 5 * 60 * 1000;   // 5 min
    const isRecent  = lastMsgMs < 60 * 60 * 1000;   // 1 hour
    if (unread) row.classList.add('has-unread');
    const statusLine = unread
      ? ('New · ' + (timeStr || 'now'))
      : (isActive ? 'Active now' : (preview ? escHtml(preview.slice(0, 42)) : 'Tap to chat'));
    row.innerHTML = `
      <div class="msg-conv-av-wrap">
        <img class="msg-conv-av" src="${otherUser.avatar||''}" onerror="this.style.background='var(--bg3)';this.removeAttribute('src')" alt="">
        ${isActive ? '<span class="msg-conv-online-dot"></span>' : ''}
      </div>
      <div class="msg-conv-body">
        <div class="msg-conv-name-row">
          <span class="msg-conv-name">${escHtml(otherUser.username||'')}</span>${typeof verifiedBadgeHtml==='function'?verifiedBadgeHtml(otherUser,14):''}
        </div>
        <div class="msg-conv-preview-row">
          <span class="msg-conv-preview${unread ? ' unread' : ''}">${statusLine}</span>
          ${unread ? `<div class="msg-conv-unread-badge">${unread > 9 ? '9+' : unread}</div>` : ''}
        </div>
      </div>
      <div class="msg-conv-action" aria-hidden="true">
        ${unread
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg><span>Open</span>'
          : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>'}
      </div>`;
    row.addEventListener('click', () => openChat(conv.id, otherUser));
    list.appendChild(row);
  });
  // Check message requests
  const { data: requests } = await supabase
    .from('message_requests')
    .select('id')
    .eq('to_user_id', currentUser.id)
    .eq('status', 'pending');
  if (requests?.length) {
    const banner = document.getElementById('msg-requests-banner');
    const badge  = document.getElementById('msg-requests-badge');
    const text   = document.getElementById('msg-requests-count-text');
    if (banner) banner.style.display = 'flex';
    if (badge)  badge.textContent = requests.length;
    if (text)   text.textContent  = `${requests.length} ${requests.length === 1 ? 'person wants' : 'people want'} to chat`;
  }
}

async function loadChatUserStatus(userId) {
  // Optional: refresh topbar location / last-seen. Safe no-op if users table lacks fields.
  if (!userId) return;
  try {
    const { data } = await supabase
      .from('users')
      .select('location,username,is_verified,verified_until,avatar')
      .eq('id', userId)
      .maybeSingle();
    if (data && !isCurrentlyTyping) {
      const statusEl = document.getElementById('chat-topbar-status');
      if (statusEl) statusEl.textContent = data.location || 'MistyNote';
    }
  } catch (e) {}
}

// ── Open a chat ──
// ── Push chat input above keyboard using visualViewport ──
// Approach: only shrink the messages area, never touch the page height/transform.
(function initChatKeyboardFix() {
  if (!window.visualViewport) return;
  let _lastKeyboardH = 0;
  function scrollToBottom(msgsEl) {
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function onViewportChange() {
    const page   = document.getElementById('page-chat');
    const msgsEl = document.getElementById('chat-messages');
    if (!page || !page.classList.contains('active') || !msgsEl) return;
    const vv        = window.visualViewport;
    const fullH     = window.innerHeight;
    const visibleH  = vv.height + vv.offsetTop;
    const keyboardH = Math.max(0, fullH - visibleH);
    // Shrink messages area so input bar rises above keyboard
    // Always keep ≥20px between last message and input bar
    msgsEl.style.paddingBottom = (keyboardH > 0 ? keyboardH + 20 : 20) + 'px';
    // Scroll to bottom immediately and again after animation completes
    scrollToBottom(msgsEl);
    if (keyboardH !== _lastKeyboardH) {
      setTimeout(() => scrollToBottom(msgsEl), 150);
    }
    _lastKeyboardH = keyboardH;
  }
  window.visualViewport.addEventListener('resize',  onViewportChange, { passive: true });
  window.visualViewport.addEventListener('scroll',  onViewportChange, { passive: true });
})();
// ══════════════════════════════════════════
// ONLINE STATUS + TYPING INDICATORS
// ══════════════════════════════════════════
let presenceChannel = null;
let typingTimeout   = null;
let lastSeenInterval = null;
let isCurrentlyTyping = false;
// ── Chat status helpers (typing only) ──
// Restore status to location or MistyNote after typing stops
function restoreChatStatus() {
  const location = activeChatUser?.location || '';
  updateChatStatus(location || 'MistyNote');
}
// ── Update chat topbar status ──
function ensureChatTypingWaves() {
  let el = document.getElementById('chat-typing-waves');
  if (el) return el;
  const bar = document.getElementById('chat-input-bar');
  if (!bar) return null;
  el = document.createElement('div');
  el.id = 'chat-typing-waves';
  el.className = 'chat-typing-waves';
  el.setAttribute('aria-hidden', 'true');
  // Two curly sea paths — red & purple, opposite animation phase via CSS
  el.innerHTML =
    '<svg viewBox="0 0 320 22" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="chat-wave-path red" d="M0 11 C40 4, 80 18, 120 11 S200 4, 240 11 S300 18, 320 11"/>' +
      '<path class="chat-wave-path purple" d="M0 11 C40 18, 80 4, 120 11 S200 18, 240 11 S300 4, 320 11"/>' +
    '</svg>';
  bar.insertBefore(el, bar.firstChild);
  return el;
}
function setChatTypingWaves(on) {
  const el = ensureChatTypingWaves();
  if (!el) return;
  el.classList.toggle('active', !!on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
}
function updateChatStatus(text, typing = false) {
  const statusEl = document.getElementById('chat-topbar-status');
  const onlineDot = document.getElementById('chat-topbar-online');
  // Waves above input = typing signal (no "typing..." text)
  setChatTypingWaves(!!typing);
  if (statusEl) {
    if (typing) {
      // Keep name area calm — optional soft label
      statusEl.textContent = text || (activeChatUser?.location || 'MistyNote');
      statusEl.className = 'chat-topbar-status';
    } else {
      statusEl.textContent = text;
      statusEl.className = 'chat-topbar-status';
    }
  }
  if (onlineDot) onlineDot.style.display = 'none';
}
// ── Load other user's online status ──
// ── Subscribe to typing broadcasts only ──
function subscribeToPresence(convId) {
  if (presenceChannel) {
    supabase.removeChannel(presenceChannel);
    presenceChannel = null;
  }
  presenceChannel = supabase.channel(`typing:${convId}`);
  presenceChannel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload || payload.user_id === currentUser?.id) return;
      if (payload.isTyping) {
        updateChatStatus('typing...', true, true);
        setInboxTyping(convId, true);
        clearTimeout(window._typingClearTimer);
        window._typingClearTimer = setTimeout(() => {
          restoreChatStatus();
          setInboxTyping(convId, false);
        }, 4000);
      } else {
        clearTimeout(window._typingClearTimer);
        restoreChatStatus();
        setInboxTyping(convId, false);
      }
    })
    .subscribe();
}
// ── Broadcast typing state via broadcast ──
async function broadcastTyping(isTyping) {
  if (!presenceChannel || isCurrentlyTyping === isTyping) return;
  isCurrentlyTyping = isTyping;
  presenceChannel.send({
    type: 'broadcast',
    event: 'typing',
    payload: { user_id: currentUser.id, isTyping }
  }).catch(() => {});
}
// ── Wire typing detection to chat input ──
function wireChatTyping() {
  const input = document.getElementById('chat-input-field');
  if (!input || input._typingWired) return;
  input._typingWired = true;
  const syncSend = () => {
    const btn = document.querySelector('.chat-send-btn, #chat-send-btn');
    if (!btn) return;
    const has = (input.value || '').trim().length > 0 || !!chatPendingImage;
    btn.classList.toggle('ready', has);
  };
  input.addEventListener('input', () => {
    syncSend();
    // Send typing=true on every keystroke
    if (!isCurrentlyTyping) {
      broadcastTyping(true);
    } else {
      // Already typing — just re-send to keep it alive
      presenceChannel?.send({
        type: 'broadcast',
        event: 'typing',
        payload: { user_id: currentUser.id, isTyping: true }
      }).catch(() => {});
    }
    // Reset the stop timer on every keystroke
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => broadcastTyping(false), 3000);
  });
  input.addEventListener('blur', () => {
    clearTimeout(typingTimeout);
    broadcastTyping(false);
  });
}
// ── Stop presence when leaving chat ──
function stopPresence() {
  clearTimeout(typingTimeout);
  isCurrentlyTyping = false;
  if (typeof setChatTypingWaves === 'function') setChatTypingWaves(false);
  if (presenceChannel) {
    presenceChannel.untrack().catch(() => {});
    supabase.removeChannel(presenceChannel);
    presenceChannel = null;
  }
  const input = document.getElementById('chat-input-field');
  if (input) input._typingWired = false;
}
function openChat(convId, otherUser) {
  activeChatId     = convId;
  activeChatUserId = otherUser.id;
  activeChatUser   = otherUser;
  try { rebuildChatComposer(true); } catch (e) {}
  // Set topbar
  const nameEl   = document.getElementById('chat-topbar-name');
  const statusEl = document.getElementById('chat-topbar-status');
  const avEl     = document.getElementById('chat-topbar-av');
  if (nameEl) {
    const _bn = (typeof verifiedBadgeHtml === 'function') ? verifiedBadgeHtml(otherUser, 14) : '';
    nameEl.innerHTML = escHtml(otherUser.username || '') + _bn;
  }
  const locationText = otherUser.location || 'MistyNote';
  if (statusEl) { statusEl.textContent = locationText; statusEl.className = 'chat-topbar-status'; }
  if (avEl) {
    if (otherUser.avatar) {
      avEl.innerHTML = `<img src="${otherUser.avatar}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" onerror="this.parentElement.style.background='var(--bg3)'">`;
    } else {
      avEl.style.background = 'var(--accent-soft)';
      avEl.innerHTML = '';
    }
  }
  // Clear and slide in
  const msgsEl = document.getElementById('chat-messages');
  if (msgsEl) msgsEl.innerHTML = '<div class="chat-loading"><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div></div>';
  // Clear badge immediately from inbox row
  const inboxBadge = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"] .msg-conv-unread-badge`);
  if (inboxBadge) inboxBadge.remove();
  const inboxPreview = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"] .msg-conv-preview`);
  if (inboxPreview) inboxPreview.classList.remove('unread');
  slideTo('chat', async () => {
    await loadChatMessages(convId);
    try { await paidChatLoadState(convId, activeChatUserId); } catch (e) {}
    subscribeToChat(convId);
    markConvRead(convId);
    subscribeToPresence(convId);
    wireChatTyping();
    // Poll other user's status every 15s (optional helper)
    clearInterval(window._statusPollInterval);
    window._statusPollInterval = setInterval(() => {
      if (activeChatUserId && !isCurrentlyTyping && typeof loadChatUserStatus === 'function') {
        try { loadChatUserStatus(activeChatUserId); } catch (e) {}
      }
    }, 15000);
  });
}
// ── Close chat ──
function closeChat() {
  stopPresence();
  if (msgRealtimeSub) {
    supabase.removeChannel(msgRealtimeSub);
    msgRealtimeSub = null;
  }
  try { paidChatReset(); } catch (e) {}
  activeChatId = null;
  activeChatUser = null;
  // Force inbox to reload with fresh unread counts
  msgInboxLoaded = false;
  const el = document.getElementById('page-chat');
  if (el) el.classList.remove('active');
  slideStack.pop();
  // If returning to messages inbox, keep nav hidden
  const returningTo = slideStack[slideStack.length - 1];
  if (returningTo === 'messages') {
    document.getElementById('page-messages')?.classList.add('active');
  } else {
    // Returning all the way back — restore nav
    document.getElementById('bottom-nav').style.display = '';
    const backTo = lastMainPage || 'feed';
    document.getElementById('page-' + backTo)?.classList.add('active');
    document.querySelectorAll('.nav-btn[data-page]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.page === backTo);
    });
  }
}
// ── Close messages inbox (back button) ──
function closeMessagesInbox() {
  msgInboxLoaded = false;
  const el = document.getElementById('page-messages');
  if (el) el.classList.remove('active');
  slideStack.pop();
  // Restore nav and main page
  document.getElementById('bottom-nav').style.display = '';
  const backTo = lastMainPage || 'feed';
  document.getElementById('page-' + backTo)?.classList.add('active');
  document.querySelectorAll('.nav-btn[data-page]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === backTo);
  });
}
// ── Load messages for a conversation ──
async function loadChatMessages(convId) {
  const msgsEl = document.getElementById('chat-messages');
  if (!msgsEl) return;
  chatLastServerAt = null;
  const { data: messages, error } = await supabase
    .from('messages')
    .select(`id, type, content, media_url, media_duration, is_locked, unlock_price,
             cash_amount, cash_currency, cash_note, cash_status,
             product_id, offer_amount, offer_status,
             order_status, reply_to_id, created_at, sender_id, status, deleted_at, edited_at,
             sender:users!sender_id(id, username, avatar, is_verified, verified_until)`)
    .eq('conversation_id', convId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) {
    msgsEl.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text3)">Could not load messages</div>';
    return;
  }
  // Mark media the current user already unlocked
  try {
    const lockedIds = (messages || []).filter(function(m) { return m && m.is_locked && m.id; }).map(function(m) { return m.id; });
    if (lockedIds.length && currentUser) {
      const { data: unlocks } = await supabase
        .from('message_unlocks')
        .select('message_id')
        .eq('user_id', currentUser.id)
        .in('message_id', lockedIds);
      const set = new Set((unlocks || []).map(function(u) { return u.message_id; }));
      (messages || []).forEach(function(m) {
        if (m && set.has(m.id)) { m.is_locked = false; m._unlocked = true; }
      });
    }
  } catch (e) { console.warn('[paid-chat] unlocks', e); }

  msgsEl.innerHTML = '';
  if (!messages?.length) {
    msgsEl.innerHTML =
      '<div class="chat-empty-state" id="chat-empty-state">' +
        '<div class="chat-empty-icon" aria-hidden="true">💬</div>' +
        '<div class="chat-empty-title">No messages yet</div>' +
        '<div class="chat-empty-sub">Say hello or send MP — your conversation starts here.</div>' +
      '</div>';
    return;
  }
  // Reverse so oldest is at top, newest at bottom
  const ordered = [...messages].reverse();
  chatLastServerAt = null;
  ordered.forEach(function(m) {
    if (m.sender_id !== currentUser?.id && m.created_at && (!chatLastServerAt || m.created_at > chatLastServerAt)) chatLastServerAt = m.created_at;
  });
  let lastDate = null;
  let lastSenderId = null;
  ordered.forEach((msg, idx) => {
    const msgDate = new Date(msg.created_at).toDateString();
    if (msgDate !== lastDate) {
      const divider = document.createElement('div');
      divider.className = 'chat-date-divider';
      const today = new Date().toDateString();
      const yesterday = new Date(Date.now() - 86400000).toDateString();
      divider.innerHTML = `<span>${msgDate === today ? 'Today' : msgDate === yesterday ? 'Yesterday' : new Date(msg.created_at).toLocaleDateString('en-GB', {day:'numeric',month:'short'})}</span>`;
      msgsEl.appendChild(divider);
      lastDate = msgDate;
    }
    const el = buildMessageEl(msg, lastSenderId);
    if (el) chatClearEmptyState(); msgsEl.appendChild(el);
    if (!msg.deleted_at) lastSenderId = msg.sender_id;
    else lastSenderId = null;
  });
  msgsEl.scrollTop = msgsEl.scrollHeight;
  assignClusterClasses(msgsEl);
  chatHydrateReactions(msgsEl);
  subscribeChatReactions(convId);
}
// ── Assign cluster classes for bubble shaping ──
function assignClusterClasses(container) {
  const rows = Array.from(container.querySelectorAll('.chat-msg-row'));
  rows.forEach((row, i) => {
    const sender = row.classList.contains('sent') ? 'sent' : 'recv';
    const prevSame = i > 0 && rows[i-1].classList.contains(sender);
    const nextSame = i < rows.length-1 && rows[i+1].classList.contains(sender);
    row.classList.remove('cluster-top','cluster-mid','cluster-bot','cluster-only');
    if (!prevSame && !nextSame) row.classList.add('cluster-only');
    else if (!prevSame && nextSame) row.classList.add('cluster-top');
    else if (prevSame && nextSame)  row.classList.add('cluster-mid');
    else if (prevSame && !nextSame) row.classList.add('cluster-bot');
  });
}
// ── Voice notes: download once, then play from the local copy (no mid-play stalls) ──
const _voiceBlobCache = new Map();   // remote url -> local blob: url
const _voiceLoading   = new Set();
const _voiceQueue     = [];
let   _voiceActiveDl  = 0;
function chatCacheVoiceBlob(remoteUrl, blob) {
  try {
    if (!remoteUrl || !blob || _voiceBlobCache.has(remoteUrl)) return;
    _voiceBlobCache.set(remoteUrl, URL.createObjectURL(blob));
    if (_voiceBlobCache.size > 60) { // keep memory bounded
      const oldest = _voiceBlobCache.keys().next().value;
      try { URL.revokeObjectURL(_voiceBlobCache.get(oldest)); } catch (e) {}
      _voiceBlobCache.delete(oldest);
    }
  } catch (e) {}
}
function chatPreloadVoice(url) {
  if (!url || !/^https?:/i.test(url)) return;
  if (_voiceBlobCache.has(url) || _voiceLoading.has(url)) return;
  _voiceLoading.add(url);
  _voiceQueue.push(url);
  chatVoiceDrain();
}
function chatVoiceDrain() {
  while (_voiceActiveDl < 2 && _voiceQueue.length) {
    const url = _voiceQueue.shift();
    _voiceActiveDl++;
    fetch(url, { mode: 'cors' })
      .then(function(r) { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
      .then(function(b) { chatCacheVoiceBlob(url, b); })
      .catch(function() { /* silently fall back to streaming */ })
      .then(function() { _voiceLoading.delete(url); _voiceActiveDl--; chatVoiceDrain(); });
  }
}
// ── Send-state helpers (sending = faded, sent = normal, failed = pale then gone) ──
const CHAT_NOT_SENT_MSG = 'Not sent: your network connection is bad';
function chatSendFailMsg(err) {
  const m = (err && err.message) ? String(err.message) : '';
  if (!m || /fetch|network|load failed|timeout|offline|abort/i.test(m)) return CHAT_NOT_SENT_MSG;
  return 'Not sent: please try again';
}
function chatMarkSending(row) {
  if (row && row.classList) row.classList.add('msg-sending');
}
function chatMarkSent(row) {
  if (!row || !row.classList) return;
  row.classList.remove('msg-sending');
}
/** After insert: swap optimistic tmp- id for the real server id so Edit/Delete/React work immediately */
function chatPromoteTempRow(row, realId, extra) {
  if (!row || !realId) return;
  const oldId = row.dataset.msgId || '';
  const rid = String(realId);
  row.dataset.msgId = rid;
  if (row._chatMsg) {
    row._chatMsg.id = rid;
    if (extra) {
      if (extra.created_at) row._chatMsg.created_at = extra.created_at;
      if (extra.type) row._chatMsg.type = extra.type;
    }
  }
  try {
    if (typeof _chatMsgCache !== 'undefined' && _chatMsgCache) {
      if (oldId) _chatMsgCache.delete(String(oldId));
      if (row._chatMsg) _chatMsgCache.set(rid, row._chatMsg);
    }
  } catch (e) {}
}
function chatMarkFailed(row, message) {
  try { showToast(message || CHAT_NOT_SENT_MSG); } catch (e) {}
  if (!row || !row.classList || !row.parentNode) return;
  row.classList.remove('msg-sending');
  row.style.setProperty('--msg-h', row.offsetHeight + 'px');
  row.classList.add('msg-failed');
  setTimeout(function() { if (row.parentNode) row.remove(); }, 1150);
}
// Multi-photo messages in reply previews and the highlight: show the first photo
// plus a square "+N" tile, so 8-10 photos never blow up the preview.
function chatCollapsePhotosForReply(root) {
  if (!root) return;
  root.querySelectorAll('.chat-photo-grid').forEach(function(grid) {
    const imgs = grid.querySelectorAll('.chat-bubble-img');
    if (imgs.length < 2 || grid.classList.contains('reply-collapsed')) return;
    const extra = imgs.length - 1;
    for (let i = 1; i < imgs.length; i++) imgs[i].remove();
    grid.classList.remove('two', 'many');
    grid.classList.add('one', 'reply-collapsed');
    const more = document.createElement('div');
    more.className = 'chat-photo-more';
    more.textContent = '+' + extra;
    more.setAttribute('aria-label', extra + ' more photo' + (extra === 1 ? '' : 's'));
    grid.appendChild(more);
  });
}
// ── Reply preview card inside a reply message ──
function chatBuildReplyEmbed(msg) {
  const replyId = String(msg.reply_to_id);
  const embed = document.createElement('div');
  embed.className = 'chat-reply-embed';
  embed.dataset.replyId = replyId;

  function fill(orig) {
    embed.innerHTML = '';
    const r = (orig && !orig.deleted_at) ? buildMessageEl(orig, null, { embed: true }) : null;
    const card = r && r.firstElementChild;
    if (!card) {
      embed.classList.add('is-missing');
      embed.innerHTML = '<div class="chat-reply-embed-missing">Original message unavailable</div>';
      return;
    }
    embed.classList.remove('is-missing');
    const origSent = orig.sender_id === currentUser?.id;
    embed.classList.toggle('orig-sent', origSent);
    embed.classList.toggle('orig-recv', !origSent);
    // Inert copy: no duplicate ids, no inline handlers (tap = jump to original)
    card.querySelectorAll('[id]').forEach(function(el) { el.removeAttribute('id'); });
    card.querySelectorAll('[onclick]').forEach(function(el) { el.removeAttribute('onclick'); });
    chatCollapsePhotosForReply(card);
    embed.appendChild(card);
  }

  const cached = msg.reply_to || _chatMsgCache.get(replyId);
  if (cached) {
    fill(cached);
  } else {
    embed.innerHTML = '<div class="chat-reply-embed-missing">Loading…</div>';
    supabase.from('messages')
      .select('id, type, content, media_url, media_duration, is_locked, unlock_price, created_at, sender_id, deleted_at, sender:users!sender_id(id, username, avatar, is_verified, verified_until)')
      .eq('id', replyId)
      .maybeSingle()
      .then(function(res) {
        if (res && res.data) _chatMsgCache.set(replyId, res.data);
        fill(res && res.data);
      })
      .catch(function() { fill(null); });
  }

  embed.addEventListener('click', function(e) {
    e.stopPropagation();
    const row = embed.closest('.chat-msg-row');
    // Ignore the click that follows a long-press (popup just opened)
    if (row && row._lpAt && Date.now() - row._lpAt < 900) return;
    chatJumpToMessage(replyId);
  });
  return embed;
}

function chatJumpToMessage(id) {
  const msgsEl = document.getElementById('chat-messages');
  const target = msgsEl && msgsEl.querySelector('.chat-msg-row[data-msg-id="' + String(id).replace(/"/g, '') + '"]');
  if (!target) { showToast('Original message not available'); return; }
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.remove('chat-msg-flash');
  void target.offsetWidth; // restart animation
  target.classList.add('chat-msg-flash');
  setTimeout(function() { target.classList.remove('chat-msg-flash'); }, 1600);
}

// ── Build a message element ──
const _chatMsgCache = new Map(); // id -> message object (used to render reply previews)

// ══════════════════════════════════════════
// MESSAGE REACTIONS (1 per user per message)
// ══════════════════════════════════════════
const _chatReactionsByMsg = new Map(); // msgId -> [{emoji, user_id, username?}]
let _chatReactionSub = null;

function chatReactionHaptic() {
  try {
    if (navigator.vibrate) navigator.vibrate(12);
  } catch (e) {}
}

function chatAggregateReactions(list) {
  const map = new Map(); // emoji -> { emoji, count, mine, users: [] }
  (list || []).forEach(function(r) {
    if (!r || !r.emoji) return;
    const key = r.emoji;
    let g = map.get(key);
    if (!g) {
      g = { emoji: key, count: 0, mine: false, users: [] };
      map.set(key, g);
    }
    g.count += 1;
    g.users.push(r.user_id);
    if (currentUser && r.user_id === currentUser.id) g.mine = true;
  });
  return Array.from(map.values()).sort(function(a, b) {
    if (b.count !== a.count) return b.count - a.count;
    return a.emoji.localeCompare(b.emoji);
  });
}

function chatBuildReactionPill(msgId, list) {
  const wrap = document.createElement('div');
  wrap.className = 'chat-reaction-bar';
  wrap.dataset.msgId = msgId || '';
  const groups = chatAggregateReactions(list);
  if (!groups.length) {
    wrap.hidden = true;
    return wrap;
  }
  wrap.hidden = false;
  const show = groups.slice(0, 3);
  const extra = groups.length - show.length;
  show.forEach(function(g) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chat-reaction-pill' + (g.mine ? ' is-mine' : '');
    btn.dataset.emoji = g.emoji;
    btn.setAttribute('aria-label', g.emoji + ' ' + g.count);
    btn.innerHTML =
      '<span class="chat-reaction-emoji">' + g.emoji + '</span>' +
      (g.count > 1 ? '<span class="chat-reaction-count">' + g.count + '</span>' : '');
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      chatToggleReaction(msgId, g.emoji);
    });
    wrap.appendChild(btn);
  });
  if (extra > 0) {
    const more = document.createElement('span');
    more.className = 'chat-reaction-more-count';
    more.textContent = '+' + extra;
    wrap.appendChild(more);
  }
  return wrap;
}

function chatApplyReactionsToRow(row, msgId, list) {
  if (!row) return;
  _chatReactionsByMsg.set(String(msgId), list || []);
  let bar = row.querySelector(':scope > .chat-reaction-bar');
  const fresh = chatBuildReactionPill(msgId, list);
  if (bar) bar.replaceWith(fresh);
  else row.appendChild(fresh);
  row.classList.toggle('has-reactions', !fresh.hidden);
}

async function chatFetchReactions(msgIds) {
  if (!msgIds || !msgIds.length) return {};
  const ids = msgIds.map(String).filter(function(id) {
    return id && id.indexOf('tmp-') !== 0;
  });
  if (!ids.length) return {};
  try {
    const { data, error } = await supabase
      .from('message_reactions')
      .select('message_id, user_id, emoji, created_at')
      .in('message_id', ids);
    if (error) {
      console.warn('[reactions] fetch', error);
      return {};
    }
    const by = {};
    (data || []).forEach(function(r) {
      const mid = String(r.message_id);
      if (!by[mid]) by[mid] = [];
      by[mid].push(r);
    });
    return by;
  } catch (e) {
    console.warn('[reactions] fetch', e);
    return {};
  }
}

async function chatHydrateReactions(container) {
  if (!container) return;
  const rows = Array.from(container.querySelectorAll('.chat-msg-row[data-msg-id]'));
  const ids = rows.map(function(r) { return r.dataset.msgId; }).filter(Boolean);
  const by = await chatFetchReactions(ids);
  rows.forEach(function(row) {
    const id = row.dataset.msgId;
    if (!id) return;
    chatApplyReactionsToRow(row, id, by[id] || []);
  });
}

async function chatToggleReaction(msgId, emoji) {
  if (!currentUser || !msgId || !emoji) return;
  if (String(msgId).indexOf('tmp-') === 0) {
    showToast('Wait until the message sends');
    return;
  }
  chatReactionHaptic();
  const mid = String(msgId);
  const list = (_chatReactionsByMsg.get(mid) || []).slice();
  const mineIdx = list.findIndex(function(r) {
    return r.user_id === currentUser.id;
  });
  const mine = mineIdx >= 0 ? list[mineIdx] : null;

  // Optimistic
  if (mine && mine.emoji === emoji) {
    list.splice(mineIdx, 1);
  } else if (mine) {
    list[mineIdx] = { message_id: mid, user_id: currentUser.id, emoji: emoji };
  } else {
    list.push({ message_id: mid, user_id: currentUser.id, emoji: emoji });
  }
  const row = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]');
  chatApplyReactionsToRow(row, mid, list);
  const pill = row && row.querySelector('.chat-reaction-pill[data-emoji="' + emoji + '"]');
  if (pill) {
    pill.classList.remove('pop');
    void pill.offsetWidth;
    pill.classList.add('pop');
  }

  try {
    if (mine && mine.emoji === emoji) {
      const { error } = await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', mid)
        .eq('user_id', currentUser.id);
      if (error) throw error;
    } else if (mine) {
      const { error } = await supabase
        .from('message_reactions')
        .update({ emoji: emoji })
        .eq('message_id', mid)
        .eq('user_id', currentUser.id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('message_reactions')
        .insert({ message_id: mid, user_id: currentUser.id, emoji: emoji });
      if (error) throw error;
    }
  } catch (err) {
    console.warn('[reactions] save', err);
    showToast(err.message || 'Could not save reaction');
    // Re-fetch truth
    const by = await chatFetchReactions([mid]);
    chatApplyReactionsToRow(row, mid, by[mid] || []);
  }
}

function chatPickReaction(msgId, emoji) {
  closeMsgPopup();
  chatToggleReaction(msgId, emoji);
}

function subscribeChatReactions(convId) {
  try {
    if (_chatReactionSub) {
      supabase.removeChannel(_chatReactionSub);
      _chatReactionSub = null;
    }
  } catch (e) {}
  if (!convId) return;
  _chatReactionSub = supabase
    .channel('msg-reactions-' + convId)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'message_reactions',
    }, function(payload) {
      const row = payload.new || payload.old;
      if (!row || !row.message_id) return;
      const mid = String(row.message_id);
      const el = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]');
      if (!el) return;
      chatFetchReactions([mid]).then(function(by) {
        chatApplyReactionsToRow(el, mid, by[mid] || []);
      });
    })
    .subscribe();
}


function buildDeletedMessageEl(msg) {
  const isMine = msg && currentUser && msg.sender_id === currentUser.id;
  const name = (msg && msg.sender && msg.sender.username)
    || (activeChatUser && activeChatUser.username)
    || 'Someone';
  const text = isMine ? 'You deleted a message' : (name + ' deleted a message');
  const el = document.createElement('div');
  el.className = 'chat-date-divider chat-deleted-divider';
  el.dataset.msgId = (msg && msg.id) ? String(msg.id) : '';
  el.innerHTML = '<span>' + escHtml(text) + '</span>';
  return el;
}


function applyPaidMediaLock(row, msg, isSent) {
  if (!row || !msg || isSent) return;
  if (!msg.is_locked) return;
  // already unlocked? (client may set msg._unlocked)
  if (msg._unlocked) return;
  const price = Number(msg.unlock_price != null ? msg.unlock_price : (
    msg.type === 'video' ? 0.20 : (msg.type === 'voice' || msg.type === 'audio' ? 0.10 : 0.05)
  ));
  row.classList.add('media-locked');
  const bubble = row.querySelector('.chat-bubble, .chat-bubble-voice, .vn-player');
  if (!bubble) return;
  // blur media
  bubble.querySelectorAll('img, video').forEach(function(el) {
    el.style.filter = 'blur(14px)';
    el.style.pointerEvents = 'none';
  });
  const play = bubble.querySelector('.vn-play');
  if (play) {
    play.setAttribute('disabled', 'true');
    play.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      paidChatUnlockMessage(msg.id);
    };
  }
  if (bubble.querySelector('.paid-lock-overlay')) return;
  const ov = document.createElement('button');
  ov.type = 'button';
  ov.className = 'paid-lock-overlay';
  ov.innerHTML = '<span class="plo-icon">🔒</span><span class="plo-text">Unlock · ' + price.toFixed(2) + ' MP</span>';
  ov.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    paidChatUnlockMessage(msg.id);
  });
  bubble.style.position = 'relative';
  bubble.appendChild(ov);
}


function chatClearEmptyState() {
  const empty = document.getElementById('chat-empty-state');
  if (empty) empty.remove();
}

function buildMessageEl(msg, prevSenderId, opts) {
  if (!msg) return null;
  opts = opts || {};
  if (msg.deleted_at) {
    if (opts.embed) return null;
    return buildDeletedMessageEl(msg);
  }
  if (msg.id && !opts.embed) _chatMsgCache.set(String(msg.id), msg);
  const isSent = msg.sender_id === currentUser?.id;
  // A reply always shows its own Name/ME + time on top, like a fresh message
  const isReply = !!msg.reply_to_id && !opts.embed;
  const isNewSender = isReply || !prevSenderId || prevSenderId !== msg.sender_id;
  const row = document.createElement('div');
  row.className = `chat-msg-row ${isSent ? 'sent' : 'recv'}${isNewSender ? ' new-sender' : ' same-sender'}`;
  row.dataset.msgId = msg.id || '';
  row.dataset.senderId = msg.sender_id || '';

  const timeStr = msg.created_at ? msgFormatTime(msg.created_at) : '';
  const editedMark = msg.edited_at ? ' <span class="chat-edited-mark">· edited</span>' : '';
  const label = isSent ? 'ME' : (msg.sender?.username || activeChatUser?.username || 'Them');

  const labelRow = document.createElement('div');
  labelRow.className = 'chat-msg-label-row';
  labelRow.innerHTML = `<span class="chat-msg-label">${escHtml(label)}</span><span class="chat-msg-time">${timeStr}${editedMark}</span>`;

  const type = msg.type || 'text';
  const content = msg.content || '';
  const timeHtml = ''; // time in label row

  // Reply preview card is built below (chatBuildReplyEmbed)
  const replyQuoteHtml = '';

  const bubble = document.createElement('div');

  // Voice BEFORE image — media_url alone must not force image UI
  if (type === 'voice' || type === 'audio') {
    const vb = buildVoiceBubble(msg, isSent, timeStr);
    if (isNewSender) {
      vb.insertAdjacentHTML('afterbegin',
        '<div class="chat-msg-label-row">' +
          '<span class="chat-msg-label">' + escHtml(label) + '</span>' +
          '<span class="chat-msg-time">' + timeStr + '</span>' +
        '</div>'
      );
    }
    row.appendChild(vb);
    if (!opts.embed) applyChatBubbleWidth(row, vb);
    if (!opts.embed) {
      try { applyPaidMediaLock(row, msg, isSent); } catch (e) {}
      try { attachTapPopup(row, msg); } catch (e) {}
      try { applyPaidMediaLock(row, msg, isSent); } catch (e) {}
      if (msg.id) {
        const rb = chatBuildReactionPill(msg.id, msg._reactions || _chatReactionsByMsg.get(String(msg.id)) || []);
        row.appendChild(rb);
        row.classList.toggle('has-reactions', !rb.hidden);
      }
    }
    return row;
  } else if (type === 'image' || type === 'photo' || (msg.media_url && (type === 'image' || type === 'photo' || (!type || type === 'text') && /\.(jpe?g|png|gif|webp)/i.test(msg.media_url || '')))) {
    // only treat as image when type says so, or URL looks like an image
    let photoUrls = chatParseMediaUrls(msg.media_url || content);
    // Drop dead blob: URLs (only valid during the same session)
    // (but keep them for optimistic in-flight messages, which use local previews)
    const isPendingLocal = String(msg.id || '').indexOf('tmp-img-') === 0;
    photoUrls = photoUrls.filter(function(u) {
      if (!u) return false;
      if (isPendingLocal) return true;
      return !String(u).startsWith('blob:') && !String(u).startsWith('data:');
    });
    bubble.className = 'chat-bubble img-bubble chat-bubble-photos';
    if (!photoUrls.length) {
      bubble.innerHTML = replyQuoteHtml + '<div class="chat-photo-missing">Photo unavailable — send again</div>';
    } else {
      const gridCls = photoUrls.length === 1 ? 'one' : (photoUrls.length === 2 ? 'two' : 'many');
      const caption = (msg.media_url && content) ? content : '';
      bubble.innerHTML = replyQuoteHtml + '<div class="chat-photo-grid ' + gridCls + '">' +
        photoUrls.map(function(u) {
          const safe = escHtml(u);
          return '<img class="chat-bubble-img" src="' + safe + '" alt="photo" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.classList.add(\'broken\');this.alt=\'Failed to load\';">';
        }).join('') +
        '</div>' + (caption ? '<div class="chat-photo-caption">' + escHtml(caption) + '</div>' : '');
    }
  } else if (type === 'video') {
    const vurl = String(msg.media_url || '');
    const pendingVid = String(msg.id || '').indexOf('tmp-vid-') === 0;
    bubble.className = 'chat-bubble img-bubble chat-bubble-photos chat-bubble-video';
    if (!vurl || (!pendingVid && /^(blob:|data:)/i.test(vurl))) {
      bubble.innerHTML = replyQuoteHtml + '<div class="chat-photo-missing">Video unavailable</div>';
    } else {
      const dur = Number(msg.media_duration || 0);
      const poster = msg._poster ? ' poster="' + escHtml(msg._poster) + '"' : '';
      const frag = msg._poster ? '' : '#t=0.1';
      const caption = content || '';
      bubble.innerHTML = replyQuoteHtml +
        '<div class="chat-video-wrap" data-video-url="' + escHtml(vurl) + '">' +
          '<video class="chat-video-el" src="' + escHtml(vurl) + frag + '" preload="metadata" muted playsinline webkit-playsinline' + poster + '></video>' +
          '<span class="chat-video-play" aria-hidden="true"></span>' +
          (dur > 0 ? '<span class="chat-video-dur">' + chatFmtDuration(dur) + '</span>' : '') +
        '</div>' + (caption ? '<div class="chat-photo-caption">' + escHtml(caption) + '</div>' : '');
    }
  } else if (type === 'cash' || type === 'gift' || type === 'mp_gift') {
    const cashEl = buildCashBubble(msg, isSent, timeStr);
    if (isNewSender) {
      cashEl.insertAdjacentHTML('afterbegin',
        '<div class="chat-msg-label-row">' +
          '<span class="chat-msg-label">' + escHtml(label) + '</span>' +
          '<span class="chat-msg-time">' + timeStr + '</span>' +
        '</div>'
      );
    }
    row.appendChild(cashEl);
    if (!opts.embed) {
      try { attachTapPopup(row, msg); } catch (e) {}
    }
    return row;
  } else {
    const text = content;
    // 50px = single emoji only; 20px = emoji-only (no letters), any count; else normal
    const singleEmoji = !isReply && typeof isSingleEmojiOnly === 'function' && isSingleEmojiOnly(text);
    const emojiOnly = !isReply && !singleEmoji && typeof isEmojiOnlyMessage === 'function' && isEmojiOnlyMessage(text);
    if (singleEmoji) {
      bubble.className = 'chat-bubble chat-bubble-emoji';
      bubble.innerHTML = '<span class="chat-emoji-xl">' + text + '</span>';
    } else if (emojiOnly) {
      bubble.className = 'chat-bubble chat-bubble-emoji-sm';
      bubble.innerHTML = '<span class="chat-emoji-md" style="font-size:20px;line-height:1.3;letter-spacing:2px">' + text + '</span>';
    } else {
      // CRITICAL: always set chat-bubble so white card CSS applies
      bubble.className = 'chat-bubble';
      if (typeof linkifyText === 'function') {
        bubble.innerHTML = `${replyQuoteHtml}${linkifyText(text)}`;
      } else {
        bubble.textContent = '';
        if (replyQuoteHtml) bubble.innerHTML = replyQuoteHtml;
        bubble.appendChild(document.createTextNode(text));
      }
    }
  }

  if (isNewSender) {
    bubble.insertAdjacentHTML('afterbegin',
      '<div class="chat-msg-label-row">' +
        '<span class="chat-msg-label">' + escHtml(label) + '</span>' +
        '<span class="chat-msg-time">' + timeStr + '</span>' +
      '</div>'
    );
  }
  // Reply: Name/ME · time on top, then the original card, then the reply text
  if (isReply) {
    const embed = chatBuildReplyEmbed(msg);
    const lbl = bubble.querySelector(':scope > .chat-msg-label-row');
    if (lbl) lbl.after(embed); else bubble.insertBefore(embed, bubble.firstChild);
    bubble.classList.add('chat-bubble-reply', 'chat-bubble-full');
  }
  row.appendChild(bubble);
  if (isReply) {
    row.style.width = '100%';
    row.style.maxWidth = '100%';
    bubble.style.width = '100%';
    bubble.style.maxWidth = '100%';
  } else if (!opts.embed) {
    applyChatBubbleWidth(row, bubble);
  }
  if (!opts.embed) {
    try { applyPaidMediaLock(row, msg, isSent); } catch (e) {}
      try { attachTapPopup(row, msg); } catch (e) {}
    if (msg.id) {
      const rb = chatBuildReactionPill(msg.id, msg._reactions || _chatReactionsByMsg.get(String(msg.id)) || []);
      row.appendChild(rb);
      row.classList.toggle('has-reactions', !rb.hidden);
    }
  }
  return row;
}


async function fetchAndInjectReplyQuote(row, bubbleEl, replyToId, isSent) {
  const { data: orig } = await supabase
    .from('messages')
    .select('id, content, media_url, type, sender_id, sender:users!sender_id(username)')
    .eq('id', replyToId)
    .maybeSingle();
  if (!orig) return;
  const senderName = orig.sender?.username || '…';
  const previewText = orig.type === 'image' ? '📷 Photo' : (orig.type === 'video' ? '🎥 Video' : (orig.content || '').slice(0, 80));
  const mediaUrl = orig.type === 'image' ? orig.media_url : null;
  const quoteHtml = buildReplyQuoteHtml(senderName, previewText, mediaUrl);
  // Prepend inside bubble
  bubbleEl.insertAdjacentHTML('afterbegin', quoteHtml);
}
function buildReplyQuoteHtml(senderName, previewText, mediaUrl) {
  return `
    <div class="chat-reply-quote" onclick="event.stopPropagation()">
      <div class="chat-reply-quote-accent"></div>
      <div class="chat-reply-quote-body">
        <div class="chat-reply-quote-name">${escHtml(senderName)}</div>
        <div class="chat-reply-quote-text">${escHtml(previewText)}</div>
      </div>
      ${mediaUrl ? `<img class="chat-reply-quote-img" src="${escHtml(mediaUrl)}" alt="">` : ''}
    </div>`;
}
// ── Tap-to-popup: attach to bubble element only ──
function attachTapPopup(row, msg) {
  row._chatMsg = msg;
  let longPressTimer = null;
  let didScroll = false;
  let touchStartX = 0;
  let touchStartY = 0;
  const LONG_PRESS_MS = 420;
  let longPressed = false;
  row.addEventListener('touchstart', (e) => {
    didScroll = false;
    longPressed = false;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    const bubble = e.target.closest('.chat-bubble, .chat-product-bubble, .chat-cash-bubble, .chat-order-bubble, .chat-offer-bubble, .chat-voice-bubble, .vn-card, .vn-player, .chat-bubble.img-bubble, .vn-card, .vn-player');
    if (!bubble) return;
    if (e.target.closest('a, button, .chat-reply-quote')) return;
    longPressTimer = setTimeout(() => {
      if (didScroll) return;
      longPressed = true;
      row._lpAt = Date.now();
      if (navigator.vibrate) navigator.vibrate(32);
      showMsgPopup(row, msg, bubble);
    }, LONG_PRESS_MS);
  }, { passive: true });
  row.addEventListener('touchmove', (e) => {
    const dx = Math.abs(e.touches[0].clientX - touchStartX);
    const dy = Math.abs(e.touches[0].clientY - touchStartY);
    if (dx > 6 || dy > 6) {
      didScroll = true;
      clearTimeout(longPressTimer);
    }
  }, { passive: true });
  row.addEventListener('touchend', (e) => {
    clearTimeout(longPressTimer);
    if (didScroll) return;
    // A long press already opened the highlight/popup: don't also open the photo
    if (longPressed) { longPressed = false; if (e.cancelable) e.preventDefault(); return; }
    // Single tap on a video → fullscreen player
    if (msg.type === 'video') {
      const vw = e.target.closest('.chat-video-wrap');
      if (vw) {
        e.preventDefault();
        chatViewVideo(vw.getAttribute('data-video-url'));
        return;
      }
    }
    // Single tap on image → fullscreen viewer (not popup)
    if (msg.type === 'image') {
      const imgEl = e.target.closest('.chat-bubble-img');
      if (imgEl) {
        e.preventDefault();
        // Open the exact photo tapped (media_url may be a JSON list of several photos)
        chatViewImage(imgEl.currentSrc || imgEl.src);
        return;
      }
    }
  }, { passive: false });
  // Desktop fallback: right-click or long mousedown
  row.addEventListener('contextmenu', (e) => {
    const bubble = e.target.closest('.chat-bubble, .chat-product-bubble, .chat-cash-bubble, .chat-order-bubble, .chat-offer-bubble, .chat-voice-bubble, .vn-card, .vn-player');
    if (!bubble) return;
    e.preventDefault();
    showMsgPopup(row, msg, bubble);
  });
}
// Make sure a cloned message card shows ME/Name + time, even when the original
// hid it (same-sender cluster). Used by the highlight float and the reply preview.
// A reply message is shown as a plain message (just its own text) when it is
// highlighted or quoted: drop the embedded original preview and reply styling.
function chatStripReplyEmbed(cloneRow) {
  if (!cloneRow) return;
  cloneRow.querySelectorAll('.chat-reply-embed').forEach(function(el) { el.remove(); });
  cloneRow.querySelectorAll('.chat-bubble-reply').forEach(function(el) {
    el.classList.remove('chat-bubble-reply', 'chat-bubble-full');
  });
  cloneRow.style.width = '';
  cloneRow.style.maxWidth = '';
}
function chatEnsureCloneLabel(cloneRow, srcRow, msgArg) {
  if (!cloneRow) return;
  const msg = msgArg || (srcRow && srcRow._chatMsg) || {};
  const isSent = srcRow ? srcRow.classList.contains('sent') : cloneRow.classList.contains('sent');
  const label = isSent ? 'ME' : ((msg.sender && msg.sender.username) || (typeof activeChatUser !== 'undefined' && activeChatUser && activeChatUser.username) || 'Them');
  const timeStr = msg.created_at ? msgFormatTime(msg.created_at) : '';
  cloneRow.classList.remove('same-sender');
  cloneRow.classList.add('new-sender');
  const target = cloneRow.querySelector('.chat-bubble, .chat-voice-bubble, .vn-card, .chat-product-bubble, .chat-cash-bubble, .chat-order-bubble, .chat-offer-bubble');
  if (!target) return;
  if (target.querySelector(':scope > .chat-msg-label-row')) return;
  target.insertAdjacentHTML('afterbegin',
    '<div class="chat-msg-label-row">' +
      '<span class="chat-msg-label">' + escHtml(label) + '</span>' +
      '<span class="chat-msg-time">' + timeStr + '</span>' +
    '</div>'
  );
}

// ── Delete message (for everyone) ──
function chatConfirmDeleteMessage(msg) {
  if (!msg || !msg.id) return;
  if (String(msg.id).indexOf('tmp-') === 0) {
    showToast('Message still sending');
    return;
  }
  // Only the sender can delete
  if (!currentUser || msg.sender_id !== currentUser.id) {
    showToast('You can only delete your own messages');
    return;
  }
  closeMsgPopup();
  chatShowDeleteDialog(msg);
}

function chatShowDeleteDialog(msg) {
  const existing = document.getElementById('chat-delete-dialog');
  if (existing) existing.remove();

  const wrap = document.createElement('div');
  wrap.id = 'chat-delete-dialog';
  wrap.className = 'chat-delete-overlay';
  wrap.innerHTML =
    '<div class="chat-delete-card" role="dialog" aria-modal="true" aria-labelledby="chat-delete-title">' +
      '<div class="chat-delete-title" id="chat-delete-title">Delete Message?</div>' +
      '<div class="chat-delete-sub">This removes the message for everyone in the chat.</div>' +
      '<button type="button" class="chat-delete-btn primary" id="chat-delete-confirm">Delete Message</button>' +
      '<button type="button" class="chat-delete-btn ghost" id="chat-delete-cancel">Cancel</button>' +
    '</div>';
  document.body.appendChild(wrap);
  requestAnimationFrame(function() { wrap.classList.add('open'); });

  function close() {
    wrap.classList.remove('open');
    setTimeout(function() { wrap.remove(); }, 200);
  }
  wrap.addEventListener('click', function(e) {
    if (e.target === wrap) close();
  });
  wrap.querySelector('#chat-delete-cancel').addEventListener('click', close);
  wrap.querySelector('#chat-delete-confirm').addEventListener('click', function() {
    close();
    chatDeleteMessage(msg);
  });
}

async function chatDeleteMessage(msg) {
  if (!msg || !msg.id || !currentUser) return;
  const mid = String(msg.id);
  const row = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]')
    || document.querySelector('.chat-deleted-divider[data-msg-id="' + mid.replace(/"/g, '') + '"]');

  // Optimistic: swap to deleted placeholder
  const tomb = buildDeletedMessageEl({
    id: mid,
    sender_id: currentUser.id,
    sender: { username: 'You' },
    deleted_at: new Date().toISOString(),
  });
  if (row && row.parentNode) {
    row.replaceWith(tomb);
  }

  try {
    const { error } = await supabase
      .from('messages')
      .update({
        deleted_at: new Date().toISOString(),
        content: '',
        media_url: null,
        type: 'text',
      })
      .eq('id', mid)
      .eq('sender_id', currentUser.id);
    if (error) throw error;
  } catch (err) {
    console.warn('[delete]', err);
    showToast(err.message || 'Could not delete');
    // Reload truth
    if (activeChatId) loadChatMessages(activeChatId);
  }
}

function chatReplaceRowWithDeleted(msg) {
  if (!msg || !msg.id) return;
  const mid = String(msg.id);
  const el = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]')
    || document.querySelector('.chat-deleted-divider[data-msg-id="' + mid.replace(/"/g, '') + '"]');
  if (!el || !el.parentNode) return;
  if (el.classList.contains('chat-deleted-divider')) return;
  const tomb = buildDeletedMessageEl(msg);
  el.replaceWith(tomb);
}


function showMsgPopup(row, msg, bubbleEl) {
  closeMsgPopup();
  const isSent = row.classList.contains('sent');

  // Prefer full message row content (label + bubble) so highlight matches chat
  const snapshotSrc = bubbleEl.closest('.chat-msg-row') || row;

  // 1. Dim backdrop
  const backdrop = document.createElement('div');
  backdrop.className = 'chat-popup-backdrop';
  backdrop.id = 'chat-popup-backdrop';
  document.body.appendChild(backdrop);
  requestAnimationFrame(function() { backdrop.classList.add('visible'); });

  const closeAll = function(e) {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    closeMsgPopup();
  };
  backdrop.addEventListener('click', closeAll);

  // 2. Floating snapshot — fixed: 20px from left, 20px above sheet
  const floatEl = document.createElement('div');
  floatEl.className = 'chat-popup-float-msg';
  floatEl.id = 'chat-popup-float-msg';
  const cloneRow = snapshotSrc.cloneNode(true);
  cloneRow.classList.add('chat-popup-float-clone');
  cloneRow.style.pointerEvents = 'none';
  chatStripReplyEmbed(cloneRow);
  chatCollapsePhotosForReply(cloneRow);
  cloneRow.classList.remove('msg-sending', 'msg-failed');
  // neutralize inline widths from fit-content measurements
  cloneRow.querySelectorAll('.chat-bubble, .vn-card').forEach(function(el) {
    el.style.width = '';
    el.style.maxWidth = '';
    el.style.minWidth = '';
  });
  chatEnsureCloneLabel(cloneRow, snapshotSrc, msg);
  floatEl.appendChild(cloneRow);
  document.body.appendChild(floatEl);
  // Same half-screen / full-width rule as live chat
  const cloneBubble = cloneRow.querySelector('.chat-bubble:not(.chat-bubble-emoji)');
  if (cloneBubble && typeof applyChatBubbleWidth === 'function') {
    applyChatBubbleWidth(cloneRow, cloneBubble);
  }


  // 3. Bottom options sheet (static for now)
  const sheet = document.createElement('div');
  sheet.className = 'chat-msg-action-sheet';
  sheet.id = 'chat-msg-popup';
  sheet.addEventListener('click', function(e) { e.stopPropagation(); });

  // Optional reaction strip (like screenshot)
  const reactions = document.createElement('div');
  reactions.className = 'chat-msg-reactions';
  ['👍','😮','❤️','😂','🔥','👎'].forEach(function(em) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chat-msg-reaction-btn';
    b.textContent = em;
    b.addEventListener('click', function() {
      chatPickReaction(msg.id, em);
    });
    reactions.appendChild(b);
  });
  const moreR = document.createElement('button');
  moreR.type = 'button';
  moreR.className = 'chat-msg-reaction-more';
  moreR.textContent = '+';
  moreR.addEventListener('click', function() {
    // Expand strip slightly with more common emoji
    const extra = ['🙏','😢','😍','👏','💯','😭','😡','🤝'];
    extra.forEach(function(em) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-msg-reaction-btn';
      b.textContent = em;
      b.addEventListener('click', function() { chatPickReaction(msg.id, em); });
      reactions.insertBefore(b, moreR);
    });
    moreR.remove();
  });
  reactions.appendChild(moreR);
  sheet.appendChild(reactions);

  const list = document.createElement('div');
  list.className = 'chat-msg-action-list';

  function addOpt(icon, label, fn) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chat-msg-action-item';
    btn.innerHTML =
      '<span class="chat-msg-action-icon" aria-hidden="true">' + icon + '</span>' +
      '<span class="chat-msg-action-label">' + label + '</span>';
    btn.addEventListener('click', function() {
      closeMsgPopup();
      if (typeof fn === 'function') fn();
      else showToast(label + ' — coming soon');
    });
    list.appendChild(btn);
  }

  // Reply arrow (curved) + pencil for Edit
  const icReply = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 00-4-4H4"/></svg>';
  const icEdit = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
  const icCopy = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
  const icDel  = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>';
  const icFwd  = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 004 4h12"/></svg>';
  const icFlag = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>';

  addOpt(icReply, 'Reply', function() {
    if (typeof chatSetReply === 'function') chatSetReply(msg.id);
    else showToast('Reply — coming soon');
  });
  // Edit: own text messages only (use .sent as source of truth — IDs can mismatch types)
  const liveMsg = (row && row._chatMsg) ? row._chatMsg : msg;
  const uid = (typeof currentUser !== 'undefined' && currentUser && currentUser.id)
    ? String(currentUser.id)
    : (typeof window !== 'undefined' && window.currentUser && window.currentUser.id)
      ? String(window.currentUser.id) : '';
  const senderId = String((liveMsg && liveMsg.sender_id) || row.dataset.senderId || '');
  const msgType = String((liveMsg && liveMsg.type) || msg.type || 'text').toLowerCase();
  const isOwn = !!(row && row.classList.contains('sent')) || (uid && senderId && uid === senderId);
  const isTextish = !msgType || msgType === 'text' || msgType === 'emoji' || msgType === 'null' || msgType === 'undefined';
  const notMedia = !(row && (
    row.querySelector('.chat-bubble-photos, .chat-bubble-video, .chat-bubble-voice, .vn-player, .vn-card')
  ));
  const canEdit = isOwn && isTextish && notMedia
    && !(liveMsg && liveMsg.deleted_at)
    && String((liveMsg && liveMsg.id) || msg.id || '').indexOf('tmp-') !== 0;
  if (canEdit) {
    addOpt(icEdit, 'Edit Message', function() {
      chatStartEdit(liveMsg || msg);
    });
  }
  addOpt(icCopy, 'Copy', function() {
    const t = msg.content || (msg.type === 'voice' ? 'Voice note' : '') || '';
    if (!t) { showToast('Nothing to copy'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function() { showToast('Copied'); }).catch(function() { showToast('Could not copy'); });
    } else showToast('Could not copy');
  });
  addOpt(icDel, 'Delete', function() { chatConfirmDeleteMessage(msg); });
  addOpt(icFwd, 'Forward Message', function() { showToast('Forward — coming soon'); });
  addOpt(icFlag, 'Report', function() { showToast('Report — coming soon'); });

  sheet.appendChild(list);
  document.body.appendChild(sheet);
  // Close the keyboard first (like WhatsApp) so the highlight sits where it does without one.
  try {
    const ae = document.activeElement;
    if (ae && ae !== document.body && (/^(INPUT|TEXTAREA)$/.test(ae.tagName) || ae.isContentEditable)) ae.blur();
  } catch (e) {}
  // Layout against the VISUAL viewport so an open (or closing) keyboard never
  // pushes the sheet and highlight on top of each other. Anchored by bottom edge.
  function layoutPopup() {
    if (!floatEl.isConnected || !sheet.isConnected) return;
    const vv = window.visualViewport;
    const viewH = vv ? vv.height : window.innerHeight;
    const kb = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
    sheet.style.bottom = kb + 'px';
    const sheetH = sheet.offsetHeight; // ignores the slide-in transform
    const gap = 20, minTop = 12;
    const maxFloatH = Math.max(60, viewH - sheetH - gap - minTop);
    floatEl.style.setProperty('left', '20px', 'important');
    floatEl.style.setProperty('top', 'auto', 'important');
    floatEl.style.setProperty('bottom', (kb + sheetH + gap) + 'px', 'important');
    floatEl.style.maxHeight = maxFloatH + 'px';
    floatEl.style.overflow = 'hidden';
  }
  layoutPopup();
  floatEl.classList.add('visible');
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', layoutPopup);
    window.visualViewport.addEventListener('scroll', layoutPopup);
    floatEl._vvCleanup = function() {
      window.visualViewport.removeEventListener('resize', layoutPopup);
      window.visualViewport.removeEventListener('scroll', layoutPopup);
    };
  }
  setTimeout(layoutPopup, 350); // settle after the keyboard animation

  // Start the sheet slide-up on the next frame (transition needs a start state)
  requestAnimationFrame(function() { sheet.classList.add('open'); });
}

function closeMsgPopup() {
  const backdrop = document.getElementById('chat-popup-backdrop');
  if (backdrop) {
    backdrop.classList.remove('visible');
    setTimeout(function() { backdrop.remove(); }, 280);
  }
  const floatEl = document.getElementById('chat-popup-float-msg');
  if (floatEl) {
    if (floatEl._vvCleanup) { try { floatEl._vvCleanup(); } catch (e) {} }
    floatEl.remove();
  }
  const sheet = document.getElementById('chat-msg-popup');
  if (sheet) {
    sheet.classList.remove('open');
    setTimeout(function() { sheet.remove(); }, 220);
  }
}
// ── View full-screen image ──
function chatViewImage(src) {
  const overlay = document.createElement('div');
  overlay.className = 'chat-img-viewer';
  overlay.id = 'chat-img-viewer';
  const img = document.createElement('img');
  img.className = 'chat-img-viewer-img';
  img.referrerPolicy = 'no-referrer'; // same as thumbnails, so R2 accepts it
  img.src = src;
  img.alt = 'Photo';
  img.onclick = (e) => e.stopPropagation();
  const closeBtn = document.createElement('button');
  closeBtn.className = 'chat-img-viewer-close';
  closeBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
  closeBtn.onclick = closeViewer;
  const saveBtn = document.createElement('button');
  saveBtn.className = 'chat-img-viewer-save';
  saveBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg> Save`;
  saveBtn.onclick = () => {
    const a = document.createElement('a');
    a.href = src; a.download = 'photo.jpg'; a.target = '_blank';
    a.click();
  };
  overlay.appendChild(closeBtn);
  overlay.appendChild(img);
  overlay.appendChild(saveBtn);
  overlay.onclick = closeViewer;
  document.body.appendChild(overlay);
  // Trigger animation
  requestAnimationFrame(() => overlay.classList.add('visible'));
  function closeViewer() {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 240);
  }
  // Swipe down to close
  let startY = 0;
  overlay.addEventListener('touchstart', e => { startY = e.touches[0].clientY; }, { passive: true });
  overlay.addEventListener('touchend', e => {
    if (e.changedTouches[0].clientY - startY > 80) closeViewer();
  }, { passive: true });
}
// ── View full-screen video ──
function chatViewVideo(src) {
  if (!src) return;
  const overlay = document.createElement('div');
  overlay.className = 'chat-img-viewer chat-video-viewer';
  const vid = document.createElement('video');
  vid.className = 'chat-img-viewer-img';
  vid.src = src;
  vid.controls = true;
  vid.autoplay = true;
  vid.playsInline = true;
  vid.setAttribute('playsinline', '');
  vid.onclick = function(e) { e.stopPropagation(); };
  const closeBtn = document.createElement('button');
  closeBtn.className = 'chat-img-viewer-close';
  closeBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  closeBtn.onclick = closeViewer;
  overlay.appendChild(closeBtn);
  overlay.appendChild(vid);
  overlay.onclick = closeViewer;
  document.body.appendChild(overlay);
  requestAnimationFrame(function() { overlay.classList.add('visible'); });
  vid.play().catch(function() {});
  function closeViewer() {
    try { vid.pause(); } catch (e) {}
    overlay.classList.remove('visible');
    setTimeout(function() { overlay.remove(); }, 240);
  }
  let startY = 0;
  overlay.addEventListener('touchstart', function(e) { startY = e.touches[0].clientY; }, { passive: true });
  overlay.addEventListener('touchend', function(e) {
    if (e.changedTouches[0].clientY - startY > 80) closeViewer();
  }, { passive: true });
}
// ── Extract first URL from text ──
function extractFirstUrl(text) {
  const match = text.match(/https?:\/\/[^\s]+/);
  return match ? match[0] : null;
}
// ── Linkify text — @mentions, MistyNote profile URLs, external URLs ──

/** Universal linkify: http(s), www., bare domains (e.g. twostrangers.socials), @mentions */
function linkifyText(text) {
  if (text == null || text === '') return '';
  text = String(text);
  // MistyNote profile URLs → @username (pre-escape)
  text = text.replace(
    /https?:\/\/(?:www\.)?mistynote\.[^\s/]+\/profile\/([a-zA-Z0-9_]+)/gi,
    function (_, username) { return '@' + username; }
  );
  var escaped = (typeof escHtml === 'function'
    ? escHtml(text)
    : String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  ).replace(/\r\n|\n|\r/g, '<br>');

  // @mentions
  var result = escaped.replace(
    /@([a-zA-Z0-9_]+)/g,
    function (_, username) {
      return '<span class="mention-link" data-username="' + username +
        '" onclick="event.stopPropagation();event.preventDefault();' +
        'typeof handleMentionTap===\'function\'&&handleMentionTap(\'' + username + '\')">@' +
        username + '</span>';
    }
  );

  // Match URLs without breaking existing HTML tags:
  // 1) protocol  2) www.  3) bare domain.tld(/path)?
  // Negative lookbehind for already-linked content is limited; process via callback carefully.
  var urlRe = /(?:https?:\/\/|www\.)[^\s<]+|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::[0-9]{1,5})?(?:\/[^\s<]*)?/gi;

  result = result.replace(urlRe, function (raw, offset, full) {
    // Skip if this match sits inside an existing tag or href
    var before = full.slice(Math.max(0, offset - 12), offset);
    if (/[<=\/]$/.test(before) || before.indexOf('href=') >= 0) return raw;
    if (/<\/?a\b/i.test(before)) return raw;
    // Skip email local-part (char before is not whitespace/start and is not protocol)
    if (offset > 0 && full[offset - 1] === '@') return raw;
    if (offset > 0 && /[a-z0-9._%+-]/i.test(full[offset - 1]) && !/^(https?:\/\/|www\.)/i.test(raw)) {
      // likely middle of something; still allow if previous is whitespace or punctuation
      var prev = full[offset - 1];
      if (/[a-z0-9_]/i.test(prev)) return raw;
    }

    var trail = '';
    var url = String(raw).replace(/&amp;/g, '&').replace(/&quot;/g, '"');
    // Peel trailing punctuation
    while (/[.,)!?;:\]>'"]+$/.test(url)) {
      trail = url.slice(-1) + trail;
      url = url.slice(0, -1);
    }
    if (!url || url.length < 4) return raw;

    var href = url;
    if (/^www\./i.test(href)) href = 'https://' + href;
    else if (!/^https?:\/\//i.test(href)) href = 'https://' + href;

    try {
      var parsed = new URL(href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return raw;
      // Reject if hostname has no dot (shouldn't happen) or looks numeric-only junk
      if (!parsed.hostname || parsed.hostname.indexOf('.') < 0) return raw;
    } catch (e) {
      return raw;
    }

    var safeHref = href.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    var label = (typeof escHtml === 'function' ? escHtml(url) : url);
    return '<a href="' + safeHref + '" target="_blank" rel="noopener noreferrer nofollow" class="post-link chat-link" onclick="event.stopPropagation();event.preventDefault();window.open(this.href,\'_blank\',\'noopener,noreferrer\')">' +
      label + '</a>' + trail;
  });

  return result;
}
if (typeof window !== 'undefined') window.linkifyText = linkifyText;


// ── Handle @mention tap — look up user and open profile ──
async function handleMentionTap(username) {
  const { data: user } = await supabase
    .from('users').select('id').eq('username', username).maybeSingle();
  if (user?.id) showUserProfile(user.id);
  else showToast('@' + username + ' not found');
}
// ── Fetch OG data via our own Cloudflare Pages Function ──
const ogCache = {};
async function fetchOgPreview(url) {
  if (ogCache[url] !== undefined) return ogCache[url];
  try {
    const res  = await fetch(`/api/og?url=${encodeURIComponent(url)}`);
    if (!res.ok) { ogCache[url] = null; return null; }
    const data = await res.json();
    if (!data || data.error || !data.title) { ogCache[url] = null; return null; }
    ogCache[url] = data;
    return data;
  } catch {
    ogCache[url] = null;
    return null;
  }
}
// ── Build OG preview card for FEED POSTS (X/Twitter style) ──
function buildPostOgCard(og, url) {
  const safeUrl = escHtml(url);
  return `
    <div class="post-og-card" onclick="event.stopPropagation();window.open('${safeUrl}','_blank')">
      ${og.image ? `<div class="post-og-img-wrap"><img class="post-og-img" src="${escHtml(og.image)}" alt="" loading="lazy" onerror="this.closest('.post-og-img-wrap').remove()"></div>` : ''}
      <div class="post-og-body">
        <div class="post-og-domain">${escHtml(og.siteName || og.domain || '')}</div>
        ${og.title ? `<div class="post-og-title">${escHtml(og.title.slice(0, 100))}</div>` : ''}
        ${og.description ? `<div class="post-og-desc">${escHtml(og.description.slice(0, 140))}</div>` : ''}
      </div>
    </div>`;
}
// ── Build OG preview card HTML ──
function buildOgCard(og, url, isSent, timeStr, isUrlOnly) {
  const safeUrl  = escHtml(url);
  const imgHtml  = og.image
    ? `<img class="chat-og-img" src="${escHtml(og.image)}" alt="" loading="lazy" onerror="this.remove()">`
    : '';
  const metaHtml = isUrlOnly && timeStr
    ? `<div class="chat-og-meta">${timeStr}${isSent ? `` : ''}</div>`
    : '';
  return `
    <div class="chat-og-card ${isSent ? 'sent' : 'recv'}" onclick="window.open('${safeUrl}','_blank')">
      ${imgHtml}
      <div class="chat-og-body">
        <div class="chat-og-domain">${escHtml(og.siteName || og.domain)}</div>
        ${og.title       ? `<div class="chat-og-title">${escHtml(og.title.slice(0,80))}</div>` : ''}
        ${og.description ? `<div class="chat-og-desc">${escHtml(og.description.slice(0,120))}</div>` : ''}
        ${metaHtml}
      </div>
    </div>`;
}
function buildCashBubble(msg, isSent, timeStr) {
  var isMP     = (msg.cash_currency === 'MP') || (msg.type === 'gift') || (msg.type === 'mp_gift') || !msg.cash_currency;
  var rawAmt   = Number(msg.cash_amount || 0);
  var amount   = isMP
    ? 'MP ' + rawAmt.toLocaleString('en-NG', { maximumFractionDigits: 4 })
    : '\u20a6' + rawAmt.toLocaleString();
  var ref      = msg.cash_ref || '';
  var shortRef = ref ? String(ref).slice(0, 14) : '';
  var note     = msg.cash_note || msg.content || '';
  var status   = msg.cash_status || 'delivered';
  var statusLabel = status === 'delivered' ? 'Delivered'
    : status === 'held'     ? 'Held in escrow'
    : status === 'released' ? 'Released'
    : status === 'refunded' ? 'Refunded'
    : 'Delivered';
  var title = isSent ? 'You sent' : 'You received';
  var div = document.createElement('div');
  div.className = 'chat-mp-bubble ' + (isSent ? 'sent' : 'recv');
  div.setAttribute('data-msg-type', 'cash');
  div.innerHTML =
    '<div class="chat-mp-inner">' +
      '<div class="chat-mp-top">' +
        '<div class="chat-mp-icon" aria-hidden="true">' +
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="none">' +
            '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</svg>' +
        '</div>' +
        '<div class="chat-mp-label">' + title + '</div>' +
      '</div>' +
      '<div class="chat-mp-amount">' + amount + '</div>' +
      (note ? '<div class="chat-mp-note">' + escHtml(note) + '</div>' : '') +
      '<div class="chat-mp-footer">' +
        '<span class="chat-mp-status">' +
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg> ' +
          statusLabel +
        '</span>' +
        (shortRef ? '<span class="chat-mp-ref" onclick="event.stopPropagation();chatCopyRef(this.dataset.ref)" data-ref="' + escHtml(ref) + '">' + escHtml(shortRef) + '</span>' : '') +
      '</div>' +
    '</div>';
  return div;
}

function chatCopyRef(ref) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(ref).then(function() {
      showToast('Reference copied: ' + ref);
    });
  } else {
    showToast('Ref: ' + ref);
  }
}
function chatShareReceipt(msg) {
  var text = [
    'MistyNote Payment Receipt',
    '\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    'Amount: MP ' + msg.cash_amount,
    msg.cash_note ? 'Note: ' + msg.cash_note : '',
    'Ref: ' + (msg.cash_ref || 'N/A'),
    'Date: ' + new Date(msg.created_at).toLocaleString('en-NG'),
    '\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    'MistyNote · mistynote.pages.dev',
  ].filter(Boolean).join('\n');
  if (navigator.share) {
    navigator.share({ title: 'MistyNote Receipt', text: text }).catch(function() {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(function() {
      showToast('Receipt copied to clipboard');
    });
  }
}
function buildProductBubble(msg, isSent, timeStr) {
  const div = document.createElement('div');
  div.className = 'chat-product-bubble';
  div.onclick = () => showToast('Product page — coming soon');
  div.innerHTML = `
    <div class="chat-product-bubble-img" style="background:var(--bg2);display:flex;align-items:center;justify-content:center;font-size:36px">🛒</div>
    <div class="chat-product-bubble-body">
      <div class="chat-product-bubble-title">Product</div>
      <div style="font-size:10px;color:var(--text3);margin-top:6px;text-align:right">${timeStr}</div>
    </div>`;
  return div;
}
function buildVoiceBubble(msg, isSent, timeStr) {
  const id = String(msg.id || Date.now());
  const waveId = 'wv-' + id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const dur = Number(msg.media_duration || 0);
  const durStr = (typeof _voiceFmt === 'function')
    ? _voiceFmt(dur)
    : (Math.floor(dur / 60) + ':' + String(Math.floor(dur % 60)).padStart(2, '0'));
  const url = String(msg.media_url || '').replace(/"/g, '&quot;');

  // Deterministic waveform heights
  let seed = 11;
  for (let i = 0; i < id.length; i++) seed = (seed * 33 + id.charCodeAt(i)) >>> 0;
  const heights = [];
  for (let i = 0; i < 28; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const envelope = 0.35 + 0.65 * Math.sin((i / 27) * Math.PI);
    heights.push(Math.max(6, Math.round((8 + (seed % 20)) * envelope)));
  }
  const barsHtml = heights.map(function(h) {
    return '<span class="vn-bar" style="height:' + h + 'px"></span>';
  }).join('');

  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble chat-bubble-voice';
  if (msg.media_url) bubble.setAttribute('data-voice-url', msg.media_url);
  try { if (typeof chatPreloadVoice === 'function') chatPreloadVoice(msg.media_url); } catch (e) {}

  bubble.innerHTML =
    '<div class="vn-player" data-voice-url="' + url + '">' +
      '<button type="button" class="vn-play" data-src="' + url + '" data-wave="' + waveId + '" data-dur="' + dur +
        '" onclick="event.stopPropagation();chatPlayVoice(this,\'' + waveId + '\')" aria-label="Play">' +
        '<svg class="vn-ic-play" viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">' +
          '<path fill="currentColor" d="M8 5.2v13.6a.9.9 0 001.35.78l10.4-6.8a.9.9 0 000-1.56L9.35 4.42A.9.9 0 008 5.2z"/>' +
        '</svg>' +
        '<svg class="vn-ic-pause" viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" style="display:none">' +
          '<rect x="6" y="5" width="4.5" height="14" rx="1.2" fill="currentColor"/>' +
          '<rect x="13.5" y="5" width="4.5" height="14" rx="1.2" fill="currentColor"/>' +
        '</svg>' +
      '</button>' +
      '<div class="vn-wave" id="' + waveId + '" aria-hidden="true">' + barsHtml + '</div>' +
      '<button type="button" class="vn-speed" onclick="event.stopPropagation();voiceCycleSpeed(this)" data-speed="1">1×</button>' +
      '<span class="vn-time" data-elapsed data-total="' + durStr + '">' + durStr + '</span>' +
    '</div>';
  return bubble;
}

function voiceCycleSpeed(btn) {
  if (!btn) return;
  const steps = [1, 1.5, 2];
  let cur = parseFloat(btn.dataset.speed || '1');
  let idx = steps.indexOf(cur);
  if (idx < 0) idx = 0;
  idx = (idx + 1) % steps.length;
  const next = steps[idx];
  btn.dataset.speed = String(next);
  btn.textContent = next + 'x';
  if (_voiceAudio) {
    try { _voiceAudio.playbackRate = next; } catch (e) {}
  }
}


function buildOfferBubble(msg, isSent, timeStr) {
  const currency = '₦';
  const amount   = Number(msg.offer_amount || 0).toLocaleString();
  const div = document.createElement('div');
  div.className = 'chat-offer-bubble';
  const isPending = msg.offer_status === 'pending';
  div.innerHTML = `
    <div class="chat-offer-header">
      <div class="chat-offer-label">💬 Price Offer</div>
      <div class="chat-offer-product">Product negotiation</div>
    </div>
    <div class="chat-offer-body">
      <div class="chat-offer-amount-row">
        <span class="chat-offer-currency">${currency}</span>
        <span class="chat-offer-amount">${amount}</span>
      </div>
      ${!isSent && isPending ? `
        <div class="chat-offer-actions">
          <button class="chat-offer-btn chat-offer-accept" onclick="chatRespondOffer('${msg.id}','accepted')">Accept</button>
          <button class="chat-offer-btn chat-offer-counter" onclick="chatRespondOffer('${msg.id}','countered')">Counter</button>
          <button class="chat-offer-btn chat-offer-decline" onclick="chatRespondOffer('${msg.id}','declined')">Decline</button>
        </div>` : `<div style="font-size:12px;color:var(--text3);text-transform:capitalize">${msg.offer_status}</div>`}
      <div style="font-size:10px;color:var(--text3);margin-top:8px;text-align:right">${timeStr}</div>
    </div>`;
  return div;
}
function buildOrderBubble(msg, timeStr) {
  const steps  = ['Confirmed','Packed','Shipped','Delivered'];
  const active = steps.findIndex(s => s.toLowerCase() === (msg.order_status||'').toLowerCase());
  const div = document.createElement('div');
  div.className = 'chat-order-bubble';
  let stepsHtml = '<div class="chat-order-steps">';
  steps.forEach((s, i) => {
    const cls = i < active ? 'done' : i === active ? 'active' : '';
    stepsHtml += `
      <div class="chat-order-step">
        <div class="chat-order-dot ${cls}">${i < active ? '✓' : i === active ? '→' : ''}</div>
        <div class="chat-order-step-label ${cls}">${s}</div>
      </div>`;
    if (i < steps.length - 1) {
      stepsHtml += `<div class="chat-order-line ${i < active ? 'done' : ''}"></div>`;
    }
  });
  stepsHtml += '</div>';
  div.innerHTML = `<div class="chat-order-label">📦 Order Status</div>${stepsHtml}
    <div style="font-size:10px;color:var(--text3);margin-top:10px;text-align:right">${timeStr}</div>`;
  return div;
}
// ── Static demo chat — shows all message types for UI preview ──
function renderStaticDemoChat(msgsEl) {
  const them = activeChatUser?.username || 'them';
  const items = [
    { type: 'date', label: 'Today' },
    { type: 'recv', text: `Hi! 👋 Welcome to MistyNote messaging` },
    { type: 'sent', text: `Hey! This is looking great 🔥` },
    { type: 'recv', text: `Check out this product I have for you` },
    { type: 'product-recv' },
    { type: 'sent-offer' },
    { type: 'recv', text: `Let me think about it...` },
    { type: 'cash-sent' },
    { type: 'order-recv' },
    { type: 'voice-recv' },
    { type: 'sent', text: `Thank you! Will confirm when delivered 🙏` },
    { type: 'recv-reaction', text: `Can't wait! 😊`, reaction: '❤️ 1' },
  ];
  const now = new Date();
  const fmt = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  let lastSender = null;
  items.forEach((item, idx) => {
    if (item.type === 'date') {
      const d = document.createElement('div');
      d.className = 'chat-date-divider';
      d.innerHTML = `<span>${item.label}</span>`;
      msgsEl.appendChild(d);
      lastSender = null;
      return;
    }
    const isSent = item.type.startsWith('sent') || item.type === 'cash-sent';
    const isNewSender = lastSender !== null && (isSent ? 'sent' : 'recv') !== lastSender;
    const timeStr = fmt(new Date(now - (items.length - idx) * 60000));
    if (item.type === 'recv' || item.type === 'sent' || item.type === 'recv-reaction') {
      const row = document.createElement('div');
      row.className = `chat-msg-row ${isSent ? 'sent' : 'recv'}${isNewSender ? ' new-sender' : ''}`;
      const bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      if (item.reaction) {
        bubble.innerHTML = `${escHtml(item.text)}<span class="chat-bubble-meta">${timeStr}</span>`;
        const react = document.createElement('div');
        react.className = 'chat-bubble-reaction';
        react.textContent = item.reaction;
        bubble.appendChild(react);
      } else {
        bubble.innerHTML = `${escHtml(item.text)}<span class="chat-bubble-meta">${timeStr}${isSent ? `` : ''}</span>`;
      }
      row.appendChild(bubble);
      msgsEl.appendChild(row);
    } else if (item.type === 'product-recv') {
      const row = document.createElement('div');
      row.className = `chat-msg-row recv${isNewSender ? ' new-sender' : ''}`;
      const card = document.createElement('div');
      card.className = 'chat-product-bubble';
      card.onclick = () => showToast('Product page — coming soon');
      card.innerHTML = `
        <div class="chat-product-bubble-img" style="background:linear-gradient(135deg,#1a0a10,#3d1525);display:flex;align-items:center;justify-content:center;font-size:40px">👜</div>
        <div class="chat-product-bubble-body">
          <div class="chat-product-bubble-title">Ankara Tote Bag — Handmade Premium</div>
          <div class="chat-product-price-row">
            <span class="chat-product-currency">₦</span>
            <span class="chat-product-price">18,500</span>
            <span style="font-size:11px;color:var(--text3);margin-left:4px">342 sold</span>
          </div>
          <button class="chat-product-btn" onclick="event.stopPropagation();showToast('View product')">View Product</button>
        </div>`;
      row.appendChild(card);
      msgsEl.appendChild(row);
    } else if (item.type === 'sent-offer') {
      const row = document.createElement('div');
      row.className = `chat-msg-row sent${isNewSender ? ' new-sender' : ''}`;
      const card = document.createElement('div');
      card.className = 'chat-offer-bubble';
      card.innerHTML = `
        <div class="chat-offer-header">
          <div class="chat-offer-label">💬 Price Offer</div>
          <div class="chat-offer-product">Ankara Tote Bag</div>
        </div>
        <div class="chat-offer-body">
          <div class="chat-offer-amount-row">
            <span class="chat-offer-currency">₦</span>
            <span class="chat-offer-amount">15,000</span>
          </div>
          <div style="font-size:12px;color:var(--text3);margin-bottom:10px">My offer</div>
          <div class="chat-offer-actions">
            <button class="chat-offer-btn chat-offer-accept" onclick="showToast('Offer accepted ✓')">Accept</button>
            <button class="chat-offer-btn chat-offer-counter" onclick="showToast('Counter sent')">Counter</button>
          </div>
          <div style="font-size:10px;color:rgba(255,255,255,0.4);margin-top:8px;text-align:right">${timeStr}</div>
        </div>`;
      row.appendChild(card);
      msgsEl.appendChild(row);
    } else if (item.type === 'cash-sent') {
      const row = document.createElement('div');
      row.className = `chat-msg-row sent${isNewSender ? ' new-sender' : ''}`;
      const card = document.createElement('div');
      card.className = 'chat-cash-bubble';
      card.onclick = () => showToast('Cash transfer details — coming soon');
      card.innerHTML = `
        <div class="chat-cash-shimmer"></div>
        <div class="chat-cash-inner">
          <div class="chat-cash-label">💸 Cash Sent</div>
          <div class="chat-cash-amount-row">
            <span class="chat-cash-currency">₦</span>
            <span class="chat-cash-amount">15,000</span>
          </div>
          <div class="chat-cash-note">For: Ankara Tote Bag</div>
          <div class="chat-cash-status">
            <div class="chat-cash-status-dot"></div>
            Held in escrow · Awaiting delivery
          </div>
          <div style="font-size:10px;color:rgba(255,184,0,0.5);margin-top:8px;text-align:right">${timeStr}</div>
        </div>`;
      row.appendChild(card);
      msgsEl.appendChild(row);
    } else if (item.type === 'order-recv') {
      const row = document.createElement('div');
      row.className = `chat-msg-row recv${isNewSender ? ' new-sender' : ''}`;
      const card = document.createElement('div');
      card.className = 'chat-order-bubble';
      card.innerHTML = `
        <div class="chat-order-label">📦 Order Status</div>
        <div class="chat-order-steps">
          <div class="chat-order-step"><div class="chat-order-dot done">✓</div><div class="chat-order-step-label done">Confirmed</div></div>
          <div class="chat-order-line done"></div>
          <div class="chat-order-step"><div class="chat-order-dot done">✓</div><div class="chat-order-step-label done">Packed</div></div>
          <div class="chat-order-line done"></div>
          <div class="chat-order-step"><div class="chat-order-dot active">→</div><div class="chat-order-step-label active">Shipped</div></div>
          <div class="chat-order-line"></div>
          <div class="chat-order-step"><div class="chat-order-dot">🏠</div><div class="chat-order-step-label">Delivered</div></div>
        </div>
        <div style="font-size:10px;color:var(--text3);margin-top:10px;text-align:right">${timeStr}</div>`;
      row.appendChild(card);
      msgsEl.appendChild(row);
    } else if (item.type === 'voice-recv') {
      const waveId = 'demo-wave-' + idx;
      const row = document.createElement('div');
      row.className = `chat-msg-row recv${isNewSender ? ' new-sender' : ''}`;
      const bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      bubble.innerHTML = `
        <div class="chat-voice-bubble">
          <button class="chat-voice-play" onclick="chatPlayVoice(this,'${waveId}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><polygon points="5 3 19 12 5 21 5 3" fill="currentColor"/></svg>
          </button>
          <div class="chat-voice-waveform" id="${waveId}"></div>
          <span class="chat-voice-dur">0:12</span>
        </div>
        <div class="chat-bubble-meta" style="float:right;margin-top:4px">${timeStr}</div>`;
      setTimeout(() => {
        const wv = document.getElementById(waveId);
        if (!wv) return;
        const heights = [4,8,14,10,18,12,22,16,20,14,8,18,24,16,12,20,10,16,8,12];
        wv.innerHTML = heights.map(h => `<div class="chat-voice-bar" style="height:${h}px"></div>`).join('');
      }, 50);
      row.appendChild(bubble);
      msgsEl.appendChild(row);
    }
    lastSender = isSent ? 'sent' : 'recv';
  });
  msgsEl.scrollTop = msgsEl.scrollHeight;
}
// ── Send a text message ──
// ── Show "Seen" below last sent message ──
function showSeenIndicator() {
  const msgsEl = document.getElementById('chat-messages');
  if (!msgsEl) return;
  // Remove any existing seen label
  msgsEl.querySelector('.chat-seen-label')?.remove();
  // Find last sent row
  const sentRows = msgsEl.querySelectorAll('.chat-msg-row.sent');
  const lastSent = sentRows[sentRows.length - 1];
  if (!lastSent) return;
  const seen = document.createElement('div');
  seen.className = 'chat-seen-label';
  seen.textContent = 'Seen';
  lastSent.after(seen);
}

// ── Single-emoji auto-send (50px card) ─────────────────────
function _emojiGraphemes(str) {
  const s = String(str || '').trim();
  if (!s) return [];
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].map(p => p.segment);
    }
  } catch (e) {}
  return Array.from(s);
}
function _isEmojiGrapheme(g) {
  if (!g) return false;
  const t = g.trim();
  if (!t) return false;
  try {
    if (/\p{L}|\p{N}/u.test(t)) return false; // any letter/number → not pure emoji
    // Emoji presentation or extended pictographic (covers most keyboard emoji)
    if (/\p{Extended_Pictographic}/u.test(t)) return true;
    if (/\p{Emoji_Presentation}/u.test(t)) return true;
    // Some symbols only count as emoji with FE0F
    if (/\p{Emoji}/u.test(t) && /\uFE0F/.test(t)) return true;
    return false;
  } catch (e) {
    // Very old engines: rough fallback
    return t.length <= 8 && !/[A-Za-z0-9]/.test(t);
  }
}
/** Exactly one emoji (in-app quick send → 50px) */
function isSingleEmojiOnly(str) {
  const parts = _emojiGraphemes(str).filter(g => g.trim().length);
  return parts.length === 1 && _isEmojiGrapheme(parts[0]);
}
/** One or more emojis only — no letters (keyboard → 20px) */
function isEmojiOnlyMessage(str) {
  const s = String(str || '').trim();
  if (!s) return false;
  // Fast reject if Latin letters/digits present
  try {
    if (/\p{L}|\p{N}/u.test(s)) return false;
  } catch (e) {
    if (/[A-Za-z0-9]/.test(s)) return false;
  }
  const parts = _emojiGraphemes(s).filter(g => g.trim().length);
  if (!parts.length) return false;
  return parts.every(_isEmojiGrapheme);
}

/** After paint: short text = hug content; longer than half screen = full width */
function applyChatBubbleWidth(row, bubble) {
  if (!row || !bubble) return;
  if (bubble.classList.contains('chat-bubble-emoji')) return; // 50px emoji stays compact
  if (bubble.classList.contains('chat-bubble-photos')) return; // photo cards hug their 100px thumbnails
  if (bubble.classList.contains('chat-bubble-voice')) return; // voice has fixed min width + full player row
  requestAnimationFrame(function() {
    try {
      const half = Math.floor(window.innerWidth * 0.5);
      // Measure unconstrained
      bubble.style.width = 'fit-content';
      bubble.style.maxWidth = '100%';
      row.style.width = 'auto';
      row.style.maxWidth = '100%';
      const w = bubble.offsetWidth || bubble.scrollWidth;
      if (w >= half) {
        row.style.width = '100%';
        row.style.maxWidth = '100%';
        bubble.style.width = '100%';
        bubble.style.maxWidth = '100%';
        bubble.classList.add('chat-bubble-full');
      } else {
        bubble.classList.remove('chat-bubble-full');
      }
    } catch (e) {}
  });
}

/** Tap from emoji picker: empty field → instant send at 50px; else append to text */
function chatPickEmoji(emoji) {
  if (!emoji) return;
  const field = document.getElementById('chat-input-field');
  const current = (field?.value || '').trim();
  if (!current) {
    // Standalone emoji → send immediately (one emoji only)
    if (field) field.value = emoji;
    chatSend({ forceEmoji: true });
    return;
  }
  // Already typing letters → normal insert
  if (field) {
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    const v = field.value;
    field.value = v.slice(0, start) + emoji + v.slice(end);
    field.focus();
    const pos = start + emoji.length;
    try { field.setSelectionRange(pos, pos); } catch (e) {}
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
}


function chatSetReply(msgId) {
  try { if (typeof chatCancelEdit === 'function') chatCancelEdit(); } catch (e) {}
  const row = document.querySelector('#page-chat .chat-msg-row[data-msg-id="' + msgId + '"]')
           || document.querySelector('.chat-msg-row[data-msg-id="' + msgId + '"]');
  if (!row) return;
  const bubble = row.querySelector('.chat-bubble, .vn-card, .chat-voice-bubble, .chat-product-bubble, .chat-cash-bubble, .chat-order-bubble, .chat-offer-bubble');
  const isSent = row.classList.contains('sent');
  const name = isSent
    ? ((typeof currentProfile !== 'undefined' && currentProfile?.username) || 'You')
    : (activeChatUser?.username || 'them');
  const imgEl = row.querySelector('.chat-bubble-img');
  const isVidMsg = !!row.querySelector('.chat-video-wrap');
  const previewText = imgEl ? '📷 Photo' : (isVidMsg ? '🎥 Video' : ((bubble && bubble.textContent) || '').trim().slice(0, 80));
  const mediaUrl = imgEl ? imgEl.src : null;
  chatReplyTo = { id: msgId, senderName: name, content: previewText, mediaUrl: mediaUrl };

  // Legacy text-only reply bar (if present in the HTML) stays hidden
  const legacy = document.getElementById('chat-reply-bar');
  if (legacy) legacy.style.display = 'none';

  // Snapchat-style: full message card pinned on top of the input bar
  const inputBar = document.getElementById('chat-input-bar');
  if (!inputBar) return;
  const old = document.getElementById('chat-reply-card');
  if (old) old.remove();

  const wrap = document.createElement('div');
  wrap.className = 'chat-reply-card';
  wrap.id = 'chat-reply-card';

  const clone = row.cloneNode(true);
  clone.classList.add('chat-reply-card-clone');
  clone.removeAttribute('data-msg-id');
  clone.removeAttribute('id');
  clone.style.pointerEvents = 'none';
  clone.querySelectorAll('[id]').forEach(function(el) { el.removeAttribute('id'); });
  chatStripReplyEmbed(clone);
  chatCollapsePhotosForReply(clone);
  clone.querySelectorAll('video, audio').forEach(function(m) {
    try { m.pause(); } catch (e) {}
    m.removeAttribute('autoplay');
  });
  clone.querySelectorAll('.chat-bubble, .vn-card').forEach(function(el) {
    el.style.width = '';
    el.style.maxWidth = '';
    el.style.minWidth = '';
  });
  chatEnsureCloneLabel(clone, row, row._chatMsg);
  wrap.appendChild(clone);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'chat-reply-card-close';
  close.setAttribute('aria-label', 'Cancel reply');
  close.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  close.addEventListener('click', function(e) {
    e.stopPropagation();
    chatCancelReply();
  });
  wrap.appendChild(close);

  inputBar.insertBefore(wrap, inputBar.firstChild);

  // Keep the latest messages visible after the composer grows
  const msgs = document.getElementById('chat-messages');
  if (msgs) requestAnimationFrame(function() { msgs.scrollTop = msgs.scrollHeight; });
  document.getElementById('chat-input-field')?.focus();
}

function chatCancelEdit() {
  chatEditTarget = null;
  const bar = document.getElementById('chat-edit-bar');
  if (bar) bar.remove();
  const inputBar = document.getElementById('chat-input-bar');
  if (inputBar) inputBar.classList.remove('is-editing');
  const field = document.getElementById('chat-input-field');
  if (field) {
    field.value = '';
    field.style.height = 'auto';
    field.placeholder = 'Send a chat';
  }
  if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
}

function chatStartEdit(msg) {
  if (!msg || !msg.id) return;
  const uid = currentUser && currentUser.id ? String(currentUser.id)
    : (window.currentUser && window.currentUser.id ? String(window.currentUser.id) : '');
  if (!uid) { showToast('Sign in to edit'); return; }
  // Allow if sender matches OR the row is marked sent (ID type mismatches happen)
  const row = document.querySelector('.chat-msg-row[data-msg-id="' + String(msg.id).replace(/"/g, '') + '"]');
  const isOwn = (msg.sender_id && String(msg.sender_id) === uid)
    || (row && row.classList.contains('sent'));
  if (!isOwn) {
    showToast('You can only edit your own messages');
    return;
  }
  const type = String(msg.type || 'text').toLowerCase();
  if (type && type !== 'text' && type !== 'emoji' && type !== 'null') {
    showToast('Only text messages can be edited');
    return;
  }
  // Cancel reply / pending media if any
  try { if (typeof chatCancelReply === 'function') chatCancelReply(); } catch (e) {}
  try { if (typeof chatCancelImage === 'function') chatCancelImage(); } catch (e) {}
  chatEditTarget = { id: String(msg.id), originalContent: msg.content || '' };

  const inputBar = document.getElementById('chat-input-bar');
  if (inputBar) {
    const old = document.getElementById('chat-edit-bar');
    if (old) old.remove();
    const bar = document.createElement('div');
    bar.id = 'chat-edit-bar';
    bar.className = 'chat-edit-bar';
    bar.innerHTML =
      '<div class="chat-edit-bar-inner">' +
        '<div class="chat-edit-bar-icon" aria-hidden="true">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
        '</div>' +
        '<div class="chat-edit-bar-body">' +
          '<div class="chat-edit-bar-name">Editing message</div>' +
          '<div class="chat-edit-bar-text">' + escHtml((msg.content || '').slice(0, 100)) + '</div>' +
        '</div>' +
        '<button type="button" class="chat-edit-bar-close" aria-label="Cancel edit">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
        '</button>' +
      '</div>';
    bar.querySelector('.chat-edit-bar-close').addEventListener('click', function(e) {
      e.stopPropagation();
      chatCancelEdit();
    });
    inputBar.insertBefore(bar, inputBar.firstChild);
    inputBar.classList.add('is-editing');
  }

  const field = document.getElementById('chat-input-field');
  if (field) {
    field.value = msg.content || '';
    field.placeholder = 'Edit message';
    field.style.height = 'auto';
    if (typeof chatInputResize === 'function') chatInputResize(field);
    field.focus();
    try {
      const len = field.value.length;
      field.setSelectionRange(len, len);
    } catch (e) {}
  }
  if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
  const msgs = document.getElementById('chat-messages');
  if (msgs) requestAnimationFrame(function() { msgs.scrollTop = msgs.scrollHeight; });
}

async function chatSaveEdit(newText) {
  if (!chatEditTarget || !currentUser) return false;
  const mid = chatEditTarget.id;
  const text = String(newText || '').trim();
  if (!text) {
    showToast('Message cannot be empty');
    return true; // handled
  }
  if (text === (chatEditTarget.originalContent || '').trim()) {
    chatCancelEdit();
    return true;
  }

  // Optimistic UI
  const row = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]');
  if (row) {
    const bubble = row.querySelector('.chat-bubble:not(.chat-bubble-voice)');
    if (bubble) {
      // Keep label row if present
      const label = bubble.querySelector(':scope > .chat-msg-label-row');
      const embed = bubble.querySelector(':scope > .chat-reply-embed');
      bubble.className = 'chat-bubble';
      bubble.textContent = '';
      if (label) bubble.appendChild(label);
      if (embed) bubble.appendChild(embed);
      if (typeof linkifyText === 'function') {
        const span = document.createElement('div');
        span.className = 'chat-bubble-text';
        span.innerHTML = linkifyText(text);
        bubble.appendChild(span);
      } else {
        bubble.appendChild(document.createTextNode(text));
      }
      // edited mark on time
      const timeEl = bubble.querySelector('.chat-msg-time') || row.querySelector('.chat-msg-time');
      if (timeEl && !timeEl.querySelector('.chat-edited-mark')) {
        const mark = document.createElement('span');
        mark.className = 'chat-edited-mark';
        mark.textContent = ' · edited';
        timeEl.appendChild(mark);
      }
    }
    if (row._chatMsg) {
      row._chatMsg.content = text;
      row._chatMsg.edited_at = new Date().toISOString();
    }
  }

  const target = chatEditTarget;
  chatCancelEdit();

  try {
    let error = null;
    // Prefer setting edited_at when the column exists
    let r = await supabase
      .from('messages')
      .update({ content: text, edited_at: new Date().toISOString() })
      .eq('id', mid)
      .eq('sender_id', currentUser.id);
    error = r.error;
    if (error && /edited_at/i.test(String(error.message || error.details || ''))) {
      r = await supabase
        .from('messages')
        .update({ content: text })
        .eq('id', mid)
        .eq('sender_id', currentUser.id);
      error = r.error;
    }
    if (error) throw error;
    if (activeChatId && typeof refreshConversationPreview === 'function') {
      await refreshConversationPreview(activeChatId);
    }
  } catch (err) {
    console.warn('[edit]', err);
    showToast(err.message || 'Could not edit');
    if (activeChatId) loadChatMessages(activeChatId);
  }
  return true;
}

function chatApplyEditedMessage(msg) {
  if (!msg || !msg.id || msg.deleted_at) return;
  const mid = String(msg.id);
  const row = document.querySelector('.chat-msg-row[data-msg-id="' + mid.replace(/"/g, '') + '"]');
  if (!row) return;
  const bubble = row.querySelector('.chat-bubble:not(.chat-bubble-voice)');
  if (!bubble) return;
  const type = msg.type || 'text';
  if (type !== 'text' && type !== 'emoji') return;
  const text = msg.content || '';
  const label = bubble.querySelector(':scope > .chat-msg-label-row');
  const embed = bubble.querySelector(':scope > .chat-reply-embed');
  bubble.className = 'chat-bubble';
  bubble.textContent = '';
  if (label) bubble.appendChild(label);
  if (embed) bubble.appendChild(embed);
  if (typeof linkifyText === 'function') {
    const span = document.createElement('div');
    span.className = 'chat-bubble-text';
    span.innerHTML = linkifyText(text);
    bubble.appendChild(span);
  } else {
    bubble.appendChild(document.createTextNode(text));
  }
  const timeEl = bubble.querySelector('.chat-msg-time') || row.querySelector('.chat-msg-time');
  if (timeEl && msg.edited_at && !timeEl.querySelector('.chat-edited-mark')) {
    const mark = document.createElement('span');
    mark.className = 'chat-edited-mark';
    mark.textContent = ' · edited';
    timeEl.appendChild(mark);
  }
  if (row._chatMsg) {
    row._chatMsg.content = text;
    row._chatMsg.edited_at = msg.edited_at || row._chatMsg.edited_at;
  }
}


function chatCancelReply() {
  chatReplyTo = null;
  const card = document.getElementById('chat-reply-card');
  if (card) card.remove();
  const bar = document.getElementById('chat-reply-bar');
  if (bar) bar.style.display = 'none';
}
var CHAT_MAX_PHOTOS = 10;
// ── Video helpers ──
var CHAT_MAX_VIDEO_MB = 50;
function chatIsVideoFile(f) {
  const name = (f && f.name || '').toLowerCase();
  return !!f && ((f.type && f.type.indexOf('video/') === 0) || /\.(mp4|mov|m4v|webm|3gp|3gpp|mkv)$/i.test(name));
}
function chatVideoExt(f) {
  const m = ((f && f.name) || '').toLowerCase().match(/\.([a-z0-9]{2,4})$/);
  if (m && /^(mp4|mov|m4v|webm|3gp|mkv)$/.test(m[1])) return m[1];
  const t = (f && f.type) || '';
  if (t.indexOf('webm') >= 0) return 'webm';
  if (t.indexOf('quicktime') >= 0) return 'mov';
  return 'mp4';
}
function chatFmtDuration(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
// Reads length + a first-frame poster from the chosen video (poster falls back to a dark tile)
function chatReadVideoMeta(file) {
  return new Promise(function(resolve) {
    const fallback = 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#1c1c1f"/></svg>');
    let done = false, timer = null;
    const v = document.createElement('video');
    v.muted = true; v.preload = 'metadata'; v.playsInline = true;
    v.setAttribute('playsinline', '');
    const url = URL.createObjectURL(file);
    function finish(poster) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const d = (isFinite(v.duration) && v.duration > 0) ? v.duration : 0;
      try { v.removeAttribute('src'); v.load(); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
      resolve({ dataUrl: poster || fallback, duration: d });
    }
    timer = setTimeout(function() { finish(null); }, 5000);
    v.onerror = function() { finish(null); };
    v.onloadedmetadata = function() {
      try { v.currentTime = Math.min(0.1, (v.duration || 0.2) / 2); } catch (e) { finish(null); }
    };
    v.onseeked = function() {
      try {
        const w0 = v.videoWidth || 320, h0 = v.videoHeight || 240;
        const k = Math.min(1, 480 / Math.max(w0, h0));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w0 * k));
        c.height = Math.max(1, Math.round(h0 * k));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        finish(c.toDataURL('image/jpeg', 0.72));
      } catch (e) { finish(null); }
    };
    v.src = url;
  });
}
function chatVideoSelected(file) {
  if (file.size > CHAT_MAX_VIDEO_MB * 1024 * 1024) {
    showToast('Video must be under ' + CHAT_MAX_VIDEO_MB + 'MB');
    return;
  }
  chatReadVideoMeta(file).then(async function(m) {
    let stable = file;
    try {
      if (typeof snapshotStableBlob === 'function') {
        stable = await snapshotStableBlob(file, file.type || 'video/mp4');
      } else if (file.arrayBuffer) {
        const buf = await file.arrayBuffer();
        stable = new Blob([buf], { type: file.type || 'video/mp4' });
      }
    } catch (e) { console.warn('[chat] freeze video', e); }
    chatPendingImage = {
      items: [{ file: stable, dataUrl: m.dataUrl, isVideo: true, duration: m.duration }],
      file: stable, dataUrl: m.dataUrl, isVideo: true
    };
    chatUpdateImagePreview();
    if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
  });
}
function chatImageSelected(input) {
  const files = Array.from((input && input.files) || []);
  if (!files.length) return;
  // Videos go out one at a time, on their own
  const vids = files.filter(chatIsVideoFile);
  if (vids.length) {
    input.value = '';
    const pend = (chatPendingImage && chatPendingImage.items) || [];
    if (pend.length && !pend[0].isVideo) { showToast('Send your photos first, then the video'); return; }
    if (vids.length > 1 || vids.length < files.length) showToast('Videos are sent one at a time');
    chatVideoSelected(vids[0]);
    return;
  }
  const good = [];
  let skipped = false;
  files.forEach(function(f) {
    const name = (f.name || '').toLowerCase();
    const looksImg = (f.type && f.type.startsWith('image/'))
      || /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(name)
      || (!f.type && f.size > 0); // mobile often leaves type empty
    if (!looksImg) { skipped = true; return; }
    if (f.size > 12 * 1024 * 1024) { skipped = true; return; }
    good.push(f);
  });
  if (skipped) showToast('Some files skipped (images under 10MB only)');
  input.value = '';
  if (!good.length) return;
  Promise.all(good.map(function(f) {
    return new Promise(function(resolve) {
      const r = new FileReader();
      r.onload = function(e) { resolve({ file: f, dataUrl: e.target.result }); };
      r.onerror = function() { resolve(null); };
      r.readAsDataURL(f);
    });
  })).then(async function(read) {
    const prev = (chatPendingImage && chatPendingImage.items) || [];
    let items = prev.concat(read.filter(Boolean));
    if (items.length > CHAT_MAX_PHOTOS) {
      items = items.slice(0, CHAT_MAX_PHOTOS);
      showToast('Up to ' + CHAT_MAX_PHOTOS + ' photos per message');
    }
    if (!items.length) return;
    // Freeze file bytes into stable Blobs right away (mobile Chrome invalidates File objects)
    for (let i = 0; i < items.length; i++) {
      try {
        const f = items[i].file;
        if (f && typeof snapshotStableBlob === 'function') {
          items[i].file = await snapshotStableBlob(f, f.type || 'image/jpeg');
        } else if (f && f.arrayBuffer) {
          const buf = await f.arrayBuffer();
          items[i].file = new Blob([buf], { type: f.type || 'image/jpeg' });
        }
      } catch (e) { console.warn('[chat] freeze image', e); }
    }
    chatPendingImage = { items: items, file: items[0].file, dataUrl: items[0].dataUrl };
    chatUpdateImagePreview();
    if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
  });
}
function chatUpdateImagePreview() {
  const bar = document.getElementById('chat-img-preview-bar');
  const thumb = document.getElementById('chat-img-preview-thumb');
  const items = (chatPendingImage && chatPendingImage.items) || [];
  if (bar) bar.style.display = items.length ? 'block' : 'none';
  if (thumb && items.length) thumb.src = items[0].dataUrl;
  const host = thumb && thumb.parentElement;
  if (host) {
    const old = host.querySelector('.chat-img-count');
    if (old) old.remove();
    if (items.length > 1) {
      const badge = document.createElement('span');
      badge.className = 'chat-img-count';
      badge.textContent = items.length + ' photos';
      host.appendChild(badge);
    } else if (items.length === 1 && items[0].isVideo) {
      const badge = document.createElement('span');
      badge.className = 'chat-img-count';
      badge.textContent = '🎥 Video' + (items[0].duration ? ' · ' + chatFmtDuration(items[0].duration) : '');
      host.appendChild(badge);
    }
  }
}
function chatCancelImage() {
  chatPendingImage = null;
  const bar = document.getElementById('chat-img-preview-bar');
  if (bar) bar.style.display = 'none';
  const badge = document.querySelector('#chat-img-preview-bar .chat-img-count');
  if (badge) badge.remove();
  if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
}
// media_url holds one URL, or a JSON array of URLs when a message has several photos
function chatParseMediaUrls(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean).map(String);
  let t = String(v).trim();
  // Sometimes stored with extra quotes
  if ((t.charAt(0) === '"' && t.charAt(t.length - 1) === '"') || (t.charAt(0) === "'" && t.charAt(t.length - 1) === "'")) {
    try { t = JSON.parse(t); } catch (e) { t = t.slice(1, -1); }
    t = String(t).trim();
  }
  if (t.charAt(0) === '[') {
    try {
      const arr = JSON.parse(t);
      if (Array.isArray(arr)) return arr.filter(Boolean).map(String);
    } catch (e) {
      // try to extract http URLs if JSON is mangled
      const found = t.match(/https?:\/\/[^\"\s\]]+/g);
      if (found && found.length) return found;
    }
  }
  if (/^https?:\/\//i.test(t) || t.indexOf('//') === 0) return [t];
  // single path without protocol
  if (t.indexOf('/') >= 0 && t.indexOf(' ') < 0) return [t];
  return t ? [t] : [];
}
function compressChatImage(file) {
  return new Promise(function(resolve) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = function() {
      URL.revokeObjectURL(url);
      const MAX = 1280;
      let width = img.width, height = img.height;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
        else { width = Math.round(width * MAX / height); height = MAX; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob(function(blob) { resolve(blob || file); }, 'image/jpeg', 0.82);
    };
    img.onerror = function() { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ── VIDEO SEND (one video → R2 → one message) ──
async function chatSendVideo(item, text, replySnapshot, lastSenderId, msgsEl) {
  const localUrl = URL.createObjectURL(item.file);
  const dur = Math.round(item.duration || 0);
  const tmpVid = {
    id: 'tmp-vid-' + Date.now(),
    type: 'video',
    content: text || '',
    media_url: localUrl,
    media_duration: dur,
    _poster: item.dataUrl,
    sender_id: currentUser.id,
    created_at: new Date().toISOString(),
    sender: currentProfile,
    reply_to_id: replySnapshot?.id || null,
    _replySnapshot: replySnapshot,
  };
  const el = buildMessageEl(tmpVid, lastSenderId);
  if (el && msgsEl) {
    chatClearEmptyState();
    msgsEl.appendChild(el);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  chatMarkSending(el);
  let url = null;
  try {
    let blob = item.file || item.blob;
    try {
      if (typeof snapshotStableBlob === 'function') {
        blob = await snapshotStableBlob(blob, blob.type || 'video/mp4');
      } else if (blob && blob.arrayBuffer) {
        const buf = await blob.arrayBuffer();
        blob = new Blob([buf], { type: blob.type || 'video/mp4' });
      }
    } catch (se) { console.warn('[chat-video] snapshot', se); }
    if (!blob || !blob.size) throw new Error('Empty video — pick again');
    if (!blob.type) blob = new Blob([blob], { type: 'video/' + (chatVideoExt(item.file) === 'mov' ? 'quicktime' : (chatVideoExt(item.file) || 'mp4')) });
    const filename = (currentUser.id || 'u') + '-' + Date.now() + '.' + chatVideoExt(item.file);
    let lastE = null;
    for (const folder of ['chat-video', 'chat', 'videos']) {
      try {
        url = await uploadToR2(blob, folder, filename);
        if (url) break;
      } catch (e) { lastE = e; }
    }
    if (!url) throw lastE || new Error('Video upload failed');
    if (!url) throw new Error('No public URL from upload');
  } catch (err) {
    console.warn('[chat-video] R2', err);
    chatMarkFailed(el, chatSendFailMsg(err));
    return;
  }
  // Upload OK — charge only now
  if (!(await paidChatEnsureCharge('video'))) {
    chatMarkFailed(el, 'Not sent · payment needed');
    return;
  }
  // Keep playing from the local copy this session; the viewer/others use the hosted URL
  const wrap = el && el.querySelector('.chat-video-wrap');
  if (wrap) wrap.setAttribute('data-video-url', url);
  const _vidLock = !!(currentProfile && currentProfile.paid_chat_enabled && (typeof isVerificationActive === 'function' ? isVerificationActive(currentProfile) : currentProfile.is_verified));
  const payload = {
    conversation_id: activeChatId,
    sender_id: currentUser.id,
    type: 'video',
    media_url: url,
    media_duration: dur || null,
    content: text || '',
    reply_to_id: replySnapshot?.id || null,
    is_locked: _vidLock,
    unlock_price: _vidLock ? 0.20 : null,
  };
  let insertErr = null;
  let insertedVid = null;
  try {
    const r = await supabase.from('messages').insert(payload).select('id, created_at').single();
    insertErr = r.error;
    insertedVid = r.data;
  } catch (ie) { insertErr = ie || new Error('network'); }
  if (insertErr) {
    console.warn('[chat-video] insert', insertErr);
    chatMarkFailed(el, chatSendFailMsg(insertErr));
    try { if (typeof paidChatRefundLast === 'function') await paidChatRefundLast(paidChatFeeForType('video'), 'Video not delivered'); } catch (e) {}
    return;
  }
  if (insertedVid && insertedVid.id) chatPromoteTempRow(el, insertedVid.id, insertedVid);
  try { await paidChatMarkMyEngagement(); } catch (e) {}
  chatMarkSent(el);
  try { updateInboxRow(activeChatId, '🎥 Video', new Date().toISOString()); } catch (e) {}
  try { markConvRead(activeChatId); } catch (e) {}
}

async function chatSend(opts) {
  opts = opts || {};
  const field = document.getElementById('chat-input-field');
  const text  = field?.value?.trim();
  // Editing existing message
  if (chatEditTarget) {
    if (typeof chatSaveEdit === 'function') {
      await chatSaveEdit(text);
    }
    return;
  }
  const hasImage = !!(typeof chatPendingImage !== 'undefined' && chatPendingImage);
  if (!text && !hasImage) return;
  if (!activeChatId || !currentUser) return;
  let isBigEmoji = false;
  try {
    isBigEmoji = !hasImage && (opts.forceEmoji || (typeof isSingleEmojiOnly === 'function' && isSingleEmojiOnly(text)));
  } catch (e) { isBigEmoji = !!opts.forceEmoji; }
  // Capture reply & image state then clear immediately
  const replySnapshot = chatReplyTo ? { ...chatReplyTo } : null;
  const imageSnapshot = chatPendingImage ? { ...chatPendingImage } : null;
  if (field) {
    field.value = '';
    field.style.height = 'auto';
  }
  if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
  try { if (typeof chatCancelReply === 'function') chatCancelReply(); } catch (e) {}
  try { if (typeof chatCancelImage === 'function') chatCancelImage(); } catch (e) {}
  const msgsEl = document.getElementById('chat-messages');
  const lastRow = msgsEl?.querySelector('.chat-msg-row:last-child');
  const lastSenderId = lastRow ? (lastRow.classList.contains('sent') ? currentUser.id : activeChatUserId) : null;
  // ── IMAGE SEND (one or many photos → R2 → one message) ──
  if (imageSnapshot) {
    if (typeof uploadToR2 !== 'function') { showToast('Upload not ready'); return; }
    const items = imageSnapshot.items || [{ file: imageSnapshot.file, dataUrl: imageSnapshot.dataUrl }];
    if (items[0] && items[0].isVideo) {
      if (!(await paidChatEnsureCharge('video'))) return;
      await chatSendVideo(items[0], text, replySnapshot, lastSenderId, msgsEl);
      try { await paidChatMarkMyEngagement(); } catch (e) {}
      return;
    }
    if (!(await paidChatEnsureCharge('photo'))) return;
    const localUrls = items.map(function(it) { return it.dataUrl; });
    const tmpImgMsg = {
      id: 'tmp-img-' + Date.now(),
      type: 'image',
      content: text || '',
      media_url: localUrls.length > 1 ? JSON.stringify(localUrls) : localUrls[0], // optimistic local previews
      sender_id: currentUser.id,
      created_at: new Date().toISOString(),
      sender: currentProfile,
      reply_to_id: replySnapshot?.id || null,
      _replySnapshot: replySnapshot,
    };
    const imgEl = buildMessageEl(tmpImgMsg, lastSenderId);
    if (imgEl && msgsEl) {
      chatClearEmptyState();
      msgsEl.appendChild(imgEl);
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
    chatMarkSending(imgEl);
    let urls = [];
    try {
      // Sequential uploads — more reliable on mobile than Promise.all storms
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        let blob = it.file || it.blob;
        // Snapshot bytes immediately (mobile File can die after async gaps)
        try {
          if (typeof snapshotStableBlob === 'function') {
            blob = await snapshotStableBlob(blob, 'image/jpeg');
          } else if (blob && blob.arrayBuffer) {
            const buf = await blob.arrayBuffer();
            blob = new Blob([buf], { type: blob.type || 'image/jpeg' });
          }
        } catch (snapErr) {
          console.warn('[chat-image] snapshot', snapErr);
        }
        try {
          if (typeof compressImageFile === 'function') {
            const compressed = await compressImageFile(blob, 1600, 0.85);
            if (compressed && compressed.size) blob = compressed;
          } else if (typeof compressChatImage === 'function') {
            blob = await compressChatImage(blob);
          }
        } catch (ce) {
          console.warn('[chat-image] compress', ce);
        }
        if (!blob || !blob.size) throw new Error('No image data — pick the photo again');
        if (!blob.type) blob = new Blob([blob], { type: 'image/jpeg' });
        const filename = (currentUser.id || 'u') + '-' + Date.now() + '-' + i + '.jpg';
        let url = null;
        let lastUpErr = null;
        const folders = ['chat', 'posts', 'post-images'];
        for (let f = 0; f < folders.length && !url; f++) {
          try {
            url = await uploadToR2(blob, folders[f], filename);
          } catch (e) {
            lastUpErr = e;
          }
        }
        if (!url && typeof uploadImageToR2 === 'function') {
          try { url = await uploadImageToR2(blob, 'posts', filename); } catch (e) { lastUpErr = e; }
        }
        if (!url) throw lastUpErr || new Error('Upload failed');
        urls.push(url);
      }
      if (!urls.length || urls.some(function(u) { return !u; })) throw new Error('missing url');
    } catch (err) {
      console.warn('[chat-image] R2', err);
      chatMarkFailed(imgEl, chatSendFailMsg(err));
      return;
    }
    // Upload succeeded — only NOW charge paid chat (never debit on failed upload)
    if (!(await paidChatEnsureCharge('photo'))) {
      chatMarkFailed(imgEl, 'Not sent · payment needed');
      return;
    }
    // Swap local previews for the hosted URLs
    imgEl?.querySelectorAll('.chat-bubble-img').forEach(function(el, i) { if (urls[i]) el.src = urls[i]; });
    const _imgLock = !!(currentProfile && currentProfile.paid_chat_enabled && (typeof isVerificationActive === 'function' ? isVerificationActive(currentProfile) : currentProfile.is_verified));
    const msgPayload = {
      conversation_id: activeChatId,
      sender_id: currentUser.id,
      type: 'image',
      media_url: urls.length > 1 ? JSON.stringify(urls) : urls[0],
      content: text || '',
      reply_to_id: replySnapshot?.id || null,
      is_locked: _imgLock,
      unlock_price: _imgLock ? 0.05 : null,
    };
    // Never persist blob:/data: — refresh would show blank tiles
    if (String(msgPayload.media_url).indexOf('blob:') >= 0 || String(msgPayload.media_url).indexOf('data:') >= 0) {
      chatMarkFailed(imgEl, 'Not sent: please try again');
      return;
    }
    let insertErr = null;
    let insertedImg = null;
    try {
      const r = await supabase.from('messages').insert(msgPayload).select('id, created_at').single();
      insertErr = r.error;
      insertedImg = r.data;
    } catch (ie) { insertErr = ie || new Error('network'); }
    if (insertErr) {
      console.warn('[chat-image] insert', insertErr);
      chatMarkFailed(imgEl, chatSendFailMsg(insertErr));
      try { if (typeof paidChatRefundLast === 'function') await paidChatRefundLast(paidChatFeeForType('photo'), 'Photo not delivered'); } catch (e) {}
    }
    else {
      if (insertedImg && insertedImg.id) chatPromoteTempRow(imgEl, insertedImg.id, insertedImg);
      chatMarkSent(imgEl);
      try { await paidChatMarkMyEngagement(); } catch (e) {}
      updateInboxRow(activeChatId, urls.length > 1 ? '📷 ' + urls.length + ' photos' : '📷 Photo', new Date().toISOString());
      markConvRead(activeChatId);
    }
    return;
  }
  // ── TEXT SEND ──
  if (!(await paidChatEnsureCharge('text'))) {
    if (field && !field.value) {
      field.value = text;
      if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
    }
    return;
  }
  const tmpMsg = {
    id: 'tmp-' + Date.now(),
    type: 'text',
    content: text,
    sender_id: currentUser.id,
    created_at: new Date().toISOString(),
    sender: currentProfile,
    reply_to_id: replySnapshot?.id || null,
    _replySnapshot: replySnapshot,
  };
  const el = buildMessageEl(tmpMsg, lastSenderId);
  if (el && msgsEl) {
    chatClearEmptyState();
    msgsEl.appendChild(el);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  chatMarkSending(el);
  updateInboxRow(activeChatId, text, tmpMsg.created_at);
  let error = null;
  let inserted = null;
  try {
    const r = await supabase.from('messages').insert({
      conversation_id: activeChatId,
      sender_id: currentUser.id,
      type: 'text',
      content: text,
      reply_to_id: replySnapshot?.id || null,
    }).select('id, created_at, type, content, sender_id').single();
    error = r.error;
    inserted = r.data;
  } catch (te) { error = te || new Error('network'); }
  if (error) {
    chatMarkFailed(el, chatSendFailMsg(error));
    // Give the text back so nothing the person typed is lost
    if (field && !field.value) {
      field.value = text;
      if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
    }
  } else {
    if (inserted && inserted.id) chatPromoteTempRow(el, inserted.id, inserted);
    chatMarkSent(el);
    try { await paidChatMarkMyEngagement(); } catch (e) {}
  }
  markConvRead(activeChatId);
}
// ── Catch up on messages missed while offline / backgrounded (no UI change) ──
let chatLastServerAt = null;   // created_at of the newest server message shown
let _chatCatchUpBusy = false;
async function chatCatchUp() {
  if (_chatCatchUpBusy || !activeChatId || !currentUser) return;
  const page = document.getElementById('page-chat');
  const msgsEl = document.getElementById('chat-messages');
  if (!page || !page.classList.contains('active') || !msgsEl) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const convId = activeChatId;
  _chatCatchUpBusy = true;
  try {
    let q = supabase
      .from('messages')
      .select(`id, type, content, media_url, media_duration,
               cash_amount, cash_currency, cash_note, cash_status,
               product_id, offer_amount, offer_status,
               order_status, reply_to_id, created_at, sender_id, status,
               sender:users!sender_id(id, username, avatar, is_verified, verified_until)`)
      .eq('conversation_id', convId)
      .neq('sender_id', currentUser.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(100);
    if (chatLastServerAt) q = q.gt('created_at', chatLastServerAt);
    const { data, error } = await q;
    if (error || !data || !data.length) return;
    if (activeChatId !== convId) return; // switched chats while fetching
    let added = 0, lastText = '', lastTime = null;
    data.forEach(function(msg) {
      if (!chatLastServerAt || msg.created_at > chatLastServerAt) chatLastServerAt = msg.created_at;
      if (msgsEl.querySelector('.chat-msg-row[data-msg-id="' + String(msg.id).replace(/"/g, '') + '"]')) return;
      const lastRow = msgsEl.querySelector('.chat-msg-row:last-child');
      const lastSenderId = lastRow
        ? (lastRow.classList.contains('sent') ? currentUser.id : activeChatUserId)
        : null;
      const el = buildMessageEl(msg, lastSenderId);
      if (el) { chatClearEmptyState(); msgsEl.appendChild(el); added++; lastText = msg.content || ''; lastTime = msg.created_at; }
    });
    if (added) {
      msgsEl.scrollTop = msgsEl.scrollHeight;
      try { markConvRead(convId); } catch (e) {}
      try { updateInboxRow(convId, lastText, lastTime); } catch (e) {}
    }
  } catch (e) {
    console.warn('[chat] catch-up', e);
  } finally {
    _chatCatchUpBusy = false;
  }
}
(function initChatCatchUpTriggers() {
  function soon(ms) { setTimeout(chatCatchUp, ms || 0); }
  window.addEventListener('online', function() {
    // Re-open the realtime channel if it did not recover by itself, then catch up
    setTimeout(function() {
      try {
        if (activeChatId && (!msgRealtimeSub || (msgRealtimeSub.state && msgRealtimeSub.state !== 'joined'))) {
          subscribeToChat(activeChatId);
        }
      } catch (e) {}
      chatCatchUp();
    }, 1200);
  });
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') soon(300);
  });
  window.addEventListener('pageshow', function() { soon(300); });
  // Safety net: if the socket silently died, this still picks messages up
  setInterval(function() {
    if (document.visibilityState === 'visible') chatCatchUp();
  }, 20000);
})();
// ── Subscribe to realtime messages ──
function subscribeToChat(convId) {
  if (msgRealtimeSub) supabase.removeChannel(msgRealtimeSub);
  let _seenSubscribed = false;
  msgRealtimeSub = supabase
    .channel('chat-' + convId)
    // ── New message arrives ──
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'messages',
      filter: `conversation_id=eq.${convId}`,
    }, payload => {
      const msg = payload.new;
      if (msg.sender_id === currentUser?.id) return;
      supabase.from('users').select('id,username,avatar').eq('id', msg.sender_id).maybeSingle()
        .then(({ data: sender }) => {
          msg.sender = sender;
          const msgsEl = document.getElementById('chat-messages');
          if (!msgsEl) return;
          if (msgsEl.querySelector('.chat-msg-row[data-msg-id="' + String(msg.id).replace(/"/g, '') + '"]')) return;
          const lastRow = msgsEl.querySelector('.chat-msg-row:last-child');
          const lastSenderId = lastRow
            ? (lastRow.classList.contains('sent') ? currentUser?.id : activeChatUserId)
            : null;
          const el = buildMessageEl(msg, lastSenderId);
          if (el) {
            chatClearEmptyState(); msgsEl.appendChild(el);
            msgsEl.scrollTop = msgsEl.scrollHeight;
          }
          markConvRead(convId);
          updateInboxRow(convId, msg.content || '', msg.created_at);
        });
    })
    // ── Message updated (e.g. deleted) ──
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'messages',
      filter: `conversation_id=eq.${convId}`,
    }, payload => {
      const msg = payload.new;
      if (!msg) return;
      if (msg.deleted_at) {
        // Attach sender name when possible for the placeholder
        if (!msg.sender && msg.sender_id === activeChatUserId && activeChatUser) {
          msg.sender = activeChatUser;
        }
        chatReplaceRowWithDeleted(msg);
      } else if (msg.content != null) {
        chatApplyEditedMessage(msg);
      }
    })
    // ── Other user read the chat → show Seen ──
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'conversation_participants',
    }, payload => {
      // Check it's this conversation and NOT the current user
      if (payload.new.conversation_id === convId &&
          payload.new.user_id !== currentUser?.id &&
          payload.new.last_read_at) {
        showSeenIndicator();
      }
    })
    .subscribe(function(status) {
      if (status === 'SUBSCRIBED') {
        // A re-subscribe after a drop: fetch what we missed meanwhile
        if (_seenSubscribed) chatCatchUp();
        _seenSubscribed = true;
      }
    });
}
// ── Update inbox row with latest message (real-time) ──
// ── Show typing in inbox row ──
function setInboxTyping(convId, isTyping) {
  const row = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"]`);
  if (!row) return;
  const preview = row.querySelector('.msg-conv-preview');
  if (!preview) return;
  if (isTyping) {
    if (!preview.dataset.originalText) preview.dataset.originalText = preview.textContent;
    preview.textContent = 'typing...';
    preview.style.color = 'var(--accent)';
    preview.style.fontStyle = 'italic';
    preview.style.fontWeight = '500';
  } else {
    preview.textContent = preview.dataset.originalText || preview.textContent;
    preview.style.color = '';
    preview.style.fontStyle = '';
    preview.style.fontWeight = '';
    preview.dataset.originalText = '';
  }
}
function updateInboxRow(convId, text, time) {
  const row = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"]`);
  if (!row) return;
  const preview = row.querySelector('.msg-conv-preview');
  const timeEl  = row.querySelector('.msg-conv-time');
  if (preview) preview.textContent = text.slice(0, 60) || 'New message';
  if (timeEl)  timeEl.textContent  = msgTimeSince(time);
  // Move row to top of inbox
  const list = document.getElementById('msg-inbox-list');
  if (list && list.firstChild !== row) list.prepend(row);
}
// ── Subscribe to inbox updates (new messages in any conversation) ──
let inboxRealtimeSub = null;
function subscribeToInbox(convIds) {
  if (inboxRealtimeSub) supabase.removeChannel(inboxRealtimeSub);
  if (!convIds?.length) return;
  inboxRealtimeSub = supabase
    .channel('inbox-updates')
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'conversations',
    }, payload => {
      const conv = payload.new;
      if (!convIds.includes(conv.id)) return;
      // Update preview and unread badge if message is from other user
      const row = document.querySelector(`.msg-conv-row[data-conv-id="${conv.id}"]`);
      if (!row) { msgInboxLoaded = false; return; } // row not in DOM, force reload next open
      const preview = row.querySelector('.msg-conv-preview');
      const timeEl  = row.querySelector('.msg-conv-time');
      if (preview) preview.textContent = (conv.last_message || '').slice(0, 60);
      if (timeEl)  timeEl.textContent  = msgTimeSince(conv.updated_at);
      // Add unread badge if not currently in this chat
      if (activeChatId !== conv.id) {
        const previewRow = row.querySelector('.msg-conv-preview-row');
        if (previewRow) {
          let badge = previewRow.querySelector('.msg-conv-unread-badge');
          if (!badge) {
            badge = document.createElement('div');
            badge.className = 'msg-conv-unread-badge';
            previewRow.appendChild(badge);
          }
          const current = parseInt(badge.textContent) || 0;
          badge.textContent = current + 1 > 9 ? '9+' : current + 1;
        }
        // Update the dm-dot total
        const allBadges = document.querySelectorAll('.msg-conv-unread-badge');
        let total = 0;
        allBadges.forEach(b => { total += parseInt(b.textContent) || 0; });
        updateDmDot(total);
      }
      // Move to top
      const list = document.getElementById('msg-inbox-list');
      if (list && list.firstChild !== row) list.prepend(row);
    })
    .subscribe();
}
// ── Mark conversation as read ──
async function markConvRead(convId) {
  if (!currentUser) return;
  const now = new Date().toISOString();
  
  // Update DB — no catch so we know if it fails
  const { error } = await supabase
    .from('conversation_participants')
    .update({ last_read_at: now })
    .eq('conversation_id', convId)
    .eq('user_id', currentUser.id);
  if (error) {
    console.warn('markConvRead failed:', error.message);
    return;
  }
  // Update badge on inbox row immediately
  const badge = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"] .msg-conv-unread-badge`);
  if (badge) badge.remove();
  const preview = document.querySelector(`.msg-conv-row[data-conv-id="${convId}"] .msg-conv-preview`);
  if (preview) preview.classList.remove('unread');
  // Recalculate dm-dot
  const allBadges = document.querySelectorAll('.msg-conv-unread-badge');
  let total = 0;
  allBadges.forEach(b => { total += parseInt(b.textContent) || 0; });
  updateDmDot(total);
}
// ── Input helpers ──
function chatInputResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 100) + 'px';
}
function chatInputKeydown(e) {
  // Enter = new line (do not send). Use the purple send / gallery morph to send.
}
// ── Quick action stubs (to be built out) ──
function chatSendCash() { chatSendMP(); } // legacy alias
function chatSendMP() {
  if (!activeChatUserId || !activeChatUser) {
    showToast('Open a conversation first');
    return;
  }
  walletState.selectedGiftRecipient = {
    id:        activeChatUserId,
    name:      activeChatUser.username || activeChatUser.name || 'User',
    avatarUrl: activeChatUser.avatar || '',
    fromDM:    true,
    convId:    activeChatId,
  };
  openDMGiftModal();
}
function openDMGiftModal() {
  var existing = document.getElementById('dm-gift-modal');
  if (existing) existing.remove();
  var r = walletState.selectedGiftRecipient;
  if (!r) return;

  var modal = document.createElement('div');
  modal.id = 'dm-gift-modal';
  modal.className = 'dm-gift-overlay';
  modal.innerHTML =
    '<div class="dm-gift-sheet" role="dialog" aria-modal="true" aria-label="Send MistyPoints">' +
      '<div class="dm-gift-handle"></div>' +
      '<div class="dm-gift-head">' +
        '<div class="dm-gift-title">Send MistyPoints</div>' +
        '<button type="button" class="dm-gift-x" onclick="closeDMGiftModal()" aria-label="Close">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="dm-gift-recipient">' +
        '<img class="dm-gift-av" src="' + (r.avatarUrl || '') + '" alt="" onerror="this.style.display=\'none\'">' +
        '<div class="dm-gift-user-meta">' +
          '<div class="dm-gift-to-label">Sending to</div>' +
          '<div class="dm-gift-to">@' + escHtml(r.name) + '</div>' +
        '</div>' +
        '<div class="dm-gift-bal-pill" id="dm-gift-bal-pill">' +
          '<span class="dm-gift-bal-label">Balance</span>' +
          '<span class="dm-gift-bal-val" id="dm-gift-bal-val">…</span>' +
        '</div>' +
      '</div>' +
      '<div class="dm-gift-amount-block">' +
        '<div class="dm-gift-currency">MP</div>' +
        '<input id="dm-gift-amount" class="dm-gift-amount" type="text" inputmode="decimal" pattern="[0-9]*[.]?[0-9]*" placeholder="0" autocomplete="off" oninput="dmGiftPreview(this.value)">' +
      '</div>' +
      '<div class="dm-gift-quick">' +
        '<button type="button" class="dm-gift-chip" onclick="dmGiftQuick(0.5)">0.5</button>' +
        '<button type="button" class="dm-gift-chip" onclick="dmGiftQuick(1)">1</button>' +
        '<button type="button" class="dm-gift-chip" onclick="dmGiftQuick(5)">5</button>' +
        '<button type="button" class="dm-gift-chip" onclick="dmGiftQuick(10)">10</button>' +
        '<button type="button" class="dm-gift-chip dm-gift-chip-max" onclick="dmGiftQuickMax()">Max</button>' +
      '</div>' +
      '<div id="dm-gift-preview" class="dm-gift-preview">Enter an amount</div>' +
      '<input id="dm-gift-note" class="dm-gift-note" type="text" placeholder="Add a note (optional)" maxlength="80">' +
      '<button id="dm-gift-btn" class="dm-gift-submit" onclick="confirmDMGift()" disabled>' +
        '<span id="dm-gift-btn-label">Continue</span>' +
      '</button>' +
      '<div class="dm-gift-secure">Secured by MistyNote wallet</div>' +
    '</div>';
  modal.addEventListener('click', function(e) {
    if (e.target === modal) closeDMGiftModal();
  });
  document.body.appendChild(modal);

  // Always pull live balance from wallets table before enabling send
  (async function() {
    try {
      if (typeof syncWalletBalance === 'function') await syncWalletBalance();
    } catch (e) {}
    var bal = Number(walletState.points);
    if (!isFinite(bal)) bal = 0;
    walletState.points = bal;
    var balEl = document.getElementById('dm-gift-bal-val');
    if (balEl) balEl.textContent = 'MP ' + bal.toLocaleString('en-NG', { maximumFractionDigits: 4 });
    var amt = document.getElementById('dm-gift-amount');
    if (amt) {
      setTimeout(function() { try { amt.focus(); } catch (e) {} }, 120);
    }
    dmGiftPreview((amt && amt.value) || '');
  })();
}

function dmGiftQuick(n) {
  var el = document.getElementById('dm-gift-amount');
  if (!el) return;
  el.value = String(n);
  dmGiftPreview(el.value);
}

function dmGiftQuickMax() {
  var bal = Number(walletState.points) || 0;
  // leave a tiny buffer for float noise
  var max = Math.max(0, Math.floor(bal * 10000) / 10000);
  dmGiftQuick(max);
}

function dmGiftPreview(val) {
  var amount = parseFloat(String(val || '').replace(/,/g, '')) || 0;
  var bal = Number(walletState.points);
  if (!isFinite(bal)) bal = 0;
  var preview = document.getElementById('dm-gift-preview');
  var btn = document.getElementById('dm-gift-btn');
  var btnLabel = document.getElementById('dm-gift-btn-label');
  if (!preview || !btn) return;

  if (amount <= 0) {
    preview.textContent = 'Enter an amount';
    preview.className = 'dm-gift-preview';
    btn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Continue';
    return;
  }
  if (amount > bal + 1e-9) {
    preview.textContent = 'Insufficient balance · You have MP ' + bal.toLocaleString('en-NG', { maximumFractionDigits: 4 });
    preview.className = 'dm-gift-preview err';
    btn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Insufficient funds';
    return;
  }
  preview.textContent = 'You will send MP ' + amount.toLocaleString('en-NG', { maximumFractionDigits: 4 });
  preview.className = 'dm-gift-preview ok';
  btn.disabled = false;
  if (btnLabel) btnLabel.textContent = 'Send MP ' + amount.toLocaleString('en-NG', { maximumFractionDigits: 4 });
}

async function confirmDMGift() {
  var amtEl = document.getElementById('dm-gift-amount');
  var noteEl = document.getElementById('dm-gift-note');
  var amount = parseFloat(String((amtEl && amtEl.value) || '').replace(/,/g, '')) || 0;
  var note = noteEl ? noteEl.value.trim() : '';
  var r = walletState.selectedGiftRecipient;
  if (!r || amount <= 0) return;

  // Fresh balance from server — never trust stale client cache alone
  try {
    if (typeof syncWalletBalance === 'function') await syncWalletBalance();
  } catch (e) {}
  var bal = Number(walletState.points) || 0;
  if (amount > bal + 1e-9) {
    showToast('Insufficient funds · Balance MP ' + bal.toLocaleString('en-NG', { maximumFractionDigits: 4 }));
    dmGiftPreview(String(amount));
    return;
  }

  var btn = document.getElementById('dm-gift-btn');
  if (btn) { btn.disabled = true; }
  var pinOk = true;
  try {
    if (typeof walletPinCheck === 'function') pinOk = await walletPinCheck();
  } catch (e) { pinOk = true; }
  if (!pinOk) {
    if (btn) btn.disabled = false;
    return;
  }

  closeDMGiftModal();
  showToast('Sending MP ' + amount + '…');
  try {
    var res = await supabase.rpc('p2p_transfer_points', {
      sender_id: currentUser.id,
      recipient_id: r.id,
      points: amount,
      note: note,
    });
    if (res.error) throw res.error;
    // Some RPCs return { success:false, error:'...' } without throwing
    if (res.data && res.data.success === false) {
      throw new Error(res.data.error || res.data.message || 'Transfer failed');
    }
    var ref = 'MN-' + Date.now().toString(36).toUpperCase();
    walletState.points = Math.max(0, (Number(walletState.points) || 0) - amount);
    if (typeof renderWalletBalance === 'function') renderWalletBalance();
    showToast('Sent MP ' + amount + ' to @' + r.name);
    try { if (typeof syncWalletBalance === 'function') syncWalletBalance(); } catch (e) {}
    try { if (typeof refreshTransactionList === 'function') refreshTransactionList(); } catch (e) {}
    if (typeof postGiftBubbleToDM === 'function') await postGiftBubbleToDM(r, amount, note, ref);
    if (typeof sendGiftNotification === 'function') sendGiftNotification(r.id, amount, note, ref);
  } catch (e) {
    var msg = (e && (e.message || e.error_description || e.details)) || 'Gift failed';
    if (/insufficient|balance|funds/i.test(String(msg))) {
      showToast('Insufficient funds on server — refresh wallet');
    } else {
      showToast(String(msg).slice(0, 80) || 'Gift failed — try again');
    }
    console.error('DM gift error:', e);
  }
}

function closeDMGiftModal() {
  var m = document.getElementById('dm-gift-modal'); if (m) m.remove();
}
async function confirmDMGift() {
  var amtEl  = document.getElementById('dm-gift-amount');
  var noteEl = document.getElementById('dm-gift-note');
  var amount = parseFloat(amtEl ? amtEl.value : '0') || 0;
  var note   = noteEl ? noteEl.value.trim() : '';
  var r      = walletState.selectedGiftRecipient;
  if (!r || amount <= 0 || amount > walletState.points) return;
  var pinOk  = await walletPinCheck();
  if (!pinOk) return;
  closeDMGiftModal();
  showToast('Gifting MP ' + amount + ' to ' + r.name + '...');
  try {
    var res = await supabase.rpc('p2p_transfer_points', {
      sender_id: currentUser.id, recipient_id: r.id, points: amount, note: note,
    });
    if (res.error) throw res.error;
    var ref = 'MN-' + Date.now().toString(36).toUpperCase();
    walletState.points -= amount;
    renderWalletBalance();
    showToast('✓ Gifted MP ' + amount + ' to ' + r.name);
    syncWalletBalance();
    refreshTransactionList();
    if (typeof postGiftBubbleToDM === 'function') await postGiftBubbleToDM(r, amount, note, ref);
    if (typeof sendGiftNotification === 'function') sendGiftNotification(r.id, amount, note, ref);
  } catch (e) {
    showToast('Gift failed — please try again');
    console.error('DM gift error:', e);
  }
}
function chatTagProduct() {
  showToast('Tag a product — coming soon 🛒');
}
function chatMakeOffer() {
  showToast('Price negotiation — coming soon 💬');
}
function chatSendInvoice() {
  showToast('Invoice generator — coming soon 🧾');
}


// ══════════════════════════════════════════════════════════
// VOICE NOTES — record → preview (play / delete / send) → R2 → chat
// ══════════════════════════════════════════════════════════
let _voiceRec = {
  recording: false,
  mediaRecorder: null,
  chunks: [],
  stream: null,
  startedAt: 0,
  tickTimer: null,
  maxTimer: null,
};
let _voiceDraft = null; // { blob, url, durationSec, mime }
let _voiceAudio = null;

function _voiceFmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

function ensureVoicePanels() {
  const bar = document.getElementById('chat-input-bar');
  if (!bar) return null;
  let rec = document.getElementById('chat-voice-recording');
  if (!rec) {
    rec = document.createElement('div');
    rec.id = 'chat-voice-recording';
    rec.className = 'chat-voice-panel chat-voice-recording';
    rec.innerHTML =
      '<div class="chat-voice-panel-inner">' +
        '<span class="chat-voice-rec-dot" aria-hidden="true"></span>' +
        '<span class="chat-voice-rec-label">Recording</span>' +
        '<span class="chat-voice-rec-timer" id="chat-voice-rec-timer">0:00</span>' +
        '<button type="button" class="chat-voice-panel-btn stop" onclick="voiceStopRecording()" aria-label="Stop">Stop</button>' +
      '</div>';
    bar.insertBefore(rec, bar.firstChild);
  }
  let prev = document.getElementById('chat-voice-preview');
  if (!prev) {
    prev = document.createElement('div');
    prev.id = 'chat-voice-preview';
    prev.className = 'chat-voice-panel chat-voice-preview';
    prev.innerHTML =
      '<div class="chat-voice-panel-inner">' +
        '<button type="button" class="chat-voice-panel-btn icon" id="chat-voice-preview-play" onclick="voicePreviewTogglePlay()" aria-label="Play">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg>' +
        '</button>' +
        '<div class="chat-voice-preview-meta">' +
          '<span class="chat-voice-preview-title">Voice note</span>' +
          '<span class="chat-voice-preview-dur" id="chat-voice-preview-dur">0:00</span>' +
        '</div>' +
        '<button type="button" class="chat-voice-panel-btn danger" onclick="voiceDiscardDraft()" aria-label="Delete">Delete</button>' +
        '<button type="button" class="chat-voice-panel-btn primary" onclick="voiceSendDraft()" aria-label="Send">Send</button>' +
      '</div>';
    bar.insertBefore(prev, bar.firstChild);
  }
  return { rec: rec, prev: prev };
}

function voiceShowRecordingUI(on) {
  ensureVoicePanels();
  const rec = document.getElementById('chat-voice-recording');
  const prev = document.getElementById('chat-voice-preview');
  const row = document.querySelector('#chat-input-bar .chat-input-bar-row');
  if (rec) rec.classList.toggle('open', !!on);
  if (prev && on) prev.classList.remove('open');
  if (row) row.classList.toggle('voice-ui-hidden', !!on);
  document.getElementById('chat-voice-btn')?.classList.toggle('recording', !!on);
}

function voiceShowPreviewUI(on) {
  ensureVoicePanels();
  const rec = document.getElementById('chat-voice-recording');
  const prev = document.getElementById('chat-voice-preview');
  const row = document.querySelector('#chat-input-bar .chat-input-bar-row');
  if (prev) prev.classList.toggle('open', !!on);
  if (rec) rec.classList.remove('open');
  if (row) row.classList.toggle('voice-ui-hidden', !!on);
  document.getElementById('chat-voice-btn')?.classList.remove('recording');
}

function voiceCleanupMic() {
  try {
    (_voiceRec.stream && _voiceRec.stream.getTracks() || []).forEach(function(t) { t.stop(); });
  } catch (e) {}
  _voiceRec.stream = null;
  _voiceRec.mediaRecorder = null;
  _voiceRec.recording = false;
  clearInterval(_voiceRec.tickTimer);
  clearTimeout(_voiceRec.maxTimer);
  _voiceRec.tickTimer = null;
  _voiceRec.maxTimer = null;
}

/** Tap wave icon: start recording (or ignore if draft open) */
async function chatRecordVoice() {
  if (!activeChatId || !currentUser) {
    showToast('Open a chat first');
    return;
  }
  if (_voiceDraft) {
    showToast('Send or delete the voice note first');
    return;
  }
  if (_voiceRec.recording) {
    voiceStopRecording();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    showToast('Voice notes not supported here');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    _voiceRec.stream = stream;
    _voiceRec.chunks = [];
    let mime = '';
    if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) mime = 'audio/webm;codecs=opus';
    else if (MediaRecorder.isTypeSupported('audio/webm')) mime = 'audio/webm';
    else if (MediaRecorder.isTypeSupported('audio/mp4')) mime = 'audio/mp4';
    const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    _voiceRec.mediaRecorder = mr;
    _voiceRec.startedAt = Date.now();
    mr.ondataavailable = function(e) {
      if (e.data && e.data.size > 0) _voiceRec.chunks.push(e.data);
    };
    mr.start(200);
    _voiceRec.recording = true;
    voiceShowRecordingUI(true);
    const timerEl = document.getElementById('chat-voice-rec-timer');
    if (timerEl) timerEl.textContent = '0:00';
    _voiceRec.tickTimer = setInterval(function() {
      const s = Math.floor((Date.now() - _voiceRec.startedAt) / 1000);
      const el = document.getElementById('chat-voice-rec-timer');
      if (el) el.textContent = _voiceFmt(s);
    }, 250);
    _voiceRec.maxTimer = setTimeout(function() {
      if (_voiceRec.recording) voiceStopRecording();
    }, 60000);
  } catch (err) {
    console.warn('[voice] mic', err);
    showToast('Allow microphone to record');
    voiceCleanupMic();
    voiceShowRecordingUI(false);
  }
}

/** Stop recording → build draft → preview UI (play / delete / send) */
function voiceStopRecording() {
  if (!_voiceRec.mediaRecorder || !_voiceRec.recording) {
    voiceCleanupMic();
    voiceShowRecordingUI(false);
    return;
  }
  const mr = _voiceRec.mediaRecorder;
  const durationSec = Math.max(1, Math.round((Date.now() - _voiceRec.startedAt) / 1000));
  const mime = mr.mimeType || 'audio/webm';

  const finish = function(blob) {
    voiceCleanupMic();
    voiceShowRecordingUI(false);
    if (!blob || blob.size < 80) {
      showToast('Recording too short');
      return;
    }
    if (_voiceDraft && _voiceDraft.url) {
      try { URL.revokeObjectURL(_voiceDraft.url); } catch (e) {}
    }
    const url = URL.createObjectURL(blob);
    _voiceDraft = { blob: blob, url: url, durationSec: durationSec, mime: mime };
    const durEl = document.getElementById('chat-voice-preview-dur');
    if (durEl) durEl.textContent = _voiceFmt(durationSec);
    voiceShowPreviewUI(true);
  };

  mr.onstop = function() {
    finish(new Blob(_voiceRec.chunks, { type: mime }));
  };
  try {
    mr.stop();
  } catch (e) {
    finish(new Blob(_voiceRec.chunks, { type: mime }));
  }
}

function voicePreviewTogglePlay() {
  if (!_voiceDraft || !_voiceDraft.url) return;
  const btn = document.getElementById('chat-voice-preview-play');
  if (_voiceAudio && !_voiceAudio.paused) {
    _voiceAudio.pause();
    _voiceAudio = null;
    if (btn) btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg>';
    return;
  }
  if (_voiceAudio) {
    try { _voiceAudio.pause(); } catch (e) {}
  }
  const audio = new Audio(_voiceDraft.url);
  _voiceAudio = audio;
  if (btn) btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
  audio.play().catch(function() { showToast('Could not play'); });
  audio.onended = function() {
    if (btn) btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg>';
    if (_voiceAudio === audio) _voiceAudio = null;
  };
}

function voiceDiscardDraft() {
  if (_voiceAudio) {
    try { _voiceAudio.pause(); } catch (e) {}
    _voiceAudio = null;
  }
  if (_voiceDraft && _voiceDraft.url) {
    try { URL.revokeObjectURL(_voiceDraft.url); } catch (e) {}
  }
  _voiceDraft = null;
  voiceShowPreviewUI(false);
  const row = document.querySelector('#chat-input-bar .chat-input-bar-row');
  if (row) row.classList.remove('voice-ui-hidden');
}

async function voiceSendDraft() {
  if (!_voiceDraft || !activeChatId || !currentUser) return;
  if (typeof uploadToR2 !== 'function') {
    showToast('Upload not ready');
    return;
  }
  const draft = _voiceDraft;
  const durationSec = draft.durationSec;
  const blob = draft.blob;
  const mime = draft.mime || blob.type || 'audio/webm';
  const ext = mime.indexOf('mp4') >= 0 ? 'm4a' : 'webm';

  // Hide preview, restore composer
  if (_voiceAudio) {
    try { _voiceAudio.pause(); } catch (e) {}
    _voiceAudio = null;
  }
  _voiceDraft = null;
  voiceShowPreviewUI(false);
  const row = document.querySelector('#chat-input-bar .chat-input-bar-row');
  if (row) row.classList.remove('voice-ui-hidden');

  const msgsEl = document.getElementById('chat-messages');
  const lastRow = msgsEl && msgsEl.querySelector('.chat-msg-row:last-child');
  const lastSenderId = lastRow
    ? (lastRow.classList.contains('sent') ? currentUser.id : activeChatUserId)
    : null;
  const tmpId = 'tmp-voice-' + Date.now();
  const tmpMsg = {
    id: tmpId,
    type: 'voice',
    content: '',
    media_url: draft.url,
    media_duration: durationSec,
    sender_id: currentUser.id,
    created_at: new Date().toISOString(),
    sender: typeof currentProfile !== 'undefined' ? currentProfile : null,
  };
  const el = buildMessageEl(tmpMsg, lastSenderId);
  if (el && msgsEl) {
    chatClearEmptyState();
    msgsEl.appendChild(el);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  chatMarkSending(el);
  if (typeof updateInboxRow === 'function') {
    updateInboxRow(activeChatId, '🎙 Voice note', tmpMsg.created_at);
  }

  showToast('Sending voice…');
  let publicUrl = null;
  try {
    const filename = (currentUser.id || 'u') + '-' + Date.now() + '.' + ext;
    publicUrl = await uploadToR2(blob, 'chat-voice', filename);
    chatCacheVoiceBlob(publicUrl, blob); // sender already has the audio: play instantly
  } catch (err) {
    console.warn('[voice] R2', err);
    chatMarkFailed(el, chatSendFailMsg(err));
    try { URL.revokeObjectURL(draft.url); } catch (e) {}
    return;
  }

  if (!(await paidChatEnsureCharge('voice'))) {
    chatMarkFailed(el, 'Not sent');
    return;
  }
  const _voiceLock = !!(currentProfile && currentProfile.paid_chat_enabled && (typeof isVerificationActive === 'function' ? isVerificationActive(currentProfile) : currentProfile.is_verified));
  const payload = {
    conversation_id: activeChatId,
    sender_id: currentUser.id,
    type: 'voice',
    media_url: publicUrl,
    media_duration: durationSec,
    content: '',
    is_locked: _voiceLock,
    unlock_price: _voiceLock ? 0.10 : null,
  };
  let insertErr = null;
  let insertedVoice = null;
  try {
    const r = await supabase.from('messages').insert(payload).select('id, created_at').single();
    insertErr = r.error;
    insertedVoice = r.data;
  } catch (ve) { insertErr = ve || new Error('network'); }
  if (insertErr) {
    console.warn('[voice] insert', insertErr);
    chatMarkFailed(el, chatSendFailMsg(insertErr));
    try { if (typeof paidChatRefundLast === 'function') await paidChatRefundLast(paidChatFeeForType('voice'), 'Voice not delivered'); } catch (e) {}
    return;
  }
  if (insertedVoice && insertedVoice.id) chatPromoteTempRow(el, insertedVoice.id, insertedVoice);
  chatMarkSent(el);
  try { await paidChatMarkMyEngagement(); } catch (e) {}

  // Point UI at R2 URL + keep local blob in cache so sender can play immediately.
  // (Old selector was .chat-voice-play — current UI uses .vn-play, so src never updated
  // and draft blob URL was revoked → play failed until reload.)
  try {
    chatCacheVoiceBlob(publicUrl, blob);
    if (el) {
      const playBtn = el.querySelector('.vn-play, .chat-voice-play');
      if (playBtn) {
        playBtn.dataset.src = publicUrl;
        playBtn.setAttribute('data-src', publicUrl);
      }
      const player = el.querySelector('.vn-player');
      if (player) player.setAttribute('data-voice-url', publicUrl);
      const bubble = el.querySelector('.chat-bubble, .chat-bubble-voice');
      if (bubble) bubble.setAttribute('data-voice-url', publicUrl);
      if (el._chatMsg) el._chatMsg.media_url = publicUrl;
    }
  } catch (e) {
    console.warn('[voice] bind url', e);
  }
  // Safe to drop the original object URL now that cache holds a fresh one for publicUrl
  try {
    if (draft.url && draft.url.indexOf('blob:') === 0) URL.revokeObjectURL(draft.url);
  } catch (e) {}
  if (typeof markConvRead === 'function') markConvRead(activeChatId);
  showToast('Voice sent');
}

function chatPlayVoice(btn, waveId) {
  if (!btn) return;
  const player = btn.closest('.vn-player');
  const bubble = btn.closest('.chat-bubble');
  let url = btn.dataset.src
    || (player && player.getAttribute('data-voice-url'))
    || (bubble && bubble.getAttribute('data-voice-url'));
  if (!url) {
    showToast('Audio unavailable');
    return;
  }

  const wave = document.getElementById(waveId) || document.getElementById(btn.dataset.wave);
  const bars = wave ? wave.querySelectorAll('.vn-bar') : [];
  const timeEl = player && player.querySelector('[data-elapsed]');
  const totalStr = (timeEl && timeEl.getAttribute('data-total')) || (typeof _voiceFmt === 'function' ? _voiceFmt(btn.dataset.dur) : '0:00');
  const totalDur = Number(btn.dataset.dur || 0);
  const icPlay = btn.querySelector('.vn-ic-play');
  const icPause = btn.querySelector('.vn-ic-pause');
  const speedBtn = player && player.querySelector('.vn-speed');
  const rate = speedBtn ? (parseFloat(speedBtn.dataset.speed) || 1) : 1;

  function setPlayingUI(on) {
    btn.classList.toggle('is-playing', !!on);
    player && player.classList.toggle('is-playing', !!on);
    btn.dataset.playing = on ? '1' : '0';
    if (icPlay) icPlay.style.display = on ? 'none' : 'block';
    if (icPause) icPause.style.display = on ? 'block' : 'none';
  }

  function resetProgress() {
    bars.forEach(function(b) { b.classList.remove('played'); });
    if (timeEl) timeEl.textContent = totalStr;
  }

  if (_voiceAudio && btn.dataset.playing === '1') {
    try { _voiceAudio.pause(); } catch (e) {}
    _voiceAudio = null;
    setPlayingUI(false);
    // keep elapsed where paused? user asked stop → back to total
    resetProgress();
    return;
  }

  if (_voiceAudio) {
    try { _voiceAudio.pause(); } catch (e) {}
    document.querySelectorAll('.vn-play.is-playing').forEach(function(b) {
      b.classList.remove('is-playing');
      b.dataset.playing = '0';
      const p = b.closest('.vn-player');
      if (p) p.classList.remove('is-playing');
      const ip = b.querySelector('.vn-ic-play');
      const iu = b.querySelector('.vn-ic-pause');
      if (ip) ip.style.display = 'block';
      if (iu) iu.style.display = 'none';
      const te = p && p.querySelector('[data-elapsed]');
      if (te) te.textContent = te.getAttribute('data-total') || te.textContent;
      const w = document.getElementById(b.dataset.wave);
      if (w) w.querySelectorAll('.vn-bar').forEach(function(x) { x.classList.remove('played'); });
    });
  }

  // Prefer cached local blob for this URL (sender path after upload)
  let playSrc = (_voiceBlobCache.get(url) || url);
  // If still a dead blob: from optimistic UI, try any cache entry whose key is http
  if (playSrc && String(playSrc).indexOf('blob:') === 0 && !_voiceBlobCache.has(url)) {
    // look for player/bubble public url
    const alt = (player && player.getAttribute('data-voice-url')) || (bubble && bubble.getAttribute('data-voice-url'));
    if (alt && _voiceBlobCache.has(alt)) playSrc = _voiceBlobCache.get(alt);
    else if (alt && String(alt).indexOf('http') === 0) playSrc = alt;
  }

  const audio = new Audio(playSrc);
  if (url && String(url).indexOf('http') === 0 && !_voiceBlobCache.has(url)) {
    chatPreloadVoice(url); // next play is local
  }
  audio.preload = 'auto';
  audio.playbackRate = rate;
  _voiceAudio = audio;
  setPlayingUI(true);
  bars.forEach(function(b) { b.classList.remove('played'); });
  if (timeEl) timeEl.textContent = '0:00';

  audio.play().catch(function(err) {
    console.warn('[voice] play fail', err, playSrc);
    // One retry against remote URL if we were on a blob
    if (url && String(playSrc).indexOf('blob:') === 0 && String(url).indexOf('http') === 0) {
      const a2 = new Audio(url);
      a2.playbackRate = rate;
      _voiceAudio = a2;
      a2.play().then(function() {
        setPlayingUI(true);
      }).catch(function() {
        showToast('Could not play');
        setPlayingUI(false);
        resetProgress();
        _voiceAudio = null;
      });
      a2.ontimeupdate = audio.ontimeupdate;
      a2.onended = audio.onended;
      return;
    }
    showToast('Could not play');
    setPlayingUI(false);
    resetProgress();
    _voiceAudio = null;
  });

  audio.ontimeupdate = function() {
    if (!_voiceAudio || _voiceAudio !== audio) return;
    const t = audio.currentTime || 0;
    const d = audio.duration && isFinite(audio.duration) ? audio.duration : totalDur;
    if (timeEl && typeof _voiceFmt === 'function') timeEl.textContent = _voiceFmt(t);
    if (bars.length && d > 0) {
      const n = Math.floor((t / d) * bars.length);
      bars.forEach(function(b, i) { b.classList.toggle('played', i < n); });
    }
  };

  audio.onended = function() {
    setPlayingUI(false);
    resetProgress();
    if (_voiceAudio === audio) _voiceAudio = null;
  };
}


async function chatRespondOffer(msgId, status) {
  await supabase.from('messages').update({ offer_status: status }).eq('id', msgId);
  showToast(status === 'accepted' ? 'Offer accepted ✓' : status === 'declined' ? 'Offer declined' : 'Counter sent');
  loadChatMessages(activeChatId);
}
function msgShowRequests() {
  showToast('Message requests — coming soon');
}
function msgStartNew() {
  showToast('New message — coming soon');
}
function msgSearch(val) {
  // Filter visible conv rows
  const rows = document.querySelectorAll('.msg-conv-row');
  rows.forEach(r => {
    const name = r.querySelector('.msg-conv-name')?.textContent?.toLowerCase() || '';
    r.style.display = name.includes(val.toLowerCase()) ? '' : 'none';
  });
}



// ── Emoji tray (keyboard-slot, toggles, docks under input) ──
let _stickerPickerTarget = 'dm';
let _emojiTrayOpen = false;

function _emojiTrayEl() {
  return document.getElementById('chat-emoji-tray');
}

function ensureChatEmojiTray() {
  let tray = _emojiTrayEl();
  if (tray) return tray;
  const page = document.getElementById('page-chat');
  if (!page) return null;
  tray = document.createElement('div');
  tray.id = 'chat-emoji-tray';
  tray.className = 'chat-emoji-tray';
  tray.setAttribute('aria-hidden', 'true');
  const emojis = ['😀','😂','🥰','😍','😎','😭','🔥','❤️','💯','👍','🙏','👏','🎉','😮','😢','💪','🤝','✨','🫂','💋','🥺','😤','🤔','👀','💬','🇳🇬','⚽','🎵','🍕','☕','🙌','😊','😘','🤩','😴','😡','🫶','😅','🤣','😌'];
  tray.innerHTML =
    '<div class="chat-emoji-tray-grid">' +
      emojis.map(function(e) {
        return '<button type="button" class="chat-emoji-tray-btn" data-emoji="' + e + '">' + e + '</button>';
      }).join('') +
    '</div>';
  tray.addEventListener('click', function(ev) {
    const btn = ev.target.closest('.chat-emoji-tray-btn');
    if (!btn) return;
    const em = btn.dataset.emoji;
    if (_stickerPickerTarget === 'dm' && typeof chatPickEmoji === 'function') {
      // Empty input → auto-send emoji (same as before). Else append into text.
      chatPickEmoji(em);
      if (typeof syncChatActionBtn === 'function') syncChatActionBtn();
    }
  });
  // Insert after input bar so tray sits where keyboard would
  const bar = document.getElementById('chat-input-bar');
  if (bar && bar.parentNode) {
    bar.parentNode.insertBefore(tray, bar.nextSibling);
  } else {
    page.appendChild(tray);
  }
  return tray;
}

function openChatEmojiTray() {
  const tray = ensureChatEmojiTray();
  if (!tray) return;
  // Dismiss soft keyboard so tray occupies that space
  const field = document.getElementById('chat-input-field');
  if (field) field.blur();
  tray.classList.add('open');
  tray.setAttribute('aria-hidden', 'false');
  _emojiTrayOpen = true;
  document.getElementById('page-chat')?.classList.add('emoji-tray-open');
  document.getElementById('dm-emoji-btn')?.classList.add('active');
  // Scroll messages so last stays visible above input+tray
  const msgs = document.getElementById('chat-messages');
  if (msgs) {
    requestAnimationFrame(function() {
      msgs.scrollTop = msgs.scrollHeight;
    });
  }
}

function closeChatEmojiTray() {
  const tray = _emojiTrayEl();
  if (tray) {
    tray.classList.remove('open');
    tray.setAttribute('aria-hidden', 'true');
  }
  _emojiTrayOpen = false;
  document.getElementById('page-chat')?.classList.remove('emoji-tray-open');
  document.getElementById('dm-emoji-btn')?.classList.remove('active');
}

function toggleChatEmojiTray() {
  if (_emojiTrayOpen) closeChatEmojiTray();
  else openChatEmojiTray();
}

/** Public API used by emoji button — replaces old floating sticker picker for DM */
function openStickerPicker(target) {
  _stickerPickerTarget = target || 'dm';
  if (target && target !== 'dm') {
    // comments / other: fall back to simple tray toggle still
  }
  toggleChatEmojiTray();
}

function closeStickerPicker() {
  closeChatEmojiTray();
}

// When user focuses the text field, close emoji tray (keyboard takes over)
document.addEventListener('focusin', function(e) {
  if (e.target && e.target.id === 'chat-input-field') {
    closeChatEmojiTray();
  }
});

document.addEventListener('DOMContentLoaded', function() {
  try { rebuildChatComposer(true); } catch (e) {}
});
