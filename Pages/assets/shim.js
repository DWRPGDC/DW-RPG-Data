/* Minimal stand-in for the parts of MediaWiki that site scripts rely on */
(function () {
  var W = window.WIKI || { pages: {}, data: {}, files: {}, site: 'Wiki', page: '' };
  var $ = window.jQuery;
  var key = function (t) { t = String(t).replace(/_/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  function fileUrl(n) { return W.files[key(n)] || '#'; }
  function getUrl(title) {
    title = title === undefined ? W.page : String(title);
    var hash = '', i = title.indexOf('#');
    if (i >= 0) { hash = title.slice(i); title = title.slice(0, i); }
    var m = title.match(/^Special:(FilePath|Redirect\/file)\/(.+)$/);
    if (m) return fileUrl(m[2]);
    var slug = W.pages[key(title)];
    return (slug ? (W.base || '') + encodeURI(slug).replace(/#/g, '%23') : (title ? '#' : '')) + hash;
  }
  var hooks = {};
  function hook(name) {
    var h = hooks[name] || (hooks[name] = { fns: [], last: null });
    var run = function (f, a) { try { f.apply(null, a); } catch (e) { console.error(e); } };
    var api = {
      add: function () { [].forEach.call(arguments, function (f) { h.fns.push(f); if (h.last) run(f, h.last); }); return api; },
      fire: function () { var a = h.last = [].slice.call(arguments); h.fns.forEach(function (f) { run(f, a); }); return api; },
      remove: function (f) { h.fns = h.fns.filter(function (x) { return x !== f; }); return api; }
    };
    return api;
  }
  var conf = { wgPageName: W.page.replace(/ /g, '_'), wgTitle: W.page, wgSiteName: W.site, wgUserName: null, wgUserGroups: ['*'], wgNamespaceNumber: 0, wgAction: 'view', wgIsMainPage: !!W.main, wgArticlePath: '$1', wgScriptPath: '', wgServer: '', skin: 'citizen' };
  var config = { get: function (k, d) { return k in conf ? conf[k] : d !== undefined ? d : null; }, set: function (k, v) { conf[k] = v; }, values: conf };
  function Api() {}
  Api.prototype.get = function (q) {
    var d = $.Deferred();
    setTimeout(function () {
      if (q.titles) {
        var pages = String(q.titles).split('|').map(function (t) {
          var c = W.data[key(t)];
          return c === undefined ? { title: t, missing: true } : { title: t, revisions: [{ content: c, '*': c, slots: { main: { content: c, '*': c } } }] };
        });
        d.resolve({ query: { pages: pages } });
      } else d.resolve({ query: { users: [] } });
    });
    return d.promise();
  };
  Api.prototype.post = Api.prototype.postWithToken = Api.prototype.postWithEditToken = function () { return $.Deferred().reject('This is an offline copy').promise(); };
  /* files not yet in the repo: try the wiki's copy while it still exists */
  function fallback(img) {
    var k = (img.getAttribute('src') || '').replace(/^\.\.\/Pages\/\.\.\//, '../'), r = (W.remote || {})[k.indexOf('../') === 0 ? k : '../' + k];
    if (r && img.getAttribute('src') !== r) img.src = r;
  }
  document.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') fallback(e.target); }, true);
  [].forEach.call(document.images, function (i) { if (i.complete && !i.naturalWidth) fallback(i); });
  var ready = function () { return $.Deferred().resolve(function () {}).promise(); };
  window.mw = window.mediaWiki = {
    config: config, hook: hook, Api: Api,
    loader: { using: function (d, cb) { var p = ready(); if (cb) p.then(cb); return p; }, load: function () {}, getState: function () { return 'ready'; } },
    util: {
      getUrl: getUrl, $content: null,
      addCSS: function (c) { var s = document.createElement('style'); s.textContent = c; document.head.appendChild(s); return s; },
      getParamValue: function (n) { return new URLSearchParams(location.search).get(n); },
      escapeRegExp: function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); },
      wikiUrlencode: function (s) { return encodeURIComponent(s.replace(/ /g, '_')); }
    },
    user: { isAnon: function () { return true; }, getName: function () { return null; }, isNamed: function () { return false; }, options: { get: function () { return null; } } },
    notify: function () {}, log: function () {}, message: function (k) { return { text: function () { return k; }, plain: function () { return k; }, exists: function () { return false; } }; },
    storage: { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return false; } }, set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } }
  };
  window.importScript = window.importStylesheet = function () {};

  function collapsibles(root) {
    $(root).find('.mw-collapsible').each(function () {
      var $b = $(this);
      if ($b.data('mwc')) return;
      $b.data('mwc', 1).addClass('mw-made-collapsible');
      var id = (this.id || '').replace(/^mw-customcollapsible-/, '');
      var custom = id && this.id !== id;
      var $parts, $toggle = $();
      if (this.tagName === 'TABLE') {
        var rows = [].slice.call(this.rows);
        var cap = this.caption;
        $parts = $(cap ? rows : rows.slice(1));
        if (!custom) $toggle = $('<button type="button" class="mw-collapsible-toggle"></button>').appendTo(cap || (rows[0] && rows[0].cells[rows[0].cells.length - 1]));
      } else {
        $parts = $b.children('.mw-collapsible-content');
        if (!$parts.length) { $b.wrapInner('<div class="mw-collapsible-content"></div>'); $parts = $b.children('.mw-collapsible-content'); }
        if (!custom) $toggle = $('<button type="button" class="mw-collapsible-toggle"></button>').prependTo($b);
      }
      var shut = $b.hasClass('mw-collapsed');
      var show = function () {
        $b.toggleClass('mw-collapsed', shut);
        $parts.css('display', shut ? 'none' : '');
        $toggle.text(shut ? '[expand]' : '[collapse]').attr('aria-expanded', !shut);
        if (custom) $('.mw-customtoggle-' + id).toggleClass('mw-customtoggle-collapsed', shut).toggleClass('mw-customtoggle-expanded', !shut);
      };
      var flip = function (e) { if ($(e.target).closest('a').length) return; e.preventDefault(); shut = !shut; show(); };
      $toggle.on('click', flip);
      if (custom) $('.mw-customtoggle-' + id).css('cursor', 'pointer').attr({ tabindex: 0, role: 'button' }).on('click', flip).on('keydown', function (e) { if (e.key === 'Enter') flip(e); });
      show();
    });
  }
  function sortables() {
    $('table.sortable').each(function () {
      var t = this, head = t.rows[0];
      if (!head) return;
      [].forEach.call(head.cells, function (c, i) {
        if (c.classList.contains('unsortable')) return;
        c.classList.add('headerSort');
        c.addEventListener('click', function () {
          var dir = c.getAttribute('data-dir') === '1' ? -1 : 1; c.setAttribute('data-dir', dir);
          var rows = [].slice.call(t.rows, 1);
          var val = function (r) { var x = r.cells[i]; return x ? (x.getAttribute('data-sort-value') || x.textContent).trim() : ''; };
          rows.sort(function (a, b) { return dir * val(a).localeCompare(val(b), undefined, { numeric: true }); });
          rows.forEach(function (r) { r.parentNode.appendChild(r); });
        });
      });
    });
  }
  /* floating contents list, like the Citizen skin */
  function floatingToc() {
    var src = document.querySelector('nav.toc');
    if (!src) return;
    var items = [].map.call(src.querySelectorAll('li'), function (li) {
      var a = li.querySelector('a');
      return { id: decodeURIComponent(a.getAttribute('href').slice(1)), text: a.textContent, indent: parseFloat(li.style.marginLeft) || 0 };
    });
    [].forEach.call(document.querySelectorAll('#mw-content-text > .mw-parser-output > h2[id], #content > h2[id]'), function (h) { items.push({ id: h.id, text: h.textContent, indent: 0 }); });
    var nav = document.createElement('nav'), btn = document.createElement('button'), box = document.createElement('div'), list = document.createElement('ul');
    nav.className = 'float-toc'; btn.type = 'button'; btn.textContent = '☰ Contents'; btn.setAttribute('aria-expanded', 'false');
    box.className = 'float-toc-box';
    [{ id: '', text: 'Beginning', indent: 0 }].concat(items).forEach(function (it) {
      var li = document.createElement('li'), a = document.createElement('a');
      a.href = '#' + encodeURI(it.id); a.textContent = it.text; a.style.paddingLeft = (10 + it.indent * 14) + 'px';
      a.tocTarget = it.id;
      li.appendChild(a); list.appendChild(li);
      li.tocIndent = it.indent;
    });
    /* headings with sub headings get an arrow that shows or hides them */
    var stack = [];
    [].forEach.call(list.children, function (li) {
      while (stack.length && stack[stack.length - 1].tocIndent >= li.tocIndent) stack.pop();
      var up = stack[stack.length - 1];
      if (up) {
        li.tocUp = up;
        if (!up.tocArrow) {
          var t = up.tocArrow = document.createElement('button');
          t.type = 'button'; t.className = 'toc-arrow'; t.setAttribute('aria-label', 'Show or hide ' + up.firstChild.textContent);
          t.addEventListener('click', function () { up.tocChoice = !isOpen(up); fold(); });
          up.appendChild(t);
        }
      }
      stack.push(li);
    });
    var currentLi;
    /* open if you opened it, otherwise only while you are reading inside it */
    function isOpen(li) {
      if (li.tocChoice !== undefined) return li.tocChoice;
      for (var x = currentLi; x; x = x.tocUp) if (x === li) return true;
      return false;
    }
    function fold() {
      [].forEach.call(list.children, function (li) {
        var hide = false;
        for (var up = li.tocUp; up; up = up.tocUp) if (!isOpen(up)) hide = true;
        li.hidden = hide;
        if (li.tocArrow) li.tocArrow.setAttribute('aria-expanded', isOpen(li));
      });
    }
    box.appendChild(list); nav.appendChild(box); nav.appendChild(btn); document.body.appendChild(nav);
    document.body.classList.add('has-float-toc');
    function open(v) { nav.classList.toggle('open', v); btn.setAttribute('aria-expanded', v); if (v) spy(); }
    btn.addEventListener('click', function () { open(!nav.classList.contains('open')); });
    list.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (!a) return;
      open(false);
      if (!a.tocTarget) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
      else setTimeout(function () { reveal(a.tocTarget); }, 30);
    });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });
    /* a heading may sit in a closed box or another tab: open those, then go there */
    function reveal(id) {
      var h = document.getElementById(id);
      if (!h) return;
      var chain = [];
      for (var el = h.parentElement; el; el = el.parentElement) chain.unshift(el);
      chain.forEach(function (el) {
        if (el.matches('.tabber-toc-panel:not(.tabber-toc-panel-active)')) {
          var tab = el.closest('.tabber-toc').querySelector('.tabber-toc-tab[data-tab="' + el.getAttribute('data-panel') + '"]');
          if (tab) tab.click();
        }
        if (el.classList.contains('mw-collapsible') && el.classList.contains('mw-collapsed')) {
          var t = el.querySelector('.mw-collapsible-toggle') || document.querySelector('.mw-customtoggle-' + (el.id || '').replace(/^mw-customcollapsible-/, ''));
          if (t) t.click();
        }
      });
      h.scrollIntoView();
      spy();
    }
    var current;
    function spy() {
      var best = list.querySelector('a');
      [].forEach.call(list.querySelectorAll('a'), function (a) {
        var h = a.tocTarget && document.getElementById(a.tocTarget);
        if (!h || h.closest('.tabber-toc-panel:not(.tabber-toc-panel-active), .tabber__panel[hidden]')) return;
        /* inside a closed box: go by where the box is */
        while (h && !h.getClientRects().length) h = h.parentElement;
        if (h && h.getBoundingClientRect().top < 110) best = a;
      });
      /* the last sections may be too low to reach the top: trust the one that was picked */
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
        var picked = decodeURIComponent(location.hash.slice(1));
        [].forEach.call(list.querySelectorAll('a'), function (a) { if (a.tocTarget && a.tocTarget === picked) best = a; });
      }
      if (best === current) return;
      if (current) current.classList.remove('active');
      current = best; best.classList.add('active');
      currentLi = best.parentNode; fold();
      btn.textContent = best.tocTarget ? best.textContent : '☰ Contents';
      var top = best.offsetTop - box.clientHeight / 2;
      box.scrollTop = top;
    }
    var waiting = false;
    addEventListener('scroll', function () { if (waiting) return; waiting = true; requestAnimationFrame(function () { waiting = false; spy(); }); }, { passive: true });
    spy();
  }
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('.tabber__tab');
    if (!tab) return;
    var box = tab.closest('.tabber');
    var tabs = [].slice.call(tab.parentNode.children), n = tabs.indexOf(tab);
    tabs.forEach(function (t, i) { t.setAttribute('aria-selected', i === n); });
    [].filter.call(box.children, function (c) { return c.classList.contains('tabber__panel'); }).forEach(function (p, i) { p.hidden = i !== n; });
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('.site-search-box');
    if (!f) return;
    e.preventDefault(); search(f.querySelector('input'));
  });
  function search(input) {
    var q = input.value.trim().toLowerCase(), box = document.getElementById('search-results');
    box.textContent = '';
    if (!q) return;
    Object.keys(W.pages).filter(function (t) { return !/^(Template|File|Module|MediaWiki|User):/.test(t) && t.toLowerCase().indexOf(q) >= 0; })
      .sort(function (a, b) { return a.toLowerCase().indexOf(q) - b.toLowerCase().indexOf(q) || a.length - b.length; }).slice(0, 15)
      .forEach(function (t) { var a = document.createElement('a'); a.href = getUrl(t); a.textContent = t; box.appendChild(a); });
  }
  $(function () {
    var s = document.getElementById('site-search');
    if (s) {
      s.addEventListener('input', function () { search(s); });
      s.addEventListener('keydown', function (e) { var a = document.querySelector('#search-results a'); if (e.key === 'Enter' && a) location.href = a.href; });
    }
    citizenBar();
    footer();
    var $c = $('#mw-content-text');
    mw.util.$content = $c;
    collapsibles($c); sortables();
    mw.hook('wikipage.content').fire($c);
    floatingToc();
  });
  /* ---------- Citizen-like footer, with the mobile / desktop view switch ---------- */
  function setView() {
    var m = document.querySelector('meta[name="viewport"]');
    if (m) m.content = mw.storage.get('view') === 'desktop' ? 'width=1120,initial-scale=' + Math.min(1, screen.width / 1120).toFixed(3) : 'width=device-width,initial-scale=1';
  }
  function footer() {
    var W = window.WIKI || {};
    var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
    var name = esc(W.site || 'Wiki');
    var wiki = W.wiki || '';
    var link = function (href, text) { return '<a href="' + esc(href) + '">' + text + '</a>'; };
    var desktop = mw.storage.get('view') === 'desktop';
    var links = [link((W.base || '') + 'index.html', 'Main Page')];
    if (wiki) links.push(link(wiki, 'Original wiki'));
    links.push(link('https://creativecommons.org/licenses/by-sa/4.0/', 'License'), link('https://miraheze.org/donate', 'Donate to Miraheze'));
    // The switch only does something on touch devices, where the viewport can be changed
    if (desktop || matchMedia('(pointer:coarse)').matches) links.push('<button type="button" class="view-switch">' + (desktop ? 'Mobile view' : 'Desktop view') + '</button>');
    var f = document.createElement('footer');
    f.className = 'wiki-footer';
    f.innerHTML = '<section><h2>Copyright</h2><p>Content is available under ' +
      link('https://creativecommons.org/licenses/by-sa/4.0/', 'Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)') +
      ' unless otherwise noted.</p></section><div class="footer-site"><span class="footer-logo">◆</span><strong>' + name + '</strong></div>' +
      '<ul>' + links.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' +
      '<div class="footer-badges"><span>Hosted on GitHub Pages</span><span>CC BY-SA 4.0</span></div>';
    document.body.appendChild(f);
    var sw = f.querySelector('.view-switch');
    if (sw) sw.addEventListener('click', function () { mw.storage.set('view', desktop ? 'mobile' : 'desktop'); location.reload(); });
    var top = document.createElement('button');
    top.type = 'button'; top.className = 'to-top'; top.hidden = true; top.setAttribute('aria-label', 'Back to top');
    top.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M6 17l6-6 6 6"/></svg>';
    top.addEventListener('click', function () { scrollTo({ top: 0, behavior: pref('perf') === '1' ? 'auto' : 'smooth' }); });
    document.body.appendChild(top);
    addEventListener('scroll', function () { top.hidden = scrollY < 500; }, { passive: true });
  }

  /* ---------- Citizen-like bar and appearance panel ---------- */
  var darkQuery = matchMedia('(prefers-color-scheme: dark)');
  var DEFAULTS = { theme: 'auto', text: '16', width: '1000px', autohide: '1', perf: '0' };
  function pref(k) { return mw.storage.get(k) || DEFAULTS[k]; }
  function apply() {
    var el = document.documentElement, c = el.classList, t = pref('theme');
    var dark = t === 'night' || (t === 'auto' && darkQuery.matches);
    c.toggle('skin-theme-clientpref-night', dark); c.toggle('skin-theme-clientpref-day', !dark);
    c.toggle('perf-mode', pref('perf') === '1');
    el.style.setProperty('--fs', pref('text') + 'px');
    el.style.setProperty('--page-w', pref('width'));
  }
  function citizenBar() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var ICON = {
      search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
      menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
      prefs: '<path d="M5 4v5M5 13v7M12 4v9M12 17v3M19 4v2M19 10v10M3 11h4M10 15h4M17 8h4"/>'
    };
    var svg = function (n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + '</svg>'; };
    var make = function (tag, cls, html) { var e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; };
    var home = header.querySelector('.site-name'), menu = header.querySelector('.menu-details > div'), search = header.querySelector('.site-search');
    var logo = make('a', 'bar-btn bar-logo', '◆'); logo.href = home.getAttribute('href'); logo.title = home.textContent;
    var panels = {}, buttons = {};
    function show(name) {
      Object.keys(panels).forEach(function (k) {
        var on = k === name && panels[k].hidden;
        panels[k].hidden = !on; buttons[k].classList.toggle('on', on); buttons[k].setAttribute('aria-expanded', on);
      });
      if (name === 'search' && !panels.search.hidden) search.querySelector('input').focus();
    }
    var bar = [logo];
    [['search', 'Search'], ['menu', 'Navigation'], ['prefs', 'Appearance']].forEach(function (d) {
      var btn = make('button', 'bar-btn bar-' + d[0], svg(d[0]));
      btn.type = 'button'; btn.title = d[1]; btn.setAttribute('aria-label', d[1]); btn.setAttribute('aria-expanded', 'false');
      btn.addEventListener('click', function () { show(d[0]); });
      buttons[d[0]] = btn; panels[d[0]] = make('div', 'bar-panel panel-' + d[0]); panels[d[0]].hidden = true; bar.push(btn);
    });
    panels.search.appendChild(search);
    while (menu.firstChild) panels.menu.appendChild(menu.firstChild);

    var seg = function (key, label, options) {
      return '<div class="pref-row"><span>' + label + '</span><span class="pref-value" data-value="' + key + '"></span></div><div class="seg">' +
        options.map(function (o) { return '<button type="button" data-key="' + key + '" data-v="' + o[0] + '" data-name="' + o[1] + '" aria-label="' + o[1] + '">' + o[2] + '</button>'; }).join('') + '</div>';
    };
    var sw = function (key, label, hint) { return '<label class="pref-switch"><span>' + label + '<small>' + hint + '</small></span><input type="checkbox" role="switch" data-key="' + key + '"></label>'; };
    var box = function (w) { return '<i class="width-icon" style="--w:' + w + '"></i>'; };
    var aa = function (px) { return '<span style="font-size:' + px + 'px">Aa</span>'; };
    panels.prefs.innerHTML = '<h4>Appearance</h4>' +
      seg('theme', 'Color', [['auto', 'Auto', '◐'], ['day', 'Light', '☀'], ['night', 'Dark', '☾']]) +
      seg('text', 'Text', [['16', 'Small', aa(14)], ['18', 'Medium', aa(16)], ['20', 'Large', aa(18)], ['22', 'Extra large', aa(20)]]) +
      seg('width', 'Width', [['1000px', 'Standard', box('40%')], ['1300px', 'Wide', box('70%')], ['100%', 'Full', box('96%')]]) +
      '<h4>Behavior</h4>' + sw('autohide', 'Automatically hide navigation', 'Hide the navigation bar when scrolling down') +
      sw('perf', 'Performance mode', 'Reduce animations and visual effects');
    function sync() {
      [].forEach.call(panels.prefs.querySelectorAll('.seg button'), function (b) {
        var on = pref(b.dataset.key) === b.dataset.v;
        b.setAttribute('aria-pressed', on);
        if (on) panels.prefs.querySelector('[data-value="' + b.dataset.key + '"]').textContent = b.dataset.name;
      });
      [].forEach.call(panels.prefs.querySelectorAll('input'), function (i) { i.checked = pref(i.dataset.key) === '1'; });
    }
    panels.prefs.addEventListener('click', function (e) {
      var b = e.target.closest('.seg button');
      if (b) { mw.storage.set(b.dataset.key, b.dataset.v); apply(); sync(); }
    });
    panels.prefs.addEventListener('change', function (e) { mw.storage.set(e.target.dataset.key, e.target.checked ? '1' : '0'); apply(); });
    sync();

    header.textContent = '';
    bar.forEach(function (b) { header.appendChild(b); });
    Object.keys(panels).forEach(function (k) { document.body.appendChild(panels[k]); });
    document.body.classList.add('has-bar');
    document.addEventListener('click', function (e) { if (!e.target.closest('.site-header, .bar-panel')) show(null); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') show(null); });
    var last = scrollY;
    addEventListener('scroll', function () {
      var y = scrollY;
      if (Math.abs(y - last) < 8) return;
      var open = document.querySelector('.bar-panel:not([hidden])');
      document.body.classList.toggle('bar-hidden', pref('autohide') === '1' && y > last && y > 80 && !open);
      last = y;
    }, { passive: true });
  }
  apply();
  setView();
  darkQuery.addEventListener('change', apply);
})();
