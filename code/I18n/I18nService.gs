/**
 * I18nService.gs — Languages of the site, the panel and the messages.
 *
 * - Texts are written in Spanish. Built-in translations: I18n/<lang>-site.html and I18n/<lang>-admin.html (JSON).
 * - Sheet "Idiomas": languages. Sheet "Traducciones": texts changed or added by an admin, for any language
 *   (Spanish too). Both are created the first time an admin saves something.
 * - Nothing here reads customer data. The same file is used by Swap Store, Karpedream and Gymbars.
 */

/** Changes with the built-in files, so browsers read them again (checked by a test). */
var I18N_BUILD_ = 'c8aa1f7119';
var I18N_BUILT_IN_ = ['en'];
var I18N_SCOPES_ = ['site', 'admin'];
var I18N_LANG_HEAD_ = ['Código', 'Nombre', 'Estado', 'Predeterminado'];
var I18N_TEXT_HEAD_ = ['Idioma', 'Texto', 'Traducción'];
var I18N_MAX_ = 5000;

function i18nSs_() {
  if (typeof kdSpreadsheet_ === 'function') return kdSpreadsheet_();
  return typeof ss_ === 'function' ? ss_() : SpreadsheetApp.getActiveSpreadsheet();
}

function i18nNorm_(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

function i18nRows_(name) {
  var sheet = i18nSs_().getSheetByName(name);
  return sheet && sheet.getLastRow() > 1 ? sheet.getDataRange().getValues().slice(1) : [];
}

function i18nSheet_(name, headers) {
  var ss = i18nSs_(), sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Replaces every row below the header. Cells are text, so nothing is read as a formula. */
function i18nWrite_(name, headers, rows) {
  var sheet = i18nSheet_(name, headers), before = sheet.getLastRow() - 1;
  var need = rows.length + 1;
  if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
  if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setNumberFormat('@').setValues(rows);
  if (before > rows.length) sheet.getRange(rows.length + 2, 1, before - rows.length, headers.length).clearContent();
  SpreadsheetApp.flush();
}

function i18nLocked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Hay otro cambio en curso. Intenta de nuevo en unos segundos.');
  try {
    var r = fn();
    I18N_RUN_ = {};
    var props = PropertiesService.getScriptProperties();
    props.setProperty('I18N_VERSION', String((Number(props.getProperty('I18N_VERSION')) || 0) + 1));
    return r;
  } finally {
    lock.releaseLock();
  }
}

/** All languages, also the inactive ones. Spanish and English until an admin changes them. */
function i18nLanguages_() {
  var list = i18nRows_('Idiomas').map(function (r) {
    return { code: i18nNorm_(r[0]).toLowerCase(), name: i18nNorm_(r[1]), active: i18nNorm_(r[2]) !== 'Inactivo', def: i18nNorm_(r[3]) === 'Sí' };
  }).filter(function (l) { return /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(l.code) && l.name; });
  if (!list.some(function (l) { return l.active; })) {
    list = [{ code: 'es', name: 'Español', active: true, def: true }, { code: 'en', name: 'English', active: true, def: false }];
  }
  var active = list.filter(function (l) { return l.active; });
  var def = active.filter(function (l) { return l.def; })[0] || active[0];
  list.forEach(function (l) { l.def = l === def; });
  return list;
}

function i18nActive_() { return i18nLanguages_().filter(function (l) { return l.active; }); }

/** {lang: {text: translation}} written by admins. */
function i18nCustom_() {
  var out = {};
  i18nRows_('Traducciones').forEach(function (r) {
    var code = i18nNorm_(r[0]).toLowerCase(), key = i18nNorm_(r[1]), value = String(r[2] == null ? '' : r[2]).trim();
    if (!code || !key || !value) return;
    (out[code] = out[code] || {})[key] = value;
  });
  return out;
}

function i18nBuiltIn_(code, scope) {
  if (I18N_BUILT_IN_.indexOf(code) === -1) return {};
  return JSON.parse(HtmlService.createTemplateFromFile('I18n/' + code + '-' + scope).getRawContent());
}

/** Texts already read in this run: {lang: {text: translation}}. */
var I18N_RUN_ = {};

function i18nDict_(scope, code, custom) {
  var out = {};
  var add = function (d) { Object.keys(d || {}).forEach(function (k) { out[k] = d[k]; }); };
  add(i18nBuiltIn_(code, 'site'));
  if (scope === 'admin') add(i18nBuiltIn_(code, 'admin'));
  var mine = custom || i18nCustom_()[code];
  if (scope === 'admin' && mine) {
    // In the panel, products and pages are shown as they were written.
    var keep = i18nBuiltIn_('en', 'site'), panel = i18nBuiltIn_('en', 'admin'), copy = {}, hide = {};
    i18nContent_().forEach(function (c) { if (!keep[c.text] && !panel[c.text]) hide['k' + c.text] = true; });
    Object.keys(mine).forEach(function (k) { if (!hide['k' + k]) copy[k] = mine[k]; });
    mine = copy;
  }
  add(mine);
  return out;
}

/** Public: only interface and site texts. @return {Object<string,string>} */
function getI18n(scope, code) {
  scope = I18N_SCOPES_.indexOf(scope) === -1 ? 'site' : scope;
  code = String(code || '').toLowerCase();
  if (!i18nActive_().some(function (l) { return l.code === code; })) return {};
  return i18nDict_(scope, code);
}

/** Settings for the page: languages, default and version of the texts. */
function i18nConfig_(scope, force) {
  var cfg = { langs: [{ code: 'es', name: 'Español' }], def: 'es', v: '0', has: {}, scope: scope };
  try {
    var active = i18nActive_(), props = PropertiesService.getScriptProperties();
    var custom = String(props.getProperty('I18N_CUSTOM') || '').split(',');
    cfg.langs = active.map(function (l) { return { code: l.code, name: l.name }; });
    cfg.def = active.filter(function (l) { return l.def; })[0].code;
    cfg.v = I18N_BUILD_ + '.' + (props.getProperty('I18N_VERSION') || 0);
    active.forEach(function (l) { cfg.has[l.code] = I18N_BUILT_IN_.indexOf(l.code) !== -1 || custom.indexOf(l.code) !== -1; });
    if (force) cfg.force = force;
  } catch (_) { /* the page still opens, in Spanish */ }
  return cfg;
}

/** First script of every page. */
function i18nBoot_(scope, force) {
  var json = JSON.stringify(i18nConfig_(scope, force)).replace(/</g, '\\u003c');
  return '<script>window.I18N_CFG = ' + json + ';</' + 'script>' +
    HtmlService.createHtmlOutputFromFile('I18n/I18n').getContent();
}

/**
 * Text for emails and messages, e.g. i18nText_('en', 'Hola {}', ['Ana']).
 * Without a translation the Spanish text is used.
 */
function i18nText_(code, text, values) {
  var out = String(text);
  try {
    code = i18nLang_(code);
    var d = I18N_RUN_[code] = I18N_RUN_[code] || i18nDict_('site', code);
    if (code !== 'es' || Object.keys(d).length) {
      var key = i18nNorm_(text);
      if (d[key]) out = d[key];
      else if (out.indexOf('\n') !== -1) {
        out = out.split('\n').map(function (line) { return d[i18nNorm_(line)] || line; }).join('\n');
      }
    }
  } catch (_) {}
  var n = 0;
  return values ? out.replace(/\{\}/g, function () { return n < values.length ? String(values[n++]) : ''; }) : out;
}

/** The code if it is active; if not, the default language. */
function i18nLang_(code) {
  var active = i18nActive_();
  code = String(code || '').toLowerCase();
  var hit = active.filter(function (l) { return l.code === code; })[0] || active.filter(function (l) { return l.def; })[0];
  return hit.code;
}

// ---------- Panel ----------

/** Texts written by admins in the sheets (products, pages…), one entry per line. */
function i18nContent_() {
  var seen = {}, out = [];
  var skip = /(^id$|id$|url|image|logo|banner|icon|color|phone|email|whatsapp|telegram|domain|status|stock|price|date|token|attr|font|sku|code|key|slug|type$|kind|estado|orden|maps|mapa|lat|lng|facebook|instagram|youtube|tiktok|twitter|linkedin|bluesky|snapchat|tipografia|telefono|correo|dominio|symbol|pos$)/i;
  var add = function (area, value) {
    String(value).split('\n').forEach(function (line) {
      var key = i18nNorm_(line);
      if (key.length < 2 || key.length > I18N_MAX_ || seen['k' + key]) return;
      if (!/[A-Za-zÀ-ÿ]{2}/.test(key) || /^(https?:|\/|#|data:|<)/.test(key) || /^[a-z0-9_.\-]+$/.test(key) || /^\S+@\S+$/.test(key)) return;
      seen['k' + key] = true;
      out.push({ area: area, text: key });
    });
  };
  var walk = function (area, value, key) {
    if (typeof value === 'string') { if (!skip.test(key)) add(area, value); }
    else if (Array.isArray(value)) value.forEach(function (v) { walk(area, v, typeof v === 'string' ? key : ''); });
    else if (value && typeof value === 'object') Object.keys(value).forEach(function (k) { walk(area, value[k], k); });
  };
  var data = getWebsiteData() || {};
  var names = {
    products: 'Productos', categories: 'Categorías', types: 'Tipos de categorías', infoPages: 'Páginas', faqs: 'Preguntas frecuentes',
    info: 'Datos', accountTypes: 'Datos de cuenta', variantOptions: 'Opciones', site: 'Sitio', carousel: 'Carrusel', features: 'Características',
    programs: 'Programas', schedule: 'Horario', social: 'Redes'
  };
  Object.keys(names).forEach(function (k) { if (data[k]) walk(names[k], data[k], k); });
  if (typeof i18nExtraContent_ === 'function') i18nExtraContent_().forEach(function (e) { add(e.area, e.text); });
  return out;
}

function adminI18nGet_() {
  var builtIn = {}, custom = i18nCustom_();
  I18N_BUILT_IN_.forEach(function (code) { builtIn[code] = { site: i18nBuiltIn_(code, 'site'), admin: i18nBuiltIn_(code, 'admin') }; });
  return { languages: i18nLanguages_(), builtIn: builtIn, custom: custom, content: i18nContent_() };
}

function i18nSaveLanguages_(list) {
  i18nWrite_('Idiomas', I18N_LANG_HEAD_, list.map(function (l) { return [l.code, l.name, l.active ? 'Activo' : 'Inactivo', l.def ? 'Sí' : '']; }));
}

/** Creates or edits a language. */
function adminI18nSaveLanguage_(original, data) {
  data = data || {};
  var code = i18nNorm_(data.code).toLowerCase(), name = i18nNorm_(data.name);
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code)) throw new Error('El código debe ser como es, en, fr o pt-br.');
  if (!name || name.length > 40) throw new Error('Escribe el nombre del idioma (máximo 40 caracteres).');
  if (/^[=+\-@]/.test(name)) throw new Error('El nombre no es válido.');
  return i18nLocked_(function () {
    var list = i18nLanguages_(), item = null;
    if (original) {
      item = list.filter(function (l) { return l.code === original; })[0];
      if (!item) throw new Error('Ese idioma ya no existe.');
      if (code !== original) throw new Error('El código no se puede cambiar.');
    } else {
      if (list.some(function (l) { return l.code === code; })) throw new Error('Ese idioma ya existe.');
      if (list.length >= 20) throw new Error('Puedes tener hasta 20 idiomas.');
      list.push(item = { code: code });
    }
    item.name = name;
    item.active = data.active === true;
    if (data.def === true && item.active) list.forEach(function (l) { l.def = l === item; });
    if (!list.some(function (l) { return l.active; })) throw new Error('Debe quedar al menos un idioma activo.');
    if (!item.active && item.def) throw new Error('Elige otro idioma predeterminado antes de desactivar este.');
    i18nSaveLanguages_(list);
    return 'Idioma guardado.';
  });
}

/** Deletes a language and its translations. */
function adminI18nDeleteLanguage_(code) {
  return i18nLocked_(function () {
    var list = i18nLanguages_(), item = list.filter(function (l) { return l.code === code; })[0];
    if (!item) throw new Error('Ese idioma ya no existe.');
    if (item.def) throw new Error('Elige otro idioma predeterminado antes de borrar este.');
    i18nSaveLanguages_(list.filter(function (l) { return l !== item; }));
    var custom = i18nCustom_();
    delete custom[code];
    i18nSaveTexts_(custom);
    return 'Idioma eliminado.';
  });
}

function i18nSaveTexts_(custom) {
  var rows = [];
  Object.keys(custom).sort().forEach(function (code) {
    Object.keys(custom[code]).forEach(function (key) { rows.push([code, key, custom[code][key]]); });
  });
  i18nWrite_('Traducciones', I18N_TEXT_HEAD_, rows);
  var used = Object.keys(custom).filter(function (code) { return Object.keys(custom[code]).length; });
  PropertiesService.getScriptProperties().setProperty('I18N_CUSTOM', used.join(','));
}

function i18nHoles_(s) { return (String(s).match(/\{[^{}]*\}/g) || []).sort().join(); }

/** Saves one text. An empty translation goes back to the built-in one. */
function adminI18nSaveText_(code, text, value) {
  var key = i18nNorm_(text);
  value = String(value == null ? '' : value).trim();
  if (!key || key.length > I18N_MAX_) throw new Error('El texto original no es válido.');
  if (value.length > I18N_MAX_) throw new Error('Usa como máximo ' + I18N_MAX_ + ' caracteres.');
  if (value && i18nHoles_(value) !== i18nHoles_(key)) throw new Error('Conserva los mismos espacios entre llaves del texto original.');
  return i18nLocked_(function () {
    if (!i18nLanguages_().some(function (l) { return l.code === code; })) throw new Error('Ese idioma ya no existe.');
    var custom = i18nCustom_();
    custom[code] = custom[code] || {};
    if (value) custom[code][key] = value; else delete custom[code][key];
    i18nSaveTexts_(custom);
    return value ? 'Texto guardado.' : 'Se quitó el cambio.';
  });
}

/**
 * Translates with Google the texts that have no translation yet. Called in small groups.
 * @return {{done:Object<string,string>, failed:number}}
 */
function adminI18nAuto_(code, list) {
  if (!Array.isArray(list) || !list.length) throw new Error('No hay textos para traducir.');
  if (code === 'es') throw new Error('El español es el idioma original.');
  if (!i18nLanguages_().some(function (l) { return l.code === code; })) throw new Error('Ese idioma ya no existe.');
  var done = {}, failed = 0, started = Date.now(), lastError = '';
  list.slice(0, 40).forEach(function (text) {
    var key = i18nNorm_(text);
    if (!key || key.length > I18N_MAX_ || Date.now() - started > 120000) { failed++; return; }
    try {
      var out = i18nNorm_(LanguageApp.translate(key, 'es', code)).replace(/\{\s+\}/g, '{}');
      if (out && i18nHoles_(out) === i18nHoles_(key)) done[key] = out; else failed++;
    } catch (e) { failed++; lastError = String(e.message || e); }
  });
  if (!Object.keys(done).length && lastError) throw new Error('Google no pudo traducir: ' + lastError);
  i18nLocked_(function () {
    var custom = i18nCustom_();
    custom[code] = custom[code] || {};
    Object.keys(done).forEach(function (k) { if (!custom[code][k]) custom[code][k] = done[k]; });
    i18nSaveTexts_(custom);
  });
  return { done: done, failed: failed };
}
