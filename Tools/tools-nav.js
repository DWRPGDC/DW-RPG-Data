// Shared by the calculators: the menu for jumping between them, and phone Back support.
(function(){
  var PAGES = [
    ["Build_Calculator.html", "⚔️ Build Calc"],
    ["Skill_Calculator.html", "📖 Skill Calc"],
    ["Equipment_Finder.html", "🔍 Equipment"]
  ];

  // Puts the menu at the top of `parent`.
  function addMenu(parent){
    var style = document.createElement("style");
    style.textContent =
      ".tools-nav{display:flex;gap:6px;justify-content:center;margin:0 0 12px;}" +
      ".tools-nav a{flex:1 1 0;max-width:160px;text-align:center;white-space:nowrap;font-size:12px;padding:6px 4px;" +
      "border:1px solid var(--line);border-radius:8px;color:var(--ink-dim);background:var(--panel);text-decoration:none;}" +
      ".tools-nav a[aria-current]{background:var(--ink);border-color:var(--ink);color:var(--panel);}" +
      "body>.tools-nav{margin:0;padding:8px 12px;background:var(--panel);}";
    document.head.appendChild(style);
    var nav = document.createElement("nav");
    nav.className = "tools-nav";
    nav.setAttribute("aria-label", "Tools");
    var here = location.pathname.split("/").pop();
    PAGES.forEach(function(page){
      var a = document.createElement("a");
      a.href = page[0];
      a.textContent = page[1];
      if(page[0] === here) a.setAttribute("aria-current", "page");
      nav.appendChild(a);
    });
    parent.insertBefore(nav, parent.firstChild);
  }

  // Makes phone Back close the newest open popup, then go back a step, before leaving the page.
  //   popups: [{ el, close }]   open while el has the class "is-open"
  //   steps():    how many steps in from the start the page is
  //   stepBack(): go back one of them
  //   watch: elements whose class or hidden attribute changes when the step does
  function handleBack(options){
    var stack = [];    // open popups, newest last
    var depth = 0;     // history entries added so far
    var skipping = false;
    function matchHistory(){
      if(skipping) return;
      var wanted = stack.length + options.steps();
      while(depth < wanted) history.pushState({ toolsDepth: ++depth }, "");
      if(depth > wanted){
        // closed from the page itself: drop the leftover entries
        skipping = true;
        var extra = depth - wanted;
        depth = wanted;
        history.go(-extra);
      }
    }
    function update(){
      options.popups.forEach(function(popup){
        var i = stack.indexOf(popup);
        if(popup.el.classList.contains("is-open")){ if(i < 0) stack.push(popup); }
        else if(i >= 0) stack.splice(i, 1);
      });
      matchHistory();
    }
    var observer = new MutationObserver(update);
    options.popups.map(function(p){ return p.el; }).concat(options.watch).forEach(function(el){
      observer.observe(el, { attributes: true, attributeFilter: ["class", "hidden"] });
    });
    window.addEventListener("popstate", function(){
      if(skipping){ skipping = false; matchHistory(); return; }
      if(!depth) return;
      depth--;
      var top = stack.pop();
      if(top) top.close();
      else if(options.steps()) options.stepBack();
    });
  }

  window.ToolsNav = { addMenu: addMenu, handleBack: handleBack };
})();
