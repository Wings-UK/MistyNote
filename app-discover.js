/* MistyNote Discover — premium home + search */
(function () {
  'use strict';

  let discTabName = 'posts';
  let discQuery = '';
  let discTimer = null;
  let discInited = false;
  let discHomeLoaded = false;

  function esc(s) {
    if (typeof escHtml === 'function') return escHtml(s);
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function badge(user, size) {
    if (typeof verifiedBadgeHtml === 'function') return verifiedBadgeHtml(user, size || 15);
    return '';
  }

  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(Math.round(n));
  }

  window.loadDiscover = function loadDiscover() {
    if (!discInited) {
      discInited = true;
      var input = document.getElementById('disc-input');
      if (input) {
        input.addEventListener('input', function () {
          var v = (input.value || '').trim();
          var x = document.getElementById('disc-x-btn');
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
    }
    var q = ((document.getElementById('disc-input') || {}).value || '').trim();
    if (q) discRunSearch(q);
    else loadDiscHome(true); // always refresh rankings on each visit
  };

  window.discClear = function discClear() {
    var input = document.getElementById('disc-input');
    if (input) input.value = '';
    var x = document.getElementById('disc-x-btn');
    if (x) x.style.display = 'none';
    discQuery = '';
    var home = document.getElementById('disc-home');
    var results = document.getElementById('disc-results');
    var tabs = document.getElementById('disc-tabs');
    if (home) home.style.display = '';
    if (results) results.style.display = 'none';
    if (tabs) tabs.style.display = 'none';
    loadDiscHome(true);
  };

  window.discClearAllRecent = function () {};
  
  window.discTopicTap = function (nameOrBtn) {
    var t = typeof nameOrBtn === 'string'
      ? nameOrBtn
      : (nameOrBtn && nameOrBtn.getAttribute && nameOrBtn.getAttribute('data-interest')) ||
        (nameOrBtn && nameOrBtn.textContent || '').trim();
    if (!t) return;
    discShowInterestTimeline(t);
  };

  async function discShowInterestTimeline(interest) {
    discQuery = interest;
    var home = document.getElementById('disc-home');
    var results = document.getElementById('disc-results');
    var tabs = document.getElementById('disc-tabs');
    if (home) home.style.display = 'none';
    if (results) results.style.display = '';
    if (tabs) tabs.style.display = 'none'; // interest feed is posts only
    discTabName = 'posts';
    var postsPane = document.getElementById('disc-pane-posts');
    var peoplePane = document.getElementById('disc-pane-people');
    var productsPane = document.getElementById('disc-pane-products');
    if (typeof discShowPane === 'function') discShowPane('posts');
    else {
      if (postsPane) { postsPane.style.display = 'flex'; postsPane.classList.add('disc-pane-active'); }
      if (peoplePane) { peoplePane.style.display = 'none'; peoplePane.classList.remove('disc-pane-active'); }
      if (productsPane) { productsPane.style.display = 'none'; productsPane.classList.remove('disc-pane-active'); }
    }
    if (!postsPane) return;
    postsPane.innerHTML =
      '<div class="disc-interest-header">' +
        '<button type="button" class="disc-interest-back" onclick="discClear()" aria-label="Back">‹</button>' +
        '<div class="disc-interest-header-text">' +
          '<div class="disc-interest-header-label">Interest</div>' +
          '<div class="disc-interest-header-name">' + esc(interest) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="disc-skeleton" style="height:100px;margin:12px;border-radius:14px"></div>'.repeat(2);

    try {
      // Prefer posts tagged with this interest
      var res = await supabase
        .from('posts')
        .select('id,content,image,video,images,created_at,like_count,repost_count,views,user_id,interests,reposted_post_id,' +
          'user:users(id,username,avatar,location,is_verified,verified_until),' +
          'reposted_post:reposted_post_id(id,content,image,video,images,created_at,user_id,user:users(id,username,avatar,is_verified,verified_until)),' +
          'comments(count)')
        .contains('interests', [interest])
        .order('created_at', { ascending: false })
        .limit(40);
      if (res.error) {
        // fallback: filter client-side from recent posts
        res = await supabase
          .from('posts')
          .select('id,content,image,video,images,created_at,like_count,repost_count,views,user_id,interests,reposted_post_id,' +
            'user:users(id,username,avatar,location,is_verified,verified_until),' +
            'reposted_post:reposted_post_id(id,content,image,video,images,created_at,user_id,user:users(id,username,avatar,is_verified,verified_until)),' +
            'comments(count)')
          .order('created_at', { ascending: false })
          .limit(120);
        if (!res.error && res.data) {
          res.data = res.data.filter(function (p) {
            return Array.isArray(p.interests) && p.interests.indexOf(interest) >= 0;
          });
        }
      }
      if (res.error) throw res.error;
      var posts = (res.data || []).slice().sort(function (a, b) {
        var ea = (Number(a.like_count) || 0) + (Number(a.repost_count) || 0) * 1.6;
        var eb = (Number(b.like_count) || 0) + (Number(b.repost_count) || 0) * 1.6;
        return eb - ea;
      });
      // keep header, clear skeletons
      var header = postsPane.querySelector('.disc-interest-header');
      postsPane.innerHTML = '';
      if (header) postsPane.appendChild(header);
      else {
        postsPane.insertAdjacentHTML('afterbegin',
          '<div class="disc-interest-header">' +
            '<button type="button" class="disc-interest-back" onclick="discClear()" aria-label="Back">‹</button>' +
            '<div class="disc-interest-header-text">' +
              '<div class="disc-interest-header-label">Interest</div>' +
              '<div class="disc-interest-header-name">' + esc(interest) + '</div>' +
            '</div></div>');
      }
      if (!posts.length) {
        postsPane.insertAdjacentHTML('beforeend',
          '<div class="disc-no-results"><strong>No posts yet</strong>Be the first to post in ' + esc(interest) + '</div>');
        return;
      }
      if (typeof createFeedPost !== 'function') return;
      posts.forEach(function (p) {
        try {
          var el = createFeedPost(p, false, null);
          if (el) postsPane.appendChild(el);
        } catch (e) {}
      });
      if (typeof checkLikedPosts === 'function') {
        checkLikedPosts(posts.map(function (p) { return p.id; }));
      }
    } catch (e) {
      console.warn('[disc interest feed]', e);
      postsPane.innerHTML = '<div class="disc-no-results"><strong>Could not load posts</strong></div>';
    }
  }


window.discTab = function (name, el) {
    discTabName = name || 'posts';
    document.querySelectorAll('.disc-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === discTabName);
    });
    discShowPane(discTabName);
    if (discQuery) discRunSearch(discQuery);
  };

  
  function discShowPane(active) {
    ['posts', 'people', 'products'].forEach(function (t) {
      var pane = document.getElementById('disc-pane-' + t);
      if (!pane) return;
      var on = t === active;
      pane.classList.toggle('disc-pane-active', on);
      pane.style.display = on ? 'flex' : 'none';
      if (!on) {
        // clear other panes so empty states never leak into the active tab
        // keep people/products content if same query? clear is safer
      }
    });
  }

  async function discRunSearch(q) {
    discQuery = q || '';
    var home = document.getElementById('disc-home');
    var results = document.getElementById('disc-results');
    var tabs = document.getElementById('disc-tabs');
    if (!discQuery) {
      if (home) home.style.display = '';
      if (results) results.style.display = 'none';
      if (tabs) tabs.style.display = 'none';
      loadDiscHome(false);
      return;
    }
    if (home) home.style.display = 'none';
    if (results) results.style.display = '';
    if (tabs) tabs.style.display = 'flex';
    discShowPane(discTabName);
    // Clear inactive panes so "No posts found" never shows under People/Products
    ['posts', 'people', 'products'].forEach(function (t) {
      if (t === discTabName) return;
      var pane = document.getElementById('disc-pane-' + t);
      if (pane) pane.innerHTML = '';
    });
    if (discTabName === 'people') await discSearchPeople(discQuery);
    else if (discTabName === 'products') await discSearchProducts(discQuery);
    else await discSearchPosts(discQuery);
  }

  async function loadDiscHome(force) {
    // force=true when opening Discover so rankings stay live
    if (discHomeLoaded && !force) return;
    discHomeLoaded = true;
    await Promise.all([
      loadDiscInterests(),
      loadDiscCreators(),
      loadDiscTopPosts(),
    ]);
  }

  // ── 2. Top 3 interests by engagement on tagged posts ──
  async function loadDiscInterests() {
    var section = document.getElementById('disc-interests-section');
    var row = document.getElementById('disc-interest-chips');
    if (!section || !row) return;
    try {
      var since = new Date(Date.now() - 14 * 864e5).toISOString();
      var res = await supabase
        .from('posts')
        .select('interests, like_count, repost_count, views, created_at')
        .not('interests', 'eq', '{}')
        .gte('created_at', since)
        .limit(400);
      if (res.error) throw res.error;
      var map = {};
      (res.data || []).forEach(function (p) {
        var eng = (Number(p.like_count) || 0) + (Number(p.repost_count) || 0) * 1.5 + (Number(p.views) || 0) * 0.02;
        (p.interests || []).forEach(function (name) {
          if (!name) return;
          if (!map[name]) map[name] = { name: name, eng: 0, n: 0 };
          map[name].eng += eng;
          map[name].n += 1;
        });
      });
      var top = Object.keys(map).map(function (k) { return map[k]; })
        .sort(function (a, b) { return b.eng - a.eng || b.n - a.n; })
        .slice(0, 3);
      if (!top.length) {
        section.style.display = 'none';
        return;
      }
      section.style.display = '';
      var emojiMap = {};
      try {
        (typeof OB_INTERESTS !== 'undefined' ? OB_INTERESTS : []).forEach(function (i) {
          emojiMap[i.name] = i.emoji;
        });
      } catch (e) {}
      row.innerHTML = top.map(function (t) {
        return (
          '<button type="button" class="disc-interest-chip" data-interest="' + esc(t.name) + '">' +
            '<span class="disc-interest-name">' + esc(t.name) + '</span>' +
            '<span class="disc-interest-n">' + fmt(t.n) + ' post' + (t.n === 1 ? '' : 's') + '</span>' +
          '</button>'
        );
      }).join('');
      row.querySelectorAll('.disc-interest-chip').forEach(function (btn) {
        btn.addEventListener('click', function () {
          discTopicTap(btn.getAttribute('data-interest'));
        });
      });
    } catch (e) {
      console.warn('[disc interests]', e);
      section.style.display = 'none';
    }
  }

  // ── 3. Top 3 creators by engagement today ──
  async function loadDiscCreators() {
    var section = document.getElementById('disc-creators-section');
    var list = document.getElementById('disc-creators-list');
    if (!section || !list) return;
    try {
      var start = new Date();
      start.setHours(0, 0, 0, 0);
      var res = await supabase
        .from('posts')
        .select('user_id, like_count, repost_count, views, user:users(id, username, avatar, is_verified, verified_until, bio)')
        .gte('created_at', start.toISOString())
        .limit(200);
      if (res.error) throw res.error;
      var map = {};
      (res.data || []).forEach(function (p) {
        if (!p.user_id) return;
        if (!map[p.user_id]) {
          map[p.user_id] = {
            user: p.user || { id: p.user_id },
            eng: 0,
            posts: 0,
          };
        }
        map[p.user_id].eng += (Number(p.like_count) || 0) + (Number(p.repost_count) || 0) * 1.5 + (Number(p.views) || 0) * 0.02;
        map[p.user_id].posts += 1;
      });
      var top = Object.keys(map).map(function (k) { return map[k]; })
        .filter(function (x) { return x.user && x.user.id !== (window.currentUser && currentUser.id); })
        .sort(function (a, b) { return b.eng - a.eng; })
        .slice(0, 3);
      if (!top.length) {
        section.style.display = 'none';
        return;
      }
      section.style.display = '';
      // follow state
      var ids = top.map(function (t) { return t.user.id; });
      var following = new Set();
      if (window.currentUser && ids.length) {
        try {
          var fr = await supabase.from('follows').select('following_id')
            .eq('follower_id', currentUser.id).in('following_id', ids);
          (fr.data || []).forEach(function (r) { following.add(r.following_id); });
        } catch (e) {}
      }
      list.innerHTML = top.map(function (t) {
        var u = t.user;
        var av = u.avatar || ('https://api.dicebear.com/7.x/adventurer/svg?seed=' + encodeURIComponent(u.id || 'u'));
        var isF = following.has(u.id);
        return (
          '<div class="disc-creator-card">' +
            '<button type="button" class="disc-creator-main" onclick="typeof showUserProfile===\'function\'&&showUserProfile(\'' + u.id + '\')">' +
              '<img class="disc-creator-av" src="' + esc(av) + '" alt="" onerror="this.src=\'https://api.dicebear.com/7.x/adventurer/svg?seed=u\'">' +
              '<div class="disc-creator-info">' +
                '<div class="disc-creator-name">' + esc(u.username || 'user') + badge(u, 14) + '</div>' +
                '<div class="disc-creator-sub">' + fmt(t.eng) + ' eng · ' + t.posts + ' post' + (t.posts === 1 ? '' : 's') + ' today</div>' +
              '</div>' +
            '</button>' +
            '<button type="button" class="disc-follow-btn' + (isF ? ' following' : '') + '" id="disc-follow-' + u.id + '" ' +
              'onclick="event.stopPropagation();discFollowToggle(\'' + u.id + '\', this)">' +
              (isF ? 'Following' : 'Follow') +
            '</button>' +
          '</div>'
        );
      }).join('');
    } catch (e) {
      console.warn('[disc creators]', e);
      section.style.display = 'none';
    }
  }

  window.discFollowToggle = async function (userId, btn) {
    if (!window.currentUser) { showToast('Sign in to follow'); return; }
    if (typeof toggleFollow === 'function') {
      await toggleFollow(userId, btn);
      return;
    }
    try {
      var isF = btn.classList.contains('following');
      if (isF) {
        await supabase.from('follows').delete().eq('follower_id', currentUser.id).eq('following_id', userId);
        btn.classList.remove('following');
        btn.textContent = 'Follow';
      } else {
        await supabase.from('follows').insert({ follower_id: currentUser.id, following_id: userId });
        btn.classList.add('following');
        btn.textContent = 'Following';
      }
    } catch (e) {
      showToast('Could not update follow');
    }
  };

  // ── 4. Top posts — same card UI as Explore ──
  async function loadDiscTopPosts() {
    var feed = document.getElementById('disc-feed');
    if (!feed) return;
    try {
      var since = new Date(Date.now() - 14 * 864e5).toISOString();
      var res = await supabase
        .from('posts')
        .select('id,content,image,video,images,created_at,like_count,repost_count,views,user_id,interests,reposted_post_id,' +
          'user:users(id,username,avatar,location,is_verified,verified_until),' +
          'reposted_post:reposted_post_id(id,content,image,video,images,created_at,user_id,user:users(id,username,avatar,is_verified,verified_until)),' +
          'comments(count)')
        .gte('created_at', since)
        .order('like_count', { ascending: false })
        .limit(40);
      if (res.error) throw res.error;
      var posts = (res.data || []).slice().sort(function (a, b) {
        var ea = (Number(a.like_count) || 0) + (Number(a.repost_count) || 0) * 1.6 + (Number(a.views) || 0) * 0.02;
        var eb = (Number(b.like_count) || 0) + (Number(b.repost_count) || 0) * 1.6 + (Number(b.views) || 0) * 0.02;
        return eb - ea;
      }).slice(0, 25);

      feed.innerHTML = '';
      if (!posts.length) {
        feed.innerHTML = '<div class="disc-no-results"><strong>No posts yet</strong>Be the first to post today</div>';
        return;
      }
      if (typeof createFeedPost !== 'function') {
        feed.innerHTML = '<div class="disc-no-results"><strong>Feed unavailable</strong></div>';
        return;
      }
      posts.forEach(function (p) {
        try {
          var el = createFeedPost(p, false, null);
          if (el) feed.appendChild(el);
        } catch (e) {
          console.warn('[disc feed card]', e);
        }
      });
      if (typeof checkLikedPosts === 'function') {
        checkLikedPosts(posts.map(function (p) { return p.id; }));
      }
    } catch (e) {
      console.warn('[disc top posts]', e);
      feed.innerHTML = '<div class="disc-no-results"><strong>Could not load posts</strong></div>';
    }
  }

  async function discSearchPosts(q) {
    var pane = document.getElementById('disc-pane-posts');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-skeleton" style="height:100px;margin:12px 16px;border-radius:14px"></div>'.repeat(3);
    try {
      var res = await supabase
        .from('posts')
        .select('id,content,image,video,images,created_at,like_count,repost_count,views,user_id,interests,reposted_post_id,' +
          'user:users(id,username,avatar,location,is_verified,verified_until),' +
          'reposted_post:reposted_post_id(id,content,image,video,images,created_at,user_id,user:users(id,username,avatar,is_verified,verified_until)),' +
          'comments(count)')
        .or('content.ilike.%' + q + '%,interests.cs.{' + q + '}')
        .order('created_at', { ascending: false })
        .limit(30);
      // Fallback if or/interests filter fails
      if (res.error) {
        res = await supabase
          .from('posts')
          .select('id,content,image,video,images,created_at,like_count,repost_count,views,user_id,interests,reposted_post_id,' +
            'user:users(id,username,avatar,location,is_verified,verified_until),' +
            'reposted_post:reposted_post_id(id,content,image,video,images,created_at,user_id,user:users(id,username,avatar,is_verified,verified_until)),' +
            'comments(count)')
          .ilike('content', '%' + q + '%')
          .order('created_at', { ascending: false })
          .limit(30);
      }
      if (res.error) throw res.error;
      var posts = res.data || [];
      pane.innerHTML = '';
      if (!posts.length) {
        pane.innerHTML = '<div class="disc-no-results"><strong>No posts found</strong>Try another keyword</div>';
        return;
      }
      posts.forEach(function (p) {
        try {
          var el = createFeedPost(p, false, null);
          if (el) pane.appendChild(el);
        } catch (e) {}
      });
      if (typeof checkLikedPosts === 'function') {
        checkLikedPosts(posts.map(function (p) { return p.id; }));
      }
    } catch (e) {
      console.warn('[disc search posts]', e);
      pane.innerHTML = '<div class="disc-no-results"><strong>Search failed</strong></div>';
    }
  }

  async function discSearchPeople(q) {
    var pane = document.getElementById('disc-pane-people');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-skeleton" style="height:64px;margin:12px 16px;border-radius:12px"></div>'.repeat(4);
    try {
      var term = q.replace(/^@/, '');
      var res = await supabase
        .from('users')
        .select('id, username, avatar, bio, is_verified, verified_until, followers')
        .ilike('username', '%' + term + '%')
        .limit(30);
      if (res.error) throw res.error;
      var rows = res.data || [];
      if (!rows.length) {
        pane.innerHTML = '<div class="disc-no-results"><strong>No people found</strong>Try another name</div>';
        return;
      }
      var ids = rows.map(function (u) { return u.id; });
      var following = new Set();
      if (window.currentUser && ids.length) {
        try {
          var fr = await supabase.from('follows').select('following_id')
            .eq('follower_id', currentUser.id).in('following_id', ids);
          (fr.data || []).forEach(function (r) { following.add(r.following_id); });
        } catch (e) {}
      }
      pane.innerHTML =
        '<div class="disc-people-list">' +
        rows.map(function (u) {
          var av = u.avatar || ('https://api.dicebear.com/7.x/adventurer/svg?seed=' + encodeURIComponent(u.id || 'u'));
          var isF = following.has(u.id);
          return (
            '<div class="disc-person-row">' +
              '<img class="disc-person-av" src="' + esc(av) + '" alt="" onclick="showUserProfile&&showUserProfile(\'' + u.id + '\')">' +
              '<div class="disc-person-info" onclick="showUserProfile&&showUserProfile(\'' + u.id + '\')">' +
                '<div class="disc-person-name" style="display:flex;align-items:center;gap:4px">' +
                  '<span>' + esc(u.username || 'user') + '</span>' + badge(u, 14) +
                '</div>' +
                (u.bio ? '<div class="disc-person-bio">' + esc(u.bio) + '</div>' : '') +
              '</div>' +
              '<button type="button" class="disc-follow-btn' + (isF ? ' following' : '') + '" onclick="event.stopPropagation();discFollowToggle(\'' + u.id + '\', this)">' +
                (isF ? 'Following' : 'Follow') +
              '</button>' +
            '</div>'
          );
        }).join('') +
        '</div>';
    } catch (e) {
      pane.innerHTML = '<div class="disc-no-results"><strong>Could not load people</strong></div>';
    }
  }

  async function discSearchProducts(q) {
    var pane = document.getElementById('disc-pane-products');
    if (!pane) return;
    pane.innerHTML = '<div class="disc-no-results"><strong>No products found</strong>Product search is coming soon</div>';
  }
})();
