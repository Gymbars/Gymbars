/**
 * InfoPagesService.gs — Páginas informativas del sitio (privacidad y términos), igual que en
 * Swap Store y Karpedream.
 *
 * El texto vive en la pestaña «Páginas informativas» (una fila por bloque, con columnas en
 * inglés). Una página sin filas usa el texto de fábrica de InfoPagesDefaults.gs, así que el
 * sitio nunca muestra una página vacía.
 *
 *   ?page=privacidad  (o privacy, legal)   Aviso de privacidad
 *   ?page=terminos    (o terms)            Términos y condiciones
 *
 * Se enlazan desde el pie del sitio y sirven en la pantalla de consentimiento de Google.
 */

/** Etiqueta de cada página en la hoja y su dirección en el sitio. */
var GB_INFO_PAGES_ = [
  { slug: 'privacy', label: 'Aviso de privacidad', param: 'privacidad' },
  { slug: 'terms', label: 'Términos y condiciones', param: 'terminos' }
];
var GB_INFO_HEADERS_ = ['ID', 'Página', 'Tipo', 'Orden', 'Ícono', 'Título', 'Contenido', 'Estado',
  'Título (inglés)', 'Contenido (inglés)'];
var GB_INFO_HEAD_ = 'Encabezado';
var GB_INFO_SECTION_ = 'Sección';

function gbInfoStr_(v) { return String(v == null ? '' : v).trim(); }

function gbInfoPageBy_(field, value) {
  return GB_INFO_PAGES_.filter(function (p) { return p[field] === value; })[0] || null;
}

/** Texto de fábrica como filas de la hoja (también llena la pestaña nueva). */
function gbInfoDefaultRows_() {
  var rows = [];
  var defaults = gbInfoDefaults_();
  GB_INFO_PAGES_.forEach(function (page) {
    (defaults[page.slug] || []).forEach(function (item, i) {
      var obj = {
        'ID': page.slug + '-' + i, 'Página': page.label, 'Tipo': i ? GB_INFO_SECTION_ : GB_INFO_HEAD_, 'Orden': i,
        'Ícono': item[0], 'Título': item[1], 'Contenido': item[2], 'Estado': 'Visible',
        'Título (inglés)': item[3] || '', 'Contenido (inglés)': item[4] || ''
      };
      rows.push(GB_INFO_HEADERS_.map(function (h) { return obj[h]; }));
    });
  });
  return rows;
}

/** Filas como objetos por encabezado: columnas movidas siguen funcionando. */
function gbInfoObjects_(values) {
  var header = (values[0] || []).map(gbInfoStr_);
  return values.slice(1).map(function (line) {
    var o = {};
    header.forEach(function (h, c) { if (h) o[h] = line[c]; });
    return o;
  });
}

function gbInfoItem_(o) {
  var page = gbInfoPageBy_('label', gbInfoStr_(o['Página']));
  var order = Number(o['Orden']);
  return {
    page: page ? page.slug : '',
    type: gbInfoStr_(o['Tipo']) === GB_INFO_HEAD_ ? GB_INFO_HEAD_ : GB_INFO_SECTION_,
    order: isNaN(order) ? 0 : order, icon: gbInfoStr_(o['Ícono']), title: gbInfoStr_(o['Título']),
    content: gbInfoStr_(o['Contenido']), status: gbInfoStr_(o['Estado']) === 'Oculto' ? 'Oculto' : 'Visible',
    titleEn: gbInfoStr_(o['Título (inglés)']), contentEn: gbInfoStr_(o['Contenido (inglés)'])
  };
}

/**
 * Páginas para el sitio: { slug: { title, subtitle, titleEn, subtitleEn, sections: [] } }.
 * Las secciones ocultas no se incluyen. Una página con filas en la hoja reemplaza a la de fábrica.
 */
function gbInfoPagesPublic_() {
  var build = function (objects) {
    var out = {};
    objects.map(gbInfoItem_).filter(function (i) { return i.page && (i.title || i.content); })
      .sort(function (a, b) { return a.order - b.order; })
      .forEach(function (i) {
        var p = out[i.page] = out[i.page] || { sections: [] };
        if (i.type === GB_INFO_HEAD_) {
          p.title = i.title; p.subtitle = i.content; p.titleEn = i.titleEn; p.subtitleEn = i.contentEn;
        } else if (i.status === 'Visible') {
          p.sections.push({ icon: i.icon, title: i.title, content: i.content, titleEn: i.titleEn, contentEn: i.contentEn });
        }
      });
    return out;
  };
  var pages = build(gbInfoObjects_([GB_INFO_HEADERS_].concat(gbInfoDefaultRows_())));
  var values = typeof readTable_ === 'function' ? readTable_(SHEETS.infoPages) : [];
  var custom = values.length > 1 ? build(gbInfoObjects_(values)) : {};
  Object.keys(custom).forEach(function (slug) {
    if (custom[slug].title === undefined) {
      ['title', 'subtitle', 'titleEn', 'subtitleEn'].forEach(function (k) { custom[slug][k] = pages[slug][k]; });
    }
    pages[slug] = custom[slug];
  });
  return pages;
}

/** La página que pide doGet, o null si ?page= no es una página informativa. */
function gbInfoRoute_(params) {
  var page = gbInfoStr_(params && params.page).toLowerCase();
  if (/^(privacidad|privacy|legal)$/.test(page)) return 'privacy';
  if (/^(terminos|términos|terms)$/.test(page)) return 'terms';
  return null;
}

/** Dirección de una página en esta implementación ('' si no se conoce). */
function gbInfoUrl_(slug) {
  var page = gbInfoPageBy_('slug', slug);
  try {
    var url = String(ScriptApp.getService().getUrl() || '').replace(/\/u\/\d+/, '');
    return url && page ? url + '?page=' + page.param : '';
  } catch (_) {
    return '';
  }
}

/** Datos de la pestaña «Sitio» para {nombre}, {telefono}, {whatsapp}, {direcciones} y {sitio}. */
function gbInfoTokens_(site) {
  site = site || {};
  var wa = typeof gbWaPhone_ === 'function' ? gbWaPhone_(site.whatsapp) : '';
  var web = gbInfoStr_(site.dominio).replace(/\/+$/, '');
  return {
    nombre: gbInfoStr_(site.nombre) || 'Gymbars',
    telefono: gbInfoStr_(site.telefono),
    whatsapp: wa ? '+' + wa : '',
    direcciones: [site.direccion1, site.direccion2, site.direccion3].map(gbInfoStr_).filter(Boolean).join(', '),
    sitio: /^https:\/\//.test(web) ? web : ''
  };
}

/** Rellena los datos; una línea cuyo dato está vacío se quita. */
function gbInfoFill_(text, tokens) {
  return String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').map(function (line) {
    var missing = false;
    var out = line.replace(/\{(nombre|telefono|whatsapp|direcciones|sitio)\}/g, function (_, key) {
      if (!tokens[key]) missing = true;
      return tokens[key];
    });
    return missing ? null : out;
  }).filter(function (line) { return line !== null; }).join('\n');
}

/** **negrita** y [texto](enlace) sobre texto ya escapado. Otros enlaces quedan como texto. */
function gbInfoInline_(line) {
  return gbEsc_(line)
    .replace(/\[([^\[\]]+)\]\(([^()\s]+)\)/g, function (all, label, href) {
      if (!/^(https:\/\/|mailto:|tel:)/i.test(href)) return all;
      return '<a href="' + href + '">' + label + '</a>';
    })
    .replace(/https:\/\/[^\s<]+/g, function (url, at, s) {
      return s.charAt(at - 1) === '"' || s.charAt(at - 1) === '>' ? url : '<a href="' + url + '">' + url.replace(/^https:\/\//, '') + '</a>';
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/** Texto plano → párrafos y listas. */
function gbInfoRich_(text, tokens) {
  var blocks = [];
  gbInfoFill_(text, tokens).split('\n').forEach(function (raw) {
    var line = raw.trim();
    var item = line.match(/^(?:([-•])|\d+[.)])\s+(.+)$/);
    var type = !line ? '' : item ? (item[1] ? 'ul' : 'ol') : 'p';
    var last = blocks[blocks.length - 1];
    var value = gbInfoInline_(item ? item[2] : line);
    if (type && last && last.type === type) last.lines.push(value);
    else blocks.push({ type: type, lines: [value] });
  });
  return blocks.filter(function (b) { return b.type; }).map(function (b) {
    if (b.type === 'p') return '<p>' + b.lines.join('<br>') + '</p>';
    return '<' + b.type + '>' + b.lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</' + b.type + '>';
  }).join('');
}

/**
 * Una página informativa completa. Lleva el texto en español y en inglés (columnas de la hoja);
 * el selector de idioma muestra uno u otro. Sin texto en inglés se muestra el español.
 */
function gbInfoPage_(slug) {
  var site = {};
  try { site = (getWebsiteData() || {}).site || {}; } catch (_) {}
  var tokens = gbInfoTokens_(site);
  var page = gbInfoPagesPublic_()[slug] || { sections: [] };
  var other = gbInfoPageBy_('slug', slug === 'privacy' ? 'terms' : 'privacy');

  var render = function (en) {
    var pick = function (o, key) { return (en && o[key + 'En']) ? o[key + 'En'] : (o[key] || ''); };
    var html = '<h1>' + gbEsc_(gbInfoFill_(pick(page, 'title'), tokens)) + '</h1>';
    var subtitle = gbInfoFill_(pick(page, 'subtitle'), tokens);
    if (subtitle) html += '<p class="muted">' + gbEsc_(subtitle) + '</p>';
    html += page.sections.map(function (s) {
      var body = gbInfoRich_(pick(s, 'content'), tokens);
      var title = gbInfoFill_(pick(s, 'title'), tokens);
      if (!body && !title) return '';
      var icon = /^fa-[a-z0-9-]+$/.test(s.icon || '') ? '<i class="fa-solid ' + s.icon + '" aria-hidden="true"></i>' : '';
      return '<section><h2>' + icon + gbEsc_(title) + '</h2>' + body + '</section>';
    }).join('');
    var otherUrl = gbInfoUrl_(other.slug);
    if (otherUrl) {
      var otherPage = gbInfoPagesPublic_()[other.slug] || {};
      html += '<p class="next"><a href="' + gbEsc_(otherUrl) + '" target="_self">' +
        gbEsc_(gbInfoFill_(pick(otherPage, 'title'), tokens) || other.label) + ' →</a></p>';
    }
    return html;
  };

  var css = '<link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css" rel="stylesheet">' +
    '<style>' +
    '.info h1{margin-top:6px}.info .muted{margin-bottom:8px}' +
    '.info h2{display:flex;align-items:center;gap:10px;font-size:16px;letter-spacing:.02em;text-transform:none;color:var(--text);margin:26px 0 8px}' +
    '.info h2 i{color:var(--muted);font-size:15px;width:18px;text-align:center}' +
    '.info p,.info li{color:#d6d4cf;font-size:15px;line-height:1.6}' +
    '.info p+p,.info ul+p,.info p+ul{margin-top:10px}.info ul,.info ol{padding-left:20px;display:grid;gap:6px}' +
    '.info a{color:var(--text)}.info .next{margin-top:32px;font-weight:700}' +
    'html[lang="en"] .info-es,html:not([lang="en"]) .info-en{display:none}' +
    '</style>';
  var body = '<div class="info info-es" translate="no">' + render(false) + '</div>' +
    '<div class="info info-en" translate="no" lang="en">' + render(true) + '</div>';
  return gbPage_(page.title || (gbInfoPageBy_('slug', slug) || {}).label || '', body, css);
}
