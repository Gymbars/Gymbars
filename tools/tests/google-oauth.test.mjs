/**
 * Inicio de sesión con Google mediante el cliente OAuth (ConfigPanelService.gs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGas } from './gas-sandbox.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'code');
const CLIENT_ID = 'client-123.apps.googleusercontent.com';
const EXEC = 'https://script.google.com/macros/s/GYM123/exec';
const NONCE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const OAUTH = { GOOGLE_OAUTH_CLIENT_ID: CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: 'shh' };

const idToken = claims => ['hdr', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.');
const goodClaims = (over = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600,
  nonce: NONCE, email: 'Coach@Gym.test', email_verified: true, ...over
});

function load({ props = OAUTH, claims = goodClaims(), status = 200 } = {}) {
  const g = loadGas(['ConfigPanel/ConfigPanelService.gs'], {
    props, baseUrl: 'https://script.google.com/macros/s/GYM123/u/2/exec',
    extra: 'function gbPurgeSessions_() {}'
  });
  g.fetches = [];
  g.ctx.UrlFetchApp = { fetch: (url, opts) => {
    g.fetches.push({ url, opts });
    return { getResponseCode: () => status, getContentText: () => JSON.stringify({ id_token: idToken(claims) }) };
  } };
  g.ctx.Utilities.sleep = () => {};
  g.ctx.Utilities.base64Decode = s => [...Buffer.from(s, 'base64')];
  g.ctx.Utilities.newBlob = bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') });
  return g;
}

test('sin cliente OAuth el botón no tiene dirección (el panel dice que no está configurado)', () => {
  assert.equal(load({ props: {} }).ctx.cpGoogleAuthStartUrl_(), '');
  assert.equal(load({ props: { GOOGLE_OAUTH_CLIENT_ID: CLIENT_ID } }).ctx.cpGoogleAuthStartUrl_(), '');
});

test('la antigua app compañera ya no existe: sin secreto compartido ni ruta de firma', () => {
  const g = load();
  assert.equal(typeof g.ctx.cpCompleteGoogleAuth_, 'undefined');
  const sources = ['Code.gs', 'Auth.gs', 'ConfigPanel/ConfigPanelService.gs', 'ConfigPanel/ConfigPanel.html']
    .map(f => readFileSync(join(CODE, f), 'utf8')).join('\n');
  assert.doesNotMatch(sources, /parameter\.googleAuth|gymbarsGoogleAuthUrl|GOOGLE_AUTH_SHARED_SECRET|GOOGLE_AUTH_START_URL|callback=/);
  assert.doesNotMatch(sources, /'[0-9a-f]{64}'/, 'sin secretos hex en el código');
  assert.ok(!existsSync(join(CODE, '..', 'gymbars-auth')), 'carpeta gymbars-auth eliminada');
});

test('con cliente OAuth el botón abre el selector de cuentas de Google y regresa a esta implementación', () => {
  const url = new URL(load().ctx.cpGoogleAuthStartUrl_());
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('redirect_uri'), EXEC);
  assert.equal(url.searchParams.get('scope'), 'openid email');
  assert.equal(url.searchParams.get('response_mode'), 'form_post');
  assert.doesNotMatch(url.href, /shh/);
});

test('una respuesta válida abre una sesión del panel para el correo verificado', () => {
  const g = load();
  assert.equal(g.ctx.cpCompleteGoogleOAuth_('CODE', NONCE, '').ok, true);
  assert.equal(g.fetches.length, 1);
  assert.equal(g.fetches[0].opts.payload.redirect_uri, EXEC);
  const res = g.ctx.cpGetGoogleAuthResult(NONCE);
  assert.equal(res.success, true);
  assert.equal(res.email, 'coach@gym.test');
  const session = JSON.parse(g.props.get('CP_SESSION_' + res.token));
  assert.equal(session.email, 'coach@gym.test');
});

test('abrir la misma respuesta dos veces (teléfonos) repite el éxito sin reutilizar el código', () => {
  const g = load();
  assert.equal(g.ctx.cpCompleteGoogleOAuth_('CODE', NONCE, '').ok, true);
  assert.equal(g.ctx.cpCompleteGoogleOAuth_('CODE', NONCE, '').ok, true);
  assert.equal(g.fetches.length, 1);
  assert.equal([...g.props.keys()].filter(k => k.startsWith('CP_SESSION_')).length, 1);
});

for (const [name, claims, status] of [
  ['el nonce de otro inicio', goodClaims({ nonce: 'ffffffffffffffffffffffffffffffff' })],
  ['el cliente de otra app', goodClaims({ aud: 'other.apps.googleusercontent.com' })],
  ['un token vencido', goodClaims({ exp: 1 })],
  ['un correo sin verificar', goodClaims({ email_verified: false })],
  ['un código rechazado', goodClaims(), 400]
]) {
  test(`se rechaza una respuesta con ${name}`, () => {
    const g = load({ claims, status });
    assert.equal(g.ctx.cpCompleteGoogleOAuth_('CODE', NONCE, '').ok, false);
    assert.equal(g.ctx.cpGetGoogleAuthResult(NONCE).success, false);
    assert.equal([...g.props.keys()].some(k => k.startsWith('CP_SESSION_')), false);
  });
}

test('cancelar en Google avisa al panel; un state inválido se ignora', () => {
  const g = load();
  g.ctx.cpCompleteGoogleOAuth_('', NONCE, 'access_denied');
  assert.match(g.ctx.cpGetGoogleAuthResult(NONCE).error, /Cancelaste/);
  assert.equal(g.ctx.cpCompleteGoogleOAuth_('CODE', 'x"><', '').error, 'Solicitud inválida');
  assert.equal(g.fetches.length, 0);
  assert.equal(g.ctx.cpIsGoogleOAuthCallback_({ googleAuth: 'p', sig: 's', nonce: NONCE }), false);
});

test('el panel envía nonce y state a Google', () => {
  const html = readFileSync(join(CODE, 'ConfigPanel/ConfigPanel.html'), 'utf8');
  assert.match(html, /'nonce=' \+ encodeURIComponent\(nonce\) \+ '&state=' \+ encodeURIComponent\(nonce\)/);
  assert.doesNotMatch(html, /callback=/);
  const code = readFileSync(join(CODE, 'Code.gs'), 'utf8');
  const post = code.slice(code.indexOf('function doPost(e) {'));
  assert.ok(post.indexOf('cpIsGoogleOAuthCallback_(e.parameter)') < post.indexOf('postData'));
});
