/**
 * Privacidad y términos (Legal.gs) y el pie del sitio en una sola línea.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGas } from './gas-sandbox.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'code');
const read = f => readFileSync(join(CODE, f), 'utf8');

function load(site = {}) {
  const extra = `
    function i18nBoot_() { return ''; }
    function i18nText_(lang, t) { return t; }
    function gbConfigGet_(k, f) { return f; }
    function getWebsiteData() { return { site: ${JSON.stringify(site)} }; }
    function gbWaPhone_(p) { var d = String(p || '').replace(/\\D/g, ''); return d.length === 8 ? '502' + d : ''; }
  `;
  return loadGas(['Pages.gs', 'Legal.gs'], { extra, baseUrl: 'https://script.google.com/macros/s/GYM/u/1/exec' });
}

test('la página legal responde a sus nombres en español e inglés, y a nada más', () => {
  const { ctx } = load();
  for (const page of ['legal', 'privacidad', 'terminos', 'Privacy', 'terms']) assert.equal(ctx.gbIsLegalRoute_({ page }), true, page);
  for (const page of ['admin', 'camera', '', 'legalx']) assert.equal(ctx.gbIsLegalRoute_({ page }), false, page);
  assert.equal(ctx.gbLegalUrl_(), 'https://script.google.com/macros/s/GYM/exec?page=legal');
});

test('la página incluye privacidad, términos y el contacto del gimnasio sin traducir', () => {
  const { ctx } = load({ telefono: '2222-3333', whatsapp: '5555 6666', direccion1: '5a avenida 1-23', direccion2: 'Zona 10', dominio: 'https://gymbarsgt.com/' });
  const html = ctx.gbLegalPage_().html;
  assert.match(html, /<h2 id="privacidad">Aviso de privacidad<\/h2>/);
  assert.match(html, /<h2 id="terminos">Términos y condiciones<\/h2>/);
  assert.match(html, /número de DPI/);
  assert.match(html, /República de Guatemala/);
  assert.match(html, /href="tel:22223333"/);
  assert.match(html, /https:\/\/wa\.me\/50255556666/);
  assert.match(html, /5a avenida 1-23, Zona 10/);
  assert.match(html, /<b translate="no"><a href="https:\/\/gymbarsgt\.com">gymbarsgt\.com<\/a><\/b>/);
});

test('sin datos de contacto la página remite a la recepción', () => {
  assert.match(load().ctx.gbLegalPage_().html, /Pregunta en la recepción del gimnasio\./);
});

test('cada texto de la página legal tiene su versión en inglés', () => {
  const { ctx } = load();
  const en = JSON.parse(read('I18n/en-site.html'));
  const texts = [ctx.GB_LEGAL_UPDATED_, 'Privacidad y términos', 'Aviso de privacidad', 'Términos y condiciones', 'Contacto'];
  for (const s of [...ctx.GB_LEGAL_PRIVACY_, ...ctx.GB_LEGAL_TERMS_]) texts.push(s.h, ...(s.li || []), ...(s.p || []));
  for (const t of texts) assert.ok(en[t], 'falta en en-site.html: ' + t);
});

test('doGet atiende la página legal antes que el panel y el sitio la enlaza en el pie', () => {
  const code = read('Code.gs');
  assert.ok(code.indexOf('gbIsLegalRoute_(e.parameter)') < code.indexOf("e.parameter.page === 'admin'"));
  assert.match(code, /template\.legalUrl = gbLegalUrl_\(\);/);
  const footer = read('Footer/Footer.html');
  assert.equal((footer.match(/class="footer-legal"/g) || []).length, 1, 'una sola línea');
  assert.match(footer, /Privacidad y términos/);
  assert.match(footer, /karpedream\.com/);
});
