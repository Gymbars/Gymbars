/**
 * Gymbars — Google Apps Script Web App
 *
 * Migración de gymbarsgt.com (Firebase Hosting + Cloud Firestore) a
 * Google Sheets + Google Apps Script.
 *
 * La hoja de cálculo es la base de datos: cada pestaña es una "tabla" y el
 * sitio se arma en el servidor (getWebsiteData) antes de entregar el HTML.
 *
 * Pestañas usadas:
 *   Sitio            Clave | Valor                    (configuración general)
 *   Imágenes         Referencia | URL | Posición      (mapa de imágenes)
 *   Carrusel         Título | Descripción | Imagen | Orden
 *   Características  Título | Descripción | Imagen | Orden
 *   Programas        Título | Imagen | Orden
 *   ProgramaDetalle  Programa | Tipo | Orden | Texto  (instrucciones/ejercicios)
 *   Horario          Día | Turno | Horario | Color | Orden
 *   Redes            Nombre | Icono | URL | Orden
 *   Bitácora         Fecha | Tipo de evento | Estado | JSON
 */

/** ID de la hoja. Vacío = usar la hoja a la que está vinculado el script. */
var SPREADSHEET_ID = '';

/** Segundos de caché para los datos del sitio (0 = sin caché). */
var CACHE_SECONDS = 300;

/** Nombres de pestaña, en un solo lugar para no repetir strings. */
var SHEETS = {
  site: 'Sitio',
  images: 'Imágenes',
  carousel: 'Carrusel',
  features: 'Características',
  programs: 'Programas',
  programDetail: 'ProgramaDetalle',
  schedule: 'Horario',
  social: 'Redes',
  infoPages: 'Páginas informativas',
  log: 'Bitácora'
};

var GOOGLE_AUTH_START_URL = 'https://script.google.com/macros/s/AKfycbylsbf7neFjN-jheFeWqCT8ihfLZFj5OiQI-NSgfGnGaT5y97HZVkjohbseppM1yRnO/exec';
var GOOGLE_AUTH_SHARED_SECRET = '38a01d228ceae777bba05516096f9e2f24131f0f5c7d42f00b03aeb00c6aff1c';


// ============================================================
// ===  BITÁCORA (logger compartido)  =========================
// ============================================================

/**
 * Agrega una fila a la pestaña "Bitácora".
 * Columnas: Fecha | Tipo de evento | Estado | JSON
 *
 * @param {string} tipoEvento Etiqueta corta: 'doGet', 'error', 'setup'...
 * @param {string} estado     'INFO', 'OK', 'ERROR'...
 * @param {string|Object} jsonData Mensaje u objeto a serializar.
 */
function log_(tipoEvento, estado, jsonData) {
  try {
    var sheet = ss_().getSheetByName(SHEETS.log);
    if (!sheet) return; // La pestaña debe existir; no la creamos para no ensuciar.
    var msg = (typeof jsonData === 'string') ? jsonData : JSON.stringify(jsonData);
    sheet.appendRow([
      Utilities.formatDate(new Date(), 'America/Guatemala', 'dd/MM/yyyy HH:mm:ss'),
      tipoEvento || '',
      estado || '',
      (msg || '').substring(0, 49999)
    ]);
  } catch (_) { /* el logger nunca debe romper el sitio */ }
}


// ============================================================
// ===  doGet  ================================================
// ============================================================

function doGet(e) {
  // Google devuelve aquí a la persona tras elegir su cuenta (cliente OAuth).
  if (e && cpIsGoogleOAuthCallback_(e.parameter)) {
    return cpGoogleAuthResultPage_(
      cpCompleteGoogleOAuth_(e.parameter.code, e.parameter.state, e.parameter.error)
    );
  }

  // Google Sign-In callback desde la app compañera (google-auth/).
  if (e && e.parameter && e.parameter.googleAuth) {
    var googleAuthResult = cpCompleteGoogleAuth_(
      e.parameter.googleAuth,
      e.parameter.sig,
      e.parameter.nonce
    );
    return cpGoogleAuthResultPage_(googleAuthResult);
  }

  // Diagnóstico: ¿funciona la cámara dentro de una página de Apps Script? (no usa datos)
  if (e && e.parameter && e.parameter.page === 'camera') return gbCameraTestPage_();

  // Privacidad y términos (pie del sitio y pantalla de consentimiento de Google).
  // El texto vive en la pestaña «Páginas informativas». Ver InfoPages/InfoPagesService.gs.
  var infoPage = e && gbInfoRoute_(e.parameter);
  if (infoPage) return gbInfoPage_(infoPage);

  // Comprobación de la instalación (la usa el despliegue): solo dice si faltan pestañas. No lee datos.
  if (e && e.parameter && e.parameter.api === 'health') return json_(gbHealth_());

  // Idiomas y textos del escáner de asistencia (solo textos de la interfaz).
  if (e && e.parameter && e.parameter.api === 'i18n') {
    var cfg = i18nConfig_('site');
    return json_({ config: cfg, texts: e.parameter.lang ? getI18n('site', e.parameter.lang) : null });
  }

  // Páginas que se comparten por enlace (comprobante, reporte, carnet): ver gbPublicRoute_ en Pages.gs.
  var shared = gbPublicRoute_(e);
  if (shared) return shared;

  // Endpoint JSON opcional: ?api=data (útil para depurar o consumir desde otro cliente).
  // Solo publica el contenido del sitio web; nunca datos de miembros.
  if (e && e.parameter && e.parameter.api === 'data') {
    return json_(getWebsiteData());
  }

  // Acceso al panel de administración desde la web: ?page=admin o ?admin
  if (e && e.parameter && (e.parameter.page === 'admin' || e.parameter.admin !== undefined)) {
    var adminTemplate = HtmlService.createTemplateFromFile('ConfigPanel/ConfigPanel');
    adminTemplate.activeTab = e.parameter.tab || 'progreso';
    var siteDataAdmin = null;
    try { siteDataAdmin = getWebsiteData(); } catch (_) {}
    adminTemplate.webAppUrl = gbWebsiteUrlFromData_(siteDataAdmin);
    adminTemplate.isWebApp = true;
    adminTemplate.googleAuthStartUrl = cpGoogleAuthStartUrl_();
    // Solo en pruebas: le dice a la app de inicio de sesión que regrese a la implementación de pruebas.
    // En producción no se envía: la app ya regresa ahí por defecto (así el flujo es el de siempre).
    adminTemplate.authCallbackUrl = '';
    if (gbEnvironment_() === 'staging') {
      try { adminTemplate.authCallbackUrl = ScriptApp.getService().getUrl(); } catch (_) {}
    }

    var siteTitle = 'Gymbars';
    if (siteDataAdmin && siteDataAdmin.site && (siteDataAdmin.site.tituloSEO || siteDataAdmin.site.nombre)) {
      siteTitle = siteDataAdmin.site.tituloSEO || siteDataAdmin.site.nombre;
    }

    return adminTemplate.evaluate()
      .setTitle('Panel de Administración — ' + siteTitle)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
  }

  var data = getWebsiteData();

  var template = HtmlService.createTemplateFromFile('Index');
  template.siteDataJson = safeJson_(data);
  template.webAppUrl = gbWebsiteUrlFromData_(data);
  template.privacyUrl = gbInfoUrl_('privacy');
  template.termsUrl = gbInfoUrl_('terms');

  var output = template.evaluate()
    .setTitle(data.site.tituloSEO || data.site.nombre || 'Gymbars')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');

  // Favicon desde la hoja (si hay logo configurado en Imágenes > logo).
  var logo = data.images.logo && data.images.logo.url;
  if (logo) {
    try { output.setFaviconUrl(logo); } catch (_) {}
  }

  return output;
}

/**
 * Escáner de asistencia (tablet). Recibe JSON como texto: { action, device, code }.
 * El cliente envía "text/plain" para evitar la petición previa (preflight) de CORS.
 * Todo se valida en gbScanApi_ (token de dispositivo, límites de intentos).
 */
function doPost(e) {
  // La respuesta de Google a «Continuar con Google» llega como formulario (POST).
  if (e && cpIsGoogleOAuthCallback_(e.parameter)) {
    return cpGoogleAuthResultPage_(
      cpCompleteGoogleOAuth_(e.parameter.code, e.parameter.state, e.parameter.error)
    );
  }

  var payload;
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (_) {
    return json_({ ok: false, error: 'Solicitud no válida.' });
  }
  return json_(gbScanApi_(payload));
}

/**
 * Serializa datos para incrustarlos en el HTML sin romper el <script>.
 */
function safeJson_(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Respuesta JSON para ContentService.
 */
function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


// ============================================================
// ===  Helpers de plantillas  ================================
// ============================================================

/**
 * Incluye un archivo HTML dentro de otro (partials).
 *
 * @param {string} filename Ruta sin extensión, ej. 'Navbar/Navbar'.
 * @param {Object} [args] Variables extra para la plantilla.
 * @return {string} HTML renderizado.
 */
function include(filename, args) {
  if (!args) {
    return HtmlService.createHtmlOutputFromFile(filename).getContent();
  }
  var template = HtmlService.createTemplateFromFile(filename);
  for (var key in args) {
    if (Object.prototype.hasOwnProperty.call(args, key)) template[key] = args[key];
  }
  return template.evaluate().getContent();
}


// ============================================================
// ===  Utilidades del proyecto  ==============================
// ============================================================

/**
 * Devuelve la hoja de cálculo del proyecto (memorizada dentro de la ejecución actual).
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function ss_() {
  if (typeof GB_REQ_CACHE_ !== 'undefined' && GB_REQ_CACHE_ && GB_REQ_CACHE_.ss) {
    return GB_REQ_CACHE_.ss;
  }
  var sheet = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (typeof GB_REQ_CACHE_ !== 'undefined' && GB_REQ_CACHE_) {
    GB_REQ_CACHE_.ss = sheet;
  }
  return sheet;
}

/**
 * Resuelve la URL pública a partir de un objeto de datos del sitio ya leído,
 * evitando llamar getWebsiteData() dos veces en doGet.
 * @param {Object} [data]
 * @return {string}
 */
function gbWebsiteUrlFromData_(data) {
  try {
    if (data && data.site && data.site.dominio) {
      return String(data.site.dominio).trim().replace(/\/+$/, '');
    }
  } catch (_) {}
  try {
    var prop = PropertiesService.getScriptProperties().getProperty('WEB_APP_URL');
    if (prop) return prop.replace(/\/+$/, '');
  } catch (_) {}
  try {
    var url = ScriptApp.getService().getUrl();
    if (url) return url.replace(/\/u\/\d+/, '');
  } catch (_) {}
  return 'https://gymbarsgt.com';
}

/**
 * URL pública del Web App (para compartir o poner en el dominio propio).
 * @return {string}
 */
function getWebsiteUrl() {
  var d = null;
  try { d = getWebsiteData(); } catch (_) {}
  return gbWebsiteUrlFromData_(d);
}

/**
 * Fuerza a releer la hoja en la siguiente carga (borra la caché).
 */
function refreshData_() {
  CacheService.getScriptCache().remove('gymbars:data');
  return 'Caché del sitio eliminada.';
}

/**
 * Menú de la hoja de cálculo.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Gymbars')
    .addItem('Abrir panel de administración', 'showAdminPanel')
    .addItem('Miembros y pagos', 'gbOpenMembersPanel_')
    .addItem('Mensajes pendientes', 'gbOpenMessagesPanel_')
    .addItem('Asistencia de hoy', 'gbOpenAttendancePanel_')
    .addItem('Finanzas y productos', 'gbOpenFinancesPanel_')
    .addItem('Progreso', 'gbOpenProgressPanel_')
    .addSeparator()
    .addItem('Abrir sitio web', 'showWebsiteUrl_')
    .addItem('Crear pestañas faltantes', 'setupSheets_')
    .addItem('Limpiar caché del sitio', 'refreshData_')
    .addSeparator()
    .addItem('Migración: simulacro (no escribe)', 'gbMigrationDryRunMenu_')
    .addItem('Migración: importar datos del Excel', 'gbMigrationImportMenu_')
    .addItem('Verificar datos migrados', 'gbMigrationVerifyMenu_')
    .addItem('Cargar datos de ejemplo (solo pruebas)', 'gbSeedDemoMenu_')
    .addToUi();
}

// Atajos de la hoja: abren el panel completo (con todas las funciones) en cada sección.
function gbOpenMembersPanel_() { showAdminPanel('miembros'); }
function gbOpenMessagesPanel_() { showAdminPanel('mensajes'); }
function gbOpenAttendancePanel_() { showAdminPanel('asistencia'); }
function gbOpenFinancesPanel_() { showAdminPanel('finanzas'); }
function gbOpenProgressPanel_() { showAdminPanel('progreso'); }

function showWebsiteUrl_() {
  var url = getWebsiteUrl();
  SpreadsheetApp.getUi().alert('Sitio web', url, SpreadsheetApp.getUi().ButtonSet.OK);
}


// ============================================================
// ===  setupSheets  ==========================================
// ============================================================

/**
 * Crea las pestañas que falten con sus encabezados.
 * No borra ni sobrescribe datos existentes: solo agrega lo que falta.
 * Ejecutar una vez después de crear la hoja (o desde el menú Gymbars).
 */
function setupSheets_() {
  var ss = ss_();
  var specs = [
    { name: SHEETS.site,            headers: ['Clave', 'Valor'] },
    { name: SHEETS.images,          headers: ['Referencia', 'URL', 'Posición', 'ArchivoDrive', 'Ajuste'] },
    { name: SHEETS.carousel,        headers: ['Título', 'Descripción', 'Imagen', 'Orden'] },
    { name: SHEETS.features,        headers: ['Título', 'Descripción', 'Imagen', 'Orden'] },
    { name: SHEETS.programs,        headers: ['Título', 'Imagen', 'Orden'] },
    { name: SHEETS.programDetail,   headers: ['Programa', 'Tipo', 'Orden', 'Texto'] },
    { name: SHEETS.schedule,        headers: ['Día', 'Turno', 'Horario', 'Color', 'Orden'] },
    { name: SHEETS.social,          headers: ['Nombre', 'Icono', 'URL', 'Orden'] },
    { name: SHEETS.infoPages,       headers: GB_INFO_HEADERS_, seed: gbInfoDefaultRows_ },
    { name: SHEETS.log,             headers: ['Fecha', 'Tipo de evento', 'Estado', 'JSON'] }
  ];

  var created = [];
  specs.forEach(function (spec) {
    var sheet = ss.getSheetByName(spec.name);
    if (!sheet) {
      sheet = ss.insertSheet(spec.name);
      created.push(spec.name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(spec.headers);
      sheet.getRange(1, 1, 1, spec.headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
      // Una pestaña nueva con texto de fábrica (p. ej. privacidad y términos) se llena para editarla ahí.
      var rows = spec.seed ? spec.seed() : [];
      if (rows.length) {
        sheet.getRange(2, 1, rows.length, spec.headers.length).setNumberFormat('@').setValues(rows).setWrap(true);
      }
    }
  });

  // Pestañas del sistema de gestión (miembros, pagos, asistencia, mensajes…).
  created = created.concat(gbSetupSchemaSheets_(ss));

  log_('setupSheets', 'OK', created.length ? 'Creadas: ' + created.join(', ') : 'Sin cambios');
  return created.length ? 'Pestañas creadas: ' + created.join(', ') : 'Todo estaba en su lugar.';
}
