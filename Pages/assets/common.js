/* Any JavaScript here will be loaded for all users on every page load. */

/* Timestamp */
$(function () {
    var SHOW_TIMEZONE_ABBR = true;

    // "R" style (relative time) settings
    var USE_RELATIVE_TIME = true;       // master toggle for the "R" style
    var LIVE_UPDATE_SECONDS = 30;       // how often to refresh "R" labels

    var rtf = (typeof Intl !== 'undefined' && Intl.RelativeTimeFormat)
        ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
        : null;

    var DEFAULT_STYLE = 'f';
    var VALID_STYLES = { t: 1, T: 1, d: 1, D: 1, f: 1, F: 1, R: 1 };

    // "R" style: buckets into the largest sensible unit (e.g. "3 weeks ago"
    // instead of "21 days ago"). Like Discord, this never falls back to an
    // absolute date, however old the timestamp gets.
    function formatRelativeBucketed(date) {
        var diffMs = date.getTime() - Date.now();
        var diffSec = Math.round(diffMs / 1000);
        var abs = Math.abs(diffSec);

        var units = [
            ['year', 31536000], ['month', 2592000], ['week', 604800],
            ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]
        ];

        if (abs < 45) return rtf.format(0, 'second'); // "now"

        for (var i = 0; i < units.length; i++) {
            var secs = units[i][1];
            if (abs >= secs || units[i][0] === 'second') {
                // Round to the nearest whole unit (e.g. 1.6 days -> "in 2 days"),
                // using abs so negative (past) values round the same way as future ones.
                var val = Math.round(abs / secs) * (diffSec < 0 ? -1 : 1);
                return rtf.format(val, units[i][0]);
            }
        }
    }

    // Discord-letter absolute formats: t/T (time only), d/D (date only), f/F (date+time).
    function absoluteFormat(date, style, showAbbr) {
        // Timezone abbreviation only makes sense on styles that show a time.
        var hasTime = (style === 't' || style === 'T' || style === 'f' || style === 'F');
        var timeOpts = { hour: 'numeric', minute: '2-digit', hour12: true };
        if (showAbbr && hasTime) timeOpts.timeZoneName = 'short';

        switch (style) {
            case 't':
                return date.toLocaleString(undefined, timeOpts);
            case 'T': {
                var tOpts = { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true };
                if (showAbbr) tOpts.timeZoneName = 'short';
                return date.toLocaleString(undefined, tOpts);
            }
            case 'd':
                return date.toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' });
            case 'D':
                return date.toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
            case 'F': {
                var dPartF = date.toLocaleString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
                return dPartF + ' at ' + date.toLocaleString(undefined, timeOpts);
            }
            case 'f':
            default: {
                var dPart = date.toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
                return dPart + ' at ' + date.toLocaleString(undefined, timeOpts);
            }
        }
    }

    function renderTimestamp($el) {
        var raw = $el.data('utc');
        var tzOverride = $el.attr('data-tz');
        var showAbbr = (tzOverride === '0') ? false : SHOW_TIMEZONE_ABBR;
        var style = $el.attr('data-style');
        if (!VALID_STYLES[style]) style = DEFAULT_STYLE;

        var fullDate = new Date(raw);
        if (!isNaN(fullDate.getTime()) && /\d{4}-\d{2}-\d{2}/.test(raw)) {
            var text;

            if (style === 'R' && USE_RELATIVE_TIME && rtf) {
                text = formatRelativeBucketed(fullDate);
                $el.attr('data-needs-update', '1');
            } else {
                text = absoluteFormat(fullDate, style === 'R' ? 'f' : style, showAbbr);
                $el.removeAttr('data-needs-update');
            }

            $el.attr('title', raw + ' UTC').text(text);
            return;
        }

        // Recurring format (no date): "HH:MM+OFF" = every day, "Sun HH:MM+OFF" = every week on that day.
        var match = String(raw).match(/^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\s+)?(\d{1,2}):(\d{2})([+-]\d{1,2}):?(\d{2})?$/i);
        if (!match) return;

        var dayName = match[1];
        var hour = parseInt(match[2], 10);
        var minute = parseInt(match[3], 10);
        var offsetHours = parseInt(match[4], 10);
        var offsetMinutes = match[5] ? parseInt(match[5], 10) : 0;
        if (match[4].charAt(0) === '-') offsetMinutes = -offsetMinutes;

        var timeOpts = (style === 'T')
            ? { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }
            : { hour: 'numeric', minute: '2-digit', hour12: true };
        if (showAbbr) timeOpts.timeZoneName = 'short';

        var now = new Date();

        if (!dayName) {
            var utcDate = new Date(Date.UTC(
                now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
                hour - offsetHours, minute - offsetMinutes
            ));
            $el.attr('title', raw).text(utcDate.toLocaleString(undefined, timeOpts));
            return;
        }

        // Weekly: find the next occurrence of that weekday + time in the source timezone,
        // then show it in the viewer's timezone (the weekday can shift, e.g. Sunday to Saturday).
        var DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
        var target = DAYS[dayName.toLowerCase()];
        var srcOffsetMin = offsetHours * 60 + offsetMinutes;
        var srcNow = new Date(now.getTime() + srcOffsetMin * 60000); // "now" on the source timezone's wall clock
        var diff = (target - srcNow.getUTCDay() + 7) % 7;
        var nextMs = Date.UTC(
            srcNow.getUTCFullYear(), srcNow.getUTCMonth(), srcNow.getUTCDate() + diff,
            hour - offsetHours, minute - offsetMinutes
        );
        if (nextMs < now.getTime()) nextMs += 7 * 86400000;
        var nextDate = new Date(nextMs);

        var weekday = nextDate.toLocaleString(undefined, { weekday: 'long' });
        $el.attr('title', raw).text(weekday + ' at ' + nextDate.toLocaleString(undefined, timeOpts));
    }

    $('.local-time').each(function () {
        renderTimestamp($(this));
    });

    if (USE_RELATIVE_TIME && rtf && LIVE_UPDATE_SECONDS > 0) {
        setInterval(function () {
            $('.local-time[data-needs-update="1"]').each(function () {
                renderTimestamp($(this));
            });
        }, LIVE_UPDATE_SECONDS * 1000);
    }
});

/* Tabber */
( function () {
    function switchTab( wrapper, index ) {
        wrapper.querySelectorAll( '.tabber-toc-tab' ).forEach( function ( t ) {
            t.classList.toggle( 'tabber-toc-tab-active', t.getAttribute( 'data-tab' ) === index );
        } );
        wrapper.querySelectorAll( '.tabber-toc-panel' ).forEach( function ( p ) {
            p.classList.toggle( 'tabber-toc-panel-active', p.getAttribute( 'data-panel' ) === index );
        } );
    }

    document.addEventListener( 'click', function ( e ) {
        var tab = e.target.closest( '.tabber-toc-tab' );
        if ( !tab ) {
            return;
        }
        var wrapper = tab.closest( '.tabber-toc' );
        if ( !wrapper ) {
            return;
        }
        switchTab( wrapper, tab.getAttribute( 'data-tab' ) );
    } );

    // Jump into the right tab when following a TOC link / #anchor
    function activateTabForHash() {
        if ( !location.hash ) {
            return;
        }
        var target = document.getElementById( decodeURIComponent( location.hash.slice( 1 ) ) );
        if ( !target ) {
            return;
        }
        var panel = target.closest( '.tabber-toc-panel' );
        if ( !panel ) {
            return;
        }
        var wrapper = panel.closest( '.tabber-toc' );
        if ( !wrapper ) {
            return;
        }
        switchTab( wrapper, panel.getAttribute( 'data-panel' ) );
        target.scrollIntoView();
    }

    if ( document.readyState === 'loading' ) {
        document.addEventListener( 'DOMContentLoaded', activateTabForHash );
    } else {
        // DOMContentLoaded may have already fired by the time this script
        // runs (MediaWiki loads Common.js after initial page parse), so
        // don't rely solely on the event — run immediately if it's too late.
        activateTabForHash();
    }
    window.addEventListener( 'hashchange', activateTabForHash );

    // hashchange does NOT fire if the link points to the hash the URL
    // already has (e.g. clicking the same link twice, or clicking it
    // after already having visited it). Catch that by also reacting
    // directly to clicks on any #-anchor link.
    document.addEventListener( 'click', function ( e ) {
        var a = e.target.closest( 'a[href*="#"]' );
        if ( !a ) {
            return;
        }
        setTimeout( activateTabForHash, 0 );
    } );
}() );

( function () {
    mw.hook( 'wikipage.content' ).add( function ( $c ) {
        $c.find( '.tap-copy' ).each( function () {
            var $el = $( this );
            $el.css( 'cursor', 'pointer' ).attr( 'title', 'Tap to copy' );
            $el.on( 'click', function () {
                var text = $el.text();
                var flash = function () {
                    $el.css( 'background-color', '#b6f2b6' );
                    setTimeout( function () { $el.css( 'background-color', '' ); }, 600 );
                };
                if ( navigator.clipboard && navigator.clipboard.writeText ) {
                    navigator.clipboard.writeText( text ).then( flash );
                } else {
                    var ta = document.createElement( 'textarea' );
                    ta.value = text;
                    document.body.appendChild( ta );
                    ta.select();
                    document.execCommand( 'copy' );
                    document.body.removeChild( ta );
                    flash();
                }
            } );
        } );
    } );
}() );

( function () {
	function openFromHash() {
		if ( !location.hash ) { return; }
		var target = document.getElementById( decodeURIComponent( location.hash.slice( 1 ) ) );
		var toggle = target && target.closest( '[class*="mw-customtoggle-"]' );
		var m = toggle && toggle.className.match( /mw-customtoggle-(\S+)/ );
		var box = m && document.getElementById( 'mw-customcollapsible-' + m[1] );
		if ( box && box.classList.contains( 'mw-collapsed' ) ) {
			toggle.click();
			setTimeout( function () { target.scrollIntoView(); }, 400 );
		}
	}

	// Wait for MediaWiki's collapse script, otherwise the click does nothing on page load
	mw.loader.using( 'jquery.makeCollapsible' ).then( function () {
		setTimeout( openFromHash, 100 );
	} );
	window.addEventListener( 'hashchange', openFromHash );

	// Same trick as your tab code: hashchange doesn't fire when the link points at the current hash
	document.addEventListener( 'click', function ( e ) {
		if ( e.target.closest( 'a[href*="#"]' ) ) { setTimeout( openFromHash, 0 ); }
	} );
}() );


/**
 * QuestTree 1.0 - quest branch "Tree" view for MediaWiki / Miraheze.
 *
 * Port of the Tree mode from the Quest Editor: scene boxes, connector lines,
 * Best Route / Important Only filtering, and Collapse.
 *
 * Written in ES5 on purpose: MediaWiki:Common.js and Gadgets are validated
 * against older syntax on some wikis, so no arrow functions, let/const or
 * template literals.
 *
 * On a wiki page:   {{Quest Tree|Quest Data/The Spinning Compass}}
 * which outputs:    <div class="quest-tree" data-quest="Quest Data/The Spinning Compass"></div>
 * This script finds those divs, loads the JSON stored on that wiki page and draws the tree.
 */
(function (window, document) {
	'use strict';

	var mw = window.mw;
	var hasOwn = Object.prototype.hasOwnProperty;

	/* ------------------------------------------------------------------
	 * Config - edit freely
	 * ------------------------------------------------------------------ */
	var cfg = {
		// Reward name -> wiki file name (uploaded under File:).
		itemIcons: { Silver: 'Item Iron Coin.webp', AEXP: 'Item Adventure EXP.webp', Mora: 'Mora icon.png' },

		// Editor file name (lower-case, as written in [img:...]) -> real wiki file name.
		// Only needed where the wiki name differs. Spaces and underscores never need
		// listing: the wiki treats "Item_Steak.webp" and "Item Steak.webp" as the same file.
		// Embedded page file name (lower-case) -> wiki page to link to instead of an iframe.
		embedPages: {
			'lightsout.html': 'Lights Out Solver'
		},

		fileAliases: {
			'silver.png': 'Item Iron Coin.webp',
			'mora.png': 'Mora icon.png',
			'aexp.png': 'Item Adventure EXP.webp'
		}
	};

	/* ------------------------------------------------------------------
	 * Small helpers
	 * ------------------------------------------------------------------ */
	function eh(s) {
		return String(s == null ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;')
			.replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}
	function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
	function hasText(s) { return !!(s && trim(s)); }
	function map() { return Object.create(null); }
	function getScene(scenes, id) {
		return (id && hasOwn.call(scenes, id)) ? scenes[id] : null;
	}
	function filterBest(list) {
		var out = [], i;
		list = list || [];
		for (i = 0; i < list.length; i++) { if (list[i] && list[i].best) { out.push(list[i]); } }
		return out;
	}

	/* ------------------------------------------------------------------
	 * Wiki URLs
	 * ------------------------------------------------------------------ */
	function pageUrl(title) {
		var hash = '', i;
		title = trim(title);
		i = title.indexOf('#');
		if (i > -1) { hash = title.slice(i).replace(/ /g, '_'); title = title.slice(0, i); }
		if (!title) { return hash || '#'; }
		if (mw && mw.util && mw.util.getUrl) { return mw.util.getUrl(title) + hash; }
		return '/wiki/' + encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/') + hash;
	}
	function fileUrl(name) {
		var key = trim(name).toLowerCase();
		if (hasOwn.call(cfg.fileAliases, key)) { name = cfg.fileAliases[key]; }
		return pageUrl('Special:FilePath/' + name);
	}

	// Accepts "../Textures/Items/Foo.webp", "Foo%20Bar.png", "Foo.png" or a full
	// https URL, and returns something usable as an <img src> on the wiki.
	function iconUrl(name) {
		var base;
		name = trim(name);
		if (/^https?:\/\//i.test(name)) { return name; }
		base = name.slice(name.lastIndexOf('/') + 1);
		try { base = decodeURIComponent(base); } catch (e) { /* keep raw */ }
		return fileUrl(base);
	}
	function isPathLike(s) {
		s = trim(s);
		return /^(\.\.?\/|\/)/.test(s) || /\.(html?|php)(\?.*)?$/i.test(s);
	}

	/* ------------------------------------------------------------------
	 * Wiki-style markup  ('''bold''' ''italic'' [[Link]] [img:x.png] ...)
	 * ------------------------------------------------------------------ */
	var NAMED_COLORS = {
		red: '#e53935', orange: '#e65100', gold: '#c79800', yellow: '#f9a825',
		green: '#2e7d32', teal: '#00796b', blue: '#1565c0', cyan: '#0097a7',
		purple: '#6a1b9a', pink: '#c2185b', gray: '#607d8b', white: '#f5f5f5', black: '#212121'
	};
	var SIZES = { sm: '0.8em', small: '0.8em', xs: '0.65em', lg: '1.25em', large: '1.25em', xl: '1.5em', xxl: '1.8em' };

	function sizeStyle(sz) {
		var m = String(sz).match(/^(\d+(?:\.\d+)?(?:px|%|em)?)\s*(?:x\s*(\d+(?:\.\d+)?(?:px|%|em)?))?$/i);
		function n(v) { return /^[\d.]+$/.test(v) ? v + 'px' : v; }
		if (!m) { return ''; }
		return m[2]
			? ' style="width:' + eh(n(m[1])) + ';height:' + eh(n(m[2])) + '"'
			: ' style="width:' + eh(n(m[1])) + '"';
	}

	function wikiLink(page, label) {
		return '<a href="' + eh(pageUrl(page)) + '" title="' + eh(trim(page).split('#')[0]) + '">' + inline(label) + '</a>';
	}

	function inline(rest) {
		// The regex literal lives inside the function so every (recursive) call gets its own lastIndex.
		var re = /'''''(.+?)'''''|'''(.+?)'''|''(.+?)''|__(.+?)__|~~(.+?)~~|\[\[([^\]|]+)\|([^\]]+)\]\]|\[\[([^\]|]+)\]\]|\[img:([^\]|]+)(?:\|([^\]|]+))?(?:\|([^\]]+))?\]|\[size:((?:[\d.]+(?:em|px|%)?)|sm|small|xs|lg|large|xl|xxl)\|([^\]]+)\]|\{([a-zA-Z#][a-zA-Z0-9]*)\|([^}]+)\}/g;
		var out = '', last = 0, m, trail, label, name, src, size, part, clr;
		rest = String(rest == null ? '' : rest);

		while ((m = re.exec(rest)) !== null) {
			out += eh(rest.slice(last, m.index));

			if (m[1] !== undefined) { out += '<b><i>' + inline(m[1]) + '</i></b>'; }
			else if (m[2] !== undefined) { out += '<b>' + inline(m[2]) + '</b>'; }
			else if (m[3] !== undefined) { out += '<i>' + inline(m[3]) + '</i>'; }
			else if (m[4] !== undefined) { out += '<u>' + inline(m[4]) + '</u>'; }
			else if (m[5] !== undefined) { out += '<s>' + inline(m[5]) + '</s>'; }
			else if (m[6] !== undefined) {
				// [[A|B]]: B is a URL -> external link labelled A; otherwise wiki page A labelled B
				if (/^https?:\/\//i.test(trim(m[7]))) {
					out += '<a class="external" href="' + eh(trim(m[7])) + '" target="_blank" rel="noopener">' + inline(m[6]) + '</a>';
				} else if (isPathLike(m[7])) {
					// legacy "[[Label|../page.html]]" link from the standalone quest pages
					out += wikiLink(m[6], m[6]);
				} else {
					out += wikiLink(m[6], m[7]);
				}
			}
			else if (m[8] !== undefined) {
				label = trim(m[8]);
				// MediaWiki "link trail": [[Large Anemo Slime]]s links the whole word
				trail = /^[a-z]+/.exec(rest.slice(re.lastIndex));
				if (trail) { label += trail[0]; re.lastIndex += trail[0].length; }
				out += wikiLink(m[8], label);
			}
			else if (m[9] !== undefined) {
				name = trim(m[9]);
				label = name;
				size = null;
				if (m[11] !== undefined) { label = trim(m[10]); size = trim(m[11]); }
				else if (m[10] !== undefined) {
					part = trim(m[10]);
					if (/^\d+(\.\d+)?(px|%|em)?(\s*x\s*\d+(\.\d+)?(px|%|em)?)?$/i.test(part)) { size = part; } else { label = part; }
				}
				src = iconUrl(name);
				out += '<img class="qt-icon" src="' + eh(src) + '" alt="' + eh(label) + '" title="' + eh(label) + '"' + (size ? sizeStyle(size) : '') + '>';
			}
			else if (m[12] !== undefined) {
				out += '<span style="font-size:' + eh(SIZES[trim(m[12]).toLowerCase()] || trim(m[12])) + '">' + inline(m[13]) + '</span>';
			}
			else if (m[14] !== undefined) {
				clr = hasOwn.call(NAMED_COLORS, m[14]) ? NAMED_COLORS[m[14]] : (/^#[0-9a-fA-F]{3,8}$/.test(m[14]) ? m[14] : '');
				out += clr ? '<span style="color:' + clr + '">' + inline(m[15]) + '</span>' : inline(m[15]);
			}
			last = re.lastIndex;
		}
		return out + eh(rest.slice(last));
	}

	// Block level: == headings ==, "* bullets", paragraphs with line breaks
	function markup(raw) {
		var lines = String(raw == null ? '' : raw).split('\n');
		var out = '', inList = false, para = [], i, line, b, h;
		function flush() {
			if (para.length) { out += inline(para.join('\n')).replace(/\n/g, '<br>'); para = []; }
		}
		for (i = 0; i < lines.length; i++) {
			line = lines[i];
			b = line.match(/^\s*[*\-]\s+(.+)$/);
			if (b) {
				flush();
				if (!inList) { out += '<ul class="qt-list">'; inList = true; }
				out += '<li>' + inline(b[1]) + '</li>';
				continue;
			}
			if (inList) { out += '</ul>'; inList = false; }
			h = line.match(/^==(.+?)==\s*$/);
			if (h) { flush(); out += '<span class="qt-heading">' + inline(h[1]) + '</span>'; continue; }
			para.push(line);
		}
		flush();
		if (inList) { out += '</ul>'; }
		return out;
	}

	/* ------------------------------------------------------------------
	 * Quest data
	 * ------------------------------------------------------------------ */
	// Accepts the editor's {meta, scenes} export or a bare scenes object.
	function normalize(data) {
		var scenes = null;
		if (data && data.scenes && typeof data.scenes === 'object' && !Array.isArray(data.scenes)) { scenes = data.scenes; }
		else if (data && data.start && typeof data.start === 'object') { scenes = data; }
		return (scenes && scenes.start) ? scenes : null;
	}
	function getContinues(s) {
		if (!s) { return []; }
		if (Array.isArray(s.continues)) { return s.continues; }
		return s.continueNext ? [{ next: s.continueNext, label: s.continueLabel || '' }] : [];
	}
	function sceneOrder(scenes) {
		var keys = Object.keys(scenes), out = ['start'], i;
		for (i = 0; i < keys.length; i++) { if (scenes[keys[i]] && scenes[keys[i]].type === 'scene' && keys[i] !== 'start') { out.push(keys[i]); } }
		for (i = 0; i < keys.length; i++) { if (scenes[keys[i]] && scenes[keys[i]].type === 'ending') { out.push(keys[i]); } }
		return out;
	}

	/* ------------------------------------------------------------------
	 * Best Route logic
	 * ------------------------------------------------------------------ */
	// Every scene reachable by following only the best-marked choices
	// (or all choices where a scene has no best mark).
	function bestRouteIds(scenes) {
		var ids = map();
		function walk(id) {
			var s = getScene(scenes, id), bc, conts, bcont, list, i;
			if (!s || ids[id]) { return; }
			ids[id] = true;
			bc = filterBest(s.choices);
			list = bc.length ? bc : (s.choices || []);
			for (i = 0; i < list.length; i++) { if (list[i].next) { walk(list[i].next); } }
			conts = getContinues(s);
			bcont = filterBest(conts);
			list = bcont.length ? bcont : conts;
			for (i = 0; i < list.length; i++) { if (list[i].next) { walk(list[i].next); } }
		}
		walk('start');
		return ids;
	}

	// Scenes that matter on the best route: the start, every scene that has a
	// best-marked decision, the scene right before each one, and everything after the
	// first decision. Gaps between them become '...'.
	function importantOrder(scenes) {
		var bestIds = bestRouteIds(scenes);
		var full = sceneOrder(scenes);
		var trigger = map(), post = map(), seen = map(), imp = map();
		var filtered = [], result = [], lastImp = false, i;

		for (i = 0; i < full.length; i++) {
			var s0 = scenes[full[i]];
			if (s0 && (filterBest(s0.choices).length || filterBest(getContinues(s0)).length)) { trigger[full[i]] = true; }
		}

		function walkBest(id, after) {
			var s = getScene(scenes, id), bc, conts, bcont, list, nowAfter, j;
			if (!s || seen[id]) { return; }
			seen[id] = true;
			if (after) { post[id] = true; }
			nowAfter = after || !!trigger[id];
			bc = filterBest(s.choices);
			list = bc.length ? bc : (s.choices || []);
			for (j = 0; j < list.length; j++) { if (list[j].next) { walkBest(list[j].next, nowAfter); } }
			conts = getContinues(s);
			bcont = filterBest(conts);
			list = bcont.length ? bcont : conts;
			for (j = 0; j < list.length; j++) { if (list[j].next) { walkBest(list[j].next, nowAfter); } }
		}
		walkBest('start', false);

		imp.start = true;
		for (i = 0; i < full.length; i++) { if (bestIds[full[i]]) { filtered.push(full[i]); } }
		for (i = 0; i < filtered.length; i++) {
			if (trigger[filtered[i]]) { imp[filtered[i]] = true; if (i > 0) { imp[filtered[i - 1]] = true; } }
			if (post[filtered[i]]) { imp[filtered[i]] = true; }
		}
		for (i = 0; i < full.length; i++) {
			if (!bestIds[full[i]]) { continue; }
			if (imp[full[i]]) {
				if (!lastImp && result.length && result[result.length - 1] !== '...') { result.push('...'); }
				result.push(full[i]);
				lastImp = true;
			} else {
				lastImp = false;
			}
		}
		return result;
	}

	/* ------------------------------------------------------------------
	 * HTML builders
	 * ------------------------------------------------------------------ */
	var TYPE_LABEL = { start: 'Start', scene: 'Scene', ending: 'Ending' };

	function badge(s) {
		var t = (s.type === 'start' || s.type === 'ending') ? s.type : 'scene';
		return '<span class="qt-badge qt-b-' + t + '">' + TYPE_LABEL[t] + '</span>';
	}
	function cardHtml(id, s, isBest) {
		return '<div class="qt-card' + (isBest ? ' qt-card-best' : '') + '" data-sid="' + eh(id) + '">'
			+ badge(s) + '<span class="qt-title">' + eh(s.title) + '</span></div>';
	}
	function bestBadge() { return '<span class="qt-best-badge">\u2B50 Best Route</span>'; }

	function objectiveHtml(d) {
		if (d.collapsed) {
			return '<details class="qt-det"><summary>' + eh(d.speaker || 'Objective') + '</summary><div class="qt-det-text">' + markup(d.text) + '</div></details>';
		}
		return '<div class="qt-dlg"><span class="qt-dlg-spk">' + eh(d.speaker || 'Objective') + '</span><span class="qt-dlg-txt">' + markup(d.text) + '</span></div>';
	}
	function objectivesHtml(list) {
		var out = '', i;
		list = list || [];
		for (i = 0; i < list.length; i++) { out += objectiveHtml(list[i]); }
		return out;
	}

	function rewardIcon(r) {
		var custom = trim(r.icon), url;
		if (custom) {
			if (/^(https?:)?\/\//i.test(custom) || custom.indexOf('/') > -1 || /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(custom)) {
				return '<img class="qt-icon" src="' + eh(iconUrl(custom)) + '" alt="' + eh(r.item || '') + '">';
			}
			return '<span class="qt-emoji">' + eh(custom) + '</span>';
		}
		if (hasOwn.call(cfg.itemIcons, r.item)) {
			url = fileUrl(cfg.itemIcons[r.item]);
			return '<img class="qt-icon" src="' + eh(url) + '" alt="' + eh(r.item) + '">';
		}
		return '';
	}
	function rewardsHtml(rewards) {
		var out = '<div class="qt-reward"><span class="qt-reward-label">\uD83C\uDF81 Rewards</span>', i, r;
		for (i = 0; i < rewards.length; i++) {
			r = rewards[i];
			out += '<span class="qt-reward-item">' + rewardIcon(r) + markup(r.item)
				+ ((r.qty && Number(r.qty) > 0) ? ' \u00D7' + eh(r.qty) : '') + '</span>';
		}
		return out + '</div>';
	}

	// Sub-scenes: collapsed mini-scenes inside a scene box. Each sub-scene is a small set of
	// nodes; a node's choices / continues can point at another node, another sub-scene of the
	// same scene, or a main scene (targetType 'node' | 'sub' | 'scene'). They are drawn as a
	// branching tree, with Best Route filtering and "Same as" for places already shown.
	var rc = { best: 0, base: 'qt0', scenes: null };
	var treeSeq = 0; // render context, set at the start of every paint

	function getSubNodes(sub) {
		var nodes;
		if (!Array.isArray(sub.nodes)) {
			sub.nodes = [{
				id: 'node_0', text: sub.text || '',
				dialogues: Array.isArray(sub.dialogues) ? sub.dialogues : [],
				choices: Array.isArray(sub.choices) ? sub.choices : []
			}];
		}
		nodes = sub.nodes;
		return nodes;
	}

	function subNodeBox(node) {
		var out = '<div class="qt-sub-node">';
		if (hasText(node.name)) { out += '<div class="qt-sub-name">' + eh(node.name) + '</div>'; }
		if (node.text) { out += '<div class="qt-sub-text">' + markup(node.text) + '</div>'; }
		out += objectivesHtml(node.dialogues) + '</div>';
		return out;
	}

	function subBranchHtml(scenes, s, sub, si) {
		var nodes = getSubNodes(sub), byId = map(), seenN = map(), seenS = map(), seenU = map(), i, out, rest;

		for (i = 0; i < nodes.length; i++) { if (!nodes[i].id) { nodes[i].id = 'node_' + i; } byId[nodes[i].id] = nodes[i]; }

		function uid(k, x) { return (rc.base + '-' + k + '-' + (s.id || '') + '-' + si + '-' + x).replace(/[^\w-]/g, '_'); }
		function ref(n) { return hasText(n.name) ? n.name : 'Node ' + (nodes.indexOf(n) + 1); }
		function same(first, id) {
			return '<div class="qt-sbr-visited" data-jump="' + eh(id) + '" role="link" tabindex="0">↑ Same as: ' + first + '</div>';
		}
		function lbl(label, isCont, best) {
			return '<div class="qt-sbr-lbl' + (isCont ? ' qt-sbr-lbl-cont' : '') + (best ? ' qt-sbr-lbl-best' : '') + '">' + label + (best ? ' ' + bestBadge() : '') + '</div>';
		}
		function miss(t) { return '<div class="qt-sbr-missing">' + t + '</div>'; }
		function scard(badgeHtml, title, extra) {
			return '<div class="qt-sbr-scard"' + (extra || '') + '>' + badgeHtml + '<span class="qt-title">' + eh(title) + '</span></div>';
		}

		function target(ch, label) {
			var t = ch.targetType || 'scene', tn, ts, d, bc, bl, k, first;
			if (!ch.target) { return ''; } // a plain label with no destination just shows the label
			if (t === 'node') {
				tn = byId[ch.target];
				if (!tn) { return miss('(missing node)'); }
				if (seenN[tn.id] !== undefined) {
					return '<div class="qt-sbr-ref">' + eh(ref(tn)) + '</div>' + same(seenN[tn.id] || eh(ref(tn)), uid('n', tn.id));
				}
				return branch(tn, label);
			}
			if (t === 'sub') {
				ts = null;
				for (k = 0; k < (s.subScenes || []).length; k++) { if (s.subScenes[k].id === ch.target) { ts = s.subScenes[k]; } }
				if (!ts) { return miss('(missing sub-scene)'); }
				first = seenU[ts.id];
				if (first !== undefined) {
					return scard('<span class="qt-badge qt-b-scene">Sub-scene</span>', ts.title || 'Sub-Scene') + same(first || eh(ts.title || 'Sub-Scene'), uid('u', ts.id));
				}
				seenU[ts.id] = label;
				return scard('<span class="qt-badge qt-b-scene">Sub-scene</span>', ts.title || 'Sub-Scene', ' id="' + uid('u', ts.id) + '"');
			}
			d = getScene(scenes, ch.target);
			if (!d) { return miss('(no destination)'); }
			bc = d.type === 'start' ? 'start' : (d.type === 'ending' ? 'ending' : 'scene');
			bl = TYPE_LABEL[bc];
			first = seenS[d.id];
			if (first !== undefined) {
				return scard('<span class="qt-badge qt-b-' + bc + '">' + bl + '</span>', d.title || d.id, ' data-sid="' + eh(d.id) + '"')
					+ same(first || eh(d.title || d.id), uid('s', d.id));
			}
			seenS[d.id] = label;
			return scard('<span class="qt-badge qt-b-' + bc + '">' + bl + '</span>', d.title || d.id, ' id="' + uid('s', d.id) + '" data-sid="' + eh(d.id) + '"');
		}

		function group(list, isCont) {
			var bi = -1, kept = list, items, cls, k, n, gout;
			if (!list.length) { return ''; }
			if (rc.best > 0) {
				n = filterBest(list);
				if (n.length) { kept = n; }
			}
			items = [];
			for (k = 0; k < kept.length; k++) {
				var c = kept[k], l = isCont ? (c.label ? markup(c.label) : 'Continue') : (markup(c.label) || '...');
				items.push(lbl(l, isCont, c.best) + target(c, l));
				if (bi < 0 && c.best) { bi = k; }
			}
			cls = isCont ? ' qt-sbr-cont' : '';
			if (items.length === 1) { return '<div class="qt-sbr-inline' + cls + '">' + items[0] + '</div>'; }
			gout = '<div class="qt-sbr-group' + cls + '">';
			for (k = 0; k < items.length; k++) {
				gout += '<div class="qt-sbr-kid' + (k < bi ? ' qt-sbr-kid-red' : (k === bi ? ' qt-sbr-kid-best' : '')) + '">' + items[k] + '</div>';
			}
			return gout + '</div>';
		}

		function branch(node, label) {
			var inner;
			seenN[node.id] = label || '';
			inner = subNodeBox(node) + group(node.choices || [], false) + group(node.continues || [], true);
			return '<div class="qt-sbr-node" id="' + uid('n', node.id) + '">' + inner + '</div>';
		}

		out = nodes.length ? branch(nodes[0], '') : '';
		rest = '';
		for (i = 0; i < nodes.length; i++) { if (seenN[nodes[i].id] === undefined) { rest += branch(nodes[i], ''); } }
		if (rest) { out += '<div class="qt-sbr-orphans"><div class="qt-sbr-orphans-label">Not reached from the first node</div>' + rest + '</div>'; }
		return out;
	}

	function subScenesHtml(s, scenes) {
		var out = '', i, sub;
		if (!s.subScenes || !s.subScenes.length) { return ''; }
		for (i = 0; i < s.subScenes.length; i++) {
			sub = s.subScenes[i];
			out += '<details class="qt-sub"><summary>' + eh(sub.title || 'Sub-Scene') + '</summary><div class="qt-sub-inner">'
				+ subBranchHtml(scenes || rc.scenes, s, sub, i) + '</div></details>';
		}
		return out;
	}

	// Wikis do not allow iframes, so an embedded page (a solver, say) becomes a link.
	// A full https URL links out; a file path like "../Solver/Lightsout.html" links to the
	// wiki page named in cfg.embedPages, or else to a page named after the file ("Lightsout").
	function embedHtml(s) {
		var url = trim(s.embedUrl), label = s.embedLabel || 'Open embed', key, page;
		if (/^https?:\/\//i.test(url)) {
			return '<div class="qt-text qt-embed">🧩 <a class="external" href="' + eh(url) + '" target="_blank" rel="noopener">' + eh(label) + '</a></div>';
		}
		key = url.slice(url.lastIndexOf('/') + 1).toLowerCase();
		page = hasOwn.call(cfg.embedPages, key)
			? cfg.embedPages[key]
			: key.replace(/\.(html?|php)(\?.*)?$/i, '').replace(/_/g, ' ');
		return '<div class="qt-text qt-embed">🧩 <a href="' + eh(pageUrl(page)) + '" title="' + eh(page) + '">' + eh(label) + '</a></div>';
	}

	function hasBody(s) {
		return !!(s.text || s.embedUrl || (s.dialogues && s.dialogues.length) || (s.subScenes && s.subScenes.length)
			|| (s.type === 'ending' && s.rewards && s.rewards.length));
	}
	function bodyHtml(s, isBest) {
		var out = '<div class="qt-nbody' + (isBest ? ' qt-nbody-best' : '') + '">';
		if (s.text) { out += '<div class="qt-text">' + markup(s.text) + '</div>'; }
		if (hasText(s.embedUrl)) { out += embedHtml(s); }
		if (s.dialogues && s.dialogues.length) { out += '<div class="qt-dlgs">' + objectivesHtml(s.dialogues) + '</div>'; }
		out += subScenesHtml(s, rc.scenes);
		if (s.type === 'ending' && s.rewards && s.rewards.length) { out += rewardsHtml(s.rewards); }
		if (s.type === 'ending' && s.unlocks) { out += '<div class="qt-unlocks">\uD83D\uDD13 Unlocks: ' + markup(s.unlocks) + '</div>'; }
		return out + '</div>';
	}

	function choiceLabelHtml(c) {
		return '<div class="qt-clabel' + (c.best ? ' qt-clabel-best' : '') + '"><span class="qt-cltext">' + (markup(c.label) || '...') + '</span>'
			+ (c.best ? ' ' + bestBadge() : '')
			+ (hasText(c.itemReq) ? ' <span class="qt-itemreq">\uD83D\uDD12 ' + markup(c.itemReq) + '</span>' : '')
			+ '</div>';
	}

	function choiceTargetHtml(ctx, c) {
		if (c.next && getScene(ctx.scenes, c.next)) { return buildNode(ctx, c.next, !!c.best, c.label); }
		if (c.responseText) { return '<div class="qt-resp">' + markup(c.responseText) + '</div>'; }
		return '<div class="qt-missing">(no destination)</div>';
	}

	function buildNode(ctx, id, isBest, incomingLabel) {
		var s = getScene(ctx.scenes, id), html, already, same, vis, bc, list, anyBest, i, c;
		var conts, bcont, vcont, objs, items, hasBestItem;
		if (!s) { return '<div class="qt-missing">(missing: ' + eh(id) + ')</div>'; }

		already = ctx.visited[id];
		if (!already) { ctx.firstLabel[id] = incomingLabel || ''; }
		ctx.visited[id] = true;

		html = '<div class="qt-node">' + cardHtml(id, s, isBest);

		if (already) {
			same = ctx.firstLabel[id] ? markup(ctx.firstLabel[id]) : eh(s.title || id);
			return html + '<div class="qt-visited" data-sid="' + eh(id) + '" role="link" tabindex="0">\u2191 Same as: ' + same + '</div></div>';
		}

		if (hasBody(s)) { html += bodyHtml(s, isBest); }

		/* visible choices */
		vis = [];
		if (s.choices && s.choices.length) {
			bc = filterBest(s.choices);
			vis = (ctx.state.best > 0 && bc.length) ? bc : s.choices;
		}

		/* visible continues (no-choice links) */
		conts = [];
		list = getContinues(s);
		for (i = 0; i < list.length; i++) { if (list[i].next && getScene(ctx.scenes, list[i].next)) { conts.push(list[i]); } }
		bcont = filterBest(conts);
		vcont = (ctx.state.best > 0 && bcont.length) ? bcont : conts;

		function contLabelHtml(c) {
			return '<div class="qt-clabel qt-continue-label' + (c.best ? ' qt-clabel-best' : '') + '"><span class="qt-cltext">'
				+ (c.label ? markup(c.label) : 'Continues to') + '</span>' + (c.best ? ' ' + bestBadge() : '') + '</div>';
		}
		function choiceObjs(c) {
			return (c.objectives && c.objectives.length) ? '<div class="qt-cobjs">' + objectivesHtml(c.objectives) + '</div>' : '';
		}

		if (vis.length && vcont.length) {
			/* choices AND continues: ONE group on ONE line, choices first, continues after (dashed) */
			items = [];
			for (i = 0; i < vis.length; i++) { items.push({ c: vis[i], cont: false }); }
			for (i = 0; i < vcont.length; i++) { items.push({ c: vcont[i], cont: true }); }
			hasBestItem = false;
			for (i = 0; i < items.length; i++) { if (items[i].c.best) { hasBestItem = true; } }
			html += '<div class="qt-choices' + (hasBestItem ? ' qt-has-best' : '') + '">';
			for (i = 0; i < items.length; i++) {
				c = items[i].c;
				html += '<div class="qt-choice' + (i === items.length - 1 ? ' qt-choice-last' : '') + (c.best ? ' qt-best-branch' : '') + (items[i].cont ? ' qt-cont-item' : '') + '">';
				if (items[i].cont) {
					html += contLabelHtml(c) + buildNode(ctx, c.next, isBest || !!c.best, c.label);
				} else {
					html += choiceLabelHtml(c) + choiceObjs(c) + choiceTargetHtml(ctx, c);
				}
				html += '</div>';
			}
			html += '</div>';
			return html + '</div>';
		}

		/* choices only */
		if (vis.length === 1) {
			c = vis[0];
			html += '<div class="qt-inline">' + choiceLabelHtml(c) + choiceObjs(c) + choiceTargetHtml(ctx, c) + '</div>';
		} else if (vis.length > 1) {
			anyBest = filterBest(vis).length > 0;
			html += '<div class="qt-choices' + (anyBest ? ' qt-has-best' : '') + '">';
			for (i = 0; i < vis.length; i++) {
				c = vis[i];
				html += '<div class="qt-choice' + (i === vis.length - 1 ? ' qt-choice-last' : '') + (c.best ? ' qt-best-branch' : '') + '">'
					+ choiceLabelHtml(c) + choiceObjs(c) + choiceTargetHtml(ctx, c) + '</div>';
			}
			html += '</div>';
		}

		/* continues only */
		if (vcont.length > 1) {
			html += '<div class="qt-choices qt-continues" style="margin-top:8px">';
			for (i = 0; i < vcont.length; i++) {
				c = vcont[i];
				html += '<div class="qt-choice' + (i === vcont.length - 1 ? ' qt-choice-last' : '') + (c.best ? ' qt-best-branch' : '') + '">'
					+ contLabelHtml(c) + buildNode(ctx, c.next, isBest || !!c.best, c.label) + '</div>';
			}
			html += '</div>';
		} else {
			for (i = 0; i < vcont.length; i++) {
				c = vcont[i];
				html += '<div class="qt-inline" style="margin-top:8px"><div class="qt-continue-arrow">'
					+ (c.label ? markup(c.label) : '\u2193') + (c.best ? ' ' + bestBadge() : '') + '</div>'
					+ buildNode(ctx, c.next, isBest || !!c.best, c.label) + '</div>';
			}
		}
		return html + '</div>';
	}

	// "Important Only": flat list of the key scenes with '...' gaps between them
	function importantHtml(ctx) {
		var order = importantOrder(ctx.scenes), html = '', i, j, id, s, bc, vis, c, dest;
		for (i = 0; i < order.length; i++) {
			id = order[i];
			if (id === '...') { html += '<div class="qt-ellipsis">\u2022\u2022\u2022</div>'; continue; }
			s = getScene(ctx.scenes, id);
			if (!s) { continue; }
			html += '<div class="qt-node qt-node-imp">' + cardHtml(id, s, false);
			if (hasBody(s)) { html += bodyHtml(s, false); }
			if (s.choices && s.choices.length) {
				bc = filterBest(s.choices);
				vis = bc.length ? bc : s.choices;
				html += '<div class="qt-bchoices">';
				for (j = 0; j < vis.length; j++) {
					c = vis[j];
					dest = getScene(ctx.scenes, c.next);
					html += '<div class="qt-bchoice' + (c.best ? ' qt-best' : '') + '"><span class="qt-arrow">\u2192</span>'
						+ '<span class="qt-bchoice-label">' + (markup(c.label) || '...') + '</span>'
						+ (c.best ? bestBadge() : '')
						+ (dest && dest.title ? '<span class="qt-bchoice-dest">' + eh(dest.title) + '</span>' : '')
						+ (hasText(c.itemReq) ? '<span class="qt-itemreq">\uD83D\uDD12 ' + markup(c.itemReq) + '</span>' : '')
						+ '</div>';
				}
				html += '</div>';
			}
			html += '</div>';
		}
		return '<div class="qt-troot qt-troot-imp">' + html + '</div>';
	}

	/* ------------------------------------------------------------------
	 * Endings view: a list of every ending; clicking one shows the route
	 * (scene boxes joined by the choice that was taken) that leads to it
	 * ------------------------------------------------------------------ */
	function endingIds(scenes) {
		var keys = Object.keys(scenes), out = [], i;
		for (i = 0; i < keys.length; i++) { if (scenes[keys[i]] && scenes[keys[i]].type === 'ending') { out.push(keys[i]); } }
		return out;
	}

	// Shortest route from the start scene to the target, as a list of scene ids (or null).
	function findPathToEnding(scenes, targetId) {
		var visited = map(), queue = [['start']], path, id, s, edges, i, j, nid;
		if (!getScene(scenes, targetId)) { return null; }
		visited.start = true;
		while (queue.length) {
			path = queue.shift();
			id = path[path.length - 1];
			if (id === targetId) { return path; }
			s = getScene(scenes, id);
			if (!s) { continue; }
			edges = [];
			for (i = 0; i < (s.choices || []).length; i++) { if (s.choices[i].next) { edges.push(s.choices[i].next); } }
			for (j = 0; j < getContinues(s).length; j++) { if (getContinues(s)[j].next) { edges.push(getContinues(s)[j].next); } }
			for (i = 0; i < edges.length; i++) {
				nid = edges[i];
				if (!visited[nid] && getScene(scenes, nid)) { visited[nid] = true; queue.push(path.concat([nid])); }
			}
		}
		return null;
	}

	// The label of the choice (or continue link) that goes from scene s to nextId.
	function findEdge(s, nextId) {
		var ch = s.choices || [], co = getContinues(s), i;
		for (i = 0; i < ch.length; i++) { if (ch[i].next === nextId) { return { label: ch[i].label || '...', cont: false }; } }
		for (i = 0; i < co.length; i++) { if (co[i].next === nextId) { return { label: co[i].label || 'Continue', cont: true }; } }
		return { label: '...', cont: false };
	}

	function endingPreviewHtml(s) {
		var out = '';
		if (s.text) { out += '<div class="qt-text">' + markup(s.text) + '</div>'; }
		if (s.rewards && s.rewards.length) { out += rewardsHtml(s.rewards); }
		if (s.unlocks) { out += '<div class="qt-unlocks">🔓 Unlocks: ' + markup(s.unlocks) + '</div>'; }
		return out ? '<div class="qt-nbody">' + out + '</div>' : '';
	}

	function endingsListHtml(scenes) {
		var ids = endingIds(scenes), out, i;
		if (!ids.length) { return '<div class="qt-msg">No endings in this quest yet.</div>'; }
		out = '<div class="qt-hint">Click an ending to see the route that leads to it.</div><div class="qt-endlist">';
		for (i = 0; i < ids.length; i++) {
			out += '<div class="qt-endpick" data-eid="' + eh(ids[i]) + '" role="button" tabindex="0">'
				+ cardHtml(ids[i], scenes[ids[i]], false) + endingPreviewHtml(scenes[ids[i]]) + '</div>';
		}
		return out + '</div>';
	}

	function pathHtml(scenes, path) {
		var out = '<div class="qt-troot qt-path">', i, s, e;
		for (i = 0; i < path.length; i++) {
			s = getScene(scenes, path[i]);
			if (!s) { continue; }
			out += '<div class="qt-node">' + cardHtml(path[i], s, false) + (hasBody(s) ? bodyHtml(s, false) : '') + '</div>';
			if (i < path.length - 1) {
				e = findEdge(s, path[i + 1]);
				out += '<div class="qt-pathedge"><div class="qt-clabel' + (e.cont ? ' qt-continue-label' : '') + '"><span class="qt-cltext">'
					+ (markup(e.label) || '...') + '</span></div></div>';
			}
		}
		return out + '</div>';
	}

	/* ------------------------------------------------------------------
	 * Connector lines (measured from the real layout, so they follow
	 * whatever height the boxes end up being)
	 * ------------------------------------------------------------------ */
	function hasClass(node, cls) {
		return (' ' + node.className + ' ').indexOf(' ' + cls + ' ') > -1;
	}
	function drawLines(root) {
		var RED = '#e03020', GREY = '#cccccc', BLUE = '#1a5a8a';
		var groups = root.querySelectorAll('.qt-choices'), g, i, k, group, kids, choices, groupDashed, itemDashed, bestIdx;
		var groupRect, prevY, chRect, stubY, vColor, hColor, hH, vert, horiz, ch;

		for (g = 0; g < groups.length; g++) {
			group = groups[g];
			kids = group.children;
			choices = [];

			// clear the previous pass (direct children only, never nested groups)
			for (i = kids.length - 1; i >= 0; i--) {
				if (hasClass(kids[i], 'qt-vert')) { group.removeChild(kids[i]); }
			}
			for (i = 0; i < kids.length; i++) {
				if (hasClass(kids[i], 'qt-choice')) {
					choices.push(kids[i]);
					for (k = kids[i].children.length - 1; k >= 0; k--) {
						if (hasClass(kids[i].children[k], 'qt-horiz')) { kids[i].removeChild(kids[i].children[k]); }
					}
				}
			}
			if (!choices.length) { continue; }

			groupDashed = hasClass(group, 'qt-continues');
			bestIdx = -1;
			for (i = 0; i < choices.length; i++) { if (hasClass(choices[i], 'qt-best-branch')) { bestIdx = i; } }

			groupRect = group.getBoundingClientRect();
			prevY = -5;
			for (i = 0; i < choices.length; i++) {
				ch = choices[i];
				chRect = ch.getBoundingClientRect();
				stubY = chRect.top - groupRect.top + 19;

				// dashed per item: a "continue" inside a mixed group is dashed, the choices stay solid
				itemDashed = groupDashed || hasClass(ch, 'qt-cont-item');

				vColor = (bestIdx >= 0 && i <= bestIdx) ? RED : (itemDashed ? BLUE : GREY);
				hColor = (i === bestIdx) ? RED : (itemDashed ? BLUE : GREY);
				hH = (i === bestIdx && !itemDashed) ? 4 : 2;

				vert = document.createElement('div');
				vert.className = 'qt-vert';
				vert.style.top = prevY + 'px';
				vert.style.height = Math.max(0, stubY - prevY) + 'px';
				if (itemDashed) {
					vert.style.width = '1.5px';
					vert.style.background = 'repeating-linear-gradient(to bottom,' + vColor + ' 0 2px,transparent 2px 4px)';
				} else {
					vert.style.background = vColor;
				}
				group.appendChild(vert);

				horiz = document.createElement('div');
				horiz.className = 'qt-horiz';
				horiz.style.top = (19 - (hH === 4 ? 1 : 0)) + 'px';
				horiz.style.height = hH + 'px';
				horiz.style.background = itemDashed
					? 'repeating-linear-gradient(to right,' + hColor + ' 0 2px,transparent 2px 4px)'
					: hColor;
				ch.appendChild(horiz);

				prevY = stubY;
			}
		}
	}

	/* ------------------------------------------------------------------
	 * Mounting
	 * ------------------------------------------------------------------ */
	function addClass(node, cls) { if (!hasClass(node, cls)) { node.className = trim(node.className + ' ' + cls); } }
	function removeClass(node, cls) {
		node.className = trim((' ' + node.className + ' ').replace(' ' + cls + ' ', ' '));
	}
	function onNextFrame(fn) {
		if (window.requestAnimationFrame) { window.requestAnimationFrame(fn); } else { window.setTimeout(fn, 16); }
	}
	function debounce(fn, ms) {
		var t = null;
		return function () {
			if (t) { window.clearTimeout(t); }
			t = window.setTimeout(function () { t = null; fn(); }, ms);
		};
	}

	function showError(el, msg) {
		addClass(el, 'qt');
		el.innerHTML = '<div class="qt-msg qt-err">' + eh(msg) + '</div>';
	}

	function renderInto(el, rawData, opts) {
		var scenes = normalize(rawData), state, body, bestBtn, collBtn, endBtn, redraw, uidBase;
		opts = opts || {};
		addClass(el, 'qt');
		if (!scenes) {
			showError(el, 'This is not valid quest data (expected the quest editor JSON with a "start" scene).');
			return;
		}
		treeSeq += 1;
		uidBase = 'qt' + treeSeq;
		state = { best: (opts.best | 0) % 3, collapsed: !!opts.collapsed, endings: !!opts.endings, endingId: null };

		el.innerHTML = '<div class="qt-bar"><span class="qt-label">\uD83C\uDF3F Branches</span>'
			+ '<button type="button" class="qt-btn" data-act="collapse"></button>'
			+ '<button type="button" class="qt-btn" data-act="best"></button>'
			+ '<button type="button" class="qt-btn" data-act="endings">\uD83C\uDFC1 Endings</button></div>'
			+ '<div class="qt-body"></div>';
		body = el.querySelector('.qt-body');
		collBtn = el.querySelector('[data-act="collapse"]');
		bestBtn = el.querySelector('[data-act="best"]');
		endBtn = el.querySelector('[data-act="endings"]');

		redraw = debounce(function () { drawLines(body); }, 60);

		function paint() {
			var ctx = { scenes: scenes, state: state, visited: map(), firstLabel: map() }, path;
			rc.scenes = scenes;
			rc.base = uidBase;
			rc.best = state.endings ? 0 : state.best;

			if (state.endings && state.endingId) {
				path = findPathToEnding(scenes, state.endingId);
				body.innerHTML = '<button type="button" class="qt-back" data-act="back">\u2190 All Endings</button>'
					+ (path ? pathHtml(scenes, path)
						: '<div class="qt-msg qt-err">This ending has no path from Start. It may only be reachable through branches that are not connected.</div>');
			} else if (state.endings) {
				body.innerHTML = endingsListHtml(scenes);
			} else {
				body.innerHTML = state.best === 2
					? importantHtml(ctx)
					: '<div class="qt-troot">' + buildNode(ctx, 'start', false, '') + '</div>';
			}

			if (state.collapsed) { addClass(el, 'qt-collapsed'); } else { removeClass(el, 'qt-collapsed'); }
			collBtn.textContent = state.collapsed ? '\u25B6 Expand' : '\u25BC Collapse';
			// Collapse only makes sense when scene boxes are on screen; Best Route does not apply to Endings
			collBtn.style.display = (state.endings && !state.endingId) ? 'none' : '';
			bestBtn.style.display = state.endings ? 'none' : '';

			removeClass(bestBtn, 'is-normal');
			removeClass(bestBtn, 'is-important');
			if (state.best === 1) { addClass(bestBtn, 'is-normal'); }
			if (state.best === 2) { addClass(bestBtn, 'is-important'); }
			bestBtn.textContent = state.best === 2 ? '\u2B50 Important Only' : '\u2B50 Best Route';

			if (state.endings) { addClass(endBtn, 'is-ending'); } else { removeClass(endBtn, 'is-ending'); }

			onNextFrame(function () { drawLines(body); });
		}

		function pickEnding(id) {
			state.endingId = id;
			paint();
			if (el.scrollIntoView) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
		}

		function jumpToId(id) {
			var n = document.getElementById(id), p;
			if (!n) { return; }
			p = n.parentNode;
			while (p && p !== el) { if (p.tagName === 'DETAILS') { p.open = true; } p = p.parentNode; }
			if (n.scrollIntoView) { n.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
		}

		function jumpTo(sid) {
			var cards = body.querySelectorAll('.qt-card'), i;
			for (i = 0; i < cards.length; i++) {
				if (cards[i].getAttribute('data-sid') === sid) {
					if (cards[i].scrollIntoView) { cards[i].scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
					return;
				}
			}
		}

		el.addEventListener('click', function (e) {
			var t = e.target, act;
			while (t && t !== el) {
				act = t.getAttribute && t.getAttribute('data-act');
				if (act === 'collapse') { state.collapsed = !state.collapsed; paint(); return; }
				if (act === 'best') { state.best = (state.best + 1) % 3; paint(); return; }
				if (act === 'endings') { state.endings = !state.endings; state.endingId = null; paint(); return; }
				if (act === 'back') { state.endingId = null; paint(); return; }
				if (t.getAttribute && t.getAttribute('data-eid')) { pickEnding(t.getAttribute('data-eid')); return; }
				if (t.getAttribute && t.getAttribute('data-jump')) { jumpToId(t.getAttribute('data-jump')); return; }
				if (t.getAttribute && hasClass(t, 'qt-sbr-scard') && t.getAttribute('data-sid')) { jumpTo(t.getAttribute('data-sid')); return; }
				if (t.getAttribute && hasClass(t, 'qt-visited')) { jumpTo(t.getAttribute('data-sid')); return; }
				t = t.parentNode;
			}
		});
		el.addEventListener('keydown', function (e) {
			var t = e.target;
			if (!((e.key === 'Enter' || e.keyCode === 13) && t && t.getAttribute)) { return; }
			if (t.getAttribute('data-jump')) { jumpToId(t.getAttribute('data-jump')); }
			else if (hasClass(t, 'qt-visited')) { jumpTo(t.getAttribute('data-sid')); }
			else if (t.getAttribute('data-eid')) { pickEnding(t.getAttribute('data-eid')); }
		});

		// Icons loading in, a skin switching width, or the tree appearing inside a
		// collapsed section all change layout after the first paint - redraw the lines.
		body.addEventListener('load', redraw, true);
		window.addEventListener('resize', redraw);
		if (window.ResizeObserver) { new window.ResizeObserver(redraw).observe(body); }

		paint();
	}

	/* ------------------------------------------------------------------
	 * Loading data from a wiki page
	 * ------------------------------------------------------------------ */
	var cache = {};
	function loadJson(title) {
		if (cache[title]) { return cache[title]; }
		cache[title] = new mw.Api().get({
			action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
			titles: title, formatversion: 2, format: 'json'
		}).then(function (res) {
			var page = res && res.query && res.query.pages && res.query.pages[0];
			var rev = page && page.revisions && page.revisions[0];
			var content = rev && rev.slots && rev.slots.main && rev.slots.main.content;
			var a, b;
			if (!page || page.missing || content == null) { return { error: 'Quest data page "' + title + '" does not exist.' }; }
			// tolerate <pre>/<noinclude> wrappers around the JSON
			a = content.indexOf('{');
			b = content.lastIndexOf('}');
			try { return { data: JSON.parse(content.slice(a, b + 1)) }; }
			catch (err) { return { error: 'The quest data on "' + title + '" is not valid JSON (' + err.message + ').' }; }
		}, function () {
			return { error: 'Could not load the quest data page "' + title + '".' };
		});
		return cache[title];
	}

	function truthy(v) { return /^(1|yes|true|on)$/i.test(trim(v)); }
	function parseBest(v) {
		v = trim(v).toLowerCase();
		if (v === '2' || v === 'important' || v === 'important only') { return 2; }
		if (v === '1' || v === 'yes' || v === 'true' || v === 'best') { return 1; }
		return 0;
	}

	function mount(el) {
		var title, opts;
		if (el.getAttribute('data-qt-init')) { return; }
		el.setAttribute('data-qt-init', '1');
		addClass(el, 'qt');
		title = trim(el.getAttribute('data-quest') || '');
		if (!title) { showError(el, 'No quest data page given. Use {{Quest Tree|Page name}}.'); return; }
		opts = { best: parseBest(el.getAttribute('data-best')), collapsed: truthy(el.getAttribute('data-collapsed')), endings: truthy(el.getAttribute('data-endings')) };
		el.innerHTML = '<div class="qt-msg">Loading quest tree\u2026</div>';
		loadJson(title).then(function (r) {
			if (r.error) { showError(el, r.error); } else { renderInto(el, r.data, opts); }
		});
	}

	function start() {
		mw.hook('wikipage.content').add(function ($content) {
			var i, j, list;
			for (i = 0; i < $content.length; i++) {
				list = $content[i].querySelectorAll ? $content[i].querySelectorAll('.quest-tree') : [];
				for (j = 0; j < list.length; j++) { mount(list[j]); }
			}
		});
	}

	window.QuestTree = { mount: mount, render: renderInto, config: cfg };

	if (mw && mw.loader && mw.loader.using) {
		mw.loader.using(['mediawiki.api', 'mediawiki.util']).then(start);
	} else if (mw) {
		start();
	}
}(window, document));

/* Show UserProfileV2 avatars next to CommentStreams authors.
   Paste into MediaWiki:Common.js (all skins) or MediaWiki:Citizen.js (Citizen only). */
mw.loader.using(['mediawiki.api', 'mediawiki.util']).then(function () {
  // CHECK THIS: wiki database name + avatar path. Copy it from the URL of your own avatar.
  var AVATAR_BASE = '//static.wikitide.net/dawnwineryrpgwiki/upv2avatars/avatar_';
  var SIZE = 32;
  var ids = {}; // username -> user id (0 = none)

  mw.util.addCSS(
    '.cs-avatar{width:' + SIZE + 'px;height:' + SIZE + 'px;border-radius:50%;' +
    'object-fit:cover;vertical-align:middle;margin-right:6px;}'
  );

  function userFromLink(a) {
    var href = a.getAttribute('href') || '';
    var m = href.match(/[?&]title=User:([^&#]+)/) || href.match(/\/User:([^?#\/]+)/);
    return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : null;
  }

  function process() {
    var root = document.querySelector('.cs-comments');
    if (!root) return;
    var links = [], names = [];
    root.querySelectorAll('a').forEach(function (a) {
      if (a.dataset.csAvatar) return;
      var name = userFromLink(a);
      if (!name) return;
      a.dataset.csAvatar = '1';
      links.push({ a: a, name: name });
      if (!(name in ids) && names.indexOf(name) < 0) names.push(name);
    });
    if (!links.length) return;

    var ready = names.length
      ? new mw.Api().get({ action: 'query', list: 'users', ususers: names.join('|') }).then(function (d) {
          ((d.query && d.query.users) || []).forEach(function (u) { ids[u.name] = u.userid || 0; });
          names.forEach(function (n) { if (!(n in ids)) ids[n] = 0; });
        })
      : $.Deferred().resolve().promise();

    ready.then(function () {
      links.forEach(function (l) {
        var id = ids[l.name];
        if (!id) return;
        var img = document.createElement('img');
        img.className = 'cs-avatar';
        img.alt = '';
        img.loading = 'lazy';
        img.src = AVATAR_BASE + id + '.png';
        img.onerror = function () { img.remove(); }; // no avatar -> show nothing
        l.a.parentNode.insertBefore(img, l.a);
      });
    });
  }

  var timer;
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(process, 300);
  }).observe(document.body, { childList: true, subtree: true });
  process();
});

/* Sort button for CommentStreams: "Newest" / "Best".
   Paste into MediaWiki:Common.js.
   Based on the CustomiseComments gadget from the Battle Cats Wiki (CC BY-SA 4.0). */
$(function () {
  var timer;

  function num(el, sel) {
    var n = parseInt($(el).find(sel).first().text(), 10);
    return isNaN(n) ? 0 : n;
  }

  function sortStreams(mode) {
    var $root = $('.cs-comments').first();
    var streams = $root.children('.cs-stream').toArray();
    streams.sort(function (a, b) {
      var ta = parseInt($(a).attr('data-created-timestamp'), 10) || 0;
      var tb = parseInt($(b).attr('data-created-timestamp'), 10) || 0;
      if (mode === 'best') {
        var ua = num(a, '.cs-vote-up-count'), da = num(a, '.cs-vote-down-count');
        var ub = num(b, '.cs-vote-up-count'), db = num(b, '.cs-vote-down-count');
        if (ua - da !== ub - db) return (ub - db) - (ua - da); // higher score first
        if (ua !== ub) return ub - ua;                         // then more upvotes
      }
      return tb - ta;                                          // then newest first
    });
    streams.forEach(function (s) { $root.append(s); });
  }

  function addButton() {
    if ($('#cs-sort-button').length) return;
    var $header = $('.cs-header').first();
    if (!$header.length) return;
    var mode = 'newest';
    var $btn = $('<button type="button" id="cs-sort-button">Sorted by: Newest</button>')
      .on('click', function () {
        mode = (mode === 'newest') ? 'best' : 'newest';
        $btn.text('Sorted by: ' + (mode === 'best' ? 'Best' : 'Newest'));
        sortStreams(mode);
      });
    $header.append($btn);
  }

  // comments load after the page, so keep watching until the header shows up
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(addButton, 300);
  }).observe(document.body, { childList: true, subtree: true });
  addButton();
});

document.documentElement.classList.remove(
    'citizen-feature-custom-font-size-standard',
    'citizen-feature-custom-font-size-large',
    'citizen-feature-custom-font-size-xlarge'
);
document.documentElement.classList.add('citizen-feature-custom-font-size-small');


// map test
// zoom
mw.hook('wikipage.content').add(function ($content) {
  $content.find('.map-wrap').each(function init() {
    var wrap = this;
    if (wrap.getAttribute('data-zoom-init')) return;

    // find the map image (not the pin icons)
    var base = null, imgs = wrap.getElementsByTagName('img');
    for (var i = 0; i < imgs.length; i++) {
      if (!(imgs[i].closest && imgs[i].closest('.map-pin'))) { base = imgs[i]; break; }
    }
    if (!base) {
      // mobile can load images late, so try again for about a minute
      var tries = (+wrap.getAttribute('data-tries') || 0) + 1;
      wrap.setAttribute('data-tries', tries);
      if (tries < 120) setTimeout(function () { init.call(wrap); }, 500);
      return;
    }
    wrap.setAttribute('data-zoom-init', '1');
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
    // redo the layout if a collapsed section is opened later
    if (window.ResizeObserver) {
      var lastW = -1;
      new ResizeObserver(function () {
        if (vp.clientWidth !== lastW) { lastW = vp.clientWidth; layout(); }
      }).observe(vp);
    }
    layout();
  });
});

//* Search and filter bar for {{FishBoard}} */
mw.hook('wikipage.content').add(function ($content) {
	var order = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
	// Rod tiers, lowest to highest. Add new rods at the end.
	var rodTiers = ['Any Rod', 'Windtangler', 'Wishmaker', 'Narukawa Ukai', 'Moonstringer'];

	// Returns the tier index of the rod a card requires, or -1 if unknown
	function rodTier(text) {
		text = text.toLowerCase();
		for (var i = rodTiers.length - 1; i > 0; i--) {
			if (text.indexOf(rodTiers[i].toLowerCase()) > -1) { return i; }
		}
		return (text === '' || text.indexOf('any rod') > -1) ? 0 : -1;
	}

	function toItems(values) {
		return values.map(function (v) { return { value: v, label: v }; });
	}

	/*
	 * Builds one custom dropdown.
	 *   items:  [{ value, label }]
	 *   opts:   footer     jQuery element shown under a divider at the bottom of the menu
	 *           btnLabel   function(value) -> text for the button when a value is picked
	 *           onChange   called after the user picks an option
	 *           onRefresh  function(value), called whenever the button text is refreshed
	 * Returns { $el, val(), refresh() }
	 */
	function makeDropdown(allLabel, items, opts) {
		opts = opts || {};
		var value = '';
		var labels = {};

		var $dd = $('<div class="fish-dd">');
		var $btn = $('<div class="fish-dd-btn" role="button" tabindex="0" aria-haspopup="listbox" aria-expanded="false">');
		var $btnText = $('<span class="fish-dd-text">');
		$btn.append($btnText, $('<span class="fish-dd-arrow">'));
		var $panel = $('<div class="fish-dd-panel" role="listbox">');

		function addOpt(v, label) {
			labels[v] = label;
			$panel.append(
				$('<div class="fish-dd-opt" role="option" tabindex="0">')
					.attr('data-value', v)
					.text(label)
			);
		}
		addOpt('', allLabel);
		items.forEach(function (it) { addOpt(it.value, it.label); });
		if (opts.footer) { $panel.append($('<div class="fish-dd-sep">'), opts.footer); }
		$dd.append($btn, $panel);

		function setOpen(open) {
			$dd.toggleClass('open', open);
			$btn.attr('aria-expanded', open ? 'true' : 'false');
			if (open) {
				// Flip the menu to the right edge if it would run off-screen
				$panel.removeClass('fish-dd-right');
				var r = $panel[0].getBoundingClientRect();
				if (r.right > document.documentElement.clientWidth - 8) {
					$panel.addClass('fish-dd-right');
				}
			}
		}

		function refresh() {
			$panel.find('.fish-dd-opt').each(function () {
				var sel = $(this).attr('data-value') === value;
				$(this).toggleClass('selected', sel).attr('aria-selected', sel ? 'true' : 'false');
			});
			var text = value === '' ? allLabel : (opts.btnLabel ? opts.btnLabel(value) : labels[value]);
			$btnText.text(text);
			if (opts.onRefresh) { opts.onRefresh(value); }
		}

		// Open / close
		$btn.on('click', function () { setOpen(!$dd.hasClass('open')); });
		// Pick an option (closes the menu)
		$panel.on('click', '.fish-dd-opt', function () {
			value = $(this).attr('data-value');
			refresh();
			setOpen(false);
			if (opts.onChange) { opts.onChange(); }
		});
		// Keyboard: Enter/Space activates, Escape closes
		$dd.on('keydown', '.fish-dd-btn, .fish-dd-opt', function (e) {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				$(this).trigger('click');
			} else if (e.key === 'Escape') {
				setOpen(false);
				$btn.trigger('focus');
			}
		});
		// Click outside closes the menu (also closes it when another dropdown is opened)
		$(document).on('click', function (e) {
			if (!$dd[0].contains(e.target)) { setOpen(false); }
		});

		refresh();
		return {
			$el: $dd,
			val: function () { return value; },
			refresh: refresh
		};
	}

	$content.find('.fish-board').each(function () {
		var $board = $(this);
		if ($board.data('filterReady')) { return; }
		$board.data('filterReady', true);

		var rarities = {}, baits = {};
		var cards = $board.find('.fish-card').map(function () {
			var $c = $(this);
			var rarity = $c.find('.arti-set-sub').text().trim();
			var tier = rodTier($c.find('.fish-r-rod').text().trim());
			rarities[rarity] = true;
			var bait = $c.find('.fish-r-bait').text().trim();
			if (bait) { baits[bait] = true; }
			return { el: $c, rarity: rarity, tier: tier, bait: bait, text: $c.text().toLowerCase() };
		}).get();

		var $search = $('<input type="search" placeholder="Search fish, bait, location...">');
		var $none = $('<div class="fish-none">No fish found</div>').hide();

		// Checkbox that lives at the bottom of the rod menu
		var $incl = $('<input type="checkbox" checked>');
		var $inclLabel = $('<label class="fish-include">').append($incl, ' Include lower-tier fish');

		var baitDd = makeDropdown('All baits', toItems(Object.keys(baits).sort()), {
			onChange: apply
		});

		var rodDd = makeDropdown('All rods', rodTiers.map(function (name, i) {
			return { value: String(i), label: name };
		}), {
			footer: $inclLabel,
			onChange: apply,
			btnLabel: function (v) {
				var n = parseInt(v, 10);
				return (n > 0 && $incl.prop('checked')) ? rodTiers[n] + '+' : rodTiers[n];
			},
			onRefresh: function (v) { $inclLabel.toggleClass('fish-include-off', v === ''); }
		});

		var rarityDd = makeDropdown('All rarities', toItems(Object.keys(rarities).sort(function (a, b) {
			return order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase());
		})), {
			onChange: apply
		});

		function rodOk(c) {
			var v = rodDd.val();
			if (v === '') { return true; }
			var n = parseInt(v, 10);
			if (c.tier < 0) { return false; }
			return $incl.prop('checked') ? c.tier <= n : c.tier === n;
		}

		function apply() {
			var q = $search.val().trim().toLowerCase(), shown = 0;
			cards.forEach(function (c) {
				var ok = (!q || c.text.indexOf(q) > -1) &&
					(!rarityDd.val() || c.rarity === rarityDd.val()) &&
					rodOk(c) &&
					(!baitDd.val() || c.bait === baitDd.val());
				c.el.toggleClass('fish-hidden', !ok);
				if (ok) { shown++; }
			});
			$none.toggle(shown === 0);
		}

		$search.on('input search', apply);
		// Checkbox keeps the rod menu open so the result is visible right away
		$incl.on('change', function () { rodDd.refresh(); apply(); });

		// Order: search, baits, rods, rarities
		$board.before($('<div class="fish-filter">').append($search, baitDd.$el, rodDd.$el, rarityDd.$el));
		$board.after($none);
		apply();
	});
});