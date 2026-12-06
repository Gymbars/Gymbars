/**
 * Página «Políticas» (privacidad y términos): pestaña «Páginas informativas», texto de fábrica,
 * rutas y pie del sitio en una sola línea. Mismo sistema que Swap Store y Karpedream.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGas } from './gas-sandbox.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'code');
const read = f => readFileSync(join(CODE, f), 'utf8');
const HEAD = ['ID', 'Página', 'Tipo', 'Orden', 'Ícono', 'Título', 'Contenido', 'Estado', 'Título (inglés)', 'Contenido (inglés)'];

function load({ site = {}, sheet = null } = {}) {
  const extra = `
    var SHEETS = { infoPages: 'Páginas informativas' };
    function i18nBoot_() { return ''; }
    function i18nText_(lang, t) { return t; }
    function gbConfigGet_(k, f) { return f; }
    function getWebsiteData() { return { site: ${JSON.stringify(site)} }; }
    function readTable_(name) { return name === 'Páginas informativas' ? ${JSON.stringify(sheet || [])} : []; }
    function gbWaPhone_(p) { var d = String(p || '').replace(/\\D/g, ''); return d.length === 8 ? '502' + d : ''; }
  `;
  return loadGas(['Pages.gs', 'InfoPages/InfoPagesDefaults.gs', 'InfoPages/InfoPagesService.gs'],
    { extra, baseUrl: 'https://script.google.com/macros/s/GYM/u/1/exec' });
}

test('todas las direcciones de políticas llevan a una sola página en esta implementación', () => {
  const { ctx } = load();
  for (const page of ['policy', 'Politicas', 'políticas', 'privacidad', 'privacy', 'terminos', 'terms', 'legal']) {
    assert.equal(ctx.gbInfoRoute_({ page }), 'policy', page);
  }
  for (const page of ['admin', 'camera', '', 'policyx']) assert.equal(ctx.gbInfoRoute_({ page }), null, page);
  assert.equal(ctx.gbInfoUrl_('policy'), 'https://script.google.com/macros/s/GYM/exec?page=policy');
  assert.equal(ctx.gbInfoUrl_('privacy'), '');
});

test('el texto de fábrica llena la pestaña con encabezado, secciones e inglés', () => {
  const { ctx } = load();
  const rows = ctx.gbInfoDefaultRows_();
  assert.deepEqual([...ctx.GB_INFO_HEADERS_], HEAD);
  for (const row of rows) assert.equal(row.length, HEAD.length);
  assert.ok(rows.every(r => r[1] === 'Políticas'));
  assert.equal(rows.filter(r => r[2] === 'Encabezado').length, 1);
  const titles = rows.map(r => r[5]);
  for (const t of ['Qué datos guardamos', 'Tus derechos', 'Pagos', 'Normas del gimnasio', 'Contacto']) assert.ok(titles.includes(t), t);
  assert.equal(titles.filter(t => t === 'Contacto').length, 1, 'un solo contacto');
  for (const r of rows) assert.ok(r[8] && r[9], 'falta el inglés en ' + r[5]);
});

test('sin filas en la hoja la página usa el texto de fábrica con los datos de «Sitio»', () => {
  const { ctx } = load({ site: { nombre: 'Gymbars', telefono: '2222-3333', whatsapp: '5555 6666', direccion1: '5a avenida 1-23', dominio: 'https://gymbarsgt.com/' } });
  const html = ctx.gbInfoPage_('policy').html;
  assert.match(html, /<div class="info info-es" translate="no"><h1>Políticas<\/h1>/);
  assert.match(html, /<div class="info info-en" translate="no" lang="en"><h1>Policies<\/h1>/);
  assert.match(html, /número de DPI/);
  assert.match(html, /Teléfono: <strong>2222-3333<\/strong>/);
  assert.match(html, /WhatsApp: <strong>\+50255556666<\/strong>/);
  assert.match(html, /<a href="https:\/\/gymbarsgt\.com">gymbarsgt\.com<\/a>/);
  assert.match(html, /República de Guatemala/, 'incluye los términos');
});

test('una línea cuyo dato está vacío no se muestra', () => {
  const html = load().ctx.gbInfoPage_('policy').html;
  assert.doesNotMatch(html, /Teléfono:|WhatsApp:|\{telefono\}/);
  assert.match(html, /recepción del gimnasio/);
});

test('lo que se escribe en la hoja reemplaza a la página; lo oculto no aparece y no se inyecta HTML', () => {
  const sheet = [HEAD,
    ['p-0', 'Políticas', 'Encabezado', 0, '', 'Reglamento', 'Vigente desde 2027', 'Visible', 'Rules', ''],
    ['p-1', 'Políticas', 'Sección', 1, 'fa-dumbbell', 'Uso de lockers', '• Trae tu candado\n• <script>x</script>', 'Visible', '', ''],
    ['p-2', 'Políticas', 'Sección', 2, '', 'Borrador', 'No publicar', 'Oculto', '', '']];
  const { ctx } = load({ sheet });
  const html = ctx.gbInfoPage_('policy').html;
  assert.match(html, /<h1>Reglamento<\/h1>/);
  assert.match(html, /<h1>Rules<\/h1>/);
  assert.match(html, /<li>Trae tu candado<\/li>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /Borrador|<script>x/);
  assert.doesNotMatch(html, /Normas del gimnasio/, 'la hoja reemplaza el texto de fábrica');
});

test('la pestaña se crea con su texto, doGet atiende las páginas y el pie las enlaza en una línea', () => {
  const code = read('Code.gs');
  assert.match(code, /infoPages: 'Páginas informativas'/);
  assert.match(code, /name: SHEETS\.infoPages, +headers: GB_INFO_HEADERS_, seed: gbInfoDefaultRows_/);
  assert.ok(code.indexOf('gbInfoRoute_(e.parameter)') < code.indexOf("e.parameter.page === 'admin'"));
  assert.match(code, /template\.policyUrl = gbInfoUrl_\('policy'\);/);
  const footer = read('Footer/Footer.html');
  assert.equal((footer.match(/class="footer-legal"/g) || []).length, 1, 'una sola línea');
  assert.match(footer, />Políticas</);
  assert.match(footer, /return \(\/\^https\?:\\\/\\\/\/i\.test\(dom\) \? dom : 'https:\/\/' \+ dom\) \+ '\/policy';/);
  assert.doesNotMatch(footer, />Privacidad<|>Términos</);
  assert.match(footer, /karpedream\.com/);
});
