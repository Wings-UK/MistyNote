/* ═══════════════════════════════════════════

   MISTYNOTE — app-core.js

   Auth, init, routing, navigation, onboarding,

   location, validation, username picker

═══════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════

   MISTYNOTE — app.js

   Complete rewrite: clean architecture, mobile-first

═══════════════════════════════════════════════════════════ */

'use strict';

// ── R2 MEDIA UPLOAD (Cloudflare Worker) ───────────────────
const R2_UPLOAD_URL = 'https://mistynote-upload.jeremiahabraham47.workers.dev';

/**
 * Upload a File or Blob to Cloudflare R2 via Worker.
 * Returns public URL string. Throws on failure.
 * @param {File|Blob} fileOrBlob
 * @param {string} folder e.g. 'avatars' | 'posts' | 'videos' | 'covers'
 * @param {string} [filename]
 */
/** Copy File/Blob into a stable Blob so mobile browsers cannot invalidate it mid-upload. */
async function snapshotStableBlob(fileOrBlob, fallbackType) {
  if (!fileOrBlob) throw new Error('No file to upload');
  const type = (fileOrBlob.type || fallbackType || 'application/octet-stream');
  try {
    // Fast path: already a plain Blob with size
    if (fileOrBlob instanceof Blob && fileOrBlob.size > 0 && !(fileOrBlob instanceof File)) {
      return fileOrBlob;
    }
  } catch (e) {}
  try {
    const buf = await fileOrBlob.arrayBuffer();
    if (!buf || !buf.byteLength) throw new Error('Empty file');
    return new Blob([buf], { type: type });
  } catch (e1) {
    // Fallback: FileReader
    const buf = await new Promise(function(resolve, reject) {
      try {
        const reader = new FileReader();
        reader.onload = function() { resolve(reader.result); };
        reader.onerror = function() { reject(reader.error || new Error('read failed')); };
        reader.readAsArrayBuffer(fileOrBlob);
      } catch (e) { reject(e); }
    });
    if (!buf || !buf.byteLength) throw new Error('Empty file');
    return new Blob([buf], { type: type });
  }
}

/**
 * Upload a File or Blob to Cloudflare R2 via Worker.
 * Snapshots bytes first, retries with backoff, longer timeout for video.
 * Returns public URL string. Throws on failure.
 */
async function uploadToR2(fileOrBlob, folder, filename) {
  if (!fileOrBlob) throw new Error('No file to upload');
  const name = filename || (fileOrBlob && fileOrBlob.name) || ('file_' + Date.now() + '.bin');
  const folderName = folder || 'uploads';
  const isVideo = /video|chat-video|\.(mp4|mov|webm|m4v|3gp)$/i.test(folderName + name + (fileOrBlob.type || ''));
  const maxAttempts = isVideo ? 5 : 4;
  const timeoutMs = isVideo ? 180000 : 120000;

  // Stabilize bytes immediately (critical on mobile Chrome)
  let stable;
  try {
    stable = await snapshotStableBlob(fileOrBlob, fileOrBlob.type || (isVideo ? 'video/mp4' : 'image/jpeg'));
  } catch (e) {
    // last resort: use original
    stable = fileOrBlob;
  }
  if (!stable || !stable.size) throw new Error('Empty file — pick the media again');

  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // Fresh FormData each attempt (body can only be read once)
      const form = new FormData();
      form.append('file', stable, name);
      form.append('folder', folderName);

      const controller = new AbortController();
      const timer = setTimeout(function() { controller.abort(); }, timeoutMs);
      let res;
      try {
        res = await fetch(R2_UPLOAD_URL, {
          method: 'POST',
          body: form,
          signal: controller.signal,
          // no custom headers — let browser set multipart boundary
        });
      } finally {
        clearTimeout(timer);
      }

      let data = {};
      const text = await res.text();
      try { data = JSON.parse(text); } catch (e) {
        if (!res.ok) throw new Error('Upload failed (' + res.status + ')');
      }
      if (!res.ok || !data.publicUrl) {
        const errMsg = (data && data.error) || ('Upload failed (' + res.status + ')');
        // Retry on 5xx / 408 / 429
        if (res.status >= 500 || res.status === 408 || res.status === 429) {
          throw new Error(errMsg);
        }
        // Non-retryable 4xx except we still retry once for flaky workers
        if (res.status >= 400 && res.status < 500 && attempt >= 2) {
          throw new Error(errMsg);
        }
        throw new Error(errMsg);
      }
      return data.publicUrl;
    } catch (e) {
      lastErr = e;
      const msg = (e && e.message) || String(e);
      console.warn('[R2] attempt ' + attempt + '/' + maxAttempts + ' failed:', msg);
      // AbortError → network/timeout, always retry
      if (attempt < maxAttempts) {
        const delay = Math.min(8000, 700 * Math.pow(1.7, attempt - 1));
        await new Promise(function(r) { setTimeout(r, delay); });
      }
    }
  }
  throw lastErr || new Error('Upload failed after retries');
}

/** Guess media kind when mobile browsers leave file.type empty */
function guessMediaKind(file) {
  const t = (file && file.type || '').toLowerCase();
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('video/')) return 'video';
  const name = (file && file.name || '').toLowerCase();
  if (/\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/.test(name)) return 'image';
  if (/\.(mp4|mov|webm|m4v|3gp|mkv)$/.test(name)) return 'video';
  return '';
}

/**
 * Compress image to JPEG when the browser can decode it.
 * Returns null if decode fails (HEIC on some Android Chrome, etc.) —
 * caller should upload the original file instead.
 */
async function compressImageFile(fileOrBlob, maxPx = 1200, quality = 0.82) {
  if (!fileOrBlob) throw new Error('No image');

  const drawToBlob = (w0, h0, drawFn) => new Promise((resolve, reject) => {
    try {
      const scale = Math.min(1, maxPx / Math.max(w0, h0, 1));
      const w = Math.max(1, Math.round(w0 * scale));
      const h = Math.max(1, Math.round(h0 * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('No canvas')); return; }
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      drawFn(ctx, w, h);
      if (canvas.toBlob) {
        canvas.toBlob(
          b => b ? resolve(b) : reject(new Error('toBlob failed')),
          'image/jpeg',
          quality
        );
      } else {
        try {
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          fetch(dataUrl).then(r => r.blob()).then(resolve).catch(reject);
        } catch (e) { reject(e); }
      }
    } catch (e) { reject(e); }
  });

  // 1) createImageBitmap
  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(fileOrBlob);
      try {
        const blob = await drawToBlob(bitmap.width, bitmap.height, (ctx, w, h) => {
          ctx.drawImage(bitmap, 0, 0, w, h);
        });
        try { bitmap.close(); } catch (e) {}
        return blob;
      } catch (e) {
        try { bitmap.close(); } catch (e2) {}
      }
    }
  } catch (e) { /* fall through */ }

  // 2) FileReader + Image
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('read fail'));
      reader.readAsDataURL(fileOrBlob);
    });
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('decode fail'));
      i.src = dataUrl;
    });
    return await drawToBlob(img.naturalWidth || img.width, img.naturalHeight || img.height, (ctx, w, h) => {
      ctx.drawImage(img, 0, 0, w, h);
    });
  } catch (e) {
    return null; // signal: upload original
  }
}

/**
 * Upload image: compress when possible, otherwise upload original bytes.
 * Preview success is NOT required.
 */
async function uploadImageToR2(fileOrBlob, folder, filename) {
  const base = filename || ('img_' + Date.now());
  let blob = null;
  try {
    blob = await compressImageFile(fileOrBlob, 1200, 0.82);
  } catch (e) {
    blob = null;
  }
  if (blob && blob.size > 0) {
    return uploadToR2(blob, folder || 'posts', base.endsWith('.jpg') ? base : base + '.jpg');
  }
  // Mobile couldn't decode (HEIC etc.) — still upload original file
  console.warn('[R2] compress skipped, uploading original');
  const origName = (fileOrBlob && fileOrBlob.name) || (base + '.jpg');
  return uploadToR2(fileOrBlob, folder || 'posts', origName);
}

/** Snapshot a File so mobile Chrome cannot invalidate it after the picker closes */
async function snapshotFile(file) {
  if (!file) return null;
  try {
    const buf = await file.arrayBuffer();
    const type = file.type || (guessMediaKind(file) === 'video' ? 'video/mp4' : 'application/octet-stream');
    return {
      blob: new Blob([buf], { type }),
      name: file.name || ('file_' + Date.now()),
      type,
      size: buf.byteLength,
    };
  } catch (e) {
    // Fallback: slice copy
    const type = file.type || 'application/octet-stream';
    return {
      blob: file.slice(0, file.size, type),
      name: file.name || ('file_' + Date.now()),
      type,
      size: file.size,
    };
  }
}



// ── CONTENT PROTECTION ─────────────────────────────────────

// Block right-click context menu globally

document.addEventListener('contextmenu', e => e.preventDefault());

// Block image/media drag

document.addEventListener('dragstart', e => {

  if (e.target.tagName === 'IMG' || e.target.tagName === 'VIDEO') e.preventDefault();

});

// ── STATE ──────────────────────────────────────────────────

let currentUser = null;

let currentProfile = null;

let viewingProfile = null; // other user currently being viewed

let feedOffset = 0;

let feedLoading = false;

let feedExhausted = false;

let currentFeedTab = 'for-you'; // 'for-you' | 'following'

// Active moments map — userId → { type: 'regular'|'commerce'|'live'|'live_commerce' }

// Seeded from demo for now — replace with DB query when moments are built

const activeMoments = new Map();

let unreadCount = 0;

let notifChannel = null;

let postsChannel = null;

let selectedFile = null;

let repostTargetId = null;

let repostTargetBtn = null;

let slideStack = [];           // navigation stack for back button

let lastMainPage = 'feed';     // track which main tab was active before sliding

let longPressTimer = null;

let detailPostId = null;

let detailCommentParentId = null;

let editAvatarFile = null;

let editCoverFile = null;

const likedPosts = new Set();

const repostedPosts = new Map();   // postId → myRepostId

const loadedPostIds = new Set();

const savedPosts = new Set();      // postIds saved/bookmarked by current user

const MAX_CHARS = 280;

// ── WAIT FOR SUPABASE ──────────────────────────────────────

// ══════════════════════════════════════════

// UPLOAD PROGRESS — COMPOSE BUTTON RING

// ══════════════════════════════════════════

const uploadState = {

  status: 'idle', // idle | uploading | success | failed

  retryFn: null,

  pendingPostData: null,

};

const RING_CIRCUMFERENCE = 138.2; // 2 * PI * 22

function setComposeRing(status, progress = 0) {

  // ── Profile FAB ring only — nav market button no longer has compose ring ──

  const fab      = document.getElementById('profile-compose-fab');

  const fabRing  = document.getElementById('profile-fab-ring');

  const fabFill  = document.getElementById('profile-fab-ring-fill');

  const fabIcon  = document.getElementById('profile-fab-icon');

  uploadState.status = status;

  if (status === 'idle') {

    if (fabRing) fabRing.style.display = 'none';

    if (fabIcon) { fabIcon.style.display = ''; fabIcon.innerHTML = `<path d="M12 5v14M5 12h14" stroke="white" stroke-width="2.5" stroke-linecap="round"/>`; }

    if (fab)    fab.classList.remove('fab-uploading','fab-success','fab-failed');

  } else if (status === 'uploading') {

    const offset = RING_CIRCUMFERENCE - (progress / 100) * RING_CIRCUMFERENCE;

    if (fabRing) { fabRing.style.display = ''; if (fabFill) fabFill.style.strokeDashoffset = offset; }

    if (fabIcon) { fabIcon.style.display = 'none'; }

    if (fab)    { fab.classList.add('fab-uploading'); fab.classList.remove('fab-success','fab-failed'); }

  } else if (status === 'success') {

    if (fab)    fab.classList.add('fab-success');

    if (fabIcon) { fabIcon.style.display = ''; fabIcon.innerHTML = `<path d="M20 6L9 17l-5-5" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`; }

    if (fabRing) fabRing.style.display = 'none';

    setTimeout(() => setComposeRing('idle'), 2000);

  } else if (status === 'failed') {

    if (fab)    fab.classList.add('fab-failed');

    if (fabIcon) { fabIcon.style.display = ''; fabIcon.innerHTML = `<path d="M12 9v4M12 17h.01" stroke="white" stroke-width="2.5" stroke-linecap="round"/><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`; }

    if (fabRing) fabRing.style.display = 'none';

  }

}

function composeOrRetry() {

  if (uploadState.status === 'uploading') return; // ignore tap while uploading

  if (uploadState.status === 'failed') {

    // Show retry / discard action sheet

    showActionSheet([

      { label: 'Retry Upload', action: () => { if (uploadState.retryFn) uploadState.retryFn(); } },

      { label: 'Discard Post', style: 'destructive', action: () => {

        uploadState.retryFn = null;

        uploadState.pendingPostData = null;

        setComposeRing('idle');

      }},

      { label: 'Cancel', action: () => {} }

    ]);

    return;

  }

  openComposer();

}

// ══════════════════════════════════════════

// ROUTER

// ══════════════════════════════════════════

// ═══════════════════════════════════════════════════════════

// ROUTER — disabled (deep links removed, homepage only)

// pushRoute/replaceRoute kept as no-ops so call sites don't break

// ═══════════════════════════════════════════════════════════

function getRoute()          { return { type: 'home' }; }

function pushRoute(path)     { /* no-op */ }

function replaceRoute(path)  { /* no-op */ }

async function handleRoute() { /* no-op */ }

// ═══════════════════════════════════════════════════════════

// BACK BUTTON — Mobile Back Navigation

// ═══════════════════════════════════════════════════════════

let _backReady = false;

function _initBackButton() {

  if (_backReady) return;

  _backReady = true;

  // Push an extra entry so first back press fires popstate

  window.history.pushState(null, '', window.location.pathname);

  addExitDialogStyles();

}

function addExitDialogStyles() {

  if (document.getElementById('exit-dialog-styles')) return;

  const style = document.createElement('style');

  style.id = 'exit-dialog-styles';

  style.textContent = [

    '.exit-dialog-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0);backdrop-filter:blur(0);z-index:100000;display:flex;align-items:flex-end;justify-content:center;transition:background .2s ease,backdrop-filter .2s ease;pointer-events:none;}',

    '.exit-dialog-overlay.visible{background:rgba(0,0,0,0.5);backdrop-filter:blur(8px);pointer-events:all;}',

    '.exit-dialog{background:var(--bg,#fff);border-radius:20px 20px 0 0;width:100%;max-width:480px;padding:16px 20px calc(30px + env(safe-area-inset-bottom,0px));transform:translateY(100%);transition:transform .3s cubic-bezier(.32,.72,0,1);box-shadow:0 -4px 20px rgba(0,0,0,.15);}',

    '.exit-dialog-overlay.visible .exit-dialog{transform:translateY(0);}',

    '.exit-dialog-handle{width:36px;height:4px;background:var(--border,#e5e7eb);border-radius:2px;margin:0 auto 20px;}',

    '.exit-dialog-title{font-size:17px;font-weight:700;color:var(--text,#111);text-align:center;margin-bottom:8px;}',

    '.exit-dialog-message{font-size:14px;color:var(--text2,#6b7280);text-align:center;margin-bottom:24px;line-height:1.5;}',

    '.exit-dialog-btn{width:100%;padding:14px;border-radius:12px;border:none;font-size:16px;font-weight:600;cursor:pointer;transition:transform .1s ease;-webkit-tap-highlight-color:transparent;}',

    '.exit-dialog-btn:active{transform:scale(0.98);}',

    '.exit-dialog-confirm{background:#ff3b5c;color:#fff;margin-bottom:10px;display:block;}',

    '.exit-dialog-cancel{background:var(--bg2,#f3f4f6);color:var(--text,#111);display:block;}'

  ].join('');

  document.head.appendChild(style);

}

function _getActiveMainPage() {

  const pages = ['feed', 'discover', 'notifications', 'profile', 'market'];

  for (const id of pages) {

    if (document.getElementById('page-' + id)?.classList.contains('active')) return id;

  }

  return 'feed';

}

function _getActiveProfileTab() {

  return document.querySelector('#prf-tabs .prf-icon-tab.active')?.dataset?.tab || 'list';

}

function closeExitDialog() {

  const d = document.getElementById('mn-exit-dialog');

  if (!d) return;

  d.classList.remove('visible');

  setTimeout(() => d.remove(), 300);

}

function showExitConfirm() {

  if (document.getElementById('mn-exit-dialog')) return;

  const overlay = document.createElement('div');

  overlay.id = 'mn-exit-dialog';

  overlay.className = 'exit-dialog-overlay';

  overlay.innerHTML =

    '<div class="exit-dialog">' +

    '<div class="exit-dialog-handle"></div>' +

    '<div class="exit-dialog-title">Leave MistyNote?</div>' +

    '<div class="exit-dialog-message">Everything will be here when you come back.</div>' +

    '<button class="exit-dialog-btn exit-dialog-confirm" id="exit-confirm">Exit</button>' +

    '<button class="exit-dialog-btn exit-dialog-cancel" id="exit-cancel">Stay</button>' +

    '</div>';

  document.body.appendChild(overlay);

  setTimeout(() => overlay.classList.add('visible'), 10);

  document.getElementById('exit-confirm').onclick = () => {

    closeExitDialog();

    _backReady = false;

    setTimeout(() => window.history.back(), 350);

  };

  document.getElementById('exit-cancel').onclick = closeExitDialog;

  overlay.addEventListener('click', e => { if (e.target === overlay) closeExitDialog(); });

}

function handlePhysicalBack() {

  // Always push immediately so next back press is also intercepted

  window.history.pushState(null, '', window.location.pathname);

  // P1: Exit dialog

  if (document.getElementById('mn-exit-dialog')) {

    closeExitDialog(); return;

  }

  // P1: Composer

  if (document.getElementById('mn-composer')) {

    closeComposer(); return;

  }

  // P1: Action sheet

  const as = document.querySelector('.action-sheet-overlay');

  if (as) { as.remove(); return; }

  // P1: Echoes overlay

  if (document.getElementById('echoes-overlay')?.classList.contains('open')) {

    closeEchoes(); return;

  }

  // P1: Follow list

  if (document.getElementById('follow-list-overlay')?.classList.contains('visible')) {

    closeFollowList(); return;

  }

  // P1: Video fullscreen

  if (document.getElementById('video-fs')?.classList.contains('active')) {

    closeVideoFS(); return;

  }

  // P1: Chat image viewer

  const civ = document.getElementById('chat-img-viewer');

  if (civ) { civ.remove(); return; }

  // P1: Emoji tray

  const emoji = document.querySelector('.mnc-emoji-tray, .composer-emoji-picker');

  if (emoji) { emoji.remove(); return; }

// P2: Slide stack
if (slideStack.length > 0) {
  slideBack();

  // ✅ After sliding back, if we landed on the feed, refresh Pulse cards
  setTimeout(() => {
    const feedPage = document.getElementById('page-feed');
    if (feedPage && feedPage.classList.contains('active')) {
      if (typeof loadPulseMoments === 'function') {
        loadPulseMoments();
      }
    }
  }, 350); // wait for the slide animation to finish

  return;
}

  // P3: Main page sub-tab logic

  const page = _getActiveMainPage();

  // Feed: following tab → for-you

  if (page === 'feed' && currentFeedTab === 'following') {

    const btn = document.getElementById('feed-tab-foryou');

    if (btn) setFeedTab('for-you', btn);

    return;

  }

  // Discover: search active → clear (tab first if not on posts)

  if (page === 'discover' && (document.getElementById('disc-input')?.value || '').trim()) {

    const _discTab = (typeof Disc !== 'undefined' ? Disc.tab : null);

    if (_discTab && _discTab !== 'posts') {

      const btn = document.querySelector('.disc-tab[data-tab="posts"]');

      if (btn) discTab('posts', btn);

    } else {

      discClear();

    }

    return;

  }

  // Profile: non-list tab → list tab

  if (page === 'profile' && _getActiveProfileTab() !== 'list') {

    const btn = document.querySelector('#prf-tabs .prf-icon-tab[data-tab="list"]');

    if (btn) switchPrfTab('list', btn);

    return;

  }

  // P4: Non-home page → go to feed

  if (page !== 'feed') {

    navTo('feed'); return;

  }

  // P5: Home, clean → exit dialog

  showExitConfirm();

}

window.addEventListener('popstate', () => {

  if (!_backReady) return;

  handlePhysicalBack();

});

// ══════════════════════════════════════════

// USERNAME / BIO VALIDATION

// ══════════════════════════════════════════

function validateUsername(raw) {

  // Strip leading @ if present

  const username = raw.replace(/^@/, '').trim();

  if (!username) return { valid: false, error: 'Username is required', value: '' };

  if (username.length < 3) return { valid: false, error: 'At least 3 characters required', value: username };

  if (username.length > 15) return { valid: false, error: 'Max 15 characters', value: username };

  if (!/^[a-z0-9_]+$/.test(username)) return { valid: false, error: 'Only lowercase letters, numbers and _ allowed', value: username };

  if (/^_/.test(username) || /_$/.test(username)) return { valid: false, error: 'Cannot start or end with underscore', value: username };

  if (/__/.test(username)) return { valid: false, error: 'No consecutive underscores', value: username };

  return { valid: true, error: '', value: username };

}

function sanitizeUsernameInput(input) {

  // Force lowercase, strip invalid chars as user types

  return input.toLowerCase().replace(/[^a-z0-9_]/g, '');

}

window.addEventListener('supabase-ready', init);

// ── INIT ──────────────────────────────────────────────────


/** True if user is deactivated or suspended (active ban). */
function isAccountRestricted(u) {
  if (!u) return false;
  const truthy = (v) => v === true || v === 'true' || v === 1 || v === '1' || v === 't' || v === 'yes';
  if (truthy(u.is_deactivated)) return true;
  if (!truthy(u.is_suspended)) return false;
  if (!u.suspended_until) return true; // permanent
  try {
    return new Date(u.suspended_until).getTime() > Date.now();
  } catch (e) {
    return true;
  }
}

function accountRestrictionMessage(u) {
  if (!u) return 'This account is restricted.';
  if (u.is_deactivated) return 'This account has been deactivated.';
  if (u.is_suspended) {
    if (u.suspended_until) {
      try {
        const d = new Date(u.suspended_until);
        return 'This account is suspended until ' + d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) +
          (u.suspension_reason ? ' · ' + u.suspension_reason : '');
      } catch (e) {}
    }
    return 'This account is suspended' + (u.suspension_reason ? ' · ' + u.suspension_reason : '.');
  }
  return 'This account is restricted.';
}

function showAccountRestrictedScreen(profile) {
  try {
    const app = document.getElementById('app');
    if (app) { app.classList.add('hidden'); app.style.display = 'none'; }
    const auth = document.getElementById('auth-screen');
    if (auth) auth.style.display = 'none';
    // Hide any other shells
    document.querySelectorAll('.page, #main-app, #app-shell').forEach(function(el) {
      try { el.style.display = 'none'; } catch (e) {}
    });
  } catch (e) {}
  let el = document.getElementById('account-restricted-screen');
  if (!el) {
    el = document.createElement('div');
    el.id = 'account-restricted-screen';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0a0612;color:#fff;display:flex;align-items:center;justify-content:center;padding:28px;font-family:var(--font,system-ui)';
    document.body.appendChild(el);
  }
  const msg = accountRestrictionMessage(profile);
  el.innerHTML =
    '<div style="max-width:360px;text-align:center">' +
      '<div style="width:64px;height:64px;border-radius:18px;margin:0 auto 18px;background:rgba(251,113,133,0.15);display:flex;align-items:center;justify-content:center;font-size:28px">🚫</div>' +
      '<div style="font-size:22px;font-weight:800;letter-spacing:-0.4px;margin-bottom:10px">Account restricted</div>' +
      '<div style="font-size:14px;line-height:1.5;color:rgba(255,255,255,0.65);margin-bottom:22px">' + (typeof escHtml === 'function' ? escHtml(msg) : msg) + '</div>' +
      '<button type="button" id="restricted-signout-btn" style="width:100%;padding:14px;border:none;border-radius:14px;background:linear-gradient(135deg,#7c3aed,#6C47FF);color:#fff;font-weight:800;font-size:15px">Sign out</button>' +
      '<div style="margin-top:14px;font-size:12px;color:rgba(255,255,255,0.35)">Contact support@mistynote.com if you believe this is a mistake.</div>' +
    '</div>';
  el.style.display = 'flex';
  document.getElementById('restricted-signout-btn')?.addEventListener('click', async function() {
    try { await supabase.auth.signOut(); } catch (e) {}
    location.reload();
  });
}

async function enforceOwnAccountStatus() {
  if (!currentUser) return false;
  let p = null;
  try {
    // Always re-fetch restriction columns — never trust a stale currentProfile
    const { data, error } = await supabase
      .from('users')
      .select('id, username, is_suspended, suspended_until, suspension_reason, is_deactivated, warn_count, last_warn_message')
      .eq('id', currentUser.id)
      .maybeSingle();
    if (error) {
      console.warn('[restrict] fetch error', error.message || error);
    }
    p = data;
    if (data) {
      if (typeof currentProfile === 'object' && currentProfile) Object.assign(currentProfile, data);
      else currentProfile = data;
    }
  } catch (e) {
    console.warn('[restrict]', e);
  }
  // Fallback to currentProfile if select failed
  if (!p) p = (typeof currentProfile !== 'undefined') ? currentProfile : null;

  console.log('[restrict] check', {
    id: currentUser.id,
    is_suspended: p && p.is_suspended,
    is_deactivated: p && p.is_deactivated,
    suspended_until: p && p.suspended_until,
  });

  if (isAccountRestricted(p)) {
    showAccountRestrictedScreen(p);
    try { await supabase.auth.signOut(); } catch (e) {}
    currentUser = null;
    currentProfile = null;
    return true;
  }
  if (p && Number(p.warn_count) > 0 && p.last_warn_message && !window._warnShown) {
    window._warnShown = true;
    try { showToast('Warning: ' + String(p.last_warn_message).slice(0, 120)); } catch (e) {}
  }
  return false;
}


async function init() {

  try {

    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {

      showAuthScreen();

      return;

    }

    currentUser = session.user;

    const { data: profile } = await supabase

      .from('users').select('username').eq('id', currentUser.id).maybeSingle();

    if (!profile?.username) {

      showUsernamePicker(currentUser);

      return;

    }

    if (await enforceOwnAccountStatus()) return;
    await bootApp();

  } catch (e) {

    console.error('Init error:', e);

    showAuthScreen();

  }

}

// showDeepLinkSplash / hideDeepLinkSplash removed — deep links disabled

// ══════════════════════════════════════════

// LOCATION — silent auto-detect on every boot

// ══════════════════════════════════════════

// ── Silent background location detection — every session ──

// No UI, no manual input, retries automatically, always current

async function detectAndSaveLocation() {

  if (!currentUser) return;

  if (!navigator.geolocation) return;

  _gpsAttempt(currentUser.id, true, 0);

}

function _gpsAttempt(userId, highAccuracy, attempt) {

  navigator.geolocation.getCurrentPosition(

    async (pos) => {

      try {

        const { latitude, longitude } = pos.coords;

        const res = await fetch(

          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`

        );

        if (!res.ok) throw new Error('api_fail');

        const data = await res.json();

        const city    = data.locality || data.city || data.principalSubdivision || '';

        const state   = data.principalSubdivision || '';

        const country = data.countryName || '';

        const parts   = [city];

        if (state && state !== city) parts.push(state);

        if (country) parts.push(country);

        const location = parts.filter(Boolean).join(', ');

        if (location && country) {

          // Save silently — update every session so it's always current

          await supabase.from('users').update({ location }).eq('id', userId).catch(() => {});

          if (currentProfile && currentUser?.id === userId) {

            currentProfile.location = location;

            if (document.getElementById('page-profile')?.classList.contains('active')) {

              renderMyProfile();

            }

          }

        } else if (attempt < 2) {

          // Data returned but no usable location — retry after delay

          setTimeout(() => _gpsAttempt(userId, false, attempt + 1), 3000);

        }

      } catch(e) {

        // API failed — retry up to 2 times with increasing delay

        if (attempt < 2) {

          setTimeout(() => _gpsAttempt(userId, false, attempt + 1), (attempt + 1) * 4000);

        }

      }

    },

    (err) => {

      if (err.code === 1) return; // Permission denied — respect user choice, silent

      // Timeout or unavailable — retry with low accuracy

      if (highAccuracy && attempt < 2) {

        setTimeout(() => _gpsAttempt(userId, false, attempt + 1), 2000);

      }

    },

    {

      timeout: highAccuracy ? 12000 : 20000,

      maximumAge: highAccuracy ? 0 : 600000,

      enableHighAccuracy: highAccuracy

    }

  );

}

function sortMomentsRow() {

  const row = document.getElementById('stories-row');

  if (!row) return;

  // Move all .seen cards to the end, keeping unseen at front

  const seen   = Array.from(row.querySelectorAll('.moment-card.seen'));

  const unseen = Array.from(row.querySelectorAll('.moment-card:not(.seen)'));

  // Re-append: add button stays first (it's not .moment-card), then unseen, then seen

  unseen.forEach(el => row.appendChild(el));

  seen.forEach(el  => row.appendChild(el));

}

// ══════════════════════════════════════════

// USERNAME PICKER — for Google sign-up

// ══════════════════════════════════════════

function showUsernamePicker(user) {

  const picker = document.getElementById('username-picker');

  const authScreen = document.getElementById('auth-screen');

  const app = document.getElementById('app');

  if (authScreen) authScreen.style.display = 'none';

  if (app) app.classList.add('hidden');

  if (picker) picker.classList.remove('hidden');

  // Show their Google avatar

  const avatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || '';

  const avatarEl = document.getElementById('up-avatar');

  if (avatarEl) {

    if (avatar) { avatarEl.src = avatar; }

    else { avatarEl.style.background = 'rgba(108,71,255,0.3)'; }

  }

}

function hideUsernamePicker() {

  const picker = document.getElementById('username-picker');

  if (picker) picker.classList.add('hidden');

}

let upDebounce = null;

function validateUsernamePickerInput(input) {

  const btn = document.getElementById('up-btn');

  const wrap = document.getElementById('up-input-wrap');

  const hint = document.getElementById('up-hint');

  const err  = document.getElementById('up-error');

  const val  = input.value.trim().toLowerCase();

  // Clear debounce

  clearTimeout(upDebounce);

  err.classList.add('hidden');

  wrap.classList.remove('valid', 'error');

  btn.disabled = true;

  if (!val) { hint.style.display = 'block'; return; }

  hint.style.display = 'none';

  // Basic validation

  if (!/^[a-z0-9_]+$/.test(val)) {

    wrap.classList.add('error');

    err.textContent = 'Only letters, numbers and underscores allowed';

    err.classList.remove('hidden');

    return;

  }

  if (val.length < 3) {

    wrap.classList.add('error');

    err.textContent = 'Username must be at least 3 characters';

    err.classList.remove('hidden');

    return;

  }

  // Debounce availability check

  upDebounce = setTimeout(async () => {

    const { data } = await supabase.from('users').select('id').eq('username', val).maybeSingle();

    if (data) {

      wrap.classList.add('error');

      err.textContent = 'Username already taken — try another';

      err.classList.remove('hidden');

    } else {

      wrap.classList.add('valid');

      btn.disabled = false;

    }

  }, 400);

}

async function submitUsernamePicker() {

  if (!currentUser) return;

  const input = document.getElementById('up-username-input');

  const btn   = document.getElementById('up-btn');

  const loader = document.getElementById('up-loader');

  const btnText = document.getElementById('up-btn-text');

  const username = input.value.trim().toLowerCase();

  if (!username) return;

  btn.disabled = true;

  loader.classList.remove('hidden');

  btnText.style.display = 'none';

  try {

    // Double-check availability

    const { data: existing } = await supabase.from('users').select('id').eq('username', username).maybeSingle();

    if (existing) {

      showToast('Username taken — try another');

      document.getElementById('up-input-wrap').classList.add('error');

      return;

    }

    // Get Google profile data

    const meta = currentUser.user_metadata || {};

    const avatar = meta.avatar_url || meta.picture || '';

    const fullName = meta.full_name || meta.name || '';

    // Create user profile

    await supabase.from('users').upsert({

      id: currentUser.id,

      username,

      bio: '',

      location: '',

      avatar,

      cover: '',

      followers: 0,

      following: 0,

      display_name: fullName,

      is_verified: false,

      verified_until: null,

    });

    hideUsernamePicker();

    await bootApp(false);

  } catch (e) {

    showToast('Something went wrong. Please try again.');

  } finally {

    btn.disabled = false;

    loader.classList.add('hidden');

    btnText.style.display = 'block';

  }

}

// ══════════════════════════════════════════

// MARKET PAGE

// ══════════════════════════════════════════

function showMarket() {

  // Close any slide pages first

  if (typeof slideStack !== 'undefined' && slideStack.length > 0) {

    slideStack.forEach(id => document.getElementById('page-' + id)?.classList.remove('active'));

    slideStack.length = 0;

  }

  document.getElementById('comment-bar').style.display = 'none';

  document.getElementById('my-profile-header').style.display = 'none';

  document.getElementById('user-profile-header').style.display = 'none';

  document.getElementById('bottom-nav').style.display = 'flex';

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));

  document.getElementById('page-market')?.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach(b => {

    b.classList.toggle('active', b.dataset.page === 'market');

  });

  startMktCountdown();

}

function mktSetCat(btn) {

  document.querySelectorAll('.mkt-cat').forEach(b => b.classList.remove('active'));

  btn.classList.add('active');

}

let _mktCountdownInterval = null;

function startMktCountdown() {

  if (_mktCountdownInterval) return;

  let secs = 2 * 3600 + 45 * 60 + 18;

  const el = document.getElementById('mkt-countdown');

  const tick = () => {

    if (!el) return;

    secs = Math.max(0, secs - 1);

    const h = String(Math.floor(secs / 3600)).padStart(2, '0');

    const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');

    const s = String(secs % 60).padStart(2, '0');

    el.textContent = `${h}:${m}:${s}`;

  };

  _mktCountdownInterval = setInterval(tick, 1000);

}

async function bootApp() {
  // HARD GATE: suspended / deactivated users never enter the app
  if (currentUser && await enforceOwnAccountStatus()) {
    return;
  }

  document.getElementById('auth-screen').style.display = 'none';

  // Check if this user needs to pick a username (Google OAuth new users)

  const user = currentUser || (await supabase.auth.getUser()).data?.user;

  if (user) {

    const { data: profile } = await supabase

      .from('users')

      .select('username, onboarding_done')

      .eq('id', user.id)

      .maybeSingle();

    if (!profile?.username) {

      currentUser = user;

      showUsernamePicker(user);

      return;

    }

    if (!profile?.onboarding_done) {

      currentUser = user;

      await loadMyProfile();

      showOnboarding();

      return;

    }

  }

  const appEl = document.getElementById('app');

  appEl.classList.remove('hidden');

  _initBackButton();

  injectFeedPostStyles();

  injectEchoesPanel();

  if (localStorage.getItem('darkMode') === 'true') {

    document.documentElement.setAttribute('data-theme', 'dark');

    const toggle = document.getElementById('dark-mode-toggle');

    if (toggle) toggle.checked = true;

  }

  await loadMyProfile();
  if (await enforceOwnAccountStatus()) return;

  updateNavAvatar();

  if (typeof loadMyStorefrontState === 'function') await loadMyStorefrontState();

  if (typeof syncCartCount === 'function') syncCartCount();

  setTimeout(() => detectAndSaveLocation(), 2000);

  sortMomentsRow();

  initIntersectionObserver();

  requestAnimationFrame(initFeedTabBar);

  initCommentBarInput();

  subscribeToNotifs();

  subscribeToPostUpdates();

  // Always load feed normally

  loadFeed();

  loadNotifications();

  loadInitialNotifCount();

  initOneSignal(); // OneSignal push — links device to logged-in user

  // Referral system init

  if (typeof initReferral === 'function') initReferral();

  if (typeof handleReferralOnSignup === 'function') handleReferralOnSignup();

}

// ══════════════════════════════════════════

// AUTH

// ══════════════════════════════════════════

let isSignup = false;

// ══════════════════════════════════════════

// ONBOARDING FLOW

// ══════════════════════════════════════════

const OB_INTERESTS = [
  { emoji: '\u{1F5F3}', name: 'Politics' },
  { emoji: '\u{1F3B5}', name: 'Afrobeats' },
  { emoji: '\u{1F3E0}', name: 'BBNaija' },
  { emoji: '\u{1F3AC}', name: 'Nollywood' },
  { emoji: '\u{1F457}', name: 'Fashion' },
  { emoji: '\u{1F372}', name: 'Food & Recipes' },
  { emoji: '\u{1F4B0}', name: 'Business & Money' },
  { emoji: '\u{1F484}', name: 'Beauty & Skincare' },
  { emoji: '\u{1F4F1}', name: 'Tech & Gadgets' },
  { emoji: '\u{26BD}', name: 'Sports & Football' },
  { emoji: '\u{1F602}', name: 'Comedy & Skits' },
  { emoji: '\u{1F4AA}', name: 'Fitness & Wellness' },
  { emoji: '\u2708\uFE0F', name: 'Travel & Lifestyle' },
  { emoji: '\u{1F3A8}', name: 'Art & Creativity' },
  { emoji: '\u{1F3AE}', name: 'Gaming' },
  { emoji: '\u{1F4C8}', name: 'Crypto & Finance' },
  { emoji: '\u{1F495}', name: 'Relationships' },
  { emoji: '\u{1F4DA}', name: 'Education' },
  { emoji: '\u{271D}\uFE0F', name: 'Christianity' },
  { emoji: '\u{1F54C}', name: 'Islam' },
];

/** Shared interest catalog for onboarding + post tagging + ranking */
function getInterestCatalog() {
  return (typeof OB_INTERESTS !== 'undefined' && OB_INTERESTS) ? OB_INTERESTS : [];
}
function interestNames() {
  return getInterestCatalog().map(function(i) { return i.name; });
}


let obCurrentStep = 1;

let obSelectedInterests = new Set();

let obFollowCount = 0;

let obAvatarUrl = '';

let obAvatarFile = null;

function showOnboarding() {

  document.getElementById('auth-screen').style.display = 'none';

  document.getElementById('username-picker-screen')?.classList.add('hidden');

  document.getElementById('app')?.classList.add('hidden');

  // Lock body to prevent keyboard from shifting layout

  document.body.classList.add('ob-open');

  const screen = document.getElementById('onboarding-screen');

  screen.classList.remove('hidden');

  obCurrentStep = 1;

  obUpdateProgress();

  obRenderInterests();

  const googleAvatar = currentProfile?.avatar || '';

  if (googleAvatar) {

    obAvatarUrl = googleAvatar;

    const img = document.getElementById('ob-avatar-preview');

    if (img) { img.src = googleAvatar; img.style.display = 'block'; }

    const ph = document.getElementById('ob-avatar-placeholder');

    if (ph) ph.style.display = 'none';

  }

}

function hideOnboarding() {

  document.getElementById('onboarding-screen').classList.add('hidden');

  document.body.classList.remove('ob-open');

}

function obUpdateProgress() {

  const pct = (obCurrentStep / 5) * 100; // 0-5 steps

  const bar = document.getElementById('ob-progress-bar');

  if (bar) bar.style.width = pct + '%';

}

function obGoToStep(step) {

  const current = document.getElementById('ob-step-' + obCurrentStep);

  const next = document.getElementById('ob-step-' + step);

  if (!next) return;

  if (current) {

    current.classList.add('slide-out');

    setTimeout(() => { current.classList.remove('active', 'slide-out'); }, 380);

  }

  setTimeout(() => {

    next.classList.add('active', 'slide-in');

    setTimeout(() => next.classList.remove('slide-in'), 380);

    obCurrentStep = step;

    obUpdateProgress();

    if (step === 3) obRenderInterests();

    if (step === 4) obLoadSuggestedUsers();

    if (step === 5) obSetupCelebration();

  }, current ? 200 : 0);

}

function obNext() { obGoToStep(obCurrentStep + 1); }

async function obSaveProfile() {

  const bio = document.getElementById('ob-bio-input')?.value?.trim() || '';

  const saveBtn = document.getElementById('ob-save-profile-btn');

  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

  // Upload avatar first if selected

  if (obAvatarFile && currentUser) {

    try {

      const ext = obAvatarFile.name.split('.').pop();

      const path = 'avatars/' + currentUser.id + '.' + ext;

      obAvatarUrl = await uploadToR2(obAvatarFile, 'avatars', currentUser.id + '.' + ext);

    } catch(e) { console.warn('Avatar upload failed:', e); }

  }

  // Save bio + avatar to DB — await so we confirm it worked

  if (currentUser) {

    try {

      await supabase.from('users').update({

        bio,

        ...(obAvatarUrl ? { avatar: obAvatarUrl } : {})

      }).eq('id', currentUser.id);

      // Update local profile

      if (currentProfile) {

        currentProfile.bio = bio;

        if (obAvatarUrl) currentProfile.avatar = obAvatarUrl;

      }

    } catch(e) { console.warn('Profile save failed:', e); }

  }

  // Navigate after save completes

  obNext();

}

function obHandleAvatar(input) {

  const file = input.files?.[0];

  if (!file) return;

  obAvatarFile = file;

  const reader = new FileReader();

  reader.onload = e => {

    const img = document.getElementById('ob-avatar-preview');

    const ph = document.getElementById('ob-avatar-placeholder');

    if (img) { img.src = e.target.result; img.style.display = 'block'; }

    if (ph) ph.style.display = 'none';

  };

  reader.readAsDataURL(file);

}

// ── Step 0: Username ──

function obValidateUsername(input) {

  const val = input.value.replace(/[^a-zA-Z0-9_]/g, '');

  input.value = val;

  const wrap = document.getElementById('ob-username-wrap');

  const hint = document.getElementById('ob-username-hint');

  const btn  = document.getElementById('ob-username-btn');

  const err  = document.getElementById('ob-username-error');

  wrap.classList.remove('error', 'success');

  err.classList.add('hidden');

  if (!val) {

    hint.textContent = 'Letters, numbers and underscores only. Min 3, max 15.';

    btn.disabled = true;

    return;

  }

  if (val.length < 3) {

    hint.textContent = val.length + '/15 — minimum 3 characters';

    btn.disabled = true;

    return;

  }

  hint.textContent = val.length + '/15';

  wrap.classList.add('success');

  btn.disabled = false;

}

async function obSaveUsername() {

  const input = document.getElementById('ob-username-input');

  const btn   = document.getElementById('ob-username-btn');

  const wrap  = document.getElementById('ob-username-wrap');

  const err   = document.getElementById('ob-username-error');

  const username = input.value.trim().toLowerCase();

  if (!username || username.length < 3) return;

  btn.disabled = true;

  btn.textContent = 'Checking...';

  err.classList.add('hidden');

  try {

    // Check not taken

    const { data: existing } = await supabase

      .from('users')

      .select('id')

      .eq('username', username)

      .maybeSingle();

    if (existing) {

      wrap.classList.remove('success');

      wrap.classList.add('error');

      err.textContent = 'Username already taken — try another';

      err.classList.remove('hidden');

      btn.disabled = false;

      btn.innerHTML = 'Continue <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

      return;

    }

    // Save username

    const googleAvatar = currentUser?.user_metadata?.avatar_url || currentUser?.user_metadata?.picture || '';

    await supabase.from('users').upsert({

      id: currentUser.id,

      username,

      avatar: googleAvatar,

      bio: '', location: '', cover: '', followers: 0, following: 0,
      is_verified: false, verified_until: null

    });

    if (currentProfile) currentProfile.username = username;

    else currentProfile = { id: currentUser.id, username, avatar: googleAvatar };

    obGoToStep(1);

  } catch(e) {

    err.textContent = 'Something went wrong. Try again.';

    err.classList.remove('hidden');

    btn.disabled = false;

    btn.innerHTML = 'Continue <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

  }

}

function obRenderInterests() {

  const grid = document.getElementById('ob-interests-grid');

  if (!grid) return;

  // Always clear and re-render to ensure click listeners are fresh

  grid.innerHTML = '';

  obSelectedInterests.clear();

  // Reset button and hint

  const btn = document.getElementById('ob-interests-btn');

  const hint = document.getElementById('ob-interests-hint');

  if (btn) btn.disabled = true;

  if (hint) hint.textContent = 'Select at least 3 to continue';

  OB_INTERESTS.forEach(interest => {

    const card = document.createElement('div');

    card.className = 'ob-interest-card';

    card.innerHTML = '<span class="ob-interest-emoji">' + interest.emoji + '</span>' +

      '<span class="ob-interest-name">' + interest.name + '</span>' +

      '<div class="ob-interest-check"><svg width="10" height="10" viewBox="0 0 12 12" fill="none">' +

      '<path d="M2 6l3 3 5-5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';

    card.addEventListener('click', () => obToggleInterest(card, interest.name));

    grid.appendChild(card);

  });

}

function obToggleInterest(card, name) {

  if (obSelectedInterests.has(name)) { obSelectedInterests.delete(name); card.classList.remove('selected'); }

  else { obSelectedInterests.add(name); card.classList.add('selected'); }

  const count = obSelectedInterests.size;

  const hint = document.getElementById('ob-interests-hint');

  const btn = document.getElementById('ob-interests-btn');

  if (hint) hint.textContent = count < 3 ? 'Select at least ' + (3 - count) + ' more' : count + ' selected — looking good!';

  if (btn) btn.disabled = count < 3;

}

async function obSaveInterests() {

  // Navigate immediately so DB errors never block the user

  obNext();

  // Save in background

  const interests = Array.from(obSelectedInterests);

  if (currentUser && interests.length >= 3) {

    supabase.from('users').update({ interests }).eq('id', currentUser.id);

    if (currentProfile) currentProfile.interests = interests;

  }

}

async function obLoadSuggestedUsers() {

  const list = document.getElementById('ob-follow-list');

  if (!list) return;

  obFollowCount = 0; // reset count

  try {

    const { data: users } = await supabase.from('users').select('id,username,avatar,bio,followers')

      .neq('id', currentUser?.id || '').order('followers', { ascending: false }).limit(10);

    if (!users?.length) {

      list.innerHTML = '<p style="text-align:center;color:var(--text3);padding:40px 0;font-size:14px">No suggestions yet. You are an early bird!</p>';

      const fb = document.getElementById('ob-follow-btn');

      if (fb) fb.disabled = false;

      return;

    }

    // Get who I already follow

    let alreadyFollowing = new Set();

    if (currentUser) {

      const { data: myFollows } = await supabase

        .from('follows')

        .select('following_id')

        .eq('follower_id', currentUser.id);

      (myFollows || []).forEach(f => alreadyFollowing.add(f.following_id));

    }

    // Pre-count already followed

    obFollowCount = 0;

    users.forEach(u => { if (alreadyFollowing.has(u.id)) obFollowCount++; });

    list.innerHTML = '';

    users.forEach(user => {

      const isFollowing = alreadyFollowing.has(user.id);

      const row = document.createElement('div');

      row.className = 'ob-follow-row';

      // Build row with DOM to avoid quote escaping issues

      const av = document.createElement('img');

      av.className = 'ob-follow-av';

      av.src = user.avatar || '';

      av.alt = '';

      av.onerror = () => { av.style.background = 'rgba(108,71,255,0.15)'; av.removeAttribute('src'); };

      const info = document.createElement('div');

      info.className = 'ob-follow-info';

      info.innerHTML = '<div class="ob-follow-name">@' + escHtml(user.username || '') + '</div>' +

        '<div class="ob-follow-bio">' + escHtml(user.bio || fmtNum(user.followers || 0) + ' followers') + '</div>';

      const followBtn = document.createElement('button');

      followBtn.className = 'ob-row-follow-btn';

      followBtn.textContent = isFollowing ? 'Following' : 'Follow';

      if (isFollowing) followBtn.classList.add('following');

      followBtn.addEventListener('click', (e) => {

        e.stopPropagation();

        obToggleFollow(followBtn, user.id);

      });

      row.appendChild(av);

      row.appendChild(info);

      row.appendChild(followBtn);

      list.appendChild(row);

    });

    // Update counter with pre-existing follows

    const ct = document.getElementById('ob-follow-count-text');

    const fb = document.getElementById('ob-follow-btn');

    if (ct) ct.textContent = obFollowCount < 3

      ? 'Follow ' + Math.max(0, 3 - obFollowCount) + ' more to continue'

      : obFollowCount + ' followed';

    if (fb) fb.disabled = obFollowCount < 3;

  } catch(e) {

    list.innerHTML = '<p style="text-align:center;color:rgba(255,255,255,0.3);padding:40px 0;font-size:14px">Could not load suggestions</p>';

    const fb = document.getElementById('ob-follow-btn');

    if (fb) fb.disabled = false;

  }

}

async function obToggleFollow(btn, uid) {

  console.log('obToggleFollow called', uid, currentUser?.id);

  if (!currentUser) { showToast('Not signed in'); return; }

  if (!uid) { showToast('No user ID'); return; }

  const isFollowing = btn.classList.contains('following');

  btn.disabled = true;

  btn.style.opacity = '0.5';

  try {

    if (isFollowing) {

      const { error } = await supabase.from('follows').delete()

        .eq('follower_id', currentUser.id).eq('following_id', uid);

      console.log('Unfollow result:', error);

      if (!error) {

        btn.classList.remove('following'); btn.textContent = 'Follow';

        obFollowCount = Math.max(0, obFollowCount - 1);

      } else {

        showToast('Error: ' + error.message);

      }

    } else {

      const { error } = await supabase.from('follows').insert({

        follower_id: currentUser.id, following_id: uid

      });

      if (!error) {

        btn.classList.add('following'); btn.textContent = 'Following';

        obFollowCount++;

        if (uid !== currentUser.id) {

          insertNotification({ user_id: uid, actor_id: currentUser.id, post_id: null, type: 'follow' });

        }

      } else {

        showToast('Error: ' + error.message);

      }

    }

  } catch(e) {

    console.error('obToggleFollow exception:', e);

    showToast('Failed: ' + e.message);

  } finally {

    btn.disabled = false;

    btn.style.opacity = '1';

  }

  const ct = document.getElementById('ob-follow-count-text');

  const fb = document.getElementById('ob-follow-btn');

  if (ct) ct.textContent = obFollowCount < 3

    ? 'Follow ' + Math.max(0, 3 - obFollowCount) + ' more to continue'

    : obFollowCount + ' followed';

  if (fb) fb.disabled = obFollowCount < 3;

}

function obFinishFollowing() { obNext(); }

function obSetupCelebration() {

  const avatar = obAvatarUrl || currentProfile?.avatar || '';

  const av = document.getElementById('ob-celebrate-avatar');

  if (av) { av.src = avatar; av.onerror = () => { av.style.display = 'none'; }; }

  const title = document.getElementById('ob-celebrate-title');

  if (title) title.textContent = 'You are all set, @' + (currentProfile?.username || '') + '!';

  const stats = document.getElementById('ob-celebrate-stats');

  if (stats) stats.innerHTML =

    '<div class="ob-celebrate-stat"><span class="ob-celebrate-stat-num">' + obFollowCount +

    '</span><span class="ob-celebrate-stat-label">Following</span></div>' +

    '<div class="ob-celebrate-stat"><span class="ob-celebrate-stat-num">' + obSelectedInterests.size +

    '</span><span class="ob-celebrate-stat-label">Interests</span></div>';

  obLaunchConfetti();

}

function obLaunchConfetti() {

  const container = document.getElementById('ob-confetti');

  if (!container) return;

  container.innerHTML = '';

  const colors = ['#6C47FF','#a78bfa','#ff3b5c','#00c48c','#FFB800','#fff'];

  for (let i = 0; i < 60; i++) {

    const piece = document.createElement('div');

    piece.className = 'ob-confetti-piece';

    piece.style.cssText = 'left:' + (Math.random() * 100) + '%;' +

      'background:' + colors[Math.floor(Math.random() * colors.length)] + ';' +

      'width:' + (4 + Math.random() * 8) + 'px;' +

      'height:' + (4 + Math.random() * 8) + 'px;' +

      'border-radius:' + (Math.random() > 0.5 ? '50%' : '2px') + ';' +

      'animation-duration:' + (1.5 + Math.random() * 2) + 's;' +

      'animation-delay:' + Math.random() + 's;';

    container.appendChild(piece);

  }

}

async function obFinish() {

  if (currentUser) {

    try { await supabase.from('users').update({ onboarding_done: true }).eq('id', currentUser.id); } catch(e) {}

    if (currentProfile) currentProfile.onboarding_done = true;

  }

  hideOnboarding();

  const appEl = document.getElementById('app');

  if (appEl) appEl.classList.remove('hidden');

  _initBackButton(); // arm back button for new user

  // Inject feed styles that bootApp normally handles

  injectFeedPostStyles();

  injectEchoesPanel();

  initIntersectionObserver();

  sortMomentsRow();

  requestAnimationFrame(initFeedTabBar);

  updateNavAvatar();

  setTimeout(() => detectAndSaveLocation(), 2000);

  // Referral — process invite link for new signup

  if (typeof initReferral === 'function') initReferral();

  if (typeof handleReferralOnSignup === 'function') handleReferralOnSignup();

  navTo('feed');

}

// ══════════════════════════════════════════

// USERNAME PICKER

// ══════════════════════════════════════════

function showUsernamePicker(user) {

  document.getElementById('auth-screen').style.display = 'none';

  const screen = document.getElementById('username-picker-screen');

  screen.classList.remove('hidden');

  const avatarEl = document.getElementById('up-google-avatar');

  const avatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';

  if (avatar && avatarEl) { avatarEl.src = avatar; avatarEl.onerror = () => { avatarEl.style.display = 'none'; }; }

  else if (avatarEl) avatarEl.style.display = 'none';

  setTimeout(() => document.getElementById('up-username-input')?.focus(), 300);

}

function hideUsernamePicker() {

  document.getElementById('username-picker-screen').classList.add('hidden');

}

function validateUsernamePickerInput(input) {

  const val = input.value.replace(/[^a-zA-Z0-9_]/g, '');

  input.value = val;

  const wrap = document.getElementById('up-input-wrap');

  const hint = document.getElementById('up-hint');

  const btn = document.getElementById('up-btn');

  const err = document.getElementById('up-error');

  wrap.classList.remove('error', 'success');

  err.classList.add('hidden');

  if (!val) { hint.textContent = 'Letters, numbers and underscores only. Max 15 characters.'; btn.disabled = true; return; }

  if (val.length < 3) { hint.textContent = val.length + '/15 minimum 3 characters'; btn.disabled = true; return; }

  hint.textContent = val.length + '/15';

  wrap.classList.add('success');

  btn.disabled = false;

}

async function submitUsernamePicker() {

  const input = document.getElementById('up-username-input');

  const btn = document.getElementById('up-btn');

  const btnText = document.getElementById('up-btn-text');

  const loader = document.getElementById('up-loader');

  const err = document.getElementById('up-error');

  const wrap = document.getElementById('up-input-wrap');

  const username = input.value.trim().toLowerCase();

  if (!username || username.length < 3) return;

  btn.disabled = true; btnText.style.display = 'none'; loader.classList.remove('hidden'); err.classList.add('hidden');

  try {

    const { data: existing } = await supabase.from('users').select('id').eq('username', username).maybeSingle();

    if (existing) {

      wrap.classList.remove('success'); wrap.classList.add('error');

      err.textContent = 'Username already taken. Try another.'; err.classList.remove('hidden');

      btn.disabled = false; btnText.style.display = 'block'; loader.classList.add('hidden');

      return;

    }

    const user = currentUser || (await supabase.auth.getUser()).data?.user;

    const googleAvatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';

    await supabase.from('users').upsert({ id: user.id, username, avatar: googleAvatar, bio: '', location: '', cover: '', followers: 0, following: 0 });

    hideUsernamePicker();

    currentUser = user;

    await loadMyProfile();

    showOnboarding();

  } catch(e) {

    err.textContent = e.message || 'Something went wrong. Try again.';

    err.classList.remove('hidden');

    btn.disabled = false; btnText.style.display = 'block'; loader.classList.add('hidden');

  }

}

function showAuthScreen() {

  document.getElementById('auth-screen').style.display = 'flex';

  document.getElementById('app').classList.add('hidden');

  showAuthLanding();

}

function showAuthLanding() {

  document.getElementById('auth-landing').classList.remove('hidden');

  document.getElementById('auth-email-screen').classList.add('hidden');

}

function showEmailAuth(mode = 'login') {

  document.getElementById('auth-landing').classList.add('hidden');

  document.getElementById('auth-email-screen').classList.remove('hidden');

  setAuthTab(mode);

}

function toggleAuthPassword() {

  const pw = document.getElementById('auth-password');

  pw.type = pw.type === 'password' ? 'text' : 'password';

}

async function handleGoogleAuth() {

  try {

    const { error } = await supabase.auth.signInWithOAuth({

      provider: 'google',

      options: { redirectTo: window.location.origin }

    });

    if (error) throw error;

  } catch (e) {

    showToast('Google sign-in failed. Try email instead.');

  }

}

// ══════════════════════════════════════════

// USERNAME PICKER — for Google OAuth new users

// ══════════════════════════════════════════

function showUsernamePicker(user) {

  // Hide auth screen

  document.getElementById('auth-screen').style.display = 'none';

  // Show picker

  const screen = document.getElementById('username-picker-screen');

  screen.classList.remove('hidden');

  // Populate Google avatar if available

  const avatarEl = document.getElementById('up-google-avatar');

  const avatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';

  if (avatar && avatarEl) {

    avatarEl.src = avatar;

    avatarEl.onerror = () => { avatarEl.style.display = 'none'; };

  } else if (avatarEl) {

    avatarEl.style.display = 'none';

  }

  // Focus input

  setTimeout(() => document.getElementById('up-username-input')?.focus(), 300);

}

function hideUsernamePicker() {

  document.getElementById('username-picker-screen').classList.add('hidden');

}

function validateUsernamePickerInput(input) {

  const val = input.value.replace(/[^a-zA-Z0-9_]/g, '');

  input.value = val;

  const wrap = document.getElementById('up-input-wrap');

  const hint = document.getElementById('up-hint');

  const btn  = document.getElementById('up-btn');

  const err  = document.getElementById('up-error');

  wrap.classList.remove('error', 'success');

  err.classList.add('hidden');

  if (!val) {

    hint.textContent = 'Letters, numbers and underscores only. Max 15 characters.';

    btn.disabled = true;

    return;

  }

  if (val.length < 3) {

    hint.textContent = `${val.length}/15 — minimum 3 characters`;

    btn.disabled = true;

    return;

  }

  hint.textContent = `${val.length}/15`;

  wrap.classList.add('success');

  btn.disabled = false;

}

async function submitUsernamePicker() {

  const input    = document.getElementById('up-username-input');

  const btn      = document.getElementById('up-btn');

  const btnText  = document.getElementById('up-btn-text');

  const loader   = document.getElementById('up-loader');

  const err      = document.getElementById('up-error');

  const wrap     = document.getElementById('up-input-wrap');

  const username = input.value.trim().toLowerCase();

  if (!username || username.length < 3) return;

  // Show loader

  btn.disabled = true;

  btnText.style.display = 'none';

  loader.classList.remove('hidden');

  err.classList.add('hidden');

  try {

    // Check not taken

    const { data: existing } = await supabase

      .from('users')

      .select('id')

      .eq('username', username)

      .maybeSingle();

    if (existing) {

      wrap.classList.remove('success');

      wrap.classList.add('error');

      err.textContent = 'Username already taken — try another';

      err.classList.remove('hidden');

      btn.disabled = false;

      btnText.style.display = 'block';

      loader.classList.add('hidden');

      return;

    }

    // Save to users table

    const user = currentUser || (await supabase.auth.getUser()).data?.user;

    const googleAvatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';

    const googleName   = user?.user_metadata?.full_name || user?.user_metadata?.name || '';

    await supabase.from('users').upsert({

      id:        user.id,

      username:  username,

      avatar:    googleAvatar,

      bio:       '',

      location:  '',

      cover:     '',

      followers: 0,

      following: 0,

    });

    hideUsernamePicker();

    await bootApp();

  } catch (e) {

    err.textContent = e.message || 'Something went wrong. Try again.';

    err.classList.remove('hidden');

    btn.disabled = false;

    btnText.style.display = 'block';

    loader.classList.add('hidden');

  }

}

function setAuthTab(mode) {

  isSignup = mode === 'signup';

  document.getElementById('tab-login').classList.toggle('active', !isSignup);

  document.getElementById('tab-signup').classList.toggle('active', isSignup);

  document.getElementById('auth-btn-text').textContent = isSignup ? 'Create Account' : 'Sign In';

  document.getElementById('username-wrap').style.display = isSignup ? 'flex' : 'none';

  document.getElementById('auth-error').textContent = '';

  // Update header text

  const title = document.getElementById('auth-form-title');

  const sub = document.getElementById('auth-form-sub');

  if (title) title.textContent = isSignup ? 'Create your account' : 'Sign in to MistyNote';

  if (sub) sub.textContent = isSignup ? 'One account for feed, Pulse, chat, and wallet.' : 'Welcome back — pick up where you left off.';

}

async function handleAuth() {

  const email = document.getElementById('auth-email').value.trim();

  const password = document.getElementById('auth-password').value;

  const errorEl = document.getElementById('auth-error');

  const loader = document.getElementById('auth-loader');

  const btnText = document.getElementById('auth-btn-text');

  if (!email || !password) { errorEl.textContent = 'Please fill in all fields'; return; }

  loader.style.display = 'block'; btnText.style.display = 'none';

  errorEl.textContent = '';

  try {

    if (isSignup) {

      const rawUsername = document.getElementById('auth-username')?.value || '';

      const usernameCheck = validateUsername(rawUsername);

      if (!usernameCheck.valid) { throw new Error(usernameCheck.error); }

      const cleanUsername = usernameCheck.value;

      const { data: existing } = await supabase.from('users').select('id').eq('username', cleanUsername).maybeSingle();

      if (existing) { throw new Error('Username already taken — try another'); }

      const { data, error } = await supabase.auth.signUp({ email, password });

      if (error) throw error;

      if (data.user) {

        await supabase.from('users').upsert({

          id: data.user.id,

          username: cleanUsername,

          bio: '', location: '', avatar: '', cover: '',

          followers: 0, following: 0,
          is_verified: false, verified_until: null

        });

        const { error: loginErr } = await supabase.auth.signInWithPassword({ email, password });

        if (!loginErr) {

          currentUser = data.user;

          await loadMyProfile();

          showOnboarding();

          return;

        }

        errorEl.style.color = '#6C47FF';

        errorEl.textContent = 'Account created! Check your email to verify, then sign in.';

      }

    } else {

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) throw error;

      currentUser = data.user;

      if (await enforceOwnAccountStatus()) return;

      await bootApp();

    }

  } catch (e) {

    errorEl.textContent = e.message || 'Authentication failed';

  } finally {

    loader.style.display = 'none'; btnText.style.display = 'block';

  }

}

async function handleLogout() {

  showActionSheet([

    { label: 'Sign Out', danger: true, action: async () => {

      await supabase.auth.signOut();

      // Reset ALL state — full clean slate for next login

      currentUser = null; currentProfile = null; viewingProfile = null;

      loadedPostIds.clear(); likedPosts.clear(); repostedPosts.clear();

      savedPosts.clear();

      activeMoments.clear();

      feedOffset = 0; feedLoading = false; feedExhausted = false;

      currentFeedTab = 'for-you';

      unreadCount = 0;

      // Clear feed DOM

      const feedList = document.getElementById('feed-list');

      if (feedList) feedList.innerHTML = '';

      // Reset feed tab UI back to Explore

      document.querySelectorAll('.feed-tab').forEach(t => t.classList.remove('active'));

      const forYouTab = document.getElementById('feed-tab-foryou');

      if (forYouTab) forYouTab.classList.add('active');

      // Clean up realtime channels

      if (notifChannel) { supabase.removeChannel(notifChannel); notifChannel = null; }

      if (postsChannel) { supabase.removeChannel(postsChannel); postsChannel = null; }

      document.getElementById('app').classList.add('hidden');

      showAuthScreen();

    }}

  ]);

}


/* ═══════════════════════════════════════════
   KYC + VERIFICATION (user side)
   Upload ID → R2 → submit_kyc_document RPC
   Pay 1 MP → pay_verification_monthly RPC
   Settings UI: openVerificationPage()
═══════════════════════════════════════════ */

function isVerificationActive(u) {
  u = u || (typeof currentProfile !== 'undefined' ? currentProfile : null);
  if (!u || !u.is_verified || !u.verified_until) return false;
  try { return new Date(u.verified_until).getTime() > Date.now(); }
  catch (e) { return false; }
}

function verificationStatusLabel(u) {
  u = u || {};
  if (isVerificationActive(u)) return { text: 'Verified', cls: 'vk-pill-on' };
  if (u.kyc_status === 'pending') return { text: 'Under review', cls: 'vk-pill-wait' };
  if (u.kyc_status === 'rejected') return { text: 'Rejected', cls: 'vk-pill-off' };
  if (u.kyc_status === 'approved' && !isVerificationActive(u)) {
    if (u.verification_mp_paid) return { text: 'Ready to activate', cls: 'vk-pill-wait' };
    return { text: 'KYC approved', cls: 'vk-pill-wait' };
  }
  return { text: 'Not verified', cls: 'vk-pill-off' };
}

async function refreshVerificationProfile() {
  if (!currentUser) return null;
  try {
    const { data } = await supabase.from('users').select(
      'id,username,avatar,is_verified,verified_until,verified_at,kyc_status,kyc_document_url,kyc_submitted_at,kyc_rejection_reason,legal_full_name,verification_mp_paid,verification_mp_paid_at,paid_chat_enabled'
    ).eq('id', currentUser.id).maybeSingle();
    if (data && typeof currentProfile !== 'undefined') {
      currentProfile = Object.assign(currentProfile || {}, data);
    }
    return data;
  } catch (e) {
    console.warn('[verify] refresh', e);
    return typeof currentProfile !== 'undefined' ? currentProfile : null;
  }
}

async function uploadAndSubmitKyc(file) {
  if (!currentUser) throw new Error('Sign in first');
  if (!file) throw new Error('No file');
  if (typeof uploadToR2 !== 'function' && typeof uploadImageToR2 !== 'function') {
    throw new Error('Upload not ready');
  }
  let blob = file;
  try {
    if (typeof snapshotFile === 'function') {
      const snap = await snapshotFile(file);
      if (snap && snap.blob) blob = snap.blob;
    }
  } catch (e) {}
  const name = currentUser.id + '-kyc-' + Date.now() + '.jpg';
  let url;
  try {
    if (typeof uploadImageToR2 === 'function') {
      try { url = await uploadImageToR2(blob, 'kyc', name); }
      catch (e) { url = await uploadToR2(blob, 'kyc', name); }
    } else {
      url = await uploadToR2(blob, 'kyc', name);
    }
  } catch (e1) {
    // Worker may not allow kyc folder
    try { url = await uploadToR2(blob, 'posts', name); } catch (e2) { throw e1; }
  }
  if (!url) throw new Error('Upload failed');
  const { data, error } = await supabase.rpc('submit_kyc_document', {
    p_document_url: url,
  });
  if (error) throw error;
  if (typeof currentProfile !== 'undefined' && currentProfile) {
    currentProfile.kyc_status = 'pending';
    currentProfile.kyc_document_url = url;
    currentProfile.kyc_submitted_at = new Date().toISOString();
  }
  return data;
}

async function payVerificationMonthly() {
  if (!currentUser) throw new Error('Sign in first');
  const { data, error } = await supabase.rpc('pay_verification_monthly');
  if (error) throw error;
  if (typeof currentProfile !== 'undefined' && currentProfile && data) {
    Object.assign(currentProfile, {
      verification_mp_paid: true,
      verification_mp_paid_at: data.verification_mp_paid_at || new Date().toISOString(),
      is_verified: data.is_verified != null ? data.is_verified : currentProfile.is_verified,
      verified_until: data.verified_until != null ? data.verified_until : currentProfile.verified_until,
    });
  }
  return data;
}

function startKycUpload(onDone) {
  if (!currentUser) { showToast('Sign in first'); return; }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,image/jpeg,image/png,image/webp,image/heic';
  input.style.cssText = 'position:fixed;left:0;top:0;opacity:0.01;width:1px;height:1px;';
  document.body.appendChild(input);
  input.onchange = async function() {
    const file = input.files && input.files[0];
    setTimeout(function() { try { input.remove(); } catch (e) {} }, 500);
    if (!file) return;
    try {
      showToast('Uploading ID…');
      const btn = document.getElementById('vk-upload-btn');
      if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }
      await uploadAndSubmitKyc(file);
      showToast('ID submitted — awaiting review');
      await refreshVerificationProfile();
      renderVerificationPage();
      if (typeof onDone === 'function') onDone();
    } catch (err) {
      console.warn('[kyc]', err);
      showToast(err.message || 'KYC failed');
      const btn = document.getElementById('vk-upload-btn');
      if (btn) { btn.disabled = false; btn.textContent = 'Upload government ID'; }
    }
  };
  try { input.click(); } catch (e) { showToast('Could not open gallery'); }
}

async function handlePayVerification() {
  const btn = document.getElementById('vk-pay-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Processing…'; }
  try {
    await payVerificationMonthly();
    showToast('1 MP paid');
    await refreshVerificationProfile();
    renderVerificationPage();
  } catch (err) {
    console.warn('[verify-pay]', err);
    showToast(err.message || 'Payment failed');
    if (btn) { btn.disabled = false; btn.textContent = 'Pay 1 MP'; }
  }
}

function ensureVerificationPage() {
  let page = document.getElementById('page-verify');
  if (page) return page;
  page = document.createElement('section');
  page.id = 'page-verify';
  page.className = 'page slide-page';
  page.innerHTML =
    '<header class="page-header">' +
      '<button class="back-btn" type="button" onclick="slideBack()">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M12 5l-7 7 7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '</button>' +
      '<h1 class="page-title">MistyNote Pro</h1>' +
    '</header>' +
    '<div class="vk-body" id="verify-body"><div class="loading-pulse" style="height:200px;margin:16px;border-radius:14px"></div></div>';
  const app = document.getElementById('app') || document.body;
  app.appendChild(page);
  // register in slide stack if needed
  if (typeof slidePages !== 'undefined' && Array.isArray(slidePages) && slidePages.indexOf('verify') < 0) {
    slidePages.push('verify');
  }
  return page;
}

function injectVerificationStyles() {
  if (document.getElementById('vk-styles')) return;
  const s = document.createElement('style');
  s.id = 'vk-styles';
  s.textContent = `
  .vk-body {
    padding: 0 0 calc(32px + env(safe-area-inset-bottom,0px));
    max-width: 520px; margin: 0 auto;
  }
  .vk-hero {
    position: relative;
    overflow: hidden;
    margin: 0 0 8px;
    padding: 28px 20px 24px;
    background:
      radial-gradient(120% 80% at 100% 0%, rgba(244,7,82,0.22), transparent 55%),
      radial-gradient(90% 70% at 0% 100%, rgba(108,71,255,0.28), transparent 50%),
      linear-gradient(165deg, #1a1228 0%, #0f0a18 100%);
    color: #fff;
  }
  .vk-hero::after {
    content: '';
    position: absolute; inset: 0;
    background: linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.15));
    pointer-events: none;
  }
  .vk-hero-inner { position: relative; z-index: 1; }
  .vk-hero-kicker {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
    text-transform: uppercase; color: rgba(255,255,255,0.7);
    margin-bottom: 12px;
  }
  .vk-hero-kicker span {
    width: 6px; height: 6px; border-radius: 50%;
    background: #F40752; box-shadow: 0 0 0 3px rgba(244,7,82,0.25);
  }
  .vk-title {
    font-size: 26px; font-weight: 800; letter-spacing: -0.6px;
    line-height: 1.15; margin: 0 0 8px; color: #fff;
  }
  .vk-sub {
    font-size: 14px; line-height: 1.5; margin: 0;
    color: rgba(255,255,255,0.72); max-width: 34ch;
  }
  .vk-hero-row {
    display: flex; align-items: flex-start; justify-content: space-between;
    gap: 14px; margin-top: 4px;
  }
  .vk-pill {
    flex-shrink: 0; font-size: 11px; font-weight: 800;
    padding: 6px 11px; border-radius: 999px; letter-spacing: 0.02em;
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  }
  .vk-pill-on { background: rgba(16,185,129,0.22); color: #6ee7b7; }
  .vk-pill-wait { background: rgba(255,255,255,0.14); color: #fff; }
  .vk-pill-off { background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.75); }

  .vk-price {
    margin: 18px 0 0;
    display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;
  }
  .vk-price-num {
    font-size: 34px; font-weight: 800; letter-spacing: -1px; color: #fff;
  }
  .vk-price-unit {
    font-size: 14px; font-weight: 650; color: rgba(255,255,255,0.65);
  }
  .vk-price-tag {
    margin-left: auto;
    font-size: 11px; font-weight: 800;
    padding: 5px 9px; border-radius: 8px;
    background: rgba(244,7,82,0.25); color: #fecdd3;
  }

  .vk-section {
    padding: 8px 16px 4px;
  }
  .vk-section-label {
    font-size: 11px; font-weight: 800; letter-spacing: 0.06em;
    text-transform: uppercase; color: var(--text3,#8a8790);
    margin: 14px 0 10px;
  }

  .vk-perks {
    display: flex; flex-direction: column; gap: 0;
    border: 1px solid var(--border,#ebe8e2);
    border-radius: 16px;
    overflow: hidden;
    background: var(--surface,#fff);
  }
  .vk-perk {
    display: flex; gap: 12px; align-items: flex-start;
    padding: 14px 14px;
    border-bottom: 1px solid var(--border,#ebe8e2);
  }
  .vk-perk:last-child { border-bottom: none; }
  .vk-perk-icon {
    width: 36px; height: 36px; border-radius: 11px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    background: linear-gradient(145deg, rgba(108,71,255,0.14), rgba(244,7,82,0.1));
    color: #6C47FF; font-size: 16px;
  }
  .vk-perk-title {
    font-size: 14px; font-weight: 750; color: var(--text,#111);
    margin: 0 0 2px; letter-spacing: -0.2px;
  }
  .vk-perk-desc {
    font-size: 12.5px; line-height: 1.4; color: var(--text3,#8a8790); margin: 0;
  }

  .vk-steps {
    display: flex; flex-direction: column; gap: 0;
    border: 1px solid var(--border,#ebe8e2);
    border-radius: 16px; overflow: hidden;
    background: var(--surface,#fff);
  }
  .vk-step {
    display: flex; gap: 12px; align-items: center;
    padding: 13px 14px;
    border-bottom: 1px solid var(--border,#ebe8e2);
  }
  .vk-step:last-child { border-bottom: none; }
  .vk-step-num {
    width: 28px; height: 28px; border-radius: 9px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 12px; font-weight: 800;
    background: var(--bg2,#f4f3f0); color: var(--text2,#666);
  }
  .vk-step.done .vk-step-num {
    background: rgba(16,185,129,0.15); color: #059669;
  }
  .vk-step-title { font-size: 13.5px; font-weight: 750; color: var(--text,#111); margin: 0 0 1px; }
  .vk-step-desc { font-size: 12px; color: var(--text3,#8a8790); margin: 0; }

  .vk-card {
    background: var(--surface,#fff);
    border: 1px solid var(--border,#ebe8e2);
    border-radius: 16px; padding: 16px;
    margin: 12px 16px;
  }
  .vk-card-label {
    font-size: 11px; font-weight: 800; color: var(--text3,#8a8790);
    text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;
  }
  .vk-meta { font-size: 13px; color: var(--text2,#555); line-height: 1.5; }
  .vk-meta b { color: var(--text,#111); font-weight: 750; }

  .vk-btn {
    width: 100%; height: 52px; border: none; border-radius: 14px;
    font-size: 15px; font-weight: 800; font-family: inherit; cursor: pointer;
    display: flex; align-items: center; justify-content: center; gap: 8px;
    margin-top: 12px;
    letter-spacing: -0.2px;
  }
  .vk-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .vk-btn-primary {
    background: linear-gradient(135deg, #7c3aed 0%, #6C47FF 45%, #F40752 120%);
    color: #fff;
    box-shadow: 0 8px 24px rgba(108,71,255,0.28);
  }
  .vk-btn-soft { background: rgba(108,71,255,0.1); color: #6C47FF; }
  .vk-btn-ghost {
    background: transparent; color: var(--text2,#666);
    border: 1px solid var(--border,#e5e5e5);
  }
  .vk-note {
    font-size: 12px; color: var(--text3,#8a8790); line-height: 1.45; margin-top: 10px;
  }
  .vk-reject {
    margin: 12px 16px;
    background: rgba(255,59,92,0.08); border: 1px solid rgba(255,59,92,0.2);
    border-radius: 14px; padding: 13px 14px; font-size: 13px; color: #c81e4a;
  }
  .vk-doc-thumb {
    width: 100%; max-height: 160px; object-fit: contain; border-radius: 12px;
    background: #0a0a0f;
  }
  .vk-active-banner {
    margin: 12px 16px 0;
    padding: 14px 16px;
    border-radius: 16px;
    background: linear-gradient(135deg, rgba(16,185,129,0.12), rgba(108,71,255,0.08));
    border: 1px solid rgba(16,185,129,0.25);
  }
  .vk-active-banner strong {
    display: block; font-size: 14px; font-weight: 800; color: var(--text);
    margin-bottom: 2px;
  }
  .vk-active-banner span {
    font-size: 12.5px; color: var(--text2); line-height: 1.4;
  }
  .vk-toggle-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; margin-top: 12px; padding-top: 12px;
    border-top: 1px solid var(--border,#ebe8e2);
  }
  .vk-toggle-row span { font-size: 14px; font-weight: 750; color: var(--text); }
  .vk-fine {
    margin: 8px 16px 0;
    font-size: 11.5px; line-height: 1.45; color: var(--text3,#8a8790);
    text-align: center;
  }
  `;
  document.head.appendChild(s);
}

function renderVerificationPage() {
  injectVerificationStyles();
  ensureVerificationPage();
  const body = document.getElementById('verify-body');
  if (!body) return;
  const u = (typeof currentProfile !== 'undefined' && currentProfile) ? currentProfile : {};
  const st = verificationStatusLabel(u);
  const active = isVerificationActive(u);
  const kyc = u.kyc_status || 'none';
  const paid = !!u.verification_mp_paid;
  const until = u.verified_until ? new Date(u.verified_until) : null;
  const untilStr = until && !isNaN(until.getTime())
    ? until.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  const step1Done = kyc === 'pending' || kyc === 'approved' || active;
  const step2Done = kyc === 'approved' || active;
  const step3Done = active || paid;

  const perksHtml =
    '<div class="vk-section">' +
      '<div class="vk-section-label">What 1 MP unlocks for 30 days</div>' +
      '<div class="vk-perks">' +
        '<div class="vk-perk">' +
          '<div class="vk-perk-icon">🛡️</div>' +
          '<div><p class="vk-perk-title">Verified badge</p>' +
          '<p class="vk-perk-desc">Purple shield on your name across posts, profile, and chat — instant trust.</p></div>' +
        '</div>' +
        '<div class="vk-perk">' +
          '<div class="vk-perk-icon">💬</div>' +
          '<div><p class="vk-perk-title">Chat to earn</p>' +
          '<p class="vk-perk-desc">Turn on paid chat. Fans message free until you reply — then they pay. Unlock media for extra MP.</p></div>' +
        '</div>' +
        '<div class="vk-perk">' +
          '<div class="vk-perk-icon">🛍️</div>' +
          '<div><p class="vk-perk-title">Storefront access</p>' +
          '<p class="vk-perk-desc">Open or keep your shop live for the full month. Sell products with a trusted profile.</p></div>' +
        '</div>' +
        '<div class="vk-perk">' +
          '<div class="vk-perk-icon">📡</div>' +
          '<div><p class="vk-perk-title">Wider post reach</p>' +
          '<p class="vk-perk-desc">Your posts get a boost in Explore and Discover — more eyes, more engagement.</p></div>' +
        '</div>' +
        '<div class="vk-perk">' +
          '<div class="vk-perk-icon">⭐</div>' +
          '<div><p class="vk-perk-title">Creator priority</p>' +
          '<p class="vk-perk-desc">Featured more often in Rising today and interest feeds while membership is active.</p></div>' +
        '</div>' +
      '</div>' +
    '</div>';

  let actions = '';
  let extra = '';

  if (kyc === 'rejected') {
    extra += '<div class="vk-reject"><b>Rejected</b>' +
      (u.kyc_rejection_reason ? ' — ' + String(u.kyc_rejection_reason).replace(/</g,'&lt;') : '') +
      '<br>Upload a clearer government ID to try again.</div>';
  }

  if (u.kyc_document_url && (kyc === 'pending' || kyc === 'approved')) {
    extra += '<div class="vk-card"><div class="vk-card-label">Submitted ID</div>' +
      '<img class="vk-doc-thumb" src="' + String(u.kyc_document_url).replace(/"/g,'&quot;') + '" alt="ID">' +
      '</div>';
  }

  if (active) {
    actions =
      '<div class="vk-active-banner">' +
        '<strong>Membership active</strong>' +
        '<span>All Pro perks are on until <b>' + (untilStr || '—') + '</b>.</span>' +
      '</div>' +
      '<div class="vk-card">' +
        '<div class="vk-card-label">Renew early</div>' +
        '<div class="vk-meta">Extend another 30 days before it expires. You will not lose access mid-cycle.</div>' +
        '<button type="button" class="vk-btn vk-btn-primary" id="vk-pay-btn" onclick="handlePayVerification()">Renew · 1 MP / 30 days</button>' +
        '<div class="vk-toggle-row">' +
          '<div>' +
            '<span>Paid chat</span>' +
            '<p class="vk-note" style="margin:4px 0 0">Earn when people message you</p>' +
          '</div>' +
          '<input type="checkbox" id="vk-paid-chat-toggle" ' + (u.paid_chat_enabled ? 'checked ' : '') +
            'onchange="togglePaidChat(this.checked)">' +
        '</div>' +
      '</div>';
  } else if (kyc === 'pending') {
    actions =
      '<div class="vk-card">' +
        '<div class="vk-card-label">Under review</div>' +
        '<div class="vk-meta">Your ID is with MistyNote staff. You can pay 1 MP now so the badge and perks activate the moment you are approved.</div>' +
        (paid
          ? '<p class="vk-note" style="color:#059669;font-weight:700">Payment received. Activation follows approval.</p>'
          : '<button type="button" class="vk-btn vk-btn-primary" id="vk-pay-btn" onclick="handlePayVerification()">Pay 1 MP · Unlock Pro</button>') +
      '</div>';
  } else if (kyc === 'approved') {
    actions =
      '<div class="vk-card">' +
        '<div class="vk-card-label">ID approved</div>' +
        '<div class="vk-meta">You are cleared. Pay <b>1 MP</b> to turn on the badge, storefront month, chat-to-earn, and reach boost for 30 days.</div>' +
        (paid
          ? '<p class="vk-note" style="color:#059669;font-weight:700">Payment received. An admin will activate your badge shortly — or it activates with your next grant.</p>' +
            '<p class="vk-note">If the badge is still off, contact support / wait for admin activation.</p>'
          : '<button type="button" class="vk-btn vk-btn-primary" id="vk-pay-btn" onclick="handlePayVerification()">Pay 1 MP · Unlock Pro</button>') +
      '</div>';
  } else {
    actions =
      '<div class="vk-card">' +
        '<div class="vk-card-label">Start with your ID</div>' +
        '<div class="vk-meta">Upload a clear photo of your national ID, passport, or driver’s licence. One ID per account. The legal name must be unique on MistyNote.</div>' +
        '<button type="button" class="vk-btn vk-btn-primary" id="vk-upload-btn" onclick="startKycUpload()">Upload government ID</button>' +
        '<p class="vk-note">Photos only · stored securely · reviewed by staff.</p>' +
      '</div>';
  }

  const pageTitle = document.querySelector('#page-verify .page-title');
  if (pageTitle) pageTitle.textContent = 'MistyNote Pro';

  body.innerHTML =
    '<div class="vk-hero">' +
      '<div class="vk-hero-inner">' +
        '<div class="vk-hero-row">' +
          '<div>' +
            '<div class="vk-hero-kicker"><span></span> Membership</div>' +
            '<h2 class="vk-title">One payment.<br>A full month of power.</h2>' +
            '<p class="vk-sub">Badge, earnings, shop, and reach — built for creators who take MistyNote seriously.</p>' +
          '</div>' +
          '<span class="vk-pill ' + st.cls + '">' + st.text + '</span>' +
        '</div>' +
        '<div class="vk-price">' +
          '<span class="vk-price-num">1 MP</span>' +
          '<span class="vk-price-unit">/ 30 days</span>' +
          '<span class="vk-price-tag">Best value</span>' +
        '</div>' +
      '</div>' +
    '</div>' +

    perksHtml +

    '<div class="vk-section">' +
      '<div class="vk-section-label">How it works</div>' +
      '<div class="vk-steps">' +
        '<div class="vk-step' + (step1Done ? ' done' : '') + '">' +
          '<div class="vk-step-num">' + (step1Done ? '✓' : '1') + '</div>' +
          '<div><p class="vk-step-title">Upload ID</p><p class="vk-step-desc">One government ID photo</p></div>' +
        '</div>' +
        '<div class="vk-step' + (step2Done ? ' done' : '') + '">' +
          '<div class="vk-step-num">' + (step2Done ? '✓' : '2') + '</div>' +
          '<div><p class="vk-step-title">Staff review</p><p class="vk-step-desc">We confirm your identity</p></div>' +
        '</div>' +
        '<div class="vk-step' + (step3Done || active ? ' done' : '') + '">' +
          '<div class="vk-step-num">' + (active ? '✓' : '3') + '</div>' +
          '<div><p class="vk-step-title">Pay 1 MP</p><p class="vk-step-desc">Pro stays on for 30 days</p></div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    extra +
    actions +
    '<p class="vk-fine">Cancel anytime by not renewing. Existing KYC stays on file. Logic for each perk rolls out after this UI.</p>';
}


async function togglePaidChat(enabled) {
  try {
    const { data, error } = await supabase.rpc('set_paid_chat_enabled', { p_enabled: !!enabled });
    if (error) throw error;
    if (data) {
      if (!currentProfile) currentProfile = {};
      currentProfile.paid_chat_enabled = !!data.paid_chat_enabled;
    }
    showToast(enabled ? 'Paid chat on' : 'Paid chat off');
    try { renderVerificationPage(); } catch (e) {}
  } catch (e) {
    showToast(e.message || 'Could not update Paid chat');
    try { renderVerificationPage(); } catch (e2) {}
  }
}
window.togglePaidChat = togglePaidChat;

async function openVerificationPage() {
  if (!currentUser) { showToast('Sign in first'); return; }
  injectVerificationStyles();
  ensureVerificationPage();
  if (typeof slideTo === 'function') {
    slideTo('verify', async function() {
      await refreshVerificationProfile();
      renderVerificationPage();
    });
  } else {
    // fallback: show page
    document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
    const page = document.getElementById('page-verify');
    if (page) page.classList.add('active');
    await refreshVerificationProfile();
    renderVerificationPage();
  }
}

/** Add Verification row into Settings if missing */
function ensureSettingsVerifyRow() {
  const body = document.querySelector('#page-settings .settings-body');
  if (!body) return;
  if (document.getElementById('settings-verify-item')) return;
  const account = body.querySelector('.settings-section');
  if (!account) return;
  const row = document.createElement('div');
  row.className = 'settings-item';
  row.id = 'settings-verify-item';
  row.setAttribute('onclick', 'openVerificationPage()');
  const st = verificationStatusLabel(typeof currentProfile !== 'undefined' ? currentProfile : {});
  row.innerHTML =
    '<div class="settings-item-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
    '<span>Verification</span>' +
    '<span class="settings-verify-pill ' + st.cls + '">' + st.text + '</span>' +
    '<svg class="settings-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  // insert after Edit Profile if possible
  const edit = account.querySelector('[onclick*="openEditProfile"]');
  if (edit && edit.nextSibling) account.insertBefore(row, edit.nextSibling);
  else account.appendChild(row);
}

// Hook settings open if showSettings exists later
const _origShowSettings = typeof showSettings === 'function' ? showSettings : null;
function showSettings() {
  if (typeof slideTo === 'function') slideTo('settings');
  else if (_origShowSettings) _origShowSettings();
  setTimeout(function() {
    try { ensureSettingsVerifyRow(); } catch (e) {}
    try {
      const pill = document.querySelector('#settings-verify-item .settings-verify-pill');
      if (pill) {
        const st = verificationStatusLabel(typeof currentProfile !== 'undefined' ? currentProfile : {});
        pill.className = 'settings-verify-pill ' + st.cls;
        pill.textContent = st.text;
      }
    } catch (e) {}
  }, 50);
}



/* ══════════════════════════════════════════
   PWA — Add to Home Screen
══════════════════════════════════════════ */
(function initMistyNotePWA() {
  if (typeof window === 'undefined') return;

  // Register service worker (needed for Chrome install prompt)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function (err) {
        console.warn('[PWA] SW register failed', err);
      });
    });
  }

  var deferredPrompt = null;
  var DISMISS_KEY = 'mn_a2hs_dismissed_at';
  var DISMISS_DAYS = 14;

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone === true
      || document.referrer.indexOf('android-app://') === 0;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function wasDismissedRecently() {
    try {
      var t = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (!t) return false;
      return (Date.now() - t) < DISMISS_DAYS * 864e5;
    } catch (e) { return false; }
  }

  function showBanner(mode) {
    var el = document.getElementById('a2hs-banner');
    if (!el || isStandalone()) return;
    if (wasDismissedRecently()) return;
    el.classList.remove('hidden');
    var iosHint = document.getElementById('a2hs-ios-hint');
    var btn = document.getElementById('a2hs-install-btn');
    var sub = document.getElementById('a2hs-sub');
    if (mode === 'ios') {
      if (iosHint) iosHint.classList.remove('hidden');
      if (btn) btn.style.display = 'none';
      if (sub) sub.textContent = 'Works best as an app on your home screen';
    } else {
      if (iosHint) iosHint.classList.add('hidden');
      if (btn) btn.style.display = '';
      if (sub) sub.textContent = 'Add to your home screen for the full app experience';
    }
  }

  function hideBanner(persist) {
    var el = document.getElementById('a2hs-banner');
    if (el) el.classList.add('hidden');
    if (persist) {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {}
    }
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    // Delay so it doesn't fight first paint / auth
    setTimeout(function () { showBanner('android'); }, 2500);
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    hideBanner(true);
    if (typeof showToast === 'function') showToast('MistyNote installed');
  });

  document.addEventListener('DOMContentLoaded', function () {
    var installBtn = document.getElementById('a2hs-install-btn');
    var dismissBtn = document.getElementById('a2hs-dismiss-btn');
    if (installBtn) {
      installBtn.addEventListener('click', async function () {
        if (!deferredPrompt) {
          // Fallback: show iOS-style hint if no native prompt
          showBanner(isIOS() ? 'ios' : 'android');
          if (!isIOS() && typeof showToast === 'function') {
            showToast('Use browser menu → Install app');
          }
          return;
        }
        deferredPrompt.prompt();
        try {
          var choice = await deferredPrompt.userChoice;
          deferredPrompt = null;
          if (choice && choice.outcome === 'accepted') hideBanner(true);
          else hideBanner(false);
        } catch (e) {
          deferredPrompt = null;
        }
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener('click', function () { hideBanner(true); });
    }

    // iOS never fires beforeinstallprompt — soft prompt after login-ish delay
    if (isIOS() && !isStandalone()) {
      setTimeout(function () { showBanner('ios'); }, 4000);
    }
  });

  // Expose manual open for settings if needed
  window.showAddToHomePrompt = function () {
    if (isStandalone()) {
      if (typeof showToast === 'function') showToast('Already installed');
      return;
    }
    showBanner(isIOS() ? 'ios' : (deferredPrompt ? 'android' : 'android'));
  };
})();

