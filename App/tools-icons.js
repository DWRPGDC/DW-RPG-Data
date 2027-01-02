// Shared by the calculators: the "Custom icons" setting, which swaps emoji for the SVGs in Textures/UI Svg.
// The choice is saved once and applies to every tool.
(function(){
  var ICONS = {"🥊": "boxing-glove", "🕯": "candle", "🌶": "chili", "🧊": "snowflake", "🗡": "swords", "🍀": "clover", "👁": "eye", "💤": "zzz", "💋": "lips", "🎁": "gift", "🏹": "move-up-right", "⚔": "swords", "🎒": "backpack", "📋": "clipboard-list", "🛡": "shield", "🎯": "target", "💥": "zap", "⭐": "star", "📊": "chart-column", "⚡": "zap", "❤": "heart", "💧": "droplet", "💨": "wind", "💾": "save", "➕": "plus", "🔰": "shield-half", "🌸": "flower", "🩸": "droplet", "🪶": "feather", "⏳": "hourglass", "🏆": "trophy", "👑": "crown", "☠": "skull", "🐌": "snail", "😨": "frown", "💜": "heart", "🌑": "moon", "🔮": "orbit", "🔥": "flame", "⚖": "scale", "⧉": "copy", "⚠": "triangle-alert", "💠": "diamond", "🔶": "diamond", "🌀": "tornado", "⚙": "settings", "🪾": "tree-bare", "🌲": "tree-pine", "🌳": "tree", "📤": "share", "🌊": "waves", "🍷": "wine", "✨": "sparkles", "🗑": "trash-2", "🔺": "triangle", "📈": "trending-up", "🔒": "lock", "🔍": "search", "🌙": "moon-star", "⬇": "download", "❓": "circle-help", "🖼": "image", "✅": "circle-check", "🌋": "mountain", "😇": "smile-plus", "😈": "angry", "❄": "snowflake", "⏱": "timer", "🌬": "wind", "📖": "book-open", "🌫": "cloud-fog", "🍃": "leaf", "🎶": "music", "🤝": "handshake", "😡": "angry", "🛢": "cylinder", "🧪": "flask-conical", "🔪": "utensils", "🎚": "sliders-vertical", "🧮": "calculator", "🎨": "palette", "📍": "map-pin", "🗺": "map", "🧿": "eye", "📲": "smartphone", "🔗": "link", "📦": "package", "☀": "sun", "🪓": "axe", "🌿": "sprout", "⬆": "chevrons-up", "🔤": "tag", "📜": "clipboard-list", "📌": "map-pin", "📚": "book-open", "🍳": "cooking-pot", "🍽": "utensils-crossed", "🏰": "castle", "💚": "heart-green", "🤍": "heart-white", "📣": "megaphone", "🕊": "bird", "🟣": "circle-purple", "🦠": "biohazard", "🧘": "person-standing", "🪙": "coins", "🔱": "trident"};
  var KEY = 'buildCalculator.customIcons';
  var RE = new RegExp('(?:' + Object.keys(ICONS).join('|') + ')\uFE0F?', 'gu');
  var control, on = false;

  function src(emoji){
    return '../Textures/UI%20Svg/' + ICONS[emoji.replace('\uFE0F', '')] + '.svg';
  }

  function swap(node){
    var parent = node.parentNode;
    if(!parent || parent.closest('script,style,textarea,option,svg')) return;
    var text = node.nodeValue;
    var hits = Array.from(text.matchAll(RE));
    if(!hits.length) return;
    var frag = document.createDocumentFragment();
    var at = 0;
    hits.forEach(function(h){
      frag.append(text.slice(at, h.index));
      var img = document.createElement('img');
      img.className = 'ui-emo';
      img.alt = h[0];
      img.onerror = function(){ img.replaceWith(h[0]); };
      img.src = src(h[0]);
      frag.append(img);
      at = h.index + h[0].length;
    });
    frag.append(text.slice(at));
    node.replaceWith(frag);
  }

  function walk(root){
    if(root.nodeType === 3){ swap(root); return; }
    if(root.nodeType !== 1) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    while(walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(swap);
  }

  var watcher = new MutationObserver(function(list){
    list.forEach(function(r){
      if(r.type === 'characterData') swap(r.target); else r.addedNodes.forEach(walk);
    });
  });

  function apply(){
    if(control.type === 'checkbox'){
      control.checked = on;
    } else {
      control.textContent = on ? 'Icons: Custom' : 'Icons: Emoji';
      control.setAttribute('aria-checked', on);
      control.classList.toggle('is-active', on);
    }
    watcher.disconnect();
    if(on){
      walk(document.body);
      watcher.observe(document.body, { childList:true, subtree:true, characterData:true });
    } else {
      document.querySelectorAll('img.ui-emo').forEach(function(i){ i.replaceWith(i.alt); });
    }
  }

  // control: a checkbox or a role="switch" button.
  function init(el){
    control = el;
    try{ on = localStorage.getItem(KEY) === '1'; }catch(e){}
    var style = document.createElement('style');
    style.textContent = 'img.ui-emo{width:1.15em;height:1.15em;vertical-align:-.2em;}';
    // First in <head>, so a page's own sizes for particular icons still win.
    document.head.insertBefore(style, document.head.firstChild);
    control.addEventListener(control.type === 'checkbox' ? 'change' : 'click', function(){
      on = control.type === 'checkbox' ? control.checked : !on;
      try{ localStorage.setItem(KEY, on ? '1' : '0'); }catch(e){}
      apply();
    });
    apply();
  }

  window.ToolsIcons = { init: init };
})();
