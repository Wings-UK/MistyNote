/* MistyNote — Discover (search + people badges) */
(function () {
  'use strict';

  let discTabName = 'posts';
  let discQuery = '';
  let discTimer = null;
  let discInited = false;

  function esc(s) {
    if (typeof escHtml === 'function') return escHtml(s);
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function badge(user, size) {
    if (typeof verifiedBadgeHtml === 'function') return verifiedBadgeHtml(user, size || 16);
    if (!user || !user.is_verified) return '';
    if (user.verified_until) {
      try {
        if (new Date(user.verified_until).getTime() <= Date.now()) return '';
      } catch (e) {}
    }
    const s = size || 16;
    return '<svg class="verif" title="Verified" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" style="flex-shrink:0;vertical-align:middle;margin-left:4px"><path d="M12 2L3 7v5c0 5 4 9 9 10 5-1 9-5 9-10V7z" fill="#6C47FF"/><polyline points="8,12 11,15 16,9" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  window.loadDiscover = function loadDiscover() {
    if (!discInited) {
      discInited = true;
      const input = document.getElementById('disc-input');
      if (input) {
        input.addEventListener('input', function () {
          const v = (input.value || '').trim();
          const x = document.getElementById('disc-x-btn');
          if (x) x.style.display = v ? '' : 'none';
          clearTimeout(discTimer);
          discTimer = setTimeout(function () { discRunSearch(v); }, 280);
        });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(discTimer);
            discRunSearch((input.value || '').trim());
          }
        });
      }
      loadDiscForYou();
    } else if (!(document.getElementById('disc-input') || {}).value) {
      loadDiscForYou();
    }
  };

  window.discClear = function discClear() {
    const input = document.getElementById('disc-input');
    if (input) input.value = '';
    const x = document.getElementById('disc-x-btn');
    if (x) x.style.display = 'none';
    discQuery = '';
    const home = document.getElementById('disc-home');
    const results = document.getElementById('disc-results');
    const tabs = document.getElementById('disc-tabs');
    if (home) home.style.display = '';
    if (results) results.style.display = 'none';
    if (tabs) tabs.style.display = 'none';
  };

  window.discClearAllRecent = function () {
    try { localStorage.removeItem('mn_disc_recent'); } catch (e) {}
    const sec = document.getElementById('disc-recent-section');
    if (sec) sec.style.display = 'none';
  };

  window.discTopicTap = function (btn) {
    const t = (btn && btn.textContent || '').replace(/^[^\w#]+/, '').trim();
    const input = document.getElementById('disc-input');
    if (input) {
      input.value = t;
      const x = document.getElementById('disc-x-btn');
      if (x) x.style.display = '';
    }
    discRunSearch(t);
  };

  window.discTab = function (name, el) {
    discTabName = name || 'posts';
    document.querySelectorAll('.disc-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === discTabName);
    });
    ['posts', 'people', 'products'].forEach(function (t) {
      const pane = document.getElementById('disc-pane-' + t);
      if (pane) pane.style.display = t === discTabName ? '' : 'none';
    });
    if (discQuery) discRunSearch(discQuery);
  };

  async function discRunSearch(q) {
    discQuery = q || '';
    const home = document.getElementById('disc-home');
    const results = document.getElementById('disc-results');
    const tabs = document.getElementById('disc-tabs');
    if (!discQuery) {
      if (home) home.style.display = '';
      if (results) results.style.display = 'none';
      if (tabs) tabs.style.display = 'none';
      return;
    }
    if (home) home.style.display = 'none';
    if (results) results.style.display = '';
    if (tabs) tabs.style.display = 'flex';

    if (discTabName === 'people') await discSearchPeople(discQuery);
    else if (discTabName === 'products') await discSearchProducts(discQuery);
    else await discSearchPosts(discQuery);
  }

  async function discSearchPeople(q) {
    const pane = document.getElementById('disc-pane-people');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-skeleton" style="height:64px;margin:12px 16px;border-radius:12px"></div>'.repeat(4);
    try {
      const term = q.replace(/^@/, '');
      const { data, error } = await supabase
        .from('users')
        .select('id, username, avatar, bio, is_verified, verified_until, followers')
        .ilike('username', '%' + term + '%')
        .limit(30);
      if (error) throw error;
      const rows = data || [];
      if (!rows.length) {
        pane.innerHTML = '<div class="disc-no-results"><strong>No people found</strong>Try another name</div>';
        return;
      }
      pane.innerHTML =
        '<div class="disc-people-list">' +
        rows.map(function (u) {
          const av = u.avatar || ('https://api.dicebear.com/7.x/adventurer/svg?seed=' + encodeURIComponent(u.id || u.username || 'u'));
          const uname = u.username || 'user';
          return (
            '<div class="disc-person-row" onclick="showUserProfile && showUserProfile(\'' + u.id + '\', this)">' +
              '<img class="disc-person-av" src="' + esc(av) + '" alt="" onerror="this.src=\'https://api.dicebear.com/7.x/adventurer/svg?seed=u\'">' +
              '<div class="disc-person-info">' +
                '<div class="disc-person-name" style="display:flex;align-items:center;gap:4px">' +
                  '<span>' + esc(uname) + '</span>' + badge(u, 16) +
                '</div>' +
                (u.bio ? '<div class="disc-person-bio">' + esc(u.bio) + '</div>' : '') +
              '</div>' +
            '</div>'
          );
        }).join('') +
        '</div>';
    } catch (e) {
      console.warn('[disc people]', e);
      pane.innerHTML = '<div class="disc-no-results"><strong>Could not load people</strong></div>';
    }
  }

  async function discSearchPosts(q) {
    const pane = document.getElementById('disc-pane-posts');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-skeleton" style="height:80px;margin:12px 16px;border-radius:12px"></div>'.repeat(3);
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('id, content, image, video, created_at, user_id, user:users(id, username, avatar, is_verified, verified_until)')
        .ilike('content', '%' + q + '%')
        .order('created_at', { ascending: false })
        .limit(25);
      if (error) throw error;
      const rows = data || [];
      if (!rows.length) {
        pane.innerHTML = '<div class="disc-no-results"><strong>No posts found</strong></div>';
        return;
      }
      pane.innerHTML = rows.map(function (p) {
        const u = p.user || {};
        const uname = u.username || 'user';
        const av = u.avatar || '';
        const text = (p.content || '').slice(0, 140);
        return (
          '<div class="disc-person-row" style="align-items:flex-start" onclick="typeof openDetail===\'function\' && openDetail(\'' + p.id + '\')">' +
            '<img class="disc-person-av" src="' + esc(av) + '" alt="" onerror="this.style.opacity=.3">' +
            '<div class="disc-person-info">' +
              '<div class="disc-person-name" style="display:flex;align-items:center;gap:4px">' +
                '<span>' + esc(uname) + '</span>' + badge(u, 15) +
              '</div>' +
              (text ? '<div class="disc-person-bio" style="-webkit-line-clamp:2">' + esc(text) + '</div>' : '') +
            '</div>' +
          '</div>'
        );
      }).join('');
    } catch (e) {
      console.warn('[disc posts]', e);
      pane.innerHTML = '<div class="disc-no-results"><strong>Could not load posts</strong></div>';
    }
  }

  async function discSearchProducts(q) {
    const pane = document.getElementById('disc-pane-products');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-no-results"><strong>No products yet</strong>Product search coming soon</div>';
  }

  async function loadDiscForYou() {
    const grid = document.getElementById('disc-foryou-grid');
    if (!grid || grid.dataset.loaded === '1') return;
    try {
      const { data } = await supabase
        .from('posts')
        .select('id, image, video, content, user:users(id, username, is_verified, verified_until)')
        .not('image', 'is', null)
        .order('created_at', { ascending: false })
        .limit(12);
      if (!data || !data.length) return;
      grid.dataset.loaded = '1';
      grid.innerHTML = data.map(function (p) {
        const src = p.image || '';
        const u = p.user || {};
        return (
          '<div class="disc-fy-tile" onclick="typeof openDetail===\'function\' && openDetail(\'' + p.id + '\')" style="position:relative;break-inside:avoid;margin-bottom:3px">' +
            (src ? '<img src="' + esc(src) + '" alt="" style="width:100%;display:block;border-radius:4px" loading="lazy">' : '') +
            '<div style="position:absolute;left:6px;bottom:6px;display:flex;align-items:center;gap:3px;background:rgba(0,0,0,.45);color:#fff;padding:2px 6px;border-radius:8px;font-size:11px;font-weight:700">' +
              esc(u.username || '') + badge(u, 12) +
            '</div>' +
          '</div>'
        );
      }).join('');
    } catch (e) {
      console.warn('[disc foryou]', e);
    }
  }
})();
