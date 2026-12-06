/**
 * Legal.gs — Privacidad y términos del gimnasio (página pública).
 *
 *   ?page=legal   (también ?page=privacidad, terminos, privacy o terms)
 *
 * Se enlaza desde el pie del sitio y sirve como «Política de privacidad» y
 * «Condiciones del servicio» en la pantalla de consentimiento de Google.
 * Los textos están en español; el inglés vive en I18n/en-site.html.
 * Los datos de contacto salen de la pestaña «Sitio».
 */

var GB_LEGAL_UPDATED_ = 'Última actualización: 6 de diciembre de 2026.';

var GB_LEGAL_PRIVACY_ = [
  { h: 'Qué datos guardamos', li: [
    'Datos de registro: nombre, apellidos, número de DPI, fecha de nacimiento, género, teléfono, correo e idioma preferido.',
    'Membresía y pagos: mensualidad, día de pago, estado de la membresía y pagos realizados.',
    'Asistencia: fecha y hora de cada ingreso registrado con tu código QR.',
    'Progreso: medidas corporales, peso, evaluaciones físicas y puntajes de retos, solo si decides hacerlos.',
    'Visitas de un día: nombre, teléfono y monto pagado.',
    'Personal del gimnasio: el correo de Google con el que inicia sesión en el panel.'
  ] },
  { h: 'Para qué los usamos', li: [
    'Administrar tu membresía, registrar tus pagos y entregarte comprobantes.',
    'Controlar el ingreso al gimnasio con tu carnet y código QR.',
    'Dar seguimiento a tu progreso y preparar tus reportes de medidas y evaluaciones.',
    'Enviarte recordatorios de pago, comprobantes y reportes por WhatsApp o correo.',
    'Organizar retos y rankings de asistencia dentro del gimnasio.'
  ], p: [
    'No vendemos ni alquilamos tus datos, y no los usamos para publicidad de terceros.'
  ] },
  { h: 'Dónde se guardan y quién los ve', p: [
    'Los datos se guardan en Google Sheets y Google Drive, en la cuenta del gimnasio. Solo el personal autorizado puede verlos desde el panel de administración.',
    'Los comprobantes, carnets y reportes se comparten con enlaces privados que solo conoce quien los recibe. Esas páginas nunca muestran tu DPI.',
    'Para funcionar usamos servicios de terceros: Google (sitio, hojas de cálculo, inicio de sesión y Google Wallet si agregas tu carnet), WhatsApp cuando te escribimos por ese medio y Cloudflare para el dominio. Cada uno trata los datos según sus propias políticas.'
  ] },
  { h: 'Cuánto tiempo los guardamos', p: [
    'Mientras tu membresía esté activa y, después, el tiempo necesario para la contabilidad del gimnasio y las obligaciones legales. Si pides que borremos tus datos, lo hacemos, salvo lo que la ley nos obligue a conservar.'
  ] },
  { h: 'Tus derechos', p: [
    'Puedes pedir en cualquier momento ver tus datos, corregirlos, borrarlos o dejar de recibir mensajes. Escríbenos con los datos de contacto de esta página.'
  ] },
  { h: 'Menores de edad', p: [
    'Las personas menores de 18 años necesitan la autorización de su madre, padre o encargado para inscribirse y para que guardemos sus datos.'
  ] },
  { h: 'Este sitio web', p: [
    'El sitio no usa cookies de publicidad ni de seguimiento. Tu navegador solo guarda el idioma que eliges. Cuando el personal inicia sesión con Google en el panel, solo recibimos el correo de su cuenta.'
  ] }
];

var GB_LEGAL_TERMS_ = [
  { h: 'Membresía', li: [
    'Al inscribirte aceptas estos términos y las normas del gimnasio.',
    'Tus datos de registro deben ser verdaderos y estar al día.',
    'Tu carnet y tu código QR son personales e intransferibles. Si otra persona los usa, la membresía puede suspenderse.'
  ] },
  { h: 'Pagos', li: [
    'La mensualidad se paga a más tardar en tu día de pago.',
    'Si el pago se atrasa, el acceso puede suspenderse hasta que te pongas al día.',
    'Los pagos no son reembolsables, salvo que el gimnasio lo acuerde contigo por escrito.',
    'Las visitas de un día se pagan antes de entrenar.',
    'El gimnasio puede cambiar sus precios avisando con anticipación.'
  ] },
  { h: 'Salud y seguridad', li: [
    'Consulta a tu médico antes de empezar a entrenar, sobre todo si tienes una lesión o una condición de salud.',
    'Avisa a tu entrenador de cualquier lesión, dolor o malestar.',
    'Sigue las indicaciones del personal y usa el equipo de forma correcta.',
    'Entrenas bajo tu propia responsabilidad. El gimnasio no responde por lesiones causadas por no seguir las indicaciones o por usar mal el equipo.'
  ] },
  { h: 'Normas del gimnasio', li: [
    'Trata con respeto a las demás personas y al personal.',
    'Devuelve pesas, barras y discos a su lugar al terminar.',
    'Usa ropa y calzado deportivos y lleva tu toalla.',
    'El gimnasio no se hace responsable por objetos perdidos u olvidados.',
    'Quien no respete estas normas puede perder su membresía.'
  ] },
  { h: 'Horario', p: [
    'El horario publicado en el sitio puede cambiar por días festivos, mantenimiento o eventos. Avisaremos los cambios en el sitio o en nuestras redes.'
  ] },
  { h: 'Uso del sitio web', p: [
    'La información del sitio, como horarios, rutinas y precios, puede cambiar sin previo aviso. El código del sitio se publica con licencia MIT; el nombre, el logo y las fotos del gimnasio no se pueden usar sin permiso.'
  ] },
  { h: 'Cambios y ley aplicable', p: [
    'Podemos actualizar esta página; la fecha de arriba indica la última versión. Estos términos se rigen por las leyes de la República de Guatemala.'
  ] }
];

/** True when doGet asks for the legal page. */
function gbIsLegalRoute_(params) {
  var page = String((params && params.page) || '').toLowerCase();
  return /^(legal|privacidad|terminos|términos|privacy|terms)$/.test(page);
}

/** Address of the legal page on this deployment ('' if unknown). */
function gbLegalUrl_() {
  try {
    var url = String(ScriptApp.getService().getUrl() || '').replace(/\/u\/\d+/, '');
    return url ? url + '?page=legal' : '';
  } catch (_) {
    return '';
  }
}

function gbLegalSections_(sections) {
  return sections.map(function (s) {
    var html = '<h3>' + gbEsc_(s.h) + '</h3>';
    if (s.li) html += '<ul>' + s.li.map(function (t) { return '<li>' + gbEsc_(t) + '</li>'; }).join('') + '</ul>';
    if (s.p) html += s.p.map(function (t) { return '<p>' + gbEsc_(t) + '</p>'; }).join('');
    return html;
  }).join('');
}

/** Contact rows from the «Sitio» tab; values are never translated. */
function gbLegalContact_(site) {
  site = site || {};
  var address = [site.direccion1, site.direccion2, site.direccion3]
    .map(function (v) { return String(v || '').trim(); }).filter(Boolean).join(', ');
  var wa = typeof gbWaPhone_ === 'function' ? gbWaPhone_(site.whatsapp || site.telefono) : '';
  var web = String(site.dominio || '').trim().replace(/\/+$/, '');
  var rows = [];
  if (site.telefono) rows.push(['Teléfono', '<a href="tel:' + gbEsc_(String(site.telefono).replace(/[^\d+]/g, '')) + '">' + gbEsc_(site.telefono) + '</a>']);
  if (wa) rows.push(['WhatsApp', '<a href="https://wa.me/' + wa + '">+' + gbEsc_(wa) + '</a>']);
  if (address) rows.push(['Dirección', gbEsc_(address)]);
  if (/^https:\/\//.test(web)) rows.push(['Sitio web', '<a href="' + gbEsc_(web) + '">' + gbEsc_(web.replace(/^https:\/\//, '')) + '</a>']);
  if (!rows.length) return '<p>Pregunta en la recepción del gimnasio.</p>';
  return '<div class="card">' + rows.map(function (r) {
    return '<div class="row"><span>' + gbEsc_(r[0]) + '</span><b translate="no">' + r[1] + '</b></div>';
  }).join('') + '</div>';
}

/** ?page=legal — Privacidad y términos. */
function gbLegalPage_() {
  var site = {};
  try { site = (getWebsiteData() || {}).site || {}; } catch (_) {}
  var css = '<style>' +
    '.legal h2{font-size:22px;color:var(--text);letter-spacing:.02em;margin:34px 0 4px}' +
    '.legal h3{font-size:16px;font-weight:700;margin:22px 0 8px}' +
    '.legal p,.legal li{color:#d6d4cf;font-size:15px;line-height:1.6}' +
    '.legal p+p{margin-top:10px}.legal ul{padding-left:20px;display:grid;gap:6px}' +
    '.legal ul+p{margin-top:10px}.legal a{color:var(--text)}' +
    '.legal nav{display:flex;gap:16px;flex-wrap:wrap;margin-top:14px;font-size:14px}' +
    '</style>';
  var body = '<div class="legal">' +
    '<h1>Privacidad y términos</h1>' +
    '<p class="muted">' + gbEsc_(GB_LEGAL_UPDATED_) + '</p>' +
    '<p style="margin-top:12px">Esta página explica qué datos guarda el gimnasio, para qué los usa y las reglas para usar el gimnasio y este sitio web.</p>' +
    '<nav><a href="#privacidad" target="_self">Aviso de privacidad</a><a href="#terminos" target="_self">Términos y condiciones</a></nav>' +
    '<h2 id="privacidad">Aviso de privacidad</h2>' + gbLegalSections_(GB_LEGAL_PRIVACY_) +
    '<h2 id="terminos">Términos y condiciones</h2>' + gbLegalSections_(GB_LEGAL_TERMS_) +
    '<h2 id="contacto">Contacto</h2>' + gbLegalContact_(site) +
    '</div>';
  return gbPage_('Privacidad y términos', body, css);
}
