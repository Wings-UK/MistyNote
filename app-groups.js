/* ═══════════════════════════════════════════════════════════
   MISTYNOTE — app-groups.js
   Group chats on top of the existing DM chat (same UI, same
   bubbles, replies, reactions, photos, videos, voice notes).

   Load AFTER app-dm.js:
     <script src="/app-dm.js"></script>
     <script src="/app-groups.js"></script>

   Needs the one-time SQL setup (group-chat-setup.sql). Until it
   has been run, everything below stays dormant and DMs behave
   exactly as before.
═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__mnGroupsLoaded) return;
  if (typeof window.openChat !== 'function' || typeof window.buildMessageEl !== 'function') {
    console.warn('[groups] app-dm.js must load before app-groups.js');
    return;
  }
  window.__mnGroupsLoaded = true;

  /* ───────────────────────── constants & state ───────────────────────── */
  var MAX_MEMBERS = 50;
  var MIN_OTHERS  = 2;           // a group needs at least 2 other people
  var NAME_COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#d6336c',
                     '#0c8599', '#f08c00', '#5f3dc4', '#c92a2a', '#2b8a3e'];
  var grp = null;                // active group: { id, conv, members[], channel, onChange }
  var GRP_OK = null;             // null = unknown, true/false after first inbox load
  var _recents = null, _recentsAt = 0;

  /* ───────────────────────── tiny helpers ───────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    s = (s == null) ? '' : String(s);
    if (typeof escHtml === 'function') return escHtml(s);
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function me() {
    return (typeof currentUser !== 'undefined' && currentUser) ? currentUser : (window.currentUser || null);
  }
  function myId() { var u = me(); return u ? u.id : null; }
  function myProfile() {
    return (typeof currentProfile !== 'undefined' && currentProfile) ? currentProfile : (window.currentProfile || null);
  }
  function myName() { var p = myProfile(); return (p && p.username) || 'You'; }
  function isGroupActive() { return !!grp && typeof activeChatId !== 'undefined' && activeChatId === grp.id; }
  function colorFor(id) {
    var s = String(id || ''), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return NAME_COLORS[h % NAME_COLORS.length];
  }
  function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // does this message @mention me?
  function mentionsMe(text) {
    var n = myName();
    if (!text || !n || n === 'You') return false;
    return new RegExp('(^|[^A-Za-z0-9_])@' + reEsc(n) + '(?![A-Za-z0-9_])', 'i').test(text);
  }
  var groupNames = {};            // convId -> group name (used in notifications)
  function listText(arr) {
    arr = arr.filter(Boolean);
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
  }

  var ICON = {
    close:  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    back:   '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
    search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>',
    users:  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>',
    usersS: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>',
    camera: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    pencil: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    plus:   '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    check:  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    leave:  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    chev:   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 18l6-6-6-6"/></svg>',
    gift:   '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5" rx="1"/><line x1="12" y1="22" x2="12" y2="7"/></svg>'
  };

  /* ───────────────────────── avatars ───────────────────────── */
  function avHtml(user, size) {
    var nm = (user && user.username) || '?';
    var bg = colorFor(user && user.id);
    var img = (user && user.avatar)
      ? '<img src="' + esc(user.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '';
    return '<span class="grp-av ' + (size || '') + '" style="--av-bg:' + bg + '"><b>' +
      esc(nm.charAt(0).toUpperCase()) + '</b>' + img + '</span>';
  }
  function mosaicHtml(users, cls) {
    var list = (users || []).filter(Boolean).slice(0, 4);
    if (!list.length) return '<span class="grp-mosaic n0 ' + (cls || '') + '">' + ICON.users + '</span>';
    return '<span class="grp-mosaic n' + list.length + ' ' + (cls || '') + '">' +
      list.map(function (u) { return avHtml(u, 'mini'); }).join('') + '</span>';
  }
  function groupAvatarHtml(conv, memberUsers, cls) {
    if (conv && conv.avatar_url) {
      return '<span class="grp-photo ' + (cls || '') + '"><img src="' + esc(conv.avatar_url) +
        '" alt="" referrerpolicy="no-referrer"></span>';
    }
    return mosaicHtml(memberUsers, cls);
  }

  /* ───────────────────────── naming / subtitles ───────────────────────── */
  function memberUsers(members, excludeMe) {
    return (members || []).filter(function (m) { return !excludeMe || m.user_id !== myId(); })
      .map(function (m) { return m.user; }).filter(Boolean);
  }
  function autoName(members) {
    var names = memberUsers(members, true).map(function (u) { return u.username; }).filter(Boolean);
    if (!names.length) return 'New group';
    return names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '');
  }
  function subtitle(members) {
    var n = (members || []).length;
    var names = memberUsers(members, true).map(function (u) { return u.username; }).filter(Boolean);
    var parts = ['You'].concat(names.slice(0, 2));
    var extra = n - parts.length;
    return parts.join(', ') + (extra > 0 ? ' +' + extra : '');
  }
  function memberUser(uid) {
    if (!grp) return null;
    for (var i = 0; i < grp.members.length; i++) if (grp.members[i].user_id === uid) return grp.members[i].user;
    return null;
  }

  /* ───────────────────────── system messages ───────────────────────── */
  function localize(text) {
    var n = myName();
    if (!text || !n || n === 'You') return text || '';
    var re = new RegExp('(^|[^A-Za-z0-9_])' + reEsc(n) + '(?![A-Za-z0-9_])', 'g');
    return text.replace(re, function (m, p1, off) { return p1 + ((off === 0 && p1 === '') ? 'You' : 'you'); });
  }
  function buildSystemEl(msg) {
    var msgsEl = $('chat-messages');
    var id = msg.id ? String(msg.id) : '';
    if (id && msgsEl && msgsEl.querySelector('.chat-system-msg[data-msg-id="' + id.replace(/"/g, '') + '"]')) return null;
    var el = document.createElement('div');
    el.className = 'chat-date-divider chat-system-msg';
    el.dataset.msgId = id;
    if (msg.created_at) el.dataset.createdAt = msg.created_at;
    el.innerHTML = '<span>' + esc(localize(msg.content || '')) + '</span>';
    return el;
  }
  function appendSystemLocal(convId, msg) {
    if (!isGroupActive() || grp.id !== convId) return;
    var msgsEl = $('chat-messages');
    if (!msgsEl) return;
    try { if (typeof chatEnsureDateDivider === 'function') chatEnsureDateDivider(msgsEl, msg); } catch (e) {}
    var el = buildSystemEl(msg);
    if (el) { msgsEl.appendChild(el); msgsEl.scrollTop = msgsEl.scrollHeight; }
  }
  async function postSystem(convId, text) {
    var uid = myId();
    if (!uid) return null;
    try {
      var r = await supabase.from('messages')
        .insert({ conversation_id: convId, sender_id: uid, type: 'system', content: text })
        .select('id, created_at').single();
      if (r.error || !r.data) { console.warn('[groups] system message', r.error); return null; }
      appendSystemLocal(convId, { id: r.data.id, created_at: r.data.created_at, content: text, type: 'system', sender_id: uid });
      return r.data;
    } catch (e) { console.warn('[groups] system message', e); return null; }
  }

  /* ───────────────────────── data access ───────────────────────── */
  async function fetchMembers(convId) {
    var r = await supabase.from('conversation_participants')
      .select('user_id, role, joined_at, user:users(id, username, avatar, location)')
      .eq('conversation_id', convId);
    if (r.error) {
      r = await supabase.from('conversation_participants')
        .select('user_id, user:users(id, username, avatar, location)')
        .eq('conversation_id', convId);
    }
    var rows = (r.data || []).map(function (x) {
      return { user_id: x.user_id, role: x.role || 'member', joined_at: x.joined_at || null,
               user: x.user || { id: x.user_id, username: 'Member' } };
    });
    rows.sort(function (a, b) {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return String(a.user.username || '').localeCompare(String(b.user.username || ''));
    });
    return rows;
  }
  async function getRecents(force) {
    if (!force && _recents && Date.now() - _recentsAt < 60000) return _recents;
    var uid = myId();
    if (!uid) return [];
    try {
      var a = await supabase.from('conversation_participants').select('conversation_id').eq('user_id', uid);
      var ids = (a.data || []).map(function (r) { return r.conversation_id; });
      if (!ids.length) { _recents = []; _recentsAt = Date.now(); return _recents; }
      var b = await supabase.from('conversation_participants')
        .select('conversation_id, user:users(id, username, avatar, location)')
        .in('conversation_id', ids).neq('user_id', uid);
      var seen = {}, out = [];
      (b.data || []).forEach(function (r) {
        var u = r.user;
        if (u && !seen[u.id]) { seen[u.id] = 1; out.push(u); }
      });
      out.sort(function (x, y) { return String(x.username || '').localeCompare(String(y.username || '')); });
      _recents = out; _recentsAt = Date.now();
      return out;
    } catch (e) { return []; }
  }
  async function searchUsers(q) {
    try {
      var clean = String(q).replace(/[%_\\]/g, '');
      var r = await supabase.from('users').select('id, username, avatar, location')
        .ilike('username', '%' + clean + '%').neq('id', myId()).limit(30);
      var rows = r.data || [];
      var lq = clean.toLowerCase();
      rows.sort(function (a, b) {
        var ap = String(a.username || '').toLowerCase().indexOf(lq) === 0 ? 0 : 1;
        var bp = String(b.username || '').toLowerCase().indexOf(lq) === 0 ? 0 : 1;
        return ap - bp || String(a.username).localeCompare(String(b.username));
      });
      return rows;
    } catch (e) { return []; }
  }
  async function uploadPhoto(file) {
    var blob = file;
    try { if (typeof compressChatImage === 'function') blob = await compressChatImage(file); } catch (e) { blob = file; }
    if (!(blob instanceof Blob)) blob = file;
    if (!blob.type) blob = new Blob([blob], { type: 'image/jpeg' });
    var fname = (myId() || 'u') + '-grp-' + Date.now() + '.jpg';
    var url = null;
    try { url = await uploadToR2(blob, 'chat', fname); }
    catch (e1) { url = await uploadToR2(blob, 'posts', fname); }
    if (!url) throw new Error('upload failed');
    return url;
  }

  /* ═══════════════════════════ 1:1 CHAT LOOKUP FIX ═══════════════════════════
     A DM must never resolve to a group the two people happen to share. */
  window.msgGetOrCreateConversation = async function (otherUserId) {
    var uid = myId();
    if (!uid) return null;
    var mine = await supabase.from('conversation_participants').select('conversation_id').eq('user_id', uid);
    if (mine.data && mine.data.length) {
      var myIds = mine.data.map(function (r) { return r.conversation_id; });
      var shared = await supabase.from('conversation_participants').select('conversation_id')
        .eq('user_id', otherUserId).in('conversation_id', myIds);
      if (shared.data && shared.data.length) {
        var sIds = shared.data.map(function (r) { return r.conversation_id; });
        var rows = await supabase.from('conversations').select('id, is_group').in('id', sIds);
        if (rows.error || !rows.data) return sIds[0];            // columns missing → old behaviour
        var dm = rows.data.find(function (c) { return !c.is_group; });
        if (dm) return dm.id;
      }
    }
    var c = await supabase.from('conversations').insert({ created_by: uid }).select('id').single();
    if (c.error || !c.data) { console.error('Conv create error:', c.error); return null; }
    var p1 = await supabase.from('conversation_participants').insert({ conversation_id: c.data.id, user_id: uid });
    if (p1.error) { console.error('Participant 1 error:', p1.error.message); return null; }
    var p2 = await supabase.from('conversation_participants').insert({ conversation_id: c.data.id, user_id: otherUserId });
    if (p2.error) console.error('Participant 2 error:', p2.error.message);
    return c.data.id;
  };
  window.getOrCreateConversation = function (otherUserId) { return window.msgGetOrCreateConversation(otherUserId); };

  /* ═══════════════════════════ INBOX ═══════════════════════════ */
  window.loadMessages = async function () {
    if (!me()) return;
    if (typeof msgInboxLoaded !== 'undefined' && msgInboxLoaded) return;
    msgInboxLoaded = true;
    var list = $('msg-inbox-list'), empty = $('msg-inbox-empty');
    if (!list) return;
    list.innerHTML = '<div class="chat-loading"><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div><div class="chat-loading-dot"></div></div>';
    var uid = myId();

    var mp = await supabase.from('conversation_participants').select('conversation_id, last_read_at').eq('user_id', uid);
    var myParts = mp.data;
    if (!myParts || !myParts.length) { list.innerHTML = ''; if (empty) empty.style.display = 'block'; return; }
    var convIds = myParts.map(function (r) { return r.conversation_id; });
    var readMap = {};
    myParts.forEach(function (r) { readMap[r.conversation_id] = r.last_read_at; });

    // conversations (+ group columns when the SQL has been run)
    var cr = await supabase.from('conversations')
      .select('id, last_message, last_message_at, last_message_type, updated_at, is_group, name, avatar_url')
      .in('id', convIds).order('updated_at', { ascending: false });
    var convs;
    if (cr.error) {
      GRP_OK = false;
      var old = await supabase.from('conversations')
        .select('id, last_message, last_message_at, last_message_type, updated_at')
        .in('id', convIds).order('updated_at', { ascending: false });
      convs = old.data;
    } else { GRP_OK = true; convs = cr.data; }
    if (!convs || !convs.length) { list.innerHTML = ''; if (empty) empty.style.display = 'block'; return; }

    // everyone else in each conversation
    var ap = await supabase.from('conversation_participants')
      .select('conversation_id, user_id, role, user:users(id, username, avatar, location)')
      .in('conversation_id', convIds).neq('user_id', uid);
    if (ap.error) {
      ap = await supabase.from('conversation_participants')
        .select('conversation_id, user_id, user:users(id, username, avatar, location)')
        .in('conversation_id', convIds).neq('user_id', uid);
    }
    var partsByConv = {};
    (ap.data || []).forEach(function (p) { (partsByConv[p.conversation_id] = partsByConv[p.conversation_id] || []).push(p); });

    // unread counts
    var um = await supabase.from('messages').select('conversation_id, created_at')
      .in('conversation_id', convIds).neq('sender_id', uid).is('deleted_at', null);
    var unreadMap = {};
    (um.data || []).forEach(function (m) {
      var readAt = readMap[m.conversation_id];
      if (!readAt || new Date(m.created_at) > new Date(readAt)) unreadMap[m.conversation_id] = (unreadMap[m.conversation_id] || 0) + 1;
    });
    var totalUnread = Object.keys(unreadMap).reduce(function (a, k) { return a + unreadMap[k]; }, 0);
    if (typeof updateDmDot === 'function') updateDmDot(totalUnread);

    // latest message of each group (for "Ada: hello" previews)
    var gIds = convs.filter(function (c) { return c.is_group; }).map(function (c) { return c.id; });
    var lastByGroup = {};
    if (gIds.length) {
      var lm = await supabase.from('messages')
        .select('conversation_id, sender_id, type, content, created_at, sender:users!sender_id(username)')
        .in('conversation_id', gIds).is('deleted_at', null)
        .order('created_at', { ascending: false }).limit(Math.max(60, gIds.length * 8));
      (lm.data || []).forEach(function (m) { if (!lastByGroup[m.conversation_id]) lastByGroup[m.conversation_id] = m; });
    }

    // which groups have an UNREAD message that @mentions me?
    var mentionedIn = {};
    if (gIds.length && myName() !== 'You') {
      var mq = await supabase.from('messages').select('conversation_id, created_at')
        .in('conversation_id', gIds).neq('sender_id', uid).is('deleted_at', null)
        .ilike('content', '%@' + myName() + '%');
      (mq.data || []).forEach(function (m) {
        var ra = readMap[m.conversation_id];
        if (!ra || new Date(m.created_at) > new Date(ra)) mentionedIn[m.conversation_id] = true;
      });
    }

    list.innerHTML = '';
    if (empty) empty.style.display = 'none';
    if (typeof subscribeToInbox === 'function') subscribeToInbox(convIds);

    // people for the "new chat" picker
    var recents = [], seenR = {};

    convs.forEach(function (conv) {
      var isGroup = !!conv.is_group;
      var parts = partsByConv[conv.id] || [];
      var other = isGroup ? null : (parts[0] && parts[0].user);
      if (!isGroup && !other) return;
      if (!isGroup && !seenR[other.id]) { seenR[other.id] = 1; recents.push(other); }

      var unread = unreadMap[conv.id] || 0;
      var timeStr = conv.last_message_at ? msgTimeSince(conv.last_message_at) : '';
      var row = document.createElement('div');
      row.className = 'msg-conv-row';
      row.dataset.convId = conv.id;
      if (isGroup) row.dataset.group = '1';
      if (unread) row.classList.add('has-unread');
      var atMe = isGroup && unread && !!mentionedIn[conv.id];
      if (atMe) row.classList.add('has-mention');

      var lastMsgMs = conv.last_message_at ? Date.now() - new Date(conv.last_message_at).getTime() : Infinity;
      var isActive = !isGroup && lastMsgMs < 5 * 60 * 1000;
      var statusLine, avatarHtml, nameHtml;

      if (isGroup) {
        var users = parts.map(function (p) { return p.user; }).filter(Boolean);
        var gName = conv.name || autoName(parts);
        groupNames[conv.id] = gName;
        var lastM = lastByGroup[conv.id];
        var prev = lastM ? previewFor(lastM) : (conv.last_message || 'Say hi to the group');
        statusLine = unread ? ('New · ' + (timeStr || 'now')) : esc(prev.slice(0, 46));
        avatarHtml = conv.avatar_url
          ? '<img class="msg-conv-av" src="' + esc(conv.avatar_url) + '" alt="" onerror="this.style.background=\'var(--bg3)\';this.removeAttribute(\'src\')">'
          : '<span class="msg-conv-av grp-mosaic n' + Math.min(users.length, 4) + '">' +
            (users.slice(0, 4).map(function (u) { return avHtml(u, 'mini'); }).join('') || ICON.users) + '</span>';
        nameHtml = '<span class="msg-conv-name">' + esc(gName) + '</span><span class="grp-name-ico" aria-hidden="true">' + ICON.usersS + '</span>';
      } else {
        var pv = conv.last_message || 'Start a conversation';
        statusLine = unread ? ('New · ' + (timeStr || 'now')) : (isActive ? 'Active now' : (pv ? esc(pv.slice(0, 42)) : 'Tap to chat'));
        avatarHtml = '<img class="msg-conv-av" src="' + (other.avatar || '') + '" onerror="this.style.background=\'var(--bg3)\';this.removeAttribute(\'src\')" alt="">';
        nameHtml = '<span class="msg-conv-name">' + esc(other.username || '') + '</span>';
      }

      row.innerHTML =
        '<div class="msg-conv-av-wrap">' + avatarHtml + (isActive ? '<span class="msg-conv-online-dot"></span>' : '') + '</div>' +
        '<div class="msg-conv-body">' +
          '<div class="msg-conv-name-row">' + nameHtml + '</div>' +
          '<div class="msg-conv-preview-row">' +
            '<span class="msg-conv-preview' + (unread ? ' unread' : '') + '">' + statusLine + '</span>' +
            (atMe ? '<div class="grp-at-badge" aria-label="You were mentioned">@</div>' : '') +
            (unread ? '<div class="msg-conv-unread-badge">' + (unread > 9 ? '9+' : unread) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="msg-conv-action" aria-hidden="true">' +
          (unread
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg><span>Open</span>'
            : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>') +
        '</div>';

      row.addEventListener('click', function () {
        if (isGroup) {
          var members = parts.map(function (p) {
            return { user_id: p.user_id, role: p.role || 'member', user: p.user };
          });
          var mp0 = myProfile();
          members.push({ user_id: uid, role: 'member', user: { id: uid, username: myName(), avatar: mp0 && mp0.avatar } });
          openGroupChat(conv.id, conv, members);
        } else {
          openChat(conv.id, other);
        }
      });
      list.appendChild(row);
    });

    startMentionWatch();
    _recents = recents.slice().sort(function (x, y) { return String(x.username || '').localeCompare(String(y.username || '')); });
    _recentsAt = Date.now();

    // message requests banner (unchanged)
    var rq = await supabase.from('message_requests').select('id').eq('to_user_id', uid).eq('status', 'pending');
    if (rq.data && rq.data.length) {
      var banner = $('msg-requests-banner'), badge = $('msg-requests-badge'), text = $('msg-requests-count-text');
      if (banner) banner.style.display = 'flex';
      if (badge) badge.textContent = rq.data.length;
      if (text) text.textContent = rq.data.length + ' ' + (rq.data.length === 1 ? 'person wants' : 'people want') + ' to chat';
    }
  };

  function previewFor(m) {
    if (!m) return '';
    var t = m.type || 'text';
    if (t === 'system') return localize(m.content || '');
    var body = (t === 'image' || t === 'photo') ? '📷 Photo'
      : t === 'video' ? '🎥 Video'
      : (t === 'voice' || t === 'audio') ? '🎙 Voice note'
      : (t === 'gift' || t === 'mp_gift') ? '🎁 Gift'
      : (m.content || '');
    var who = m.sender_id === myId() ? 'You' : ((m.sender && m.sender.username) || '');
    return (who ? who + ': ' : '') + body;
  }

  // keep "Ada: hello" previews alive when the inbox updates in real time
  var _origSubInbox = window.subscribeToInbox;
  var _grpInboxSub = null;
  window.subscribeToInbox = function (ids) {
    if (typeof _origSubInbox === 'function') _origSubInbox.apply(this, arguments);
    try {
      if (_grpInboxSub) supabase.removeChannel(_grpInboxSub);
      _grpInboxSub = supabase.channel('grp-inbox-previews')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations' }, function (p) {
          var c = p.new;
          if (!c) return;
          var row = document.querySelector('.msg-conv-row[data-conv-id="' + c.id + '"][data-group="1"]');
          if (row) setTimeout(function () { refreshRowPreview(c.id); }, 300);
        }).subscribe();
    } catch (e) {}
  };
  async function refreshRowPreview(convId) {
    var row = document.querySelector('.msg-conv-row[data-conv-id="' + convId + '"]');
    if (!row) return;
    var r = await supabase.from('messages')
      .select('sender_id, type, content, sender:users!sender_id(username)')
      .eq('conversation_id', convId).is('deleted_at', null)
      .order('created_at', { ascending: false }).limit(1);
    var m = r.data && r.data[0];
    var pv = row.querySelector('.msg-conv-preview');
    if (m && pv && !pv.classList.contains('unread')) pv.textContent = previewFor(m).slice(0, 46);
    if (m && m.sender_id !== myId() && mentionsMe(m.content) && activeChatId !== convId) flagMention(row);
  }
  function flagMention(row) {
    if (!row) return;
    row.classList.add('has-mention');
    var pr = row.querySelector('.msg-conv-preview-row');
    if (pr && !pr.querySelector('.grp-at-badge')) {
      var b = document.createElement('div');
      b.className = 'grp-at-badge';
      b.textContent = '@';
      var ub = pr.querySelector('.msg-conv-unread-badge');
      if (ub) pr.insertBefore(b, ub); else pr.appendChild(b);
    }
  }

  /* ───────────── mention alerts (while you are elsewhere in the app) ───────────── */
  var _mentionCh = null, _mentionKey = '';
  async function startMentionWatch() {
    var uid = myId();
    if (!uid || GRP_OK === false) return;
    try {
      var a = await supabase.from('conversation_participants').select('conversation_id').eq('user_id', uid);
      var ids = (a.data || []).map(function (r) { return r.conversation_id; });
      if (!ids.length) return;
      var g = await supabase.from('conversations').select('id, name, is_group').in('id', ids).eq('is_group', true);
      if (g.error || !g.data) return;
      var gids = g.data.map(function (r) { groupNames[r.id] = r.name || 'a group'; return r.id; });
      if (!gids.length) return;
      var key = gids.slice().sort().join(',');
      if (key === _mentionKey && _mentionCh) return;
      _mentionKey = key;
      if (_mentionCh) { try { supabase.removeChannel(_mentionCh); } catch (e) {} }
      _mentionCh = supabase.channel('grp-mentions')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages',
             filter: 'conversation_id=in.(' + gids.join(',') + ')' }, onMentionInsert)
        .subscribe();
    } catch (e) { console.warn('[groups] mention watch', e); }
  }
  function onMentionInsert(p) {
    var m = p && p.new;
    if (!m || m.sender_id === myId() || m.type === 'system' || !mentionsMe(m.content)) return;
    var inThatChat = typeof activeChatId !== 'undefined' && activeChatId === m.conversation_id &&
      document.visibilityState === 'visible';
    flagMention(document.querySelector('.msg-conv-row[data-conv-id="' + m.conversation_id + '"]'));
    if (inThatChat) return;                       // you can already see it, with the highlight
    supabase.from('users').select('username').eq('id', m.sender_id).maybeSingle().then(function (r) {
      var who = (r && r.data && r.data.username) || 'Someone';
      toast('@' + who + ' mentioned you in ' + (groupNames[m.conversation_id] || 'a group'));
      try { if (navigator.vibrate) navigator.vibrate([30, 40, 30]); } catch (e) {}
    });
  }
  (function bootMentionWatch(n) {
    if (me()) startMentionWatch();
    else if ((n || 0) < 25) setTimeout(function () { bootMentionWatch((n || 0) + 1); }, 400);
  })(0);

  /* ═══════════════════════════ OPEN / CLOSE ═══════════════════════════ */
  function openGroupChat(convId, conv, members) {
    var pseudo = {
      id: null,                                     // no single "other user" in a group
      username: conv.name || autoName(members),
      avatar: conv.avatar_url || '',
      location: subtitle(members),
      _isGroup: true, _conv: conv, _members: members
    };
    window.openChat(convId, pseudo);
  }
  window.openGroupChat = openGroupChat;

  var _origOpenChat = window.openChat;
  window.openChat = function (convId, other) {
    closeAllSheets();
    stopWatch();
    hideMention();
    if (other && other._isGroup) {
      grp = { id: convId, conv: other._conv, members: other._members.slice(), channel: null, onChange: null };
      var hadAt = document.querySelector('.msg-conv-row[data-conv-id="' + convId + '"]');
      if (hadAt) {
        hadAt.classList.remove('has-mention');
        var ab = hadAt.querySelector('.grp-at-badge');
        if (ab) ab.remove();
      }
      var r = _origOpenChat.call(this, convId, other);
      afterGroupOpen();
      return r;
    }
    grp = null;
    var page = $('page-chat');
    if (page) page.classList.remove('is-group');
    return _origOpenChat.apply(this, arguments);
  };

  var _origCloseChat = window.closeChat;
  window.closeChat = function () {
    closeAllSheets();
    stopWatch();
    hideMention();
    grp = null;
    var page = $('page-chat');
    if (page) page.classList.remove('is-group');
    return _origCloseChat.apply(this, arguments);
  };

  function afterGroupOpen() {
    var page = $('page-chat');
    if (page) page.classList.add('is-group');
    refreshHeader();
    watchGroup();
    refreshMembers();
  }

  function refreshHeader() {
    if (!grp) return;
    var conv = grp.conv || {};
    var name = conv.name || autoName(grp.members);
    var nameEl = $('chat-topbar-name');
    if (nameEl) nameEl.textContent = name;
    var st = subtitle(grp.members);
    if (typeof activeChatUser !== 'undefined' && activeChatUser) {
      activeChatUser.username = name; activeChatUser.location = st; activeChatUser.avatar = conv.avatar_url || '';
    }
    var statusEl = $('chat-topbar-status');
    if (statusEl && !/typing/i.test(statusEl.textContent || '')) statusEl.textContent = st;
    var av = $('chat-topbar-av');
    if (av) {
      av.style.background = '';
      av.innerHTML = conv.avatar_url
        ? '<img src="' + esc(conv.avatar_url) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%" alt="">'
        : mosaicHtml(memberUsers(grp.members, true), 'in-topbar');
    }
    var online = $('chat-topbar-online');
    if (online) online.style.display = 'none';
  }

  async function refreshMembers() {
    if (!grp) return;
    var id = grp.id;
    try {
      var members = await fetchMembers(id);
      if (!grp || grp.id !== id) return;
      if (members.length && !members.some(function (m) { return m.user_id === myId(); })) {
        toast('You are no longer in this group');
        if (typeof closeChat === 'function') closeChat();
        return;
      }
      if (members.length) grp.members = members;
      refreshHeader();
      if (grp.onChange) grp.onChange();
    } catch (e) { console.warn('[groups] members', e); }
  }

  /* ───────────── realtime: members & group details ───────────── */
  var _memTimer = null;
  function watchGroup() {
    if (!grp) return;
    var id = grp.id;
    try {
      grp.channel = supabase.channel('grp-' + id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_participants' }, onMembersEvent)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'conversation_participants' }, onMembersEvent)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: 'id=eq.' + id }, function (p) {
          if (!grp || !p.new) return;
          grp.conv = Object.assign({}, grp.conv, { name: p.new.name, avatar_url: p.new.avatar_url });
          refreshHeader();
          if (grp.onChange) grp.onChange();
        }).subscribe();
    } catch (e) { console.warn('[groups] watch', e); }
  }
  function onMembersEvent() {
    clearTimeout(_memTimer);
    _memTimer = setTimeout(refreshMembers, 400);
  }
  function stopWatch() {
    clearTimeout(_memTimer);
    if (grp && grp.channel) { try { supabase.removeChannel(grp.channel); } catch (e) {} grp.channel = null; }
  }

  /* ═══════════════════════════ MESSAGE RENDERING ═══════════════════════════ */
  var _origBuild = window.buildMessageEl;
  window.buildMessageEl = function (msg, prevSenderId, opts) {
    opts = opts || {};
    if (msg && msg.type === 'system') return opts.embed ? null : buildSystemEl(msg);
    if (!msg || !isGroupActive() || opts.embed) return _origBuild.apply(this, arguments);
    // in a group the "previous sender" is whoever sent the row right above
    var prev = null;
    var msgsEl = $('chat-messages');
    var last = msgsEl && msgsEl.lastElementChild;
    if (last && last.classList && last.classList.contains('chat-msg-row')) prev = last.dataset.senderId || null;
    var row = _origBuild.call(this, msg, prev, opts);
    return decorateGroupRow(row, msg);
  };

  function decorateGroupRow(row, msg) {
    if (!row || !row.classList || !row.classList.contains('chat-msg-row')) return row;
    row.dataset.grp = '1';
    if (row.classList.contains('sent')) return row;
    var sid = msg.sender_id;
    var u = msg.sender || memberUser(sid) || {};
    var nm = u.username || 'Member';
    var color = colorFor(sid);
    row.querySelectorAll('.chat-msg-label').forEach(function (l) {
      var t = (l.textContent || '').trim();
      if (!t || t === 'Them') l.textContent = nm;
      l.classList.add('grp-lbl');
      l.style.setProperty('color', color, 'important');
      if (!l.querySelector('.grp-lbl-av')) {
        l.insertAdjacentHTML('afterbegin', avHtml({ id: sid, username: nm, avatar: u.avatar }, 'tiny grp-lbl-av'));
      }
    });
    // somebody @mentioned ME: tint the bubble and make my name pop
    if (mentionsMe(msg.content)) {
      row.classList.add('mentions-me');
      var mine = myName().toLowerCase();
      row.querySelectorAll('.mention-link').forEach(function (a) {
        if (String(a.dataset.username || '').toLowerCase() === mine) a.classList.add('is-me');
      });
    }
    return row;
  }

  // never show the fake DM demo conversation inside a new group
  var _origDemo = window.renderStaticDemoChat;
  window.renderStaticDemoChat = function (msgsEl) {
    if (isGroupActive()) {
      msgsEl.innerHTML = '<div class="chat-date-divider chat-system-msg"><span>This is the start of the group — say hi 👋</span></div>';
      return;
    }
    return _origDemo.apply(this, arguments);
  };

  /* ───────────── typing: "Ada and Tunde are typing…" ───────────── */
  var _origSubPresence = window.subscribeToPresence;
  window.subscribeToPresence = function (convId) {
    if (!isGroupActive()) return _origSubPresence.apply(this, arguments);
    if (presenceChannel) { try { supabase.removeChannel(presenceChannel); } catch (e) {} presenceChannel = null; }
    var typers = {};
    function render() {
      var names = Object.keys(typers).map(function (id) {
        var u = memberUser(id); return (u && u.username) || 'Someone';
      });
      if (!names.length) {
        if (typeof restoreChatStatus === 'function') restoreChatStatus();
        if (typeof setInboxTyping === 'function') setInboxTyping(convId, false);
        return;
      }
      var text = names.length === 1 ? names[0] + ' is typing…'
        : names.length === 2 ? names[0] + ' and ' + names[1] + ' are typing…' : 'Several people are typing…';
      if (typeof updateChatStatus === 'function') updateChatStatus(text, true);
      if (typeof setInboxTyping === 'function') setInboxTyping(convId, true);
    }
    presenceChannel = supabase.channel('typing:' + convId);
    presenceChannel.on('broadcast', { event: 'typing' }, function (m) {
      var p = m && m.payload;
      if (!p || p.user_id === myId()) return;
      if (typers[p.user_id]) clearTimeout(typers[p.user_id]);
      if (p.isTyping) {
        typers[p.user_id] = setTimeout(function () { delete typers[p.user_id]; render(); }, 4000);
      } else { delete typers[p.user_id]; }
      render();
    }).subscribe();
  };

  /* ───────────── "Seen by 3" instead of "Seen" ───────────── */
  var _origSeen = window.showSeenIndicator;
  window.showSeenIndicator = function () {
    if (!isGroupActive()) return _origSeen.apply(this, arguments);
    groupSeen();
  };
  async function groupSeen() {
    var msgsEl = $('chat-messages');
    if (!msgsEl || !grp) return;
    var rows = msgsEl.querySelectorAll('.chat-msg-row.sent');
    var lastSent = rows[rows.length - 1];
    if (!lastSent) return;
    var ts = lastSent.dataset.createdAt || (lastSent._chatMsg && lastSent._chatMsg.created_at);
    if (!ts || String(lastSent.dataset.msgId || '').indexOf('tmp') === 0) return;
    var r = await supabase.from('conversation_participants').select('user_id, last_read_at')
      .eq('conversation_id', grp.id).neq('user_id', myId());
    if (!r.data || !r.data.length) return;
    var seen = r.data.filter(function (p) { return p.last_read_at && new Date(p.last_read_at) >= new Date(ts); }).length;
    msgsEl.querySelectorAll('.chat-seen-label').forEach(function (n) { n.remove(); });
    if (!seen) return;
    var label = document.createElement('div');
    label.className = 'chat-seen-label';
    label.textContent = seen >= r.data.length ? 'Seen by everyone' : 'Seen by ' + seen;
    lastSent.after(label);
  }

  /* ───────────── MP gift inside a group: pick who ───────────── */
  var _origSendMP = window.chatSendMP;
  window.chatSendMP = function () {
    if (!isGroupActive()) return _origSendMP.apply(this, arguments);
    var others = grp.members.filter(function (m) { return m.user_id !== myId(); });
    actionSheet('Send MP to…', others.map(function (m) {
      return { html: avHtml(m.user, 'sm') + '<span class="grp-act-label">' + esc(m.user.username) + '</span>' + ICON.gift,
               fn: function () {
                 walletState.selectedGiftRecipient = {
                   id: m.user_id, name: m.user.username, avatarUrl: m.user.avatar || '', fromDM: true, convId: activeChatId
                 };
                 openDMGiftModal();
               } };
    }));
  };

  /* ───────────── topbar taps open group info ───────────── */
  var _origProfile = window.chatOpenProfile;
  window.chatOpenProfile = function () {
    if (isGroupActive()) return openGroupInfo();
    if (typeof _origProfile === 'function') return _origProfile.apply(this, arguments);
  };
  var _origMore = window.chatMoreOptions;
  window.chatMoreOptions = function () {
    if (isGroupActive()) return openGroupInfo();
    if (typeof _origMore === 'function') return _origMore.apply(this, arguments);
  };

  /* ───────────── @mention suggestions ───────────── */
  function mentionCtx(field) {
    var pos = field.selectionStart;
    if (pos == null) return null;
    var before = field.value.slice(0, pos);
    var m = before.match(/(^|\s)@([A-Za-z0-9_]{0,15})$/);
    return m ? { q: m[2], start: pos - m[2].length - 1, pos: pos } : null;
  }
  function ensureTray() {
    var tray = $('grp-mention-tray');
    if (tray) return tray;
    var bar = $('chat-input-bar');
    if (!bar) return null;
    tray = document.createElement('div');
    tray.id = 'grp-mention-tray';
    tray.className = 'grp-mention-tray';
    bar.insertBefore(tray, bar.firstChild);
    tray.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.grp-mention-item');
      if (!b) return;
      e.preventDefault();
      insertMention(b.dataset.uname);
    });
    return tray;
  }
  function hideMention() {
    var tray = $('grp-mention-tray');
    if (tray) { tray.classList.remove('open'); tray.innerHTML = ''; }
  }
  function showMention(field) {
    var ctx = isGroupActive() ? mentionCtx(field) : null;
    if (!ctx) return hideMention();
    var q = ctx.q.toLowerCase();
    var list = grp.members.filter(function (m) {
      var n = m.user && m.user.username ? m.user.username.toLowerCase() : '';
      return m.user_id !== myId() && n && n.indexOf(q) !== -1;
    }).sort(function (a, b) {
      var ap = a.user.username.toLowerCase().indexOf(q) === 0 ? 0 : 1;
      var bp = b.user.username.toLowerCase().indexOf(q) === 0 ? 0 : 1;
      return ap - bp;
    }).slice(0, 8);
    if (!list.length) return hideMention();
    var tray = ensureTray();
    if (!tray) return;
    tray.innerHTML = list.map(function (m) {
      return '<button type="button" class="grp-mention-item" data-uname="' + esc(m.user.username) + '">' +
        avHtml(m.user, 'tiny') + '<span>@' + esc(m.user.username) + '</span></button>';
    }).join('');
    tray.classList.add('open');
  }
  function insertMention(uname) {
    var field = $('chat-input-field');
    if (!field) return;
    var ctx = mentionCtx(field);
    if (!ctx) return hideMention();
    var v = field.value;
    field.value = v.slice(0, ctx.start) + '@' + uname + ' ' + v.slice(ctx.pos);
    var caret = ctx.start + uname.length + 2;
    try { field.setSelectionRange(caret, caret); } catch (e) {}
    field.dispatchEvent(new Event('input', { bubbles: true }));
    hideMention();
    field.focus();
  }
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'chat-input-field') showMention(e.target);
  });
  document.addEventListener('focusout', function (e) {
    if (e.target && e.target.id === 'chat-input-field') setTimeout(hideMention, 180);
  });

  /* ═══════════════════════════ SHEET TOOLKIT ═══════════════════════════ */
  var openSheets = [];
  function closeAllSheets() {
    openSheets.slice().forEach(function (sh) { try { sh.close(); } catch (e) {} });
    document.querySelectorAll('.grp-dialog-overlay').forEach(function (n) { n.remove(); });
  }
  function makeSheet(kind) {
    var overlay = document.createElement('div');
    overlay.className = 'grp-overlay';
    overlay.innerHTML = '<div class="grp-sheet ' + (kind || '') + '" role="dialog" aria-modal="true">' +
      '<div class="grp-handle"></div><div class="grp-body"></div></div>';
    document.body.appendChild(overlay);
    var sheet = overlay.firstChild;
    var body = sheet.querySelector('.grp-body');
    var closed = false;
    var api = { overlay: overlay, sheet: sheet, body: body, onClose: null };
    openSheets.push(api);
    api.close = function () {
      if (closed) return;
      closed = true;
      openSheets = openSheets.filter(function (x) { return x !== api; });
      overlay.classList.remove('open');
      setTimeout(function () { overlay.remove(); }, 320);
      if (api.onClose) api.onClose();
    };
    api.setHTML = function (h) { body.innerHTML = h; };
    overlay.addEventListener('click', function (e) { if (e.target === overlay) api.close(); });

    // drag the handle down to dismiss
    var handle = sheet.querySelector('.grp-handle');
    var startY = 0, dy = 0, dragging = false;
    handle.addEventListener('touchstart', function (e) { startY = e.touches[0].clientY; dragging = true; sheet.style.transition = 'none'; }, { passive: true });
    handle.addEventListener('touchmove', function (e) {
      if (!dragging) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    handle.addEventListener('touchend', function () {
      dragging = false; sheet.style.transition = '';
      if (dy > 110) { sheet.style.transform = 'translateY(100%)'; api.close(); }
      else sheet.style.transform = '';
      dy = 0;
    });

    requestAnimationFrame(function () { requestAnimationFrame(function () { overlay.classList.add('open'); }); });
    return api;
  }

  function dialog(html, bind) {
    var ov = document.createElement('div');
    ov.className = 'grp-dialog-overlay';
    ov.innerHTML = '<div class="grp-dialog" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(ov);
    function close() { ov.classList.remove('open'); setTimeout(function () { ov.remove(); }, 220); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    requestAnimationFrame(function () { ov.classList.add('open'); });
    if (bind) bind(ov.firstChild, close);
    return close;
  }
  function confirmBox(o) {
    dialog(
      '<div class="grp-dialog-title">' + esc(o.title) + '</div>' +
      (o.sub ? '<div class="grp-dialog-sub">' + esc(o.sub) + '</div>' : '') +
      '<button type="button" class="grp-dialog-btn ' + (o.danger ? 'danger' : 'primary') + '" data-ok>' + esc(o.confirm || 'OK') + '</button>' +
      '<button type="button" class="grp-dialog-btn ghost" data-no>Cancel</button>',
      function (box, close) {
        box.querySelector('[data-no]').onclick = close;
        box.querySelector('[data-ok]').onclick = function () { close(); if (o.onConfirm) o.onConfirm(); };
      });
  }
  function promptBox(o) {
    dialog(
      '<div class="grp-dialog-title">' + esc(o.title) + '</div>' +
      '<input class="grp-input grp-dialog-input" type="text" maxlength="' + (o.max || 40) + '" value="' + esc(o.value || '') + '" placeholder="' + esc(o.placeholder || '') + '">' +
      '<button type="button" class="grp-dialog-btn primary" data-ok>Save</button>' +
      '<button type="button" class="grp-dialog-btn ghost" data-no>Cancel</button>',
      function (box, close) {
        var inp = box.querySelector('input');
        setTimeout(function () { inp.focus(); inp.select(); }, 120);
        box.querySelector('[data-no]').onclick = close;
        box.querySelector('[data-ok]').onclick = function () {
          var v = inp.value.trim();
          if (!v) { inp.classList.add('shake'); setTimeout(function () { inp.classList.remove('shake'); }, 400); return; }
          close(); if (o.onSave) o.onSave(v);
        };
      });
  }
  function actionSheet(title, items) {
    var sh = makeSheet('grp-actions');
    sh.setHTML(
      '<div class="grp-head"><span class="grp-head-spacer"></span><div class="grp-title">' + esc(title) + '</div>' +
      '<button type="button" class="grp-head-btn" data-act="close" aria-label="Close">' + ICON.close + '</button></div>' +
      '<div class="grp-scroll"><div class="grp-actions-list">' +
      items.map(function (it, i) {
        return '<button type="button" class="grp-act ' + (it.danger ? 'danger' : '') + '" data-i="' + i + '">' + it.html + '</button>';
      }).join('') + '</div></div>');
    sh.sheet.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act],[data-i]');
      if (!t) return;
      if (t.dataset.act === 'close') return sh.close();
      var it = items[Number(t.dataset.i)];
      if (it) { sh.close(); if (it.fn) it.fn(); }
    });
    return sh;
  }

  /* ═══════════════════════════ NEW CHAT / NEW GROUP ═══════════════════════════ */
  function personRow(u, selected, multi) {
    return '<button type="button" class="grp-row' + (selected ? ' sel' : '') + '" data-uid="' + esc(u.id) + '">' +
      avHtml(u) +
      '<span class="grp-row-main"><span class="grp-row-name">' + esc(u.username) + '</span>' +
      '<span class="grp-row-sub">' + esc(u.location || 'MistyNote') + '</span></span>' +
      (multi ? '<span class="grp-check">' + ICON.check + '</span>' : '') + '</button>';
  }

  function openPicker(opts) {
    opts = opts || {};
    var exclude = opts.exclude || {};
    var st = { multi: !!opts.multi, selected: {}, order: [], q: '', results: null, searching: false, timer: null, seq: 0 };
    var index = {};
    var recents = [];
    var sheet = makeSheet('grp-picker');

    function remember(list) { (list || []).forEach(function (u) { if (u && u.id) index[u.id] = u; }); }
    function ok(u) { return u && u.id !== myId() && !exclude[u.id]; }
    function count() { return st.order.length; }

    function mount() {
      sheet.setHTML(
        '<div class="grp-head"><button type="button" class="grp-head-btn" data-act="close" aria-label="Close">' + ICON.close + '</button>' +
        '<div class="grp-title">' + esc(st.multi ? (opts.multiTitle || opts.title || 'New group') : (opts.title || 'New chat')) + '</div>' +
        '<span class="grp-head-spacer"></span></div>' +
        '<div class="grp-search">' + ICON.search +
        '<input class="grp-search-input" type="text" placeholder="Search people by username" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="' + esc(st.q) + '"></div>' +
        '<div class="grp-chips" id="grp-pk-chips"></div>' +
        '<div class="grp-scroll"><div class="grp-list" id="grp-pk-list"></div></div>' +
        '<div class="grp-foot" id="grp-pk-foot"></div>');
      sheet.body.querySelector('.grp-search-input').addEventListener('input', onSearch);
      renderChips(); renderList(); renderFoot();
    }

    function renderChips() {
      var el = sheet.body.querySelector('#grp-pk-chips');
      if (!el) return;
      if (!st.multi || !st.order.length) { el.innerHTML = ''; el.classList.remove('has'); return; }
      el.classList.add('has');
      el.innerHTML = st.order.map(function (id) {
        var u = index[id]; if (!u) return '';
        return '<button type="button" class="grp-chip" data-rm="' + esc(id) + '">' + avHtml(u, 'tiny') +
          '<span>' + esc(u.username) + '</span>' + ICON.close + '</button>';
      }).join('');
      el.scrollLeft = el.scrollWidth;
    }
    function renderList() {
      var el = sheet.body.querySelector('#grp-pk-list');
      if (!el) return;
      var html = '';
      if (opts.allowGroup && !st.multi && !st.q) {
        html += '<button type="button" class="grp-row grp-row-feature" data-act="newgroup">' +
          '<span class="grp-feature-ico">' + ICON.users + '</span>' +
          '<span class="grp-row-main"><span class="grp-row-name">New group</span>' +
          '<span class="grp-row-sub">Chat with several people at once</span></span>' + ICON.chev + '</button>';
      }
      var src = st.q ? (st.results || []) : recents;
      var people = src.filter(ok);
      if (st.q && st.searching && !people.length) {
        html += '<div class="grp-empty"><span class="grp-spinner"></span></div>';
      } else if (!people.length) {
        html += '<div class="grp-empty">' + (st.q ? 'No one found for “' + esc(st.q) + '”'
          : 'Search for people by username to get started') + '</div>';
      } else {
        html += '<div class="grp-section-title">' + (st.q ? 'People' : 'Recent') + '</div>';
        html += people.map(function (u) { return personRow(u, !!st.selected[u.id], st.multi); }).join('');
      }
      el.innerHTML = html;
    }
    function renderFoot() {
      var el = sheet.body.querySelector('#grp-pk-foot');
      if (!el) return;
      if (!st.multi) { el.innerHTML = ''; el.classList.remove('has'); return; }
      var need = opts.minPick || 1, n = count();
      el.classList.add('has');
      el.innerHTML = '<button type="button" class="grp-primary" data-act="next"' + (n < need ? ' disabled' : '') + '>' +
        esc(opts.submitLabel || 'Next') + (n ? ' · ' + n : '') + '</button>' +
        (n < need ? '<div class="grp-foot-hint">' + esc(opts.hint || ('Pick at least ' + need + ' ' + (need === 1 ? 'person' : 'people'))) + '</div>' : '');
    }
    function toggle(u) {
      if (st.selected[u.id]) {
        delete st.selected[u.id];
        st.order = st.order.filter(function (x) { return x !== u.id; });
      } else {
        var cap = (opts.maxPick || (MAX_MEMBERS - 1));
        if (count() >= cap) { toast('A group can have up to ' + MAX_MEMBERS + ' people'); return; }
        st.selected[u.id] = 1; st.order.push(u.id);
      }
      var row = sheet.body.querySelector('.grp-row[data-uid="' + u.id + '"]');
      if (row) row.classList.toggle('sel', !!st.selected[u.id]);
      renderChips(); renderFoot();
    }
    function onSearch(e) {
      st.q = e.target.value.trim().replace(/^@/, '');
      clearTimeout(st.timer);
      if (!st.q) { st.results = null; st.searching = false; renderList(); return; }
      st.searching = true; renderList();
      var seq = ++st.seq;
      st.timer = setTimeout(async function () {
        var res = await searchUsers(st.q);
        if (seq !== st.seq) return;
        remember(res); st.results = res; st.searching = false; renderList();
      }, 250);
    }
    function goNext() {
      var users = st.order.map(function (id) { return index[id]; }).filter(Boolean);
      if (users.length < (opts.minPick || 1)) return;
      if (opts.onSubmit) opts.onSubmit(users, { sheet: sheet, back: mount });
    }

    sheet.sheet.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act],[data-uid],[data-rm]');
      if (!t) return;
      if (t.dataset.act === 'close') return sheet.close();
      if (t.dataset.act === 'newgroup') { st.multi = true; mount(); return; }
      if (t.dataset.act === 'next') return goNext();
      if (t.dataset.rm) { toggle(index[t.dataset.rm] || { id: t.dataset.rm }); return; }
      if (t.dataset.uid) {
        var u = index[t.dataset.uid];
        if (!u) return;
        if (st.multi) toggle(u);
        else if (opts.onPickSingle) { sheet.close(); opts.onPickSingle(u); }
      }
    });

    mount();
    getRecents().then(function (r) { recents = r || []; remember(recents); renderList(); });
    return sheet;
  }

  function openNewChat() {
    if (GRP_OK === false) { toast('Group chats need a one-time setup — see group-chat-setup.sql'); }
    openPicker({
      title: 'New chat', multiTitle: 'New group', allowGroup: GRP_OK !== false,
      multi: false, minPick: MIN_OTHERS, submitLabel: 'Next',
      hint: 'Pick at least ' + MIN_OTHERS + ' people for a group',
      onPickSingle: function (u) { if (typeof openDM === 'function') openDM(u.id); },
      onSubmit: function (users, ctx) { showGroupDetails(ctx, users); }
    });
  }
  window.msgStartNew = openNewChat;
  window.openNewGroup = function () {
    openPicker({ title: 'New group', multi: true, minPick: MIN_OTHERS, submitLabel: 'Next',
      hint: 'Pick at least ' + MIN_OTHERS + ' people',
      onSubmit: function (users, ctx) { showGroupDetails(ctx, users); } });
  };

  function showGroupDetails(ctx, users) {
    var sheet = ctx.sheet, photoFile = null, busy = false;
    sheet.setHTML(
      '<div class="grp-head"><button type="button" class="grp-head-btn" data-dt="back" aria-label="Back">' + ICON.back + '</button>' +
      '<div class="grp-title">New group</div><span class="grp-head-spacer"></span></div>' +
      '<div class="grp-scroll"><div class="grp-details">' +
        '<button type="button" class="grp-photo-pick" data-dt="photo" aria-label="Group photo"><span class="grp-photo-ph" id="grp-dt-ph">' + ICON.camera + '</span><span class="grp-photo-plus">' + ICON.plus + '</span></button>' +
        '<input type="file" id="grp-dt-file" accept="image/*" hidden>' +
        '<div class="grp-field"><input id="grp-dt-name" class="grp-input" type="text" maxlength="40" placeholder="Group name" autocomplete="off"><span class="grp-count" id="grp-dt-count">0/40</span></div>' +
        '<div class="grp-section-title">Members · ' + (users.length + 1) + '</div>' +
        '<div class="grp-chip-wrap">' +
          '<span class="grp-chip static">' + avHtml({ id: myId(), username: myName(), avatar: (myProfile() || {}).avatar }, 'tiny') + '<span>You</span></span>' +
          users.map(function (u) { return '<span class="grp-chip static">' + avHtml(u, 'tiny') + '<span>' + esc(u.username) + '</span></span>'; }).join('') +
        '</div>' +
      '</div></div>' +
      '<div class="grp-foot has"><button type="button" class="grp-primary" data-dt="create" disabled>Create group</button></div>');

    var nameInp = sheet.body.querySelector('#grp-dt-name');
    var count = sheet.body.querySelector('#grp-dt-count');
    var btn = sheet.body.querySelector('[data-dt="create"]');
    var file = sheet.body.querySelector('#grp-dt-file');
    nameInp.addEventListener('input', function () {
      count.textContent = nameInp.value.length + '/40';
      btn.disabled = !nameInp.value.trim() || busy;
    });
    setTimeout(function () { try { nameInp.focus(); } catch (e) {} }, 380);
    sheet.body.querySelector('[data-dt="back"]').onclick = function () { ctx.back(); };
    sheet.body.querySelector('[data-dt="photo"]').onclick = function () { file.click(); };
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      photoFile = f;
      var ph = sheet.body.querySelector('#grp-dt-ph');
      ph.innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="">';
      ph.classList.add('has');
    });
    btn.onclick = async function () {
      var name = nameInp.value.trim();
      if (!name || busy) return;
      busy = true; btn.disabled = true; btn.textContent = 'Creating…';
      var made = await createGroup(name, users, photoFile);
      if (!made) { busy = false; btn.disabled = false; btn.textContent = 'Create group'; return; }
      sheet.close();
      openGroupChat(made.conv.id, made.conv, made.members);
    };
  }

  async function createGroup(name, users, photoFile) {
    var uid = myId();
    if (!uid) return null;
    var avatarUrl = null;
    if (photoFile) {
      try { avatarUrl = await uploadPhoto(photoFile); }
      catch (e) { toast('Photo upload failed — creating without it'); }
    }
    var c = await supabase.from('conversations')
      .insert({ created_by: uid, is_group: true, name: name, avatar_url: avatarUrl })
      .select('id, name, avatar_url, is_group, created_by, updated_at').single();
    if (c.error || !c.data) {
      console.warn('[groups] create', c.error);
      toast(/column|schema/i.test((c.error && c.error.message) || '')
        ? 'Group chats need the one-time database setup' : 'Could not create the group');
      return null;
    }
    var convId = c.data.id;
    var p1 = await supabase.from('conversation_participants')
      .insert({ conversation_id: convId, user_id: uid, role: 'admin' });
    if (p1.error) { console.warn('[groups] self', p1.error); toast('Could not create the group'); return null; }
    var rows = users.map(function (u) { return { conversation_id: convId, user_id: u.id, role: 'member' }; });
    var p2 = await supabase.from('conversation_participants').insert(rows);
    if (p2.error) { console.warn('[groups] members', p2.error); toast('Group created, but some people could not be added'); }

    // system messages go in BEFORE the chat opens so the first load includes them
    await postSystem(convId, myName() + ' created the group “' + name + '”');
    await postSystem(convId, myName() + ' added ' + listText(users.map(function (u) { return u.username; })));

    var mp = myProfile() || {};
    var members = [{ user_id: uid, role: 'admin', user: { id: uid, username: myName(), avatar: mp.avatar } }]
      .concat(users.map(function (u) { return { user_id: u.id, role: 'member', user: u }; }));
    if (typeof msgInboxLoaded !== 'undefined') msgInboxLoaded = false;
    _recents = null;
    groupNames[convId] = name;
    startMentionWatch();
    return { conv: c.data, members: members };
  }

  /* ═══════════════════════════ GROUP INFO ═══════════════════════════ */
  function openGroupInfo() {
    if (!grp) return;
    var sheet = makeSheet('grp-info');
    var fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.accept = 'image/*'; fileInput.hidden = true;
    sheet.sheet.appendChild(fileInput);

    function myRow() { return grp.members.find(function (m) { return m.user_id === myId(); }); }
    function amAdmin() { var r = myRow(); return !!r && r.role === 'admin'; }

    function render() {
      if (!grp) return;
      var conv = grp.conv || {}, members = grp.members, admin = amAdmin();
      var name = conv.name || autoName(members);
      var scroller = sheet.body.querySelector('.grp-scroll');
      var keep = scroller ? scroller.scrollTop : 0;
      sheet.setHTML(
        '<div class="grp-head"><span class="grp-head-spacer"></span><div class="grp-title">Group info</div>' +
        '<button type="button" class="grp-head-btn" data-act="close" aria-label="Close">' + ICON.close + '</button></div>' +
        '<div class="grp-scroll">' +
          '<div class="grp-hero">' +
            '<button type="button" class="grp-hero-av' + (admin ? ' editable' : '') + '" data-act="photo" ' + (admin ? '' : 'disabled') + '>' +
              groupAvatarHtml(conv, memberUsers(members, true), 'xl') +
              (admin ? '<span class="grp-cam">' + ICON.camera + '</span>' : '') +
            '</button>' +
            '<div class="grp-hero-name"><span>' + esc(name) + '</span>' +
              (admin ? '<button type="button" class="grp-icon-btn" data-act="rename" aria-label="Rename">' + ICON.pencil + '</button>' : '') + '</div>' +
            '<div class="grp-hero-sub">Group · ' + members.length + ' member' + (members.length === 1 ? '' : 's') + '</div>' +
          '</div>' +
          (admin && members.length < MAX_MEMBERS
            ? '<button type="button" class="grp-add-row" data-act="add"><span class="grp-add-ico">' + ICON.plus + '</span><span>Add members</span></button>' : '') +
          '<div class="grp-section-title">' + members.length + ' members</div>' +
          '<div class="grp-members">' +
            members.map(function (m) {
              var mine = m.user_id === myId();
              return '<button type="button" class="grp-row" data-mid="' + esc(m.user_id) + '">' + avHtml(m.user) +
                '<span class="grp-row-main"><span class="grp-row-name">' + esc(m.user.username) + (mine ? ' <i>(You)</i>' : '') + '</span>' +
                '<span class="grp-row-sub">' + esc(m.user.location || 'MistyNote') + '</span></span>' +
                (m.role === 'admin' ? '<span class="grp-badge">Admin</span>' : '') + '</button>';
            }).join('') +
          '</div>' +
          '<button type="button" class="grp-leave" data-act="leave">' + ICON.leave + '<span>Leave group</span></button>' +
          '<div class="grp-bottom-space"></div>' +
        '</div>');
      var sc = sheet.body.querySelector('.grp-scroll');
      if (sc) sc.scrollTop = keep;
    }
    grp.onChange = render;
    sheet.onClose = function () { if (grp && grp.onChange === render) grp.onChange = null; };
    render();

    sheet.sheet.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act],[data-mid]');
      if (!t || !grp) return;
      var act = t.dataset.act;
      if (act === 'close') return sheet.close();
      if (act === 'photo') { if (amAdmin()) fileInput.click(); return; }
      if (act === 'rename') {
        return promptBox({ title: 'Group name', value: (grp.conv.name || ''), placeholder: 'Group name', max: 40,
          onSave: function (v) { renameGroup(v); } });
      }
      if (act === 'add') return addMembersFlow();
      if (act === 'leave') {
        return confirmBox({ title: 'Leave group?', sub: 'You will stop receiving messages from this group.',
          confirm: 'Leave group', danger: true, onConfirm: function () { sheet.close(); leaveGroup(); } });
      }
      if (t.dataset.mid) memberActions(t.dataset.mid);
    });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (f) changePhoto(f);
    });
  }
  window.openGroupInfo = openGroupInfo;

  function memberActions(uid) {
    if (!grp) return;
    var m = grp.members.find(function (x) { return x.user_id === uid; });
    if (!m) return;
    var mine = uid === myId();
    var admin = !!grp.members.find(function (x) { return x.user_id === myId() && x.role === 'admin'; });
    var items = [];
    if (!mine) {
      items.push({ html: '<span class="grp-act-label">View profile</span>' + ICON.chev,
        fn: function () { closeAllSheets(); if (typeof showUserProfile === 'function') showUserProfile(uid); } });
      items.push({ html: '<span class="grp-act-label">Message ' + esc(m.user.username) + '</span>' + ICON.chev,
        fn: function () {
          closeAllSheets();
          if (typeof closeChat === 'function') closeChat();
          setTimeout(function () { if (typeof openDM === 'function') openDM(uid); }, 380);
        } });
    }
    if (admin && !mine) {
      items.push({ html: '<span class="grp-act-label">' + (m.role === 'admin' ? 'Remove as admin' : 'Make group admin') + '</span>' + ICON.chev,
        fn: function () { setAdmin(m, m.role !== 'admin'); } });
      items.push({ danger: true, html: '<span class="grp-act-label">Remove from group</span>' + ICON.leave,
        fn: function () {
          confirmBox({ title: 'Remove ' + m.user.username + '?', sub: 'They will no longer see new messages.',
            confirm: 'Remove', danger: true, onConfirm: function () { removeMember(m); } });
        } });
    }
    if (mine) {
      items.push({ danger: true, html: '<span class="grp-act-label">Leave group</span>' + ICON.leave,
        fn: function () { confirmBox({ title: 'Leave group?', sub: 'You will stop receiving messages from this group.',
          confirm: 'Leave group', danger: true, onConfirm: function () { leaveGroup(); } }); } });
    }
    if (items.length) actionSheet(m.user.username, items);
  }

  function addMembersFlow() {
    if (!grp) return;
    var exclude = {};
    grp.members.forEach(function (m) { exclude[m.user_id] = 1; });
    var room = MAX_MEMBERS - grp.members.length;
    if (room <= 0) return toast('This group is full');
    openPicker({
      title: 'Add members', multi: true, minPick: 1, maxPick: room, submitLabel: 'Add', exclude: exclude,
      onSubmit: async function (users, ctx) {
        var ok = await addMembers(users);
        if (ok) ctx.sheet.close();
      }
    });
  }
  async function addMembers(users) {
    if (!grp) return false;
    var convId = grp.id;
    var rows = users.map(function (u) { return { conversation_id: convId, user_id: u.id, role: 'member' }; });
    var r = await supabase.from('conversation_participants').insert(rows);
    if (r.error) { console.warn('[groups] add', r.error); toast('Could not add members'); return false; }
    users.forEach(function (u) { grp.members.push({ user_id: u.id, role: 'member', user: u }); });
    await postSystem(convId, myName() + ' added ' + listText(users.map(function (u) { return u.username; })));
    refreshHeader();
    if (grp.onChange) grp.onChange();
    return true;
  }
  async function removeMember(m) {
    if (!grp) return;
    var convId = grp.id;
    var r = await supabase.from('conversation_participants').delete()
      .eq('conversation_id', convId).eq('user_id', m.user_id);
    if (r.error) { console.warn('[groups] remove', r.error); return toast('Could not remove ' + m.user.username); }
    grp.members = grp.members.filter(function (x) { return x.user_id !== m.user_id; });
    await postSystem(convId, myName() + ' removed ' + m.user.username);
    refreshHeader();
    if (grp.onChange) grp.onChange();
  }
  async function setAdmin(m, makeAdmin) {
    if (!grp) return;
    var r = await supabase.from('conversation_participants').update({ role: makeAdmin ? 'admin' : 'member' })
      .eq('conversation_id', grp.id).eq('user_id', m.user_id);
    if (r.error) { console.warn('[groups] role', r.error); return toast('Could not update admin'); }
    m.role = makeAdmin ? 'admin' : 'member';
    if (makeAdmin) await postSystem(grp.id, myName() + ' made ' + m.user.username + ' an admin');
    grp.members.sort(function (a, b) {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return String(a.user.username).localeCompare(String(b.user.username));
    });
    if (grp.onChange) grp.onChange();
  }
  async function renameGroup(name) {
    if (!grp) return;
    var r = await supabase.from('conversations').update({ name: name }).eq('id', grp.id);
    if (r.error) { console.warn('[groups] rename', r.error); return toast('Could not rename the group'); }
    grp.conv = Object.assign({}, grp.conv, { name: name });
    await postSystem(grp.id, myName() + ' renamed the group to “' + name + '”');
    refreshHeader();
    if (grp.onChange) grp.onChange();
    if (typeof msgInboxLoaded !== 'undefined') msgInboxLoaded = false;
  }
  async function changePhoto(file) {
    if (!grp) return;
    toast('Updating photo…');
    try {
      var url = await uploadPhoto(file);
      var r = await supabase.from('conversations').update({ avatar_url: url }).eq('id', grp.id);
      if (r.error) throw r.error;
      grp.conv = Object.assign({}, grp.conv, { avatar_url: url });
      await postSystem(grp.id, myName() + ' changed the group photo');
      refreshHeader();
      if (grp.onChange) grp.onChange();
      if (typeof msgInboxLoaded !== 'undefined') msgInboxLoaded = false;
    } catch (e) { console.warn('[groups] photo', e); toast('Could not update the photo'); }
  }
  async function leaveGroup() {
    if (!grp) return;
    var convId = grp.id, uid = myId();
    var mine = grp.members.find(function (m) { return m.user_id === uid; });
    var others = grp.members.filter(function (m) { return m.user_id !== uid; });
    try {
      // never leave a group without an admin
      if (mine && mine.role === 'admin' && others.length && !others.some(function (m) { return m.role === 'admin'; })) {
        var next = others.slice().sort(function (a, b) { return String(a.joined_at || '').localeCompare(String(b.joined_at || '')); })[0];
        await supabase.from('conversation_participants').update({ role: 'admin' })
          .eq('conversation_id', convId).eq('user_id', next.user_id);
      }
      await postSystem(convId, myName() + ' left');
      var r = await supabase.from('conversation_participants').delete().eq('conversation_id', convId).eq('user_id', uid);
      if (r.error) throw r.error;
      toast('You left the group');
      closeAllSheets();
      _recents = null;
      if (typeof closeChat === 'function') closeChat();
    } catch (e) { console.warn('[groups] leave', e); toast('Could not leave the group'); }
  }

  console.log('[groups] ready');
})();
