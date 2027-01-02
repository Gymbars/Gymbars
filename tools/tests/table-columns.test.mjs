/**
 * Columnas visibles de las tablas del panel (Api.gs + Gestion/GestionCommon.html).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGas, fakeSheet } from './gas-sandbox.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'code');
const TOKEN = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const OWN = ['gbPanelExec_', 'gbTeamGet_', 'gbTeamSave_', 'gbColumnsGet_', 'gbColumnsSave_'];
const fnNames = [...new Set([
  ...readFileSync(join(CODE, 'Api.gs'), 'utf8').matchAll(/fn: (\w+)/g),
  ...readFileSync(join(CODE, 'Modules.gs'), 'utf8').matchAll(/fn: (\w+)/g)
].map(m => m[1]))].filter(n => !OWN.includes(n));
const STUBS = fnNames.map(n => `function ${n}() { return { ok: '${n}' }; }`).join('\n');

function load(rows) {
  return loadGas(['I18n/I18nService.gs', 'Auth.gs', 'Api.gs', 'Modules.gs'], {
    owner: 'owner@gym.test', extra: STUBS,
    sheets: { Usuarios: fakeSheet([['Email', 'Rol', 'Activo'], ...rows]) }
  });
}
const call = (g, action, args = []) => { try { return JSON.parse(JSON.stringify(g.ctx.gbApi(TOKEN, action, args))); } catch (e) { return String(e.message); } };

test('columnas: Admin las guarda para todos; Coach las lee pero no las cambia', () => {
  const g = load([['admin@gym.test', 'Admin', 'Sí'], ['coach@gym.test', 'Coach', 'Sí']]);
  g.addSession(TOKEN, 'admin@gym.test');
  const saved = call(g, 'columns.save', ['pagos', { hide: ['Método', 'Método'], show: [] }]);
  assert.deepEqual(saved.columns, { pagos: { hide: ['Método'], show: [] } });
  assert.match(call(g, 'columns.save', ['../x', {}]), /Tabla no válida/);

  const h = load([['admin@gym.test', 'Admin', 'Sí'], ['coach@gym.test', 'Coach', 'Sí']]);
  h.ctx.PropertiesService.getScriptProperties().setProperty('GB_TABLE_COLUMNS', JSON.stringify({ pagos: { hide: ['Método'], show: [] } }));
  h.addSession(TOKEN, 'coach@gym.test');
  assert.deepEqual(call(h, 'columns.get').columns, { pagos: { hide: ['Método'], show: [] } });
  assert.match(call(h, 'columns.save', ['pagos', { hide: [] }]), /^PERM:/);
});

test('columnas: las tablas de la ficha comparten sus columnas entre miembros y el botón pide «team»', () => {
  const common = readFileSync(join(CODE, 'ConfigPanel/Gestion/GestionCommon.html'), 'utf8');
  assert.match(common, /gbTableColumns_\(table, opts\.colsId \|\| id, opts\.before \|\| table\)/);
  assert.match(common, /wrap\.hidden = !cpCan\('team'\)/);
  const members = readFileSync(join(CODE, 'ConfigPanel/TabMiembros/TabMiembros.html'), 'utf8');
  assert.match(members, /colsId: name/);
  const retos = readFileSync(join(CODE, 'ConfigPanel/TabRetos/TabRetos.html'), 'utf8');
  assert.match(retos, /colsId: 'puntajes'/);
});
