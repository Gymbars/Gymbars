/**
 * i18n-boot.js — Idiomas del escáner. Los idiomas y sus textos se leen del sistema (panel → Idiomas) y se guardan
 * en el tablet para la próxima vez. Sin conexión se usan los últimos; si nunca se leyeron, español.
 * i18n.js es una copia del código de I18n/I18n.html (no se edita aquí).
 */
(function () {
  'use strict';
  var KEY = 'gymbars.i18n';
  var apiUrl = (window.GYMBARS_CONFIG || {}).apiUrl;
  var useNetwork = !document.currentScript.hasAttribute('data-cached');

  function get(query) {
    return fetch(apiUrl + '?api=i18n' + query).then(function (r) { return r.json(); });
  }

  var cfg = null;
  try { cfg = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
  if (!cfg || !cfg.langs || !cfg.langs.length) cfg = { langs: [{ code: 'es', name: 'Español' }], def: 'es', v: '0', has: {}, scope: 'site' };
  cfg.load = function (code, done) {
    if (!apiUrl || !useNetwork) return done(null);
    get('&lang=' + encodeURIComponent(code)).then(function (r) { done(r.texts); }).catch(function () { done(null); });
  };
  window.I18N_CFG = cfg;

  if (apiUrl && useNetwork) window.addEventListener('load', function () {
    get('').then(function (r) {
      if (!r.config || !r.config.langs) return;
      try { localStorage.setItem(KEY, JSON.stringify(r.config)); } catch (_) {}
      window.setI18nConfig(r.config);
    }).catch(function () {});
  });
})();
