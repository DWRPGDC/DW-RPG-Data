
/* All JavaScript here will be loaded for users of the mobile site */

// map zoom
mw.hook('wikipage.content').add(function ($content) {
  $content.find('.map-wrap').each(function init() {
    var wrap = this;
    if (wrap.getAttribute('data-zoom-init')) return;
    wrap.setAttribute('data-zoom-init', '1');

    // find the map image (not the pin icons)
    var base = null, imgs = wrap.getElementsByTagName('img');
    for (var i = 0; i < imgs.length; i++) {
      if (!(imgs[i].closest && imgs[i].closest('.map-pin'))) { base = imgs[i]; break; }
    }
    if (!base) {
      // mobile can load images late, so try again for a while
      wrap.removeAttribute('data-zoom-init');
      var tries = (+wrap.getAttribute('data-tries') || 0) + 1;
      wrap.setAttribute('data-tries', tries);
      if (tries < 20) setTimeout(function () { init.call(wrap); }, 500);
      return;
    }
    base.className += ' map-base';

    // fixed-size bordered box; the map only shows inside it
    var vp = document.createElement('div');
    vp.className = 'map-viewport';
    wrap.parentNode.insertBefore(vp, wrap);
    vp.appendChild(wrap);
    wrap.className += ' map-layer';

    var btns = document.createElement('div');
    btns.className = 'map-zoom-btns';
    btns.innerHTML =
      '<button type="button" data-z="in">+</button>' +
      '<button type="button" data-z="out">\u2212</button>' +
      '<button type="button" data-z="reset">\u27F2</button>' +
      '<button type="button" data-z="full">\u26F6</button>';
    vp.appendChild(btns);

    var pins = wrap.querySelectorAll('.map-pin');
    var MAX = 6, s = 1, tx = 0, ty = 0, moved = false, baseW = 0, baseH = 0;

    function apply() {
      var vw = vp.clientWidth, vh = vp.clientHeight;
      var w = baseW * s, h = baseH * s;
      tx = (w <= vw) ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, tx));
      ty = (h <= vh) ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, ty));
      wrap.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
      // keep every pin the same size no matter the zoom
      var t = 'translate(-50%,-100%) scale(' + (1 / s) + ')';
      for (var j = 0; j < pins.length; j++) pins[j].style.transform = t;
    }
    function layout() {
      var iw = base.naturalWidth || parseInt(base.getAttribute('width'), 10) || 1000;
      var ih = base.naturalHeight || parseInt(base.getAttribute('height'), 10) || 1000;
      var aspect = ih / iw;
      if (vp.className.indexOf('map-full') < 0) {
        // box height follows the map's shape (no black bars), capped to the screen
        var maxH = Math.max(320, Math.min(window.innerHeight * 0.8, 800));
        vp.style.height = Math.min(vp.clientWidth * aspect, maxH) + 'px';
      } else {
        vp.style.height = '';
      }
      var vw = vp.clientWidth, vh = vp.clientHeight;
      baseW = Math.min(vw, vh / aspect);
      baseH = baseW * aspect;
      wrap.style.width = baseW + 'px';
      wrap.style.height = baseH + 'px';
      apply();
    }
    function zoomAt(cx, cy, ns) {
      ns = Math.min(MAX, Math.max(1, ns));
      tx = cx - (cx - tx) * (ns / s);
      ty = cy - (cy - ty) * (ns / s);
      s = ns;
      apply();
    }
    function local(e) {
      var r = vp.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    // mouse wheel
    vp.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = local(e);
      zoomAt(p.x, p.y, s * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });

    // drag + pinch
    var pts = {}, startX = 0, startY = 0, pinchDist = 0;
    function count() { return Object.keys(pts).length; }
    vp.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.map-zoom-btns')) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      moved = false;
      startX = e.clientX; startY = e.clientY;
      if (count() === 2) {
        var k = Object.keys(pts);
        pinchDist = Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y);
      }
    });
    vp.addEventListener('pointermove', function (e) {
      var prev = pts[e.pointerId];
      if (!prev) return;
      if (count() === 1) {
        if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 4) {
          moved = true;
          try { vp.setPointerCapture(e.pointerId); } catch (err) {}
          if (vp.className.indexOf('dragging') < 0) vp.className += ' dragging';
        }
        if (moved) {
          tx += e.clientX - prev.x;
          ty += e.clientY - prev.y;
          apply();
        }
      } else if (count() === 2) {
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        var r = vp.getBoundingClientRect();
        if (pinchDist) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, s * d / pinchDist);
        pinchDist = d;
        moved = true;
        return;
      }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    });
    function up(e) {
      delete pts[e.pointerId];
      pinchDist = 0;
      vp.className = vp.className.replace(' dragging', '');
    }
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointercancel', up);

    // don't follow a pin link after a drag
    vp.addEventListener('click', function (e) {
      if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
    }, true);
    // clicking a pin link while in full screen closes full screen first
    // (add data-keep-fullscreen="yes" to the map-wrap div to turn this off)
    vp.addEventListener('click', function (e) {
      if (vp.className.indexOf('map-full') < 0) return;
      if (wrap.getAttribute('data-keep-fullscreen') === 'yes') return;
      var a = e.target.closest && e.target.closest('.map-pin a');
      if (a) toggleFull();
    });
    vp.addEventListener('dragstart', function (e) { e.preventDefault(); });

    // double click / double tap = zoom in
    vp.addEventListener('dblclick', function (e) {
      if (e.target.closest && e.target.closest('.map-pin, .map-zoom-btns')) return;
      var p = local(e);
      zoomAt(p.x, p.y, s * 2);
    });

    // buttons
    btns.addEventListener('click', function (e) {
      var z = e.target.getAttribute('data-z');
      var cx = vp.clientWidth / 2, cy = vp.clientHeight / 2;
      if (z === 'in') zoomAt(cx, cy, s * 1.6);
      else if (z === 'out') zoomAt(cx, cy, s / 1.6);
      else if (z === 'reset') { s = 1; apply(); }
      else if (z === 'full') { toggleFull(); }
    });

    // full screen: move the box to <body> so nothing on the page can sit on top of it
    var holder = null;
    function toggleFull() {
      var on = vp.className.indexOf('map-full') < 0;
      if (on) {
        holder = document.createElement('div');
        holder.style.height = vp.offsetHeight + 'px';
        vp.parentNode.insertBefore(holder, vp);
        document.body.appendChild(vp);
        vp.className += ' map-full';
      } else {
        vp.className = vp.className.replace(' map-full', '');
        if (holder && holder.parentNode) {
          holder.parentNode.insertBefore(vp, holder);
          holder.parentNode.removeChild(holder);
        }
        holder = null;
      }
      document.documentElement.style.overflow = on ? 'hidden' : '';
      document.body.style.overflow = on ? 'hidden' : '';
      s = 1;
      layout();
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && vp.className.indexOf('map-full') >= 0) toggleFull();
    });

    base.addEventListener('load', layout);
    window.addEventListener('resize', layout);
    layout();
  });
});