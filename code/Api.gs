/**
 * Api.gs — Única puerta de entrada del panel de administración.
 *
 * El navegador llama SIEMPRE a `gbApi(token, acción, args)`. Aquí se valida la
 * sesión y el rol antes de ejecutar nada. Las funciones que hacen el trabajo
 * son privadas (terminan en `_`), así que no se pueden invocar desde la consola.
 *
 * Para agregar una acción: escribe la función privada, regístrala en
 * `gbActions_()` (o `gbModuleActions_()`) y dale un permiso en `gbActionPerms_()`.
 * Sin permiso declarado no la puede usar nadie.
 */

/**
 * Registro de acciones. Se construye en cada llamada (barato) para evitar
 * depender del orden en que Apps Script carga los archivos.
 *
 * @return {Object<string,{roles:string[], fn:Function}>}
 */
function gbActions_() {
  var ADMIN = [GB_ROLES.ADMIN];
  var ANY = [GB_ROLES.ADMIN, GB_ROLES.COACH];

  var actions = {
    // --- Sitio web y sistema (solo Admin) ---
    cpGetData:       { roles: ADMIN, fn: cpGetData_ },
    cpSaveSite:      { roles: ADMIN, fn: cpSaveSite_ },
    cpSaveImages:    { roles: ADMIN, fn: cpSaveImages_ },
    cpSaveCarousel:  { roles: ADMIN, fn: cpSaveCarousel_ },
    cpSaveFeatures:  { roles: ADMIN, fn: cpSaveFeatures_ },
    cpSavePrograms:  { roles: ADMIN, fn: cpSavePrograms_ },
    cpSaveSchedule:  { roles: ADMIN, fn: cpSaveSchedule_ },
    cpSaveSocial:    { roles: ADMIN, fn: cpSaveSocial_ },
    cpListImages:    { roles: ADMIN, fn: cpListImages_ },
    cpUploadImage:   { roles: ADMIN, fn: cpUploadImage_ },
    cpCheckImages:   { roles: ADMIN, fn: cpCheckImages_ },
    cpRefreshCache:  { roles: ADMIN, fn: cpRefreshCache_ },
    cpSetupSheets:   { roles: ADMIN, fn: cpSetupSheets_ },
    cpBackup:        { roles: ADMIN, fn: cpBackup_ },
    'panel.exec':    { roles: ANY,   fn: gbPanelExec_ },

    // --- Equipo y permisos (Auth.gs) ---
    'team.get':      { roles: ADMIN, fn: gbTeamGet_ },
    'team.save':     { roles: ADMIN, fn: gbTeamSave_ },

    // --- Columnas visibles de las tablas (las elige quien administra el equipo, para todos) ---
    'columns.get':   { roles: ANY,   fn: gbColumnsGet_ },
    'columns.save':  { roles: ADMIN, fn: gbColumnsSave_ }
  };

  // Los módulos nuevos (miembros, pagos, asistencia, mensajes…) agregan aquí
  // sus acciones con `gbModuleActions_()` cuando existan.
  if (typeof gbModuleActions_ === 'function') {
    var extra = gbModuleActions_(ADMIN, ANY);
    Object.keys(extra).forEach(function (name) { actions[name] = extra[name]; });
  }
  return actions;
}

/**
 * Permiso que pide cada acción (lo comprueban gbApi y gbPanelExec_):
 *   'seccion:nivel'  al menos ese nivel en esa sección ('miembros:edit')
 *   [..]             basta una de ellas
 *   'any'            cualquier persona del panel · 'secrets' pagos y datos sensibles · 'team' administrar el equipo
 * Las plantillas Admin y Coach (gbPresetPerms_) dan con este mapa el mismo acceso que los `roles`
 * del registro; una prueba lo verifica acción por acción.
 */
function gbActionPerms_() {
  var RANK = ['progreso:view', 'asistencia:view', 'retos:view'];
  return {
    // Sitio web y sistema
    cpGetData: ['sitio:view', 'sistema:view'],
    cpSaveSite: 'sitio:edit', cpSaveImages: 'sitio:edit', cpSaveCarousel: 'sitio:edit', cpSaveFeatures: 'sitio:edit',
    cpSavePrograms: 'sitio:edit', cpSaveSchedule: 'sitio:edit', cpSaveSocial: 'sitio:edit',
    cpListImages: 'sitio:view', cpCheckImages: 'sitio:view', cpUploadImage: 'sitio:edit',
    cpRefreshCache: 'sistema:edit', cpBackup: 'sistema:edit', cpSetupSheets: 'sistema:full',
    'panel.exec': 'any',
    'team.get': 'team', 'team.save': 'team',
    'columns.get': 'any', 'columns.save': 'team',

    // Idiomas
    adminI18nGet: 'idiomas:view', adminI18nSaveLanguage: 'idiomas:edit', adminI18nSaveText: 'idiomas:edit',
    adminI18nAuto: 'idiomas:edit', adminI18nDeleteLanguage: 'idiomas:full',

    // Miembros, medidas, evaluaciones, carnet
    'members.search': 'miembros:view', 'members.get': 'miembros:view',
    'members.save': 'miembros:edit', 'members.setStatus': 'miembros:edit',
    'members.delete': 'miembros:full', 'members.bulkStatus': 'miembros:full',
    'measurements.prefill': 'miembros:view', 'measurements.register': 'miembros:edit', 'measurements.remove': 'miembros:edit',
    'evaluations.catalog': 'miembros:view', 'evaluations.register': 'miembros:edit', 'evaluations.remove': 'miembros:edit',
    'wallet.carnet': 'miembros:view',

    // Pagos de membresía: dinero
    'payments.register': 'secrets', 'payments.void': 'secrets',

    // Mensajes
    'messages.list': 'mensajes:view', 'messages.queue': 'mensajes:edit', 'messages.markSent': 'mensajes:edit',
    'messages.discard': 'mensajes:edit', 'messages.bulkStatus': 'mensajes:edit', 'messages.retryEmail': 'mensajes:edit',
    'templates.list': 'mensajes:full', 'templates.save': 'mensajes:full',

    // Asistencia y visitantes
    'attendance.manual': 'asistencia:edit', 'attendance.today': 'asistencia:view', 'attendance.history': 'asistencia:view',
    'attendance.setStart': 'asistencia:full',
    'dropins.people': 'asistencia:view', 'dropins.register': 'asistencia:edit', 'dropins.remove': 'asistencia:full',

    // Progreso, ranking y retos
    'progress.overview': 'progreso:view', 'progress.archiveStale': 'progreso:full',
    'rankings.attendance': RANK,
    'challenges.list': 'retos:view', 'challenges.get': 'retos:view', 'challenges.save': 'retos:edit',
    'challenges.setStatus': 'retos:edit', 'challenges.addScore': 'retos:edit', 'challenges.removeScore': 'retos:edit',
    'challenges.delete': 'retos:full',

    // Finanzas, productos, ventas y gastos
    'finances.overview': 'finanzas:view', 'finances.bulkRemove': 'finanzas:full',
    'products.list': 'finanzas:view', 'products.save': 'finanzas:edit', 'products.setStatus': 'finanzas:edit',
    'products.bulkStatus': 'finanzas:edit', 'products.delete': 'finanzas:full',
    'sales.register': 'finanzas:edit', 'sales.remove': 'finanzas:full',
    'expenses.register': 'finanzas:edit', 'expenses.remove': 'finanzas:full',

    // Ajustes: configuración, automatización, dispositivos, pase de Wallet
    'config.get': 'ajustes:view', 'config.set': 'ajustes:edit', 'config.setMany': 'ajustes:edit',
    'settings.overview': 'ajustes:view',
    'automation.status': 'ajustes:view', 'automation.setEnabled': 'ajustes:edit', 'automation.install': 'ajustes:edit',
    'automation.run': 'ajustes:edit', 'automation.review': 'ajustes:edit',
    'devices.list': 'ajustes:view', 'devices.createPairing': 'ajustes:edit', 'devices.revoke': 'ajustes:edit',
    'wallet.check': 'ajustes:view'
  };
}

/**
 * Ejecuta una acción del panel.
 *
 * En caso de éxito devuelve el resultado tal cual. Si falla la autorización o la
 * acción no existe, lanza un Error (el cliente lo recibe en withFailureHandler).
 * Los problemas de sesión empiezan con "AUTH:" (el panel cierra la sesión y vuelve a
 * pedir el inicio de sesión); los de rol con "PERM:" (solo se muestra el aviso).
 *
 * @param {string} token Token de sesión del navegador.
 * @param {string} action Nombre de la acción (ver gbActions_).
 * @param {Array} [args] Argumentos de la acción.
 * @return {*}
 */
function gbApi(token, action, args) {
  var runner = function () {
    var auth = gbAuth_(token);
    if (!auth.ok) {
      gbWarnOnce_('denied', 'Llamada rechazada a gbApi (' + String(action).substring(0, 40) + '): ' + (auth.error || 'sin sesión'));
      throw new Error('AUTH: ' + (auth.error || 'No autorizado.'));
    }

    var name = String(action == null ? '' : action);
    var registry = gbActions_();
    if (!Object.prototype.hasOwnProperty.call(registry, name)) {
      throw new Error('Acción no disponible: ' + name.substring(0, 60));
    }

    var def = registry[name];
    // PERM: la sesión es válida pero los permisos no alcanzan (el panel muestra el aviso sin cerrar sesión).
    gbAssertAllowed_(auth.perms, name, auth.role);

    GB_CTX_ = { email: auth.email, role: auth.role, perms: auth.perms, method: auth.method };
    try {
      return def.fn.apply(null, Array.isArray(args) ? args : []);
    } finally {
      GB_CTX_ = null;
    }
  };
  return typeof gbWithRequestCache_ === 'function' ? gbWithRequestCache_(runner) : runner();
}

/**
 * Ejecuta una mutación y, si tuvo éxito, una acción de refresco en UNA sola llamada RPC
 * (compartiendo autenticación y caché de petición). Valida roles para ambas acciones.
 *
 * @param {string} action Acción principal.
 * @param {Array} [args] Argumentos de la acción principal.
 * @param {string} [refreshAction] Acción de lectura para devolver estado fresco.
 * @param {Array} [refreshArgs] Argumentos de la acción de lectura.
 * @return {{result: *, refreshed: *}}
 */
function gbPanelExec_(action, args, refreshAction, refreshArgs) {
  var ctx = gbCtx_();
  var registry = gbActions_();
  var runOne = function (name, fnArgs) {
    var clean = String(name == null ? '' : name);
    if (!clean || clean === 'panel.exec' || !Object.prototype.hasOwnProperty.call(registry, clean)) {
      throw new Error('Acción no disponible: ' + clean.substring(0, 60));
    }
    var def = registry[clean];
    gbAssertAllowed_(ctx.perms, clean, ctx.role);
    return def.fn.apply(null, Array.isArray(fnArgs) ? fnArgs : []);
  };

  var result = runOne(action, args);
  var refreshed = null;
  var failed = result && typeof result === 'object' && (result.ok === false || result.duplicate === true);
  if (refreshAction && !failed) {
    refreshed = runOne(refreshAction, refreshArgs);
  }
  return { result: result, refreshed: refreshed };
}

/**
 * Columnas visibles de las tablas del panel. Propiedad GB_TABLE_COLUMNS:
 * { tabla: { hide: [columnas], show: [columnas] } }. Leerlas: cualquiera del panel; cambiarlas: permiso «team».
 */
var GB_TABLE_COLUMNS_PROP_ = 'GB_TABLE_COLUMNS';

function gbColumnsAll_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(GB_TABLE_COLUMNS_PROP_);
    var value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch (e) {
    return {};
  }
}

function gbColumnsGet_() {
  return { ok: true, columns: gbColumnsAll_() };
}

function gbColumnKeys_(list) {
  var out = [];
  (Array.isArray(list) ? list : []).forEach(function (k) {
    var key = String(k == null ? '' : k).trim().substring(0, 60);
    if (key && out.indexOf(key) === -1 && out.length < 40) out.push(key);
  });
  return out;
}

function gbColumnsSave_(table, choice) {
  table = String(table == null ? '' : table).trim();
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(table)) throw new Error('Tabla no válida.');
  choice = choice && typeof choice === 'object' ? choice : {};
  var hide = gbColumnKeys_(choice.hide);
  var show = gbColumnKeys_(choice.show).filter(function (k) { return hide.indexOf(k) === -1; });
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var all = gbColumnsAll_();
    if (!hide.length && !show.length) delete all[table];
    else all[table] = { hide: hide, show: show };
    if (Object.keys(all).length > 60) throw new Error('Demasiadas tablas guardadas.');
    PropertiesService.getScriptProperties().setProperty(GB_TABLE_COLUMNS_PROP_, JSON.stringify(all));
    return { ok: true, columns: all };
  } finally {
    lock.releaseLock();
  }
}
