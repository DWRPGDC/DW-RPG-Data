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
    });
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
    var th = document.getElementById('theme-btn');
    if (th) th.addEventListener('click', function () {
      var dark = !document.documentElement.classList.contains('skin-theme-clientpref-night');
      setTheme(dark); mw.storage.set('theme', dark ? 'night' : 'day');
    });
    var $c = $('#mw-content-text');
    mw.util.$content = $c;
    collapsibles($c); sortables();
    mw.hook('wikipage.content').fire($c);
    floatingToc();
  });
  function setTheme(dark) {
    var c = document.documentElement.classList;
    c.toggle('skin-theme-clientpref-night', dark); c.toggle('skin-theme-clientpref-day', !dark);
  }
  setTheme(mw.storage.get('theme') === 'night');
})();
