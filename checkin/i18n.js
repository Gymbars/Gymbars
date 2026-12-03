/* Copia de I18n/I18n.html: se edita allí. */
// ==================== LANGUAGES ====================
// Texts are written in Spanish in the code and in the sheets. When another language is chosen, this
// engine swaps every visible text (and placeholder, title…) for its translation, also in content that
// appears later. The values used by the forms never change, only what is shown.
(function () {
  var cfg = window.I18N_CFG || { langs: [{ code: 'es', name: 'Español' }], def: 'es', v: '0', has: {}, scope: 'site' };
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-label'];
  var texts = new WeakMap(), attrs = new WeakMap();
  var dict = {}, patterns = [], memo = new Map(), lang = cfg.def, hasDict = false, ticket = 0;
  var made = new Map(), again = false, ready = document.readyState !== 'loading', loaded = false;

  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }

  function known(code) { return cfg.langs.some(function (l) { return l.code === code; }); }

  function saved() {
    var code = '';
    try { code = new URLSearchParams(location.search).get('lang') || ''; } catch (_) {}
    if (!known(code)) code = cfg.force || '';
    try { if (!known(code)) code = localStorage.getItem('siteLang') || localStorage.getItem('kdLang') || ''; } catch (_) {}
    return known(code) ? code : cfg.def;
  }

  /** "Página {} de {}" → an expression that recognizes "Página 2 de 7". */
  function compile(key, value) {
    var parts = key.split(/\{[^{}]*\}/);
    var letters = parts.join('').replace(/[^A-Za-zÀ-ÿ]/g, '').length;
    // "Producto{}" must not change the first half of "Productos nuevos".
    var glued = parts.some(function (p, i) { return (i > 0 && /^[A-Za-zÀ-ÿ]/.test(p)) || (i < parts.length - 1 && /[A-Za-zÀ-ÿ]$/.test(p)); });
    return {
      probe: parts.reduce(function (a, b) { return b.length > a.length ? b : a; }, ''),
      parts: parts, value: value, weak: letters < 4 || glued
    };
  }

  /** Values of the holes, or null. Goes through the text once, so long texts are not slow. */
  function match(parts, text) {
    var last = parts.length - 1, at = parts[0].length, end = text.length - parts[last].length, out = [];
    if (end < at || text.slice(0, at) !== parts[0] || text.slice(end) !== parts[last]) return null;
    for (var i = 1; i < last; i++) {
      var next = parts[i] === '' ? at : text.indexOf(parts[i], at + 1); // "{}{}": the second one gets it all
      if (next === -1 || next + parts[i].length > end) return null;
      out.push(text.slice(at, next));
      at = next + parts[i].length;
    }
    if (at >= end) return null;
    out.push(text.slice(at, end));
    return out;
  }

  function setDict(d) {
    dict = d || {};
    memo = new Map();
    patterns = [];
    Object.keys(dict).forEach(function (k) { if (/\{[^{}]*\}/.test(k)) patterns.push(compile(k, dict[k])); });
    patterns.sort(function (a, b) { return b.probe.length - a.probe.length; });
    hasDict = Object.keys(dict).length > 0;
  }

  function exact(key) { return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null; }

  function find(key) {
    var hit = exact(key);
    if (hit !== null) return hit;
    for (var i = 0; i < patterns.length; i++) {
      var p = patterns[i];
      if (p.probe && key.indexOf(p.probe) === -1) continue;
      var args = match(p.parts, key);
      if (!args) continue;
      // Short patterns ("{} de {}") only accept numbers or known texts, so names are never changed.
      if (p.weak && !args.every(function (a) { return /^[^A-Za-zÀ-ÿ]*[A-Z]{0,3}[^A-Za-zÀ-ÿ]*$/.test(a) || exact(norm(a)) !== null; })) continue;
      var n = 0;
      return p.value.replace(/\{(\d*)[^{}]*\}/g, function (_, at) {
        var a = args[at === '' ? n++ : Number(at)];
        if (a === undefined) return '';
        var t = norm(a) === key ? null : find(norm(a)); // "noviembre 2026" inside a longer text
        return t === null ? a : t;
      });
    }
    return null;
  }

  /** Translation of a text, or the same text. Spaces around it are kept. */
  function T(text) {
    var s = String(text == null ? '' : text);
    if (!hasDict) return s;
    if (memo.has(s)) return memo.get(s);
    var key = norm(s), out = s;
    if (key && key.length <= 5000 && /[A-Za-zÀ-ÿ]/.test(key)) {
      var hit = find(key);
      if (hit !== null) out = s.match(/^\s*/)[0] + hit + s.match(/\s*$/)[0];
      else if (key.length < s.length && s.indexOf('\n') !== -1 && s.trim().indexOf('\n') !== -1) {
        out = s.split('\n').map(function (line) { return line.trim() ? T(line) : line; }).join('\n');
      }
    }
    if (memo.size > 20000) memo.clear();
    memo.set(s, out);
    if (out !== s) made.set(out, s);
    return out;
  }

  function blocked(el) {
    return !el || /^(SCRIPT|STYLE|TEXTAREA|CODE|NOSCRIPT)$/.test(el.nodeName) || (el.closest && el.closest('[translate="no"], [contenteditable="true"]'));
  }

  function doText(node) {
    var el = node.parentNode;
    if (blocked(el)) return;
    var rec = texts.get(node);
    var src = rec && rec.out === node.data ? rec.src : node.data;
    // A button that saved its translated label and put it back later.
    if (again && !rec && made.has(src)) { src = made.get(src); rec = {}; }
    if (!rec && !hasDict) return;
    var out = T(src);
    if (out === src && !rec) return;
    // An option without value would change the value that the form sends.
    if (el.nodeName === 'OPTION' && !el.hasAttribute('value')) el.setAttribute('value', norm(src));
    texts.set(node, { src: src, out: out });
    if (node.data !== out) node.data = out;
  }

  function doAttr(el, name) {
    var value = el.getAttribute(name);
    if (value === null) return;
    var all = attrs.get(el), rec = all && all[name];
    var src = rec && rec.out === value ? rec.src : value;
    if (!rec && !hasDict) return;
    var out = T(src);
    if ((out === src && !rec) || blocked(el)) return;
    if (!all) attrs.set(el, all = {});
    all[name] = { src: src, out: out };
    if (value !== out) el.setAttribute(name, out);
  }

  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) ATTRS.forEach(function (a) { doAttr(root, a); });
    var it = document.createTreeWalker(root, 5), n;
    while ((n = it.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else for (var i = 0; i < ATTRS.length; i++) if (n.hasAttribute(ATTRS[i])) doAttr(n, ATTRS[i]);
    }
  }

  function fetchDict(code, done) {
    if (!cfg.has[code]) return done({});
    var key = 'i18n:' + cfg.scope + ':' + code, stored = null;
    try { stored = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
    if (stored && stored.v === cfg.v && cfg.scope) return done(stored.d);
    var finish = function (d) {
      if (d) { try { localStorage.setItem(key, JSON.stringify({ v: cfg.v, d: d })); } catch (_) {} }
      done(d || (stored && stored.d) || {});
    };
    if (cfg.load) return cfg.load(code, finish);
    if (!(window.google && google.script && google.script.run)) return finish(null);
    google.script.run.withSuccessHandler(finish).withFailureHandler(function () { finish(null); }).getI18n(cfg.scope, code);
  }

  function show() {
    again = true;
    walk(document);
    again = false;
    document.documentElement.classList.remove('i18n-wait');
    pickers();
  }

  function apply(code) {
    var mine = ++ticket;
    fetchDict(code, function (d) {
      if (mine !== ticket) return; // another language was chosen meanwhile
      loaded = true;
      lang = code;
      window.kdLang = code;
      document.documentElement.lang = code;
      setDict(d);
      if (ready) show();
      window.dispatchEvent(new Event('i18nchange'));
    });
  }

  /** Language list in every [data-lang-switch]. With one language nothing is shown. */
  function pickers() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang-switch]'), function (box) {
      if (cfg.langs.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false;
      box.classList.add('lang-pick');
      var select = box.querySelector('select');
      if (!select) {
        box.setAttribute('translate', 'no');
        select = document.createElement('select');
        select.setAttribute('aria-label', 'Idioma / Language');
        select.setAttribute('data-native', '');
        cfg.langs.forEach(function (l) { select.add(new Option(window.innerWidth < 600 && !box.hasAttribute('data-full') ? l.code.toUpperCase() : l.name, l.code)); });
        select.onchange = function () { window.setLang(select.value); };
        box.appendChild(select);
      }
      select.value = lang;
    });
  }

  window.T = T;
  window.getLang = function () { return lang; };
  window.setLang = function (code) {
    if (!known(code)) return;
    try { localStorage.setItem('siteLang', code); } catch (_) {}
    apply(code);
  };
  /** Original Spanish text of an element, for code that reads the page. */
  window.i18nSource = function (el) {
    var out = '', it = document.createTreeWalker(el, 4), n;
    while ((n = it.nextNode())) {
      var rec = texts.get(n);
      out += rec && rec.out === n.data ? rec.src : n.data;
    }
    return out;
  };
  window.setKdLang = window.setLang;
  /** New settings after the page opened (the attendance tablet reads them from the system). */
  window.setI18nConfig = function (next) {
    Object.keys(next).forEach(function (k) { cfg[k] = next[k]; });
    apply(saved());
  };

  new MutationObserver(function (list) {
    if (!ready) return; // half-loaded texts are translated when the page is complete
    list.forEach(function (m) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
      else Array.prototype.forEach.call(m.addedNodes, walk);
    });
  }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });

  document.addEventListener('DOMContentLoaded', function () {
    ready = true;
    if (loaded) show(); else pickers();
  });

  var start = saved();
  window.kdLang = start;
  document.documentElement.lang = start;
  if (cfg.has[start]) {
    document.documentElement.classList.add('i18n-wait');
    setTimeout(function () { document.documentElement.classList.remove('i18n-wait'); }, 2500);
  }
  apply(start);
})();
