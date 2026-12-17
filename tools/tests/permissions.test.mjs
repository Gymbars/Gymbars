/**
 * Permisos por sección (Auth.gs + Api.gs + Modules.gs).  Ejecutar:  node --test tools/tests
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGas, fakeSheet } from './gas-sandbox.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'code');
const TOKEN = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

// Cada función del registro es un stub que anota su llamada.
const fnNames = [...new Set([
  ...readFileSync(join(CODE, 'Api.gs'), 'utf8').matchAll(/fn: (\w+)/g),
  ...readFileSync(join(CODE, 'Modules.gs'), 'utf8').matchAll(/fn: (\w+)/g)
].map(m => m[1]))].filter(n => !['gbPanelExec_', 'gbTeamGet_', 'gbTeamSave_'].includes(n));
const STUBS = `var calls = [];\n` + fnNames.map(n => `function ${n}() { calls.push('${n}'); return { ok: '${n}' }; }`).join('\n');

function load(rows, opts = {}) {
  return loadGas(['I18n/I18nService.gs', 'Auth.gs', 'Api.gs', 'Modules.gs'], {
    owner: 'owner@gym.test', extra: STUBS,
    sheets: { Usuarios: fakeSheet([['Email', 'Rol', 'Activo'], ...rows]) }, ...opts
  });
}
const tryCall = (g, action, args = []) => { try { g.ctx.gbApi(TOKEN, action, args); return 'ok'; } catch (e) { return String(e.message); } };

test('cada acción del panel tiene un permiso declarado', () => {
  const g = load([]);
  const names = Object.keys(g.ctx.gbActions_());
  const map = g.ctx.gbActionPerms_();
  assert.deepEqual(names.filter(n => !(n in map)), []);
  assert.deepEqual(Object.keys(map).filter(n => !names.includes(n)), [], 'permisos de acciones que ya no existen');
});

test('Admin y Coach conservan exactamente el acceso de antes, acción por acción', () => {
  const g = load([]);
  const registry = g.ctx.gbActions_();
  const map = g.ctx.gbActionPerms_();
  for (const role of ['Admin', 'Coach']) {
    const perms = g.ctx.gbPresetPerms_(role);
    for (const [name, def] of Object.entries(registry)) {
      assert.equal(g.ctx.gbPermAllows_(perms, map[name]), def.roles.includes(role), `${role} · ${name}`);
    }
  }
});

test('Coach sigue viendo sin datos sensibles; Admin con ellos', () => {
  const g = load([]);
  assert.equal(g.ctx.gbPresetPerms_('Coach').secrets, false);
  assert.equal(g.ctx.gbPresetPerms_('Admin').secrets, true);
  g.ctx.GB_CTX_ = { email: 'c@gym.test', role: 'Coach', perms: g.ctx.gbPresetPerms_('Coach') };
  vm.runInContext(readFileSync(join(CODE, 'Members.gs'), 'utf8').match(/function gbIsAdmin_\(\) \{[\s\S]*?\n\}/)[0], g.ctx);
  assert.equal(g.ctx.gbIsAdmin_(), false);
  g.ctx.GB_CTX_ = { email: 'a@gym.test', role: 'Admin', perms: g.ctx.gbPresetPerms_('Admin') };
  assert.equal(g.ctx.gbIsAdmin_(), true);
});

test('Personalizado: solo lo que tiene asignado; sin permisos guardados no entra', () => {
  const props = { GB_TEAM_PERMS: JSON.stringify({ 'ana@gym.test': { tabs: { finanzas: 'edit', miembros: 'view' } } }) };
  const g = load([['ana@gym.test', 'Personalizado', 'Sí'], ['bo@gym.test', 'Personalizado', 'Sí']], { props });
  g.addSession(TOKEN, 'ana@gym.test');
  assert.equal(tryCall(g, 'sales.register'), 'ok');
  assert.equal(tryCall(g, 'members.search'), 'ok');
  assert.match(tryCall(g, 'sales.remove'), /^PERM:/, 'borrar ventas pide nivel Completo');
  assert.match(tryCall(g, 'products.delete'), /^PERM:/);
  assert.match(tryCall(g, 'members.save'), /^PERM:/);
  assert.match(tryCall(g, 'payments.register'), /^PERM:/, 'pagos pide el permiso de datos sensibles');
  assert.match(tryCall(g, 'cpGetData'), /^PERM:/);
  assert.match(tryCall(g, 'team.get'), /^PERM:/);

  const h = load([['ana@gym.test', 'Personalizado', 'Sí'], ['bo@gym.test', 'Personalizado', 'Sí']], { props });
  h.addSession(TOKEN, 'bo@gym.test');
  assert.match(tryCall(h, 'members.search'), /^AUTH:/);
});

test('panel.exec revisa la acción y su refresco', () => {
  const props = { GB_TEAM_PERMS: JSON.stringify({ 'ana@gym.test': { tabs: { finanzas: 'edit' } } }) };
  const g = load([['ana@gym.test', 'Personalizado', 'Sí']], { props });
  g.addSession(TOKEN, 'ana@gym.test');
  assert.equal(tryCall(g, 'panel.exec', ['sales.register', [], 'finances.overview', []]), 'ok');
  assert.match(tryCall(g, 'panel.exec', ['sales.remove', []]), /^PERM:/);
  assert.match(tryCall(g, 'panel.exec', ['sales.register', [], 'members.search', []]), /^PERM:/);
});

test('guardar el equipo escribe la hoja y los permisos, y aplica sin esperar la caché', () => {
  const g = load([['lead@gym.test', 'Admin', 'Sí'], ['ana@gym.test', 'Coach', 'Sí']]);
  g.addSession(TOKEN, 'ana@gym.test');
  assert.equal(tryCall(g, 'sales.remove'), 'ok'); // Coach: rol en caché

  const LEAD = 'ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee';
  g.addSession(LEAD, 'lead@gym.test');
  const res = g.ctx.gbApi(LEAD, 'team.save', [[
    { email: 'lead@gym.test', role: 'Admin', active: true },
    { email: 'ana@gym.test', role: 'Personalizado', active: true, tabs: { finanzas: 'edit', ajustes: 'superpoderes' }, secrets: 'sí' }
  ]]);
  assert.equal(res.members.length, 2);
  assert.deepEqual(g.sheets.Usuarios.data.slice(1, 3).map(r => r.slice(0, 3)), [
    ['lead@gym.test', 'Admin', 'Sí'], ['ana@gym.test', 'Personalizado', 'Sí']]);
  const saved = JSON.parse(g.props.get('GB_TEAM_PERMS'))['ana@gym.test'];
  assert.equal(saved.tabs.ajustes, 'none', 'un nivel desconocido queda sin acceso');
  assert.equal(saved.secrets, false);

  assert.match(tryCall(g, 'sales.remove'), /^PERM:/, 'el cambio aplica de inmediato');
  assert.equal(tryCall(g, 'sales.register'), 'ok');
});

test('quien administra el equipo no puede quitarse a sí mismo ese permiso', () => {
  const props = { GB_TEAM_PERMS: JSON.stringify({ 'lead@gym.test': { tabs: { miembros: 'full' }, team: true } }) };
  const g = load([['lead@gym.test', 'Personalizado', 'Sí']], { props });
  g.addSession(TOKEN, 'lead@gym.test');
  assert.match(tryCall(g, 'team.save', [[{ email: 'lead@gym.test', role: 'Coach', active: true }]]), /permiso de Equipo/);
  assert.match(tryCall(g, 'team.save', [[{ email: 'x', role: 'Coach' }]]), /Correo no válido/);
  assert.match(tryCall(g, 'team.save', [[{ email: 'lead@gym.test', role: 'Jefe' }]]), /Rol no válido/);
});

test('el arranque abre una pestaña permitida y devuelve los permisos', () => {
  const props = { GB_TEAM_PERMS: JSON.stringify({ 'ana@gym.test': { tabs: { finanzas: 'view' } } }) };
  const g = load([['ana@gym.test', 'Personalizado', 'Sí']], { props });
  g.addSession(TOKEN, 'ana@gym.test');
  const res = g.ctx.cpVerifyAdminAccess(TOKEN, { bootTab: 'progreso' });
  assert.equal(res.authorized, true);
  assert.equal(res.perms.tabs.finanzas, 'view');
  assert.equal(res.boot.tab, 'finanzas');
});
