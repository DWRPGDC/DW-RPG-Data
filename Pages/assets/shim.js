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
  });
  function setTheme(dark) {
    var c = document.documentElement.classList;
    c.toggle('skin-theme-clientpref-night', dark); c.toggle('skin-theme-clientpref-day', !dark);
  }
  setTheme(mw.storage.get('theme') === 'night');
})();
