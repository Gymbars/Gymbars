/**
 * Repo.gs — Acceso a las pestañas del sistema de gestión (ver Schema.gs).
 *
 * - Lee y escribe por NOMBRE de columna (se pueden reordenar columnas en la hoja).
 * - Usa getValues (valores reales, fechas como Date), no los textos mostrados.
 * - Toda escritura pasa por un bloqueo (LockService) para que dos personas, o
 *   dos escaneos del tablet a la vez, no se pisen ni dupliquen IDs.
 * - Agrega filas (append) o actualiza UNA fila; nunca reescribe la pestaña entera.
 *
 * Las funciones son privadas (terminan en `_`): solo se llaman desde el
 * servidor, nunca desde el navegador (ver Auth.gs / Api.gs).
 */

var GB_TZ = 'America/Guatemala';


// ============================================================
// ===  Utilidades generales  =================================
// ============================================================

/** Profundidad de bloqueo de ESTA ejecución (cada ejecución de Apps Script tiene su propio estado global). */
var GB_LOCK_DEPTH_ = 0;

/**
 * Caché en memoria con vida de UNA sola ejecución (se crea en gbApi / gbScanApi_ / doGet
 * y se borra en finally). Fuera de una petición (p. ej. pruebas unitarias) es null y no
 * cachea nada entre llamadas. Evita releer encabezados, ConfigGym y pestañas repetidas.
 */
var GB_REQ_CACHE_ = null;

function gbWithRequestCache_(fn) {
  if (GB_REQ_CACHE_) return fn();
  GB_REQ_CACHE_ = { ss: null, today: null, sheets: {}, headers: {}, lists: {}, config: null, dataVer: null };
  try {
    return fn();
  } finally {
    GB_REQ_CACHE_ = null;
  }
}

/** Contador local monotónico para asegurar versiones únicas incluso dentro del mismo ms. */
var GB_VER_SEQ_ = 0;

function gbDataVersion_() {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.dataVer) return GB_REQ_CACHE_.dataVer;
  var ver = '1';
  try {
    var cached = CacheService.getScriptCache().get('GB_DATA_VER');
    if (cached) ver = cached;
  } catch (_) {}
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.dataVer = ver;
  return ver;
}

function gbBumpDataVersion_() {
  var next = String(Date.now()) + '_' + (++GB_VER_SEQ_);
  try { CacheService.getScriptCache().put('GB_DATA_VER', next, 21600); } catch (_) {}
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.dataVer = next;
  return next;
}

/** Lee un JSON guardado en CacheService (soporta objetos divididos en fragmentos de 90 KB). */
function gbCacheGetJson_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = cache.get(key);
    if (!raw) return null;
    if (raw.indexOf('__CHUNKS__:') === 0) {
      var n = parseInt(raw.slice(11), 10) || 0;
      if (n <= 0 || n > 12) return null;
      var keys = [];
      for (var i = 0; i < n; i++) keys.push(key + ':' + i);
      var map = typeof cache.getAll === 'function' ? cache.getAll(keys) : null;
      var parts = [];
      for (var j = 0; j < n; j++) {
        var part = map ? map[keys[j]] : cache.get(keys[j]);
        if (part == null) return null;
        parts.push(part);
      }
      raw = parts.join('');
    }
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

/** Guarda un JSON en CacheService dividiéndolo si supera 90 KB (límite de GAS: 100 KB/clave). */
function gbCachePutJson_(key, value, ttlSeconds) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = JSON.stringify(value);
    var ttl = ttlSeconds || 120;
    if (raw.length <= 90000) {
      cache.put(key, raw, ttl);
      return;
    }
    var chunkSize = 90000;
    var n = Math.ceil(raw.length / chunkSize);
    if (n > 12) return;
    var batch = {};
    batch[key] = '__CHUNKS__:' + n;
    for (var i = 0; i < n; i++) {
      batch[key + ':' + i] = raw.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    if (typeof cache.putAll === 'function') cache.putAll(batch, ttl);
    else Object.keys(batch).forEach(function (k) { cache.put(k, batch[k], ttl); });
  } catch (_) {}
}

/**
 * Caché entre peticiones para vistas pesadas del panel, invalidada al instante cuando
 * cualquier tabla cambia (versión en CacheService).
 */
function gbCachedView_(viewKey, ttlSeconds, computeFn) {
  var key = 'GB_V_' + gbDataVersion_() + '_' + viewKey;
  var hit = gbCacheGetJson_(key);
  if (hit !== null) return hit;
  var value = computeFn();
  gbCachePutJson_(key, value, ttlSeconds || 120);
  return value;
}

/** Envuelve un nombre de pestaña para A1 notation de Sheets API v4. */
function gbQuoteRange_(sheetName, rangeSuffix) {
  var escaped = "'" + String(sheetName).replace(/'/g, "''") + "'";
  return rangeSuffix ? escaped + '!' + rangeSuffix : escaped;
}

/**
 * Lee múltiples pestañas en UNA sola llamada HTTP usando el servicio avanzado Sheets v4.
 * Devuelve un mapa { nombrePestaña: matriz2D } o null si Sheets API no está disponible.
 */
function gbSheetsBatchRead_(sheetNames, opts) {
  if (!sheetNames || !sheetNames.length) return {};
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values) return null;
  try {
    var ss = ss_();
    if (!ss || typeof ss.getId !== 'function') return null;
    var ssId = ss.getId();
    if (!ssId) return null;
    opts = opts || {};
    var ranges = sheetNames.map(function (n) { return gbQuoteRange_(n); });
    var resp = Sheets.Spreadsheets.Values.batchGet(ssId, {
      ranges: ranges,
      valueRenderOption: opts.valueRenderOption || 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    });
    var valueRanges = (resp && resp.valueRanges) || [];
    var out = {};
    for (var i = 0; i < sheetNames.length; i++) {
      out[sheetNames[i]] = (valueRanges[i] && valueRanges[i].values) || [];
    }
    return out;
  } catch (_) {
    return null;
  }
}

/**
 * Obtiene existencia y número de filas de datos de varias pestañas en 2 llamadas HTTP
 * (en vez de 2N llamadas secuenciales a SpreadsheetApp). Devuelve null si falla.
 */
function gbSheetsRowCounts_(sheetNames) {
  if (!sheetNames || !sheetNames.length) return {};
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values) return null;
  try {
    var ss = ss_();
    if (!ss || typeof ss.getId !== 'function') return null;
    var ssId = ss.getId();
    if (!ssId) return null;
    var meta = Sheets.Spreadsheets.get(ssId, { fields: 'sheets.properties.title' });
    var existing = {};
    ((meta && meta.sheets) || []).forEach(function (s) {
      if (s && s.properties && s.properties.title) existing[s.properties.title] = true;
    });
    var presentNames = sheetNames.filter(function (n) { return !!existing[n]; });
    var out = {};
    sheetNames.forEach(function (n) { out[n] = { exists: !!existing[n], rows: 0 }; });
    if (!presentNames.length) return out;
    var resp = Sheets.Spreadsheets.Values.batchGet(ssId, {
      ranges: presentNames.map(function (n) { return gbQuoteRange_(n, 'A:A'); }),
      majorDimension: 'COLUMNS',
      valueRenderOption: 'UNFORMATTED_VALUE'
    });
    var valueRanges = (resp && resp.valueRanges) || [];
    for (var i = 0; i < presentNames.length; i++) {
      var col = (valueRanges[i] && valueRanges[i].values && valueRanges[i].values[0]) || [];
      out[presentNames[i]].rows = Math.max(col.length - 1, 0);
    }
    return out;
  } catch (_) {
    return null;
  }
}

/**
 * Precarga varias tablas del esquema en GB_REQ_CACHE_ con UNA sola llamada a Sheets API v4.
 * Si alguna pestaña falta o le faltan columnas opcionales, se omite para que gbList_ haga fallback seguro.
 */
function gbPrefetchTables_(keys) {
  if (!GB_REQ_CACHE_ || !keys || !keys.length) return;
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values) return;
  var schema = gbSchema_();
  var pending = [];
  var seen = {};
  keys.forEach(function (k) {
    if (seen[k] || GB_REQ_CACHE_.lists[k]) return;
    var spec = schema[k];
    if (!spec) return;
    seen[k] = true;
    pending.push({ key: k, spec: spec });
  });
  if (!pending.length) return;

  var batch = gbSheetsBatchRead_(pending.map(function (p) { return p.spec.name; }));
  if (!batch) return;

  pending.forEach(function (item) {
    var spec = item.spec;
    var raw = batch[spec.name];
    if (!raw || !raw.length) return; // pestaña vacía o faltante: que gbList_ haga autoCreate / fallback
    var headerRow = raw[0] || [];
    var map = {};
    headerRow.forEach(function (name, idx) {
      var clean = String(name == null ? '' : name).trim();
      if (clean && map[clean] === undefined) map[clean] = idx;
    });
    for (var h = 0; h < spec.headers.length; h++) {
      if (map[spec.headers[h]] === undefined) return; // falta columna (p.ej. opcional por crear) → fallback
    }
    GB_REQ_CACHE_.headers[spec.name] = map;
    var all = [];
    for (var i = 1; i < raw.length; i++) {
      var row = raw[i] || [];
      var obj = { _row: i + 1 };
      var empty = true;
      for (var c = 0; c < spec.headers.length; c++) {
        var colName = spec.headers[c];
        var v = row[map[colName]];
        obj[colName] = (v === undefined || v === null) ? '' : v;
        if (obj[colName] !== '') empty = false;
      }
      if (!empty) all.push(obj);
    }
    GB_REQ_CACHE_.lists[item.key] = all;
  });
}

function gbInvalidateReqCache_(key) {
  if (!GB_REQ_CACHE_) return;
  if (key) {
    delete GB_REQ_CACHE_.lists[key];
    if (key === 'config') GB_REQ_CACHE_.config = null;
  } else {
    GB_REQ_CACHE_.lists = {};
    GB_REQ_CACHE_.config = null;
  }
}

/**
 * Ejecuta `fn` con el bloqueo del script. Es reentrante: si esta ejecución ya
 * tiene el bloqueo (un servicio que llama a gbAppend_, por ejemplo) simplemente
 * ejecuta `fn`, porque el bloqueo de Apps Script NO es reentrante y se trabaría.
 * Falla con un mensaje claro si otra ejecución tarda demasiado.
 */
function gbWithLock_(fn, timeoutMs) {
  if (GB_LOCK_DEPTH_ > 0) return fn();

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(timeoutMs || 20000);
  } catch (e) {
    throw new Error('El sistema está ocupado con otra operación. Intenta de nuevo en unos segundos.');
  }
  GB_LOCK_DEPTH_ = 1;
  try {
    return fn();
  } finally {
    GB_LOCK_DEPTH_ = 0;
    lock.releaseLock();
  }
}

/** Texto aleatorio hexadecimal no adivinable (hasta 64 caracteres). */
function gbToken_(length) {
  var raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  return raw.substring(0, Math.min(length || 24, raw.length));
}

/** Bytes (con signo, como los devuelve Apps Script) a texto hexadecimal. */
function gbHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

/** SHA-256 en hexadecimal. */
function gbHash_(value) {
  return gbHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value)));
}

/** Comparación en tiempo constante de dos textos. */
function gbSafeEquals_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Convierte a Date: acepta Date, 'yyyy-mm-dd', 'dd/mm/yyyy' y 'yyyy-mm-ddThh:mm…'.
 * Las fechas sin hora quedan a las 12:00 para que ningún cambio de zona horaria
 * mueva el día. Devuelve null si no se puede interpretar.
 */
function gbParseDate_(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  var s = String(value == null ? '' : value).trim();
  if (!s) return null;

  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    var hasTime = m[4] !== undefined;
    return new Date(+m[1], +m[2] - 1, +m[3], hasTime ? +m[4] : 12, hasTime ? +m[5] : 0, hasTime && m[6] ? +m[6] : 0);
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    var hasT = m[4] !== undefined;
    return new Date(+m[3], +m[2] - 1, +m[1], hasT ? +m[4] : 12, hasT ? +m[5] : 0, hasT && m[6] ? +m[6] : 0);
  }
  return null;
}

function gbFmtDate_(value) {
  var d = gbParseDate_(value);
  return d ? Utilities.formatDate(d, GB_TZ, 'yyyy-MM-dd') : '';
}

function gbFmtDateTime_(value) {
  var d = gbParseDate_(value);
  return d ? Utilities.formatDate(d, GB_TZ, "yyyy-MM-dd'T'HH:mm:ss") : '';
}

/** Hoy (yyyy-MM-dd) en la zona horaria del gimnasio. */
function gbToday_() {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.today) return GB_REQ_CACHE_.today;
  var t = Utilities.formatDate(new Date(), GB_TZ, 'yyyy-MM-dd');
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.today = t;
  return t;
}


// ============================================================
// ===  Tablas  ===============================================
// ============================================================

function gbSpec_(key) {
  var spec = gbSchema_()[key];
  if (!spec) throw new Error('Tabla desconocida: ' + key);
  return spec;
}

function gbSheet_(key) {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.sheets[key]) return GB_REQ_CACHE_.sheets[key];
  var spec = gbSpec_(key);
  var sheet = ss_().getSheetByName(spec.name);
  if (!sheet && spec.autoCreate) {
    // Pestañas nuevas (retos, visitantes, productos…): se crean solas la primera vez, sin pasos manuales tras actualizar.
    sheet = gbWithLock_(function () {
      gbSetupOneSheet_(ss_(), spec);
      if (key === 'products' && typeof gbProductSeed_ === 'function') gbSeedIfEmpty_(ss_(), spec, gbProductSeed_());
      return ss_().getSheetByName(spec.name);
    });
  }
  if (!sheet) {
    throw new Error('Falta la pestaña "' + spec.name + '". Ejecuta Gymbars → Crear pestañas faltantes.');
  }
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.sheets[key] = sheet;
  return sheet;
}

/**
 * Lee los encabezados reales de la hoja y los compara con el esquema.
 * @return {Object<string,number>} nombre de columna → índice (0-based)
 */
function gbHeaderMap_(sheet, spec) {
  var cacheKey = spec && spec.name ? spec.name : '';
  if (GB_REQ_CACHE_ && cacheKey && GB_REQ_CACHE_.headers[cacheKey]) {
    return GB_REQ_CACHE_.headers[cacheKey];
  }
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var actual = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  actual.forEach(function (name, index) {
    var clean = String(name == null ? '' : name).trim();
    if (clean && map[clean] === undefined) map[clean] = index;
  });
  spec.headers.forEach(function (name) {
    if (map[name] === undefined && (spec.optional || []).indexOf(name) !== -1) {
      var col = sheet.getLastColumn() + 1;
      if (sheet.getMaxColumns() < col) sheet.insertColumnsAfter(sheet.getMaxColumns(), 1);
      sheet.getRange(1, col).setValue(name);
      map[name] = col - 1;
    }
    if (map[name] === undefined) {
      throw new Error('Falta la columna "' + name + '" en la pestaña "' + spec.name + '".');
    }
  });
  if (GB_REQ_CACHE_ && cacheKey) GB_REQ_CACHE_.headers[cacheKey] = map;
  return map;
}

/**
 * Lee todas las filas de una tabla como objetos { Columna: valor, _row: n }.
 * @param {string} key Clave del esquema (ej. 'members').
 * @param {function(Object):boolean} [filterFn]
 * @return {Object[]}
 */
function gbList_(key, filterFn) {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.lists[key]) {
    var cached = GB_REQ_CACHE_.lists[key];
    return filterFn ? cached.filter(filterFn) : cached.slice();
  }
  var spec = gbSpec_(key);
  var sheet = gbSheet_(key);
  var map = gbHeaderMap_(sheet, spec);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    if (GB_REQ_CACHE_) GB_REQ_CACHE_.lists[key] = [];
    return [];
  }

  var lastCol = Math.max.apply(null, spec.headers.map(function (h) { return map[h]; })) + 1;
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var all = [];
  values.forEach(function (row, i) {
    var obj = { _row: i + 2 };
    var empty = true;
    spec.headers.forEach(function (h) {
      var v = row[map[h]];
      obj[h] = v === undefined ? '' : v;
      if (obj[h] !== '' && obj[h] !== null) empty = false;
    });
    if (empty) return;
    all.push(obj);
  });
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.lists[key] = all;
  return filterFn ? all.filter(filterFn) : all.slice();
}

/**
 * Como gbList_ pero lee solo las últimas `count` filas (tablas que crecen sin parar,
 * como Asistencia): una lectura corta en vez de miles de filas en cada escaneo.
 */
function gbListTail_(key, count, filterFn) {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.lists[key]) {
    var cached = GB_REQ_CACHE_.lists[key];
    var tail = cached.length > count ? cached.slice(cached.length - count) : cached.slice();
    return filterFn ? tail.filter(filterFn) : tail;
  }
  var tailKey = key + ':tail:' + count;
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.lists[tailKey]) {
    var cachedTail = GB_REQ_CACHE_.lists[tailKey];
    return filterFn ? cachedTail.filter(filterFn) : cachedTail.slice();
  }
  var spec = gbSpec_(key);
  var sheet = gbSheet_(key);
  var map = gbHeaderMap_(sheet, spec);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    if (GB_REQ_CACHE_) GB_REQ_CACHE_.lists[tailKey] = [];
    return [];
  }

  var first = Math.max(2, lastRow - count + 1);
  var lastCol = Math.max.apply(null, spec.headers.map(function (h) { return map[h]; })) + 1;
  var values = sheet.getRange(first, 1, lastRow - first + 1, lastCol).getValues();
  var all = [];
  values.forEach(function (row, i) {
    var obj = { _row: first + i };
    var empty = true;
    spec.headers.forEach(function (h) {
      var v = row[map[h]];
      obj[h] = v === undefined ? '' : v;
      if (obj[h] !== '' && obj[h] !== null) empty = false;
    });
    if (empty) return;
    all.push(obj);
  });
  if (GB_REQ_CACHE_) {
    GB_REQ_CACHE_.lists[tailKey] = all;
    if (first === 2) GB_REQ_CACHE_.lists[key] = all;
  }
  return filterFn ? all.filter(filterFn) : all.slice();
}

/** Primera fila cuyo `field` es igual a `value` (comparación como texto, sin espacios). */
function gbFind_(key, field, value) {
  var target = String(value == null ? '' : value).trim();
  if (!target) return null;
  var found = gbList_(key, function (o) { return String(o[field]).trim() === target; });
  return found.length ? found[0] : null;
}

/** Siguiente ID legible (GB-0001…) según los existentes. */
function gbNextId_(spec, rows) {
  var info = spec.id;
  var max = 0;
  var re = new RegExp('^' + info.prefix.replace(/[-]/g, '\\-') + '(\\d+)$');
  rows.forEach(function (r) {
    var m = String(r[info.field]).match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  var n = String(max + 1);
  while (n.length < info.pad) n = '0' + n;
  return info.prefix + n;
}

/** Fila (array) en el orden real de columnas de la hoja. */
function gbRowArray_(spec, map, width, obj) {
  var arr = [];
  for (var i = 0; i < width; i++) arr.push('');
  spec.headers.forEach(function (h) {
    var v = obj[h];
    arr[map[h]] = (v === undefined || v === null) ? '' : v;
  });
  return arr;
}

/** Siguiente ID legible leyendo solo la columna de ID (en vez de toda la hoja). */
function gbNextIdFromSheet_(key, sheet, spec, map, lastRow) {
  var info = spec.id;
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.lists[key]) {
    return gbNextId_(spec, GB_REQ_CACHE_.lists[key]);
  }
  if (lastRow < 2) return gbNextId_(spec, []);
  var col = map[info.field] + 1;
  var vals = sheet.getRange(2, col, lastRow - 1, 1).getValues();
  var max = 0;
  var re = new RegExp('^' + info.prefix.replace(/[-]/g, '\\-') + '(\\d+)$');
  for (var i = 0; i < vals.length; i++) {
    var m = String(vals[i][0] == null ? '' : vals[i][0]).match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  var n = String(max + 1);
  while (n.length < info.pad) n = '0' + n;
  return info.prefix + n;
}

function gbInvalidateTableLists_(key) {
  gbBumpDataVersion_();
  if (!GB_REQ_CACHE_) return;
  delete GB_REQ_CACHE_.lists[key];
  var prefix = key + ':tail:';
  Object.keys(GB_REQ_CACHE_.lists).forEach(function (k) {
    if (k.indexOf(prefix) === 0) delete GB_REQ_CACHE_.lists[k];
  });
  if (key === 'config') GB_REQ_CACHE_.config = null;
}

/**
 * Agrega una fila. Genera el ID si la tabla tiene y no se indicó.
 * @return {Object} La fila guardada (con su ID y `_row`).
 */
function gbAppend_(key, obj) {
  var spec = gbSpec_(key);
  return gbWithLock_(function () {
    var sheet = gbSheet_(key);
    var map = gbHeaderMap_(sheet, spec);
    var record = {};
    spec.headers.forEach(function (h) { record[h] = obj[h]; });

    var lastRow = sheet.getLastRow();
    if (spec.id && !String(record[spec.id.field] == null ? '' : record[spec.id.field]).trim()) {
      record[spec.id.field] = gbNextIdFromSheet_(key, sheet, spec, map, lastRow);
    }

    var width = Math.max(sheet.getLastColumn(), spec.headers.length);
    var row = Math.max(lastRow, 1) + 1;
    gbEnsureRows_(sheet, spec, row);   // una hoja nueva solo tiene 1000 filas
    sheet.getRange(row, 1, 1, width).setValues([gbRowArray_(spec, map, width, record)]);
    record._row = row;
    gbInvalidateTableLists_(key);
    return record;
  });
}

/**
 * Agrega muchas filas de una vez (una sola lectura y una sola escritura).
 * Para cargas grandes; gbAppend_ lee la tabla en cada fila y sería lento.
 * @return {Object[]} Las filas guardadas, con sus IDs.
 */
function gbBulkAppend_(key, objs) {
  var spec = gbSpec_(key);
  if (!objs.length) return [];
  return gbWithLock_(function () {
    var sheet = gbSheet_(key);
    var map = gbHeaderMap_(sheet, spec);
    var width = Math.max(sheet.getLastColumn(), spec.headers.length);
    var lastRow = sheet.getLastRow();
    var firstRow = Math.max(lastRow, 1) + 1;

    var nextNum = 0;
    if (spec.id) {
      var firstId = gbNextIdFromSheet_(key, sheet, spec, map, lastRow);
      nextNum = parseInt(firstId.slice(spec.id.prefix.length), 10) || 1;
    }
    var saved = objs.map(function (obj) {
      var record = {};
      spec.headers.forEach(function (h) { record[h] = obj[h]; });
      if (spec.id && !String(record[spec.id.field] == null ? '' : record[spec.id.field]).trim()) {
        var n = String(nextNum++);
        while (n.length < spec.id.pad) n = '0' + n;
        record[spec.id.field] = spec.id.prefix + n;
      } else if (spec.id) {
        var m = String(record[spec.id.field]).match(/(\d+)$/);
        if (m) nextNum = Math.max(nextNum, parseInt(m[1], 10) + 1);
      }
      return record;
    });

    gbEnsureRows_(sheet, spec, firstRow + saved.length - 1);
    sheet.getRange(firstRow, 1, saved.length, width).setValues(saved.map(function (r) { return gbRowArray_(spec, map, width, r); }));
    saved.forEach(function (r, i) { r._row = firstRow + i; });
    gbInvalidateTableLists_(key);
    return saved;
  });
}

/**
 * Actualiza campos de una fila identificada por su ID (o por número de fila).
 * Agrupa múltiples celdas en una sola escritura (setValues) cuando conviene.
 * @return {Object|null} La fila actualizada, o null si no existe.
 */
function gbUpdate_(key, id, patch) {
  var spec = gbSpec_(key);
  if (!spec.id) throw new Error('La tabla ' + spec.name + ' no tiene ID.');
  return gbWithLock_(function () {
    var current = gbFind_(key, spec.id.field, id);
    if (!current) return null;

    var sheet = gbSheet_(key);
    var map = gbHeaderMap_(sheet, spec);
    var fields = Object.keys(patch).filter(function (field) {
      return field !== spec.id.field && spec.headers.indexOf(field) !== -1;
    });
    if (!fields.length) return current;

    if (fields.length <= 2) {
      fields.forEach(function (field) {
        var v = patch[field] === undefined || patch[field] === null ? '' : patch[field];
        sheet.getRange(current._row, map[field] + 1).setValue(v);
        current[field] = v;
      });
    } else {
      var minCol = Infinity, maxCol = -1;
      fields.forEach(function (field) {
        var c = map[field];
        if (c < minCol) minCol = c;
        if (c > maxCol) maxCol = c;
      });
      var span = maxCol - minCol + 1;
      var range = sheet.getRange(current._row, minCol + 1, 1, span);
      var rowVals = range.getValues()[0];
      fields.forEach(function (field) {
        var v = patch[field] === undefined || patch[field] === null ? '' : patch[field];
        rowVals[map[field] - minCol] = v;
        current[field] = v;
      });
      range.setValues([rowVals]);
    }
    gbInvalidateTableLists_(key);
    return current;
  });
}

/**
 * Actualiza un mismo campo en varias filas identificadas por ID en una sola lectura y escritura de columna.
 * @return {number} Filas actualizadas.
 */
function gbBatchUpdateField_(key, ids, field, value) {
  var spec = gbSpec_(key);
  if (!spec.id || spec.headers.indexOf(field) === -1) throw new Error('Campo o tabla no válidos.');
  var wanted = {};
  (ids || []).forEach(function (id) {
    var s = String(id == null ? '' : id).trim();
    if (s) wanted[s] = true;
  });
  if (!Object.keys(wanted).length) return 0;

  return gbWithLock_(function () {
    var sheet = gbSheet_(key);
    var map = gbHeaderMap_(sheet, spec);
    var rows = gbList_(key);
    var matchedRows = [];
    rows.forEach(function (r) {
      if (wanted[String(r[spec.id.field]).trim()]) matchedRows.push(r._row);
    });
    if (!matchedRows.length) return 0;

    var col = map[field] + 1;
    var v = value === undefined || value === null ? '' : value;
    if (matchedRows.length <= 2) {
      matchedRows.forEach(function (rNum) { sheet.getRange(rNum, col).setValue(v); });
    } else {
      var minRow = Math.min.apply(null, matchedRows);
      var maxRow = Math.max.apply(null, matchedRows);
      var range = sheet.getRange(minRow, col, maxRow - minRow + 1, 1);
      var vals = range.getValues();
      matchedRows.forEach(function (rNum) { vals[rNum - minRow][0] = v; });
      range.setValues(vals);
    }
    gbInvalidateTableLists_(key);
    return matchedRows.length;
  });
}

/** Borra la fila con ese ID. Devuelve true si existía. */
function gbRemove_(key, id) {
  var spec = gbSpec_(key);
  return gbWithLock_(function () {
    var current = gbFind_(key, spec.id.field, id);
    if (!current) return false;
    gbSheet_(key).deleteRow(current._row);
    gbInvalidateTableLists_(key);
    return true;
  });
}


/**
 * Borra todas las filas de una tabla cuyo `field` sea igual a `value`.
 * @return {number} Filas borradas.
 */
function gbRemoveWhere_(key, field, value) {
  return gbWithLock_(function () {
    var rows = gbList_(key, function (o) { return String(o[field]).trim() === String(value).trim(); });
    if (!rows.length) return 0;
    var sheet = gbSheet_(key);
    rows.map(function (r) { return r._row; })
      .sort(function (a, b) { return b - a; })        // de abajo hacia arriba
      .forEach(function (row) { sheet.deleteRow(row); });
    gbInvalidateTableLists_(key);
    return rows.length;
  });
}


/**
 * ID de una carpeta o archivo de Drive a partir de un enlace o del ID mismo.
 *   https://drive.google.com/drive/folders/122q4COt…?usp=sharing  →  122q4COt…
 * @return {string} '' si no se reconoce.
 */
function gbDriveId_(text) {
  var t = String(text == null ? '' : text).trim();
  var m = t.match(/\/(?:folders|d)\/([A-Za-z0-9_-]{10,})/) || t.match(/[?&]id=([A-Za-z0-9_-]{10,})/) || t.match(/^([A-Za-z0-9_-]{10,})$/);
  return m ? m[1] : '';
}

// ============================================================
// ===  Configuración (pestaña ConfigGym)  ====================
// ============================================================

/** Todo ConfigGym como objeto { clave: valor } (caché 60 s + memo por ejecución). */
function gbConfig_() {
  if (GB_REQ_CACHE_ && GB_REQ_CACHE_.config) return GB_REQ_CACHE_.config;
  var cache = CacheService.getScriptCache();
  var cached = cache.get('GB_CONFIG');
  if (cached) {
    try {
      var parsed = JSON.parse(cached);
      if (GB_REQ_CACHE_) GB_REQ_CACHE_.config = parsed;
      return parsed;
    } catch (_) {}
  }
  var config = {};
  gbSeedDefaultsInto_(config);
  try {
    gbList_('config').forEach(function (row) {
      var k = String(row.Clave).trim();
      if (!k) return;
      // Sheets convierte '2026-12-03' en fecha: String(Date) no se puede volver a leer.
      config[k] = row.Valor instanceof Date ? gbFmtDate_(row.Valor) : String(row.Valor == null ? '' : row.Valor).trim();
    });
  } catch (_) { /* sin pestaña todavía: valores por defecto */ }
  cache.put('GB_CONFIG', JSON.stringify(config), 60);
  if (GB_REQ_CACHE_) GB_REQ_CACHE_.config = config;
  return config;
}

function gbSeedDefaultsInto_(config) {
  gbConfigSeed_().forEach(function (pair) { config[pair[0]] = pair[1]; });
}

function gbConfigGet_(key, fallback) {
  var v = gbConfig_()[key];
  return (v === undefined || v === '') ? fallback : v;
}

function gbConfigNumber_(key, fallback) {
  var n = parseFloat(gbConfigGet_(key, ''));
  return isNaN(n) ? fallback : n;
}

function gbConfigFlag_(key) {
  return /^(si|sí|yes|true|1)$/i.test(String(gbConfigGet_(key, 'NO')).trim());
}

/** Guarda un valor de configuración (crea la fila si no existe). */
function gbConfigSet_(key, value) {
  gbConfigSetMany_([[key, value]]);
}

/** Guarda varios pares [clave, valor] en ConfigGym dentro de un solo bloqueo. */
function gbConfigSetMany_(pairs) {
  if (!pairs || !pairs.length) return;
  gbWithLock_(function () {
    var sheet = gbSheet_('config');
    var existing = gbList_('config');
    var rowByKey = {};
    existing.forEach(function (r) {
      var k = String(r.Clave).trim();
      if (k) rowByKey[k] = r._row;
    });
    var toAppend = [];
    pairs.forEach(function (pair) {
      var cleanKey = String(pair[0]).trim();
      var value = pair[1];
      if (!cleanKey) return;
      if (rowByKey[cleanKey]) {
        sheet.getRange(rowByKey[cleanKey], 2).setValue(value);
      } else {
        toAppend.push([cleanKey, value]);
        rowByKey[cleanKey] = -1;
      }
    });
    if (toAppend.length) {
      var firstRow = Math.max(sheet.getLastRow(), 1) + 1;
      gbEnsureRows_(sheet, gbSpec_('config'), firstRow + toAppend.length - 1);
      sheet.getRange(firstRow, 1, toAppend.length, 2).setValues(toAppend);
    }
    gbInvalidateTableLists_('config');
  });
  CacheService.getScriptCache().remove('GB_CONFIG');
}
