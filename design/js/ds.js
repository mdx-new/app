/* Design system behaviour. Plain JavaScript, no dependencies, no build step.
   Each block is independent and works from attributes in the markup, so any page can use only what it needs.

   Attribute reference
     svg[data-icon="name"]                       fills an icon from icons.js
     [data-theme-toggle]                         flips light and dark
     input[name="theme"][value="light|dark|system"]   a theme picker (radio group)
     [role="tablist"] > [role="tab"][aria-controls]   tabs with arrow-key support
     .ds-menu-wrap > button + .ds-menu           dropdown menu
     [data-dialog-open="id"] / [data-dialog-close]    native <dialog> open and close
     [data-copy="text"] / [data-copy-target="#id"]    copy to clipboard
     [data-drawer-toggle] / [data-inspector-toggle]   mobile drawers
     .ds-tree li[aria-expanded] .chev            tree expand and collapse
     .pane-tabs button[data-pane]                editor pane switch on small screens
*/
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- Icons ---------- */
  function fillIcons(root) {
    var set = window.DS_ICONS || {};
    $$("svg[data-icon]", root).forEach(function (svg) {
      var name = svg.getAttribute("data-icon");
      if (!set[name] || svg.getAttribute("data-icon-ready") === name) return;
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      svg.classList.add("ds-icon");
      svg.innerHTML = set[name];
      svg.setAttribute("data-icon-ready", name);
    });
  }

  /* ---------- Theme ---------- */
  function currentTheme() {
    var set = document.documentElement.getAttribute("data-theme");
    if (set) return set;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function applyTheme(choice) {
    var root = document.documentElement;
    if (choice === "light" || choice === "dark") root.setAttribute("data-theme", choice);
    else root.removeAttribute("data-theme");
    try {
      if (choice === "system") localStorage.removeItem("ds-theme");
      else localStorage.setItem("ds-theme", choice);
    } catch (e) { /* storage unavailable: the choice lasts for this page view only */ }
    syncThemeControls();
  }
  function syncThemeControls() {
    var saved = document.documentElement.getAttribute("data-theme") || "system";
    $$('input[name="theme"]').forEach(function (r) { r.checked = r.value === saved; });
    $$("[data-theme-toggle]").forEach(function (b) {
      b.setAttribute("aria-label", currentTheme() === "dark" ? "Switch to light theme" : "Switch to dark theme");
    });
  }

  /* ---------- Toasts ---------- */
  function toast(opts) {
    opts = typeof opts === "string" ? { title: opts } : opts || {};
    var region = $(".ds-toast-region");
    if (!region) {
      region = document.createElement("div");
      region.className = "ds-toast-region";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
    }
    var tone = opts.tone || "neutral";
    var el = document.createElement("div");
    el.className = "ds-toast" + (tone !== "neutral" ? " ds-toast--" + tone : "");
    var icon = tone === "success" ? "check-circle" : tone === "danger" ? "x-circle" : "info";
    el.innerHTML = '<svg data-icon="' + icon + '"></svg><div class="ds-grow"></div>';
    var body = el.lastChild;
    var title = document.createElement("div");
    title.style.fontWeight = "var(--fw-medium)";
    title.textContent = opts.title || "";
    body.appendChild(title);
    if (opts.body) {
      var p = document.createElement("div");
      p.className = "ds-muted t-small";
      p.textContent = opts.body;
      body.appendChild(p);
    }
    if (opts.action) {
      var a = document.createElement("button");
      a.className = "ds-btn ds-btn--ghost ds-btn--sm";
      a.textContent = opts.action.label;
      a.addEventListener("click", function () { if (opts.action.onClick) opts.action.onClick(); dismiss(); });
      el.appendChild(a);
    }
    region.appendChild(el);
    fillIcons(el);
    var timer = setTimeout(dismiss, opts.duration || 4500);
    function dismiss() {
      clearTimeout(timer);
      el.setAttribute("data-leaving", "");
      setTimeout(function () { el.remove(); }, 180);
    }
    return dismiss;
  }

  /* ---------- Dialogs ---------- */
  function openDialog(id) {
    var d = typeof id === "string" ? document.getElementById(id) : id;
    if (d && !d.open && d.showModal) { d.showModal(); var f = $("[autofocus], input, button", d); if (f && d.id === "cmd") f.focus(); }
    return d;
  }

  /* ---------- Command palette ---------- */
  function setupPalette() {
    var dlg = document.getElementById("cmd");
    if (!dlg) return;
    var input = $("input", dlg), list = $(".ds-cmd-list", dlg), empty = $(".ds-cmd-empty", dlg);
    var items = $$(".ds-cmd-item", dlg);
    var active = 0;

    function visible() { return items.filter(function (i) { return !i.hidden; }); }
    function select(n) {
      var v = visible();
      if (!v.length) return;
      active = (n + v.length) % v.length;
      items.forEach(function (i) { i.setAttribute("aria-selected", "false"); });
      v[active].setAttribute("aria-selected", "true");
      v[active].scrollIntoView({ block: "nearest" });
    }
    function filter() {
      var q = input.value.trim().toLowerCase();
      items.forEach(function (i) {
        var text = (i.getAttribute("data-search") || i.textContent).toLowerCase();
        i.hidden = q && text.indexOf(q) === -1;
      });
      $$(".ds-cmd-group", dlg).forEach(function (g) {
        var next = g.nextElementSibling, any = false;
        while (next && !next.classList.contains("ds-cmd-group")) { if (next.classList.contains("ds-cmd-item") && !next.hidden) any = true; next = next.nextElementSibling; }
        g.hidden = !any;
      });
      if (empty) { empty.hidden = visible().length > 0; var qs = $(".q", empty); if (qs) qs.textContent = input.value; }
      select(0);
    }
    function run(item) {
      if (!item) return;
      dlg.close();
      var href = item.getAttribute("href");
      if (href && href !== "#") window.location.href = href;
      else item.dispatchEvent(new CustomEvent("palette-run", { bubbles: true }));
    }
    input.addEventListener("input", filter);
    dlg.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); select(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); select(active - 1); }
      else if (e.key === "Enter") { e.preventDefault(); run(visible()[active]); }
    });
    list.addEventListener("click", function (e) { var i = e.target.closest(".ds-cmd-item"); if (i) { e.preventDefault(); run(i); } });
    list.addEventListener("mousemove", function (e) { var i = e.target.closest(".ds-cmd-item"); var v = visible(); if (i && v.indexOf(i) !== active) select(v.indexOf(i)); });
    dlg.addEventListener("close", function () { input.value = ""; filter(); });
    filter();
  }

  /* ---------- Menus ---------- */
  function closeMenus(except) {
    $$(".ds-menu[data-open='true']").forEach(function (m) {
      if (m === except) return;
      m.setAttribute("data-open", "false");
      var b = m.parentNode.querySelector("[aria-haspopup]");
      if (b) b.setAttribute("aria-expanded", "false");
    });
  }

  /* ---------- Event wiring ---------- */
  document.addEventListener("click", function (e) {
    var t = e.target;

    var themeBtn = t.closest("[data-theme-toggle]");
    if (themeBtn) { applyTheme(currentTheme() === "dark" ? "light" : "dark"); return; }

    var dopen = t.closest("[data-dialog-open]");
    if (dopen) { e.preventDefault(); closeMenus(); openDialog(dopen.getAttribute("data-dialog-open")); return; }
    var dclose = t.closest("[data-dialog-close]");
    if (dclose) { var dd = dclose.closest("dialog"); if (dd) dd.close(dclose.getAttribute("data-dialog-close") || ""); return; }
    if (t.tagName === "DIALOG" && t.open) {   // a click on the backdrop lands on the dialog element itself
      var r = t.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) t.close();
    }

    var copy = t.closest("[data-copy], [data-copy-target]");
    if (copy) {
      var text = copy.getAttribute("data-copy");
      if (text === null) { var tgt = $(copy.getAttribute("data-copy-target")); text = tgt ? tgt.innerText : ""; }
      var done = function () { toast({ title: copy.getAttribute("data-copy-label") || "Copied to clipboard", tone: "success", duration: 2200 }); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done); else done();
      return;
    }

    var tab = t.closest('[role="tab"]');
    if (tab) { selectTab(tab); return; }

    var tog = t.closest("[data-drawer-toggle]");
    if (tog) { var open = document.body.getAttribute("data-drawer") === "open"; document.body.setAttribute("data-drawer", open ? "closed" : "open"); return; }
    if (t.closest(".app-scrim")) { document.body.setAttribute("data-drawer", "closed"); return; }
    var itog = t.closest("[data-inspector-toggle]");
    if (itog) { var io = document.body.getAttribute("data-inspector") === "open"; document.body.setAttribute("data-inspector", io ? "closed" : "open"); itog.setAttribute("aria-expanded", String(!io)); return; }

    var chev = t.closest(".ds-tree .chev");
    if (chev) { var li = chev.closest("li[aria-expanded]"); if (li) li.setAttribute("aria-expanded", li.getAttribute("aria-expanded") === "true" ? "false" : "true"); return; }
    var row = t.closest(".ds-tree-row");
    if (row) {
      var tree = row.closest(".ds-tree");
      $$(".ds-tree-row[aria-selected='true']", tree).forEach(function (r) { r.removeAttribute("aria-selected"); });
      row.setAttribute("aria-selected", "true");
      var parent = row.parentNode;
      if (parent.hasAttribute && parent.hasAttribute("aria-expanded") && !row.closest("[data-no-toggle]")) parent.setAttribute("aria-expanded", parent.getAttribute("aria-expanded") === "true" ? "false" : "true");
    }

    var pane = t.closest(".pane-tabs button[data-pane]");
    if (pane) {
      var ed = $(".ed");
      if (ed) ed.setAttribute("data-pane", pane.getAttribute("data-pane"));
      $$(".pane-tabs button").forEach(function (b) { b.setAttribute("aria-selected", String(b === pane)); });
      return;
    }

    var chip = t.closest(".ds-chip[aria-pressed]");
    if (chip && !chip.hasAttribute("data-manual")) chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));

    /* Menus */
    var trigger = t.closest(".ds-menu-wrap > [aria-haspopup]");
    if (trigger) {
      var menu = trigger.parentNode.querySelector(".ds-menu");
      var isOpen = menu.getAttribute("data-open") === "true";
      closeMenus(menu);
      menu.setAttribute("data-open", String(!isOpen));
      trigger.setAttribute("aria-expanded", String(!isOpen));
      if (!isOpen) { var first = $("[role^='menuitem']", menu); if (first) first.focus(); }
      return;
    }
    var mi = t.closest(".ds-menu [role^='menuitem']");
    if (mi) {
      var role = mi.getAttribute("role");
      if (role === "menuitemradio") { $$("[role='menuitemradio']", mi.closest(".ds-menu")).forEach(function (x) { x.setAttribute("aria-checked", "false"); }); mi.setAttribute("aria-checked", "true"); }
      if (role === "menuitemcheckbox") mi.setAttribute("aria-checked", String(mi.getAttribute("aria-checked") !== "true"));
      closeMenus();
      return;
    }
    closeMenus();
  });

  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.matches && t.matches('input[name="theme"]')) applyTheme(t.value);
  });

  document.addEventListener("keydown", function (e) {
    /* Command palette shortcut */
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      var cmd = document.getElementById("cmd");
      if (cmd) { e.preventDefault(); if (cmd.open) cmd.close(); else openDialog(cmd); }
      return;
    }
    if (e.key === "Escape") {
      closeMenus();
      if (document.body.getAttribute("data-drawer") === "open") document.body.setAttribute("data-drawer", "closed");
      if (document.body.getAttribute("data-inspector") === "open") document.body.setAttribute("data-inspector", "closed");
    }
    /* "/" focuses the page search when nothing is being typed */
    if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) {
      var s = $("[data-search-focus]");
      if (s) { e.preventDefault(); s.focus(); }
    }
    /* Arrow keys inside tab lists and menus */
    var tabEl = e.target.closest && e.target.closest('[role="tab"]');
    if (tabEl && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) {
      var tabs = $$('[role="tab"]', tabEl.closest('[role="tablist"]'));
      var i = tabs.indexOf(tabEl);
      var n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : tabs.length - 1;
      var next = tabs[(n + tabs.length) % tabs.length];
      e.preventDefault(); next.focus(); selectTab(next);
    }
    var menuEl = e.target.closest && e.target.closest(".ds-menu");
    if (menuEl && /^(ArrowDown|ArrowUp)$/.test(e.key)) {
      var its = $$("[role^='menuitem']", menuEl), k = its.indexOf(document.activeElement);
      e.preventDefault(); its[(k + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length].focus();
    }
    if (menuEl && e.key === "Escape") { var b = menuEl.parentNode.querySelector("[aria-haspopup]"); if (b) b.focus(); }
  });

  function selectTab(tab) {
    var list = tab.closest('[role="tablist"]');
    $$('[role="tab"]', list).forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.setAttribute("tabindex", on ? "0" : "-1");
      var panel = document.getElementById(t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
  }

  /* ---------- Start ---------- */
  function init() {
    fillIcons(document);
    syncThemeControls();
    setupPalette();
    $$('[role="tablist"]').forEach(function (list) {
      var tabs = $$('[role="tab"]', list);
      tabs.forEach(function (t) { t.setAttribute("tabindex", t.getAttribute("aria-selected") === "true" ? "0" : "-1"); });
    });
    if (!document.body.hasAttribute("data-drawer")) document.body.setAttribute("data-drawer", "closed");
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeControls);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

  /* Small public surface for page scripts */
  window.DS = { icons: fillIcons, toast: toast, openDialog: openDialog, setTheme: applyTheme };
  window.dsToast = toast;
})();
