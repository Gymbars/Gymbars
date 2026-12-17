/**
 * Auth.gs — Autenticación y roles del panel (verificación SIEMPRE en el servidor).
 *
 * Problema que resuelve: el Web App se ejecuta como el propietario y es público,
 * así que cualquiera que abra el sitio puede llamar funciones globales con
 * `google.script.run`. Por eso:
 *
 *   1. Todo lo sensible vive en funciones privadas (terminan en `_`), que el
 *      navegador no puede invocar.
 *   2. La única puerta es `gbApi(token, acción, args)` (Api.gs), que valida la
 *      sesión y el rol en cada llamada.
 *
 * Roles (pestaña "Usuarios": Email | Rol | Activo):
 *   Admin          Todo: sitio web, miembros, pagos, mensajes, dispositivos, usuarios.
 *   Coach          Miembros, medidas, evaluaciones, asistencia, mensajes, progreso, finanzas.
 *   Personalizado  Un nivel por sección (ver, editar, completo), guardado en la propiedad
 *                  del script GB_TEAM_PERMS (no en la hoja: quien edite la hoja no puede darse más permisos).
 *
 * Admin y Coach son plantillas de permisos que dan exactamente el acceso de siempre
 * (gbPresetPerms_). Cada acción del panel declara la sección y el nivel que necesita
 * (gbActionPerms_ en Api.gs). El equipo se administra desde Sistema → Equipo.
 *
 * El propietario de la hoja siempre es Admin. Mientras la pestaña "Usuarios" no
 * tenga filas activas, los editores de la hoja son Admin (compatibilidad con el
 * comportamiento anterior). Los LECTORES de la hoja ya no tienen acceso.
 */

var GB_ROLES = { ADMIN: 'Admin', COACH: 'Coach', CUSTOM: 'Personalizado' };

/** Secciones con permiso propio (las pestañas del sitio web comparten «sitio»). */
var GB_PERM_KEYS = ['progreso', 'miembros', 'asistencia', 'mensajes', 'retos', 'finanzas', 'ajustes', 'sitio', 'idiomas', 'sistema'];
/** none: oculta · view: consultar · edit: crear y modificar · full: también borrar y acciones masivas. */
var GB_PERM_LEVELS = ['none', 'view', 'edit', 'full'];
var GB_TEAM_PERMS_PROP = 'GB_TEAM_PERMS';

/** Prefijo de las sesiones guardadas en Script Properties. */
var GB_SESSION_PREFIX = 'CP_SESSION_';

/**
 * Entorno de este proyecto: 'staging' (pruebas) o 'produccion'.
 * Se lee de la propiedad del script GB_ENV; sin ella es producción. Es una propiedad (no una
 * celda de la hoja) para que una COPIA de la hoja no herede el entorno por error.
 */
function gbEnvironment_() {
  var value = '';
  try { value = String(PropertiesService.getScriptProperties().getProperty('GB_ENV') || '').trim().toLowerCase(); } catch (_) {}
  return value === 'staging' ? 'staging' : 'produccion';
}

/** Contexto de la llamada en curso (lo fija gbApi). Solo lectura para handlers. */
var GB_CTX_ = null;

function gbCtx_() {
  return GB_CTX_ || { email: '', role: '' };
}

/** Escribe una advertencia en Bitácora como máximo una vez por hora. */
function gbWarnOnce_(key, message) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get('GB_WARN_' + key)) return;
    cache.put('GB_WARN_' + key, '1', 3600);
    log_('seguridad', 'WARN', message);
  } catch (_) {}
}


// ============================================================
// ===  Roles  ================================================
// ============================================================

function gbNormEmail_(email) {
  return String(email == null ? '' : email).trim().toLowerCase();
}

function gbNormRole_(value) {
  var v = String(value == null ? '' : value).trim().toLowerCase();
  if (v === 'admin' || v === 'administrador') return GB_ROLES.ADMIN;
  if (v === 'coach' || v === 'entrenador') return GB_ROLES.COACH;
  if (v === 'personalizado' || v === 'custom') return GB_ROLES.CUSTOM;
  return '';
}

/** Filas de la pestaña "Usuarios" ([] si no existe o está vacía). */
function gbUsuarios_() {
  var sheet = ss_().getSheetByName('Usuarios');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
  var out = [];
  values.forEach(function (row) {
    var email = gbNormEmail_(row[0]);
    if (!email) return;
    var activeText = String(row[2] == null ? '' : row[2]).trim().toLowerCase();
    var active = !(activeText === 'no' || activeText === 'false' || activeText === '0' || activeText === 'inactivo');
    out.push({ email: email, role: gbNormRole_(row[1]), active: active });
  });
  return out;
}

/**
 * Rol de un correo ('Admin', 'Coach' o '' si no tiene acceso).
 * Resultado en caché 5 min para no consultar permisos de Drive en cada llamada.
 */
function gbResolveRole_(email) {
  email = gbNormEmail_(email);
  if (!email) return '';

  var cache = CacheService.getScriptCache();
  var key = gbRoleCacheKey_(email);
  var cached = cache.get(key);
  if (cached !== null) return cached === '-' ? '' : cached;

  var role = gbResolveRoleUncached_(email);
  cache.put(key, role || '-', 300);
  return role;
}

function gbRoleCacheKey_(email) {
  return 'GB_ROLE_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, gbNormEmail_(email))).substring(0, 24);
}

function gbResolveRoleUncached_(email) {
  var ss = ss_();

  // 1. Propietario de la hoja: siempre Admin.
  try {
    var owner = ss.getOwner();
    if (owner && gbNormEmail_(owner.getEmail()) === email) return GB_ROLES.ADMIN;
  } catch (e1) {
    log_('auth', 'WARN', 'getOwner: ' + e1);
  }

  // 2. Lista de usuarios autorizados.
  var rows = gbUsuarios_();
  var activeRows = rows.filter(function (r) { return r.active && r.role; });
  for (var i = 0; i < activeRows.length; i++) {
    if (activeRows[i].email === email) return activeRows[i].role;
  }
  if (activeRows.length) return ''; // hay lista: lo que no esté en ella no entra

  // 3. Sin lista todavía: los editores de la hoja son Admin (no los lectores).
  try {
    var editors = ss.getEditors();
    for (var j = 0; j < editors.length; j++) {
      if (gbNormEmail_(editors[j].getEmail()) === email) return GB_ROLES.ADMIN;
    }
  } catch (e2) {
    log_('auth', 'WARN', 'getEditors: ' + e2);
  }
  return '';
}


// ============================================================
// ===  Permisos por sección  =================================
// ============================================================

/** Permisos de Admin y Coach: exactamente el acceso que tenían antes de los permisos por sección. */
function gbPresetPerms_(role) {
  var tabs = {};
  GB_PERM_KEYS.forEach(function (k) { tabs[k] = 'none'; });
  if (role === GB_ROLES.ADMIN) {
    GB_PERM_KEYS.forEach(function (k) { tabs[k] = 'full'; });
    return { tabs: tabs, secrets: true, team: true };
  }
  if (role === GB_ROLES.COACH) {
    ['progreso', 'miembros', 'asistencia', 'mensajes', 'retos'].forEach(function (k) { tabs[k] = 'edit'; });
    tabs.finanzas = 'full'; // hoy un Coach registra y borra ventas, gastos y productos
    return { tabs: tabs, secrets: false, team: false };
  }
  return null;
}

/** Permisos limpios: lo desconocido queda sin acceso. */
function gbNormPerms_(p) {
  p = p || {};
  var src = p.tabs && typeof p.tabs === 'object' ? p.tabs : {};
  var tabs = {};
  GB_PERM_KEYS.forEach(function (k) {
    var level = String(src[k] || 'none');
    tabs[k] = GB_PERM_LEVELS.indexOf(level) === -1 ? 'none' : level;
  });
  return { tabs: tabs, secrets: p.secrets === true, team: p.team === true };
}

/** Permisos personalizados guardados ({correo: permisos}); null si el valor está dañado. */
function gbCustomPermsAll_() {
  var raw = '';
  try { raw = String(PropertiesService.getScriptProperties().getProperty(GB_TEAM_PERMS_PROP) || ''); } catch (_) {}
  if (!raw) return {};
  try {
    var data = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (e) {
    gbWarnOnce_('team-perms', 'GB_TEAM_PERMS no es JSON válido: los usuarios «Personalizado» no tienen acceso hasta guardar el equipo de nuevo.');
    return null;
  }
}

/** Permisos de un correo según su rol (null = sin acceso). */
function gbPermsFor_(email, role) {
  if (role === GB_ROLES.ADMIN || role === GB_ROLES.COACH) return gbPresetPerms_(role);
  if (role === GB_ROLES.CUSTOM) {
    var all = gbCustomPermsAll_();
    var mine = all && all[gbNormEmail_(email)];
    return mine ? gbNormPerms_(mine) : null;
  }
  return null;
}

function gbLevelRank_(level) {
  var i = GB_PERM_LEVELS.indexOf(String(level || 'none'));
  return i < 0 ? 0 : i;
}

/**
 * ¿Alcanzan los permisos para `spec`?
 *   'seccion:nivel' · [varias, basta una] · 'any' (cualquier usuario del panel) · 'secrets' · 'team' · 'owner'
 */
function gbPermAllows_(perms, spec) {
  if (!perms) return false;
  if (Array.isArray(spec)) return spec.some(function (s) { return gbPermAllows_(perms, s); });
  spec = String(spec || 'owner');
  if (spec === 'any') return true;
  if (spec === 'owner') return false;
  if (spec === 'secrets') return !!perms.secrets;
  if (spec === 'team') return !!perms.team;
  var parts = spec.split(':');
  var need = gbLevelRank_(parts[1]);
  return need > 0 && gbLevelRank_(perms.tabs && perms.tabs[parts[0]]) >= need;
}

/** Lanza PERM: si la acción no está permitida. Una acción sin permiso declarado no la puede usar nadie. */
function gbAssertAllowed_(perms, action, role) {
  var map = gbActionPerms_();
  var spec = Object.prototype.hasOwnProperty.call(map, action) ? map[action] : 'owner';
  if (!gbPermAllows_(perms, spec)) {
    throw new Error('PERM: Tu rol (' + (role || 'sin rol') + ') no tiene permiso para esta acción.');
  }
}


// ============================================================
// ===  Equipo (Sistema → Equipo)  ============================
// ============================================================

/** Personas de la pestaña "Usuarios" con sus permisos. */
function gbTeamGet_() {
  var custom = gbCustomPermsAll_() || {};
  var members = gbUsuarios_().map(function (r) {
    var perms = r.role === GB_ROLES.CUSTOM ? gbNormPerms_(custom[r.email]) : (gbPresetPerms_(r.role) || gbNormPerms_(null));
    return { email: r.email, role: r.role || '', active: r.active, tabs: perms.tabs, secrets: perms.secrets, team: perms.team };
  });
  return { ok: true, members: members, keys: GB_PERM_KEYS, levels: GB_PERM_LEVELS, presets: {
    Admin: gbPresetPerms_(GB_ROLES.ADMIN), Coach: gbPresetPerms_(GB_ROLES.COACH) }, me: gbCtx_().email || '' };
}

/**
 * Reemplaza el equipo: escribe Email | Rol | Activo en "Usuarios" y los permisos personalizados en
 * GB_TEAM_PERMS. No deja que quien guarda se quite a sí mismo el permiso de Equipo (salvo el propietario).
 */
function gbTeamSave_(members) {
  if (!Array.isArray(members)) throw new Error('Lista de equipo no válida.');
  if (members.length > 100) throw new Error('El equipo admite como máximo 100 personas.');
  var seen = {};
  var custom = {};
  var rows = [];
  var clean = [];
  members.forEach(function (m) {
    m = m || {};
    var email = gbNormEmail_(m.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Correo no válido: ' + String(m.email || '').substring(0, 80));
    if (seen[email]) return;
    seen[email] = true;
    var role = gbNormRole_(m.role);
    if (!role) throw new Error('Rol no válido para ' + email + '.');
    var active = m.active !== false;
    if (role === GB_ROLES.CUSTOM) custom[email] = gbNormPerms_(m);
    rows.push([email, role, active ? 'Sí' : 'No']);
    clean.push({ email: email, role: role, active: active });
  });

  var me = gbNormEmail_(gbCtx_().email);
  var isOwner = false;
  try { var owner = ss_().getOwner(); isOwner = !!owner && gbNormEmail_(owner.getEmail()) === me; } catch (_) {}
  if (!isOwner) {
    var mine = clean.filter(function (c) { return c.email === me && c.active; })[0];
    var minePerms = mine ? (mine.role === GB_ROLES.CUSTOM ? custom[me] : gbPresetPerms_(mine.role)) : null;
    if (!minePerms || !minePerms.team) {
      throw new Error('No puedes quitarte a ti mismo el permiso de Equipo. Pídeselo al propietario de la hoja.');
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var before = gbUsuarios_().map(function (r) { return r.email; });
  try {
    var ss = ss_();
    var sheet = ss.getSheetByName('Usuarios') || ss.insertSheet('Usuarios');
    if (sheet.getLastRow() < 1) sheet.getRange(1, 1, 1, 3).setValues([['Email', 'Rol', 'Activo']]);
    if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).clearContent();
    if (rows.length) sheet.getRange(2, 1, rows.length, 3).setValues(rows);
    PropertiesService.getScriptProperties().setProperty(GB_TEAM_PERMS_PROP, JSON.stringify(custom));
  } finally {
    lock.releaseLock();
  }
  // Los roles se guardan 5 min en caché: se borran para que el cambio aplique ya.
  try {
    var cache = CacheService.getScriptCache();
    before.concat(clean.map(function (c) { return c.email; })).forEach(function (e) { cache.remove(gbRoleCacheKey_(e)); });
  } catch (_) {}
  try {
    log_('equipo', 'INFO', 'Equipo actualizado por ' + (me || 'propietario') + ': ' + rows.length + ' persona(s).');
  } catch (_) {}
  return gbTeamGet_();
}


// ============================================================
// ===  Sesión  ===============================================
// ============================================================

/** Clave corta en CacheService para una sesión (evita leer PropertiesService en cada gbApi). */
function gbSessionCacheKey_(token) {
  return 'GB_SESS_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token))).substring(0, 24);
}

/**
 * Valida al usuario de la llamada actual.
 *
 * @param {string} [token] Token de sesión (Google Sign-In).
 * @return {{ok:boolean, email?:string, role?:string, perms?:Object, method?:string,
 *           needLogin?:boolean, unauthorized?:boolean, error?:string}}
 */
function gbAuth_(token) {
  var a = gbAuthRole_(token);
  if (!a.ok) return a;
  a.perms = gbPermsFor_(a.email, a.role);
  if (!a.perms) {
    return { ok: false, unauthorized: true, email: a.email,
      error: 'La cuenta ' + a.email + ' no tiene permisos asignados. Pide al administrador que los revise en Sistema → Equipo.' };
  }
  return a;
}

/** Correo y rol de la llamada actual (sin permisos). */
function gbAuthRole_(token) {
  // 1. Usuario activo de Google (diálogo dentro de la hoja o mismo dominio).
  try {
    var activeEmail = gbNormEmail_(Session.getActiveUser().getEmail());
    if (activeEmail) {
      var activeRole = gbResolveRole_(activeEmail);
      if (activeRole) return { ok: true, email: activeEmail, role: activeRole, method: 'activeUser' };
    }
  } catch (_) {}

  // 2. Token de sesión.
  token = String(token || '');
  if (!token) {
    return { ok: false, needLogin: true, error: 'Inicia sesión con tu cuenta de Google.' };
  }
  if (!/^[A-Za-z0-9-]{20,64}$/.test(token)) {
    return { ok: false, needLogin: true, error: 'Sesión no válida. Inicia sesión con Google.' };
  }

  var cache = null;
  var cacheKey = '';
  var raw = null;
  var fromCache = false;
  try {
    cache = CacheService.getScriptCache();
    cacheKey = gbSessionCacheKey_(token);
    raw = cache.get(cacheKey);
    if (raw) fromCache = true;
  } catch (_) {}

  var props = null;
  if (!raw) {
    props = PropertiesService.getScriptProperties();
    raw = props.getProperty(GB_SESSION_PREFIX + token);
    if (!raw) {
      return { ok: false, needLogin: true, error: 'Sesión expirada o no válida. Inicia sesión con Google.' };
    }
  }

  var session;
  try { session = JSON.parse(raw); } catch (_) {
    if (fromCache && cache && cacheKey) { try { cache.remove(cacheKey); } catch (__) {} }
    return { ok: false, needLogin: true, error: 'Error al validar la sesión.' };
  }

  if (!session || Date.now() > Number(session.expiry)) {
    (props || PropertiesService.getScriptProperties()).deleteProperty(GB_SESSION_PREFIX + token);
    if (cache && cacheKey) { try { cache.remove(cacheKey); } catch (_) {} }
    return { ok: false, needLogin: true, error: 'Sesión expirada.' };
  }

  if (!fromCache && cache && cacheKey) {
    try {
      var ttl = Math.min(300, Math.max(10, Math.floor((Number(session.expiry) - Date.now()) / 1000)));
      cache.put(cacheKey, raw, ttl);
    } catch (_) {}
  }

  var email = gbNormEmail_(session.email);
  var role = gbResolveRole_(email);
  if (!role) {
    return {
      ok: false,
      unauthorized: true,
      email: email,
      error: 'La cuenta ' + email + ' no tiene acceso al panel. Pide al administrador que la agregue en la pestaña "Usuarios".'
    };
  }
  return { ok: true, email: email, role: role, method: 'session' };
}

/** Borra las sesiones vencidas (se llama al iniciar sesión). */
function gbPurgeSessions_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties();
    var now = Date.now();
    Object.keys(all).forEach(function (key) {
      if (key.indexOf(GB_SESSION_PREFIX) !== 0) return;
      try {
        var s = JSON.parse(all[key]);
        if (!s || now > Number(s.expiry)) props.deleteProperty(key);
      } catch (_) {
        props.deleteProperty(key);
      }
    });
  } catch (e) {
    log_('auth', 'WARN', 'purge sesiones: ' + e);
  }
}

/**
 * Usada por el panel al abrirse para saber si hay acceso (no revela datos).
 * Devuelve el mismo formato que antes y agrega el rol.
 * Si se pasa `opts.bootTab` (solo desde ConfigPanel.html) y la sesión es válida,
 * devuelve también los datos iniciales de esa pestaña en la MISMA llamada RPC.
 *
 * @param {string} [token]
 * @param {{bootTab?:string}} [opts]
 * @return {Object}
 */
function cpVerifyAdminAccess(token, opts) {
  var runner = function () {
    var a = gbAuth_(token);
    if (a.ok) {
      var res = { success: true, authorized: true, email: a.email, role: a.role, perms: a.perms, method: a.method, entorno: gbEnvironment_(), adminUrl: gbAdminUrl_() };
      if (opts && typeof opts === 'object' && opts.bootTab) {
        res.boot = gbBuildBootPayload_(a, String(opts.bootTab));
      }
      return res;
    }
    if (a.unauthorized) {
      return { success: true, authorized: false, unauthorized: true, email: a.email, error: a.error };
    }
    return { success: true, authorized: false, needLogin: true, error: a.error };
  };
  return typeof gbWithRequestCache_ === 'function' ? gbWithRequestCache_(runner) : runner();
}

/** Sección de permisos de una pestaña del panel (las del sitio web comparten «sitio»). */
function gbTabPerm_(tab) {
  var site = { sitio: 1, imagenes: 1, carrusel: 1, caracteristicas: 1, programas: 1, horario: 1, redes: 1 };
  return site[tab] ? 'sitio' : String(tab || '');
}

/** Construye los datos iniciales del panel dentro del mismo RPC de verificación de acceso. */
function gbBuildBootPayload_(auth, requestedTab) {
  var siteTabs = { sitio: 1, imagenes: 1, carrusel: 1, caracteristicas: 1, programas: 1, horario: 1, redes: 1, sistema: 1 };
  var perms = auth.perms || gbPermsFor_(auth.email, auth.role);
  var canView = function (t) { return gbPermAllows_(perms, gbTabPerm_(t) + ':view'); };
  var tab = requestedTab || 'progreso';
  if (!canView(tab)) {
    var order = ['progreso', 'miembros', 'asistencia', 'retos', 'finanzas', 'mensajes', 'ajustes', 'sitio', 'idiomas', 'sistema'];
    tab = order.filter(canView)[0] || 'progreso';
  }

  var prevCtx = GB_CTX_;
  GB_CTX_ = { email: auth.email, role: auth.role, perms: perms, method: auth.method };
  try {
    var out = { tab: tab };
    if (siteTabs[tab] && typeof cpGetData_ === 'function') {
      out.siteData = cpGetData_();
      return out;
    }
    if (tab === 'progreso' && typeof gbProgressOverview_ === 'function') {
      out.data = gbProgressOverview_();
    } else if (tab === 'miembros' && typeof gbMembersSearch_ === 'function') {
      out.data = gbMembersSearch_('', {});
    } else if (tab === 'asistencia' && typeof gbAttendanceToday_ === 'function') {
      out.data = gbAttendanceToday_();
    } else if (tab === 'finanzas' && typeof gbFinancesOverview_ === 'function') {
      out.data = gbFinancesOverview_({ periodo: 'mes' });
    } else if (tab === 'retos' && typeof gbChallengesList_ === 'function') {
      out.data = gbChallengesList_();
    } else if (tab === 'mensajes' && typeof gbMessagesList_ === 'function') {
      out.data = gbMessagesList_({ estado: 'Pendiente' });
    } else if (tab === 'ajustes' && typeof gbSettingsOverview_ === 'function') {
      out.data = gbSettingsOverview_();
    }
    if (tab !== 'mensajes' && gbPermAllows_(perms, 'mensajes:view') && typeof gbMessagesList_ === 'function') {
      try {
        var cnt = gbMessagesList_({ estado: 'Pendiente', countsOnly: true });
        if (cnt && cnt.counts) out.pendingCounts = cnt.counts;
      } catch (_) {}
    }
    return out;
  } catch (_) {
    return null;
  } finally {
    GB_CTX_ = prevCtx;
  }
}

/**
 * URL directa del panel (Web App de Apps Script, ?page=admin). Solo se entrega a quien ya pasó la
 * verificación; el enlace «Admin» del navbar la usa para no depender de que el dominio propio reenvíe /admin.
 */
function gbAdminUrl_() {
  try {
    var url = ScriptApp.getService().getUrl();
    if (url) return url.replace(/\/u\/\d+/, '') + '?page=admin';
  } catch (_) {}
  return '';
}

/**
 * Para funciones del menú de la hoja (se ejecutan como el usuario que hizo clic):
 * exige que sea Admin. Lanza un Error con mensaje claro si no lo es.
 */
function gbRequireAdminForMenu_() {
  var a = gbAuth_('');
  if (!a.ok || a.role !== GB_ROLES.ADMIN) {
    throw new Error('Solo un Admin puede ejecutar esta acción.');
  }
  return a;
}
