import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../code');
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');

/** I18nService.gs with sheets in memory. */
function load({ translate } = {}) {
  const sheets = {};
  const props = {};
  const makeSheet = () => {
    let rows = [];
    return {
      rows: () => rows,
      getLastRow: () => rows.length,
      getMaxRows: () => 1000,
      getDataRange: () => ({ getValues: () => rows.map(r => [...r]) }),
      setFrozenRows() {},
      getRange(r, c, n, w) {
        const range = {
          setNumberFormat: () => range, setFontWeight: () => range,
          setValues(v) { v.forEach((x, i) => { rows[r - 1 + i] = [...x]; }); return range; },
          clearContent() { rows = rows.slice(0, r - 1); return range; }
        };
        return range;
      }
    };
  };
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet()) };
  const file = name => ({ getRawContent: () => read(name + '.html'), getContent: () => read(name + '.html') });
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    HtmlService: { createTemplateFromFile: file, createHtmlOutputFromFile: file },
    LanguageApp: { translate: translate || (t => t) },
    getWebsiteData: () => ({ products: [{ id: 'PROD-1', name: 'Recarga de diamantes', description: 'Línea uno\nLínea dos', imageUrl: 'https://x.com/a' }] })
  };
  vm.createContext(ctx);
  vm.runInContext(read('I18n/I18nService.gs'), ctx);
  return { ctx, sheets, props };
}
const plain = o => JSON.parse(JSON.stringify(o));

test('the English files are valid, keep the same spaces and match the build number', () => {
  const hash = crypto.createHash('sha1').update(read('I18n/en-site.html')).update(read('I18n/en-admin.html')).digest('hex').slice(0, 10);
  assert.equal(/I18N_BUILD_ = '([^']*)'/.exec(read('I18n/I18nService.gs'))[1], hash, 'update I18N_BUILD_ to ' + hash);
  for (const f of ['en-site', 'en-admin']) {
    const d = JSON.parse(read(`I18n/${f}.html`));
    assert.ok(Object.keys(d).length > 200);
    for (const [k, v] of Object.entries(d)) {
      assert.equal(k, k.replace(/\s+/g, ' ').trim());
      const holes = s => (s.match(/\{[^{}]*\}/g) || []).sort().join();
      assert.equal(holes(v), holes(k), k);
    }
  }
});

test('Spanish and English are active until an admin changes it; with one language the page knows it', () => {
  const { ctx } = load();
  let cfg = plain(ctx.i18nConfig_('site'));
  assert.deepEqual(cfg.langs.map(l => l.code), ['es', 'en']);
  assert.equal(cfg.def, 'es');
  assert.equal(cfg.has.en, true);
  assert.equal(cfg.has.es, false);
  ctx.adminI18nSaveLanguage_('en', { code: 'en', name: 'English', active: false });
  cfg = plain(ctx.i18nConfig_('site'));
  assert.deepEqual(cfg.langs.map(l => l.code), ['es']);
  assert.deepEqual(plain(ctx.getI18n('site', 'en')), {}, 'an inactive language gives no texts');
});

test('languages: rules', () => {
  const { ctx } = load();
  assert.throws(() => ctx.adminI18nSaveLanguage_('es', { code: 'es', name: 'Español', active: false }), /predeterminado/);
  assert.throws(() => ctx.adminI18nSaveLanguage_('', { code: 'en', name: 'Otra vez', active: true }), /ya existe/);
  assert.throws(() => ctx.adminI18nSaveLanguage_('', { code: 'x y', name: 'Malo', active: true }), /código/);
  assert.throws(() => ctx.adminI18nSaveLanguage_('', { code: 'fr', name: '=1+1', active: true }), /no es válido/);
  assert.throws(() => ctx.adminI18nDeleteLanguage_('es'), /predeterminado/);
  ctx.adminI18nSaveLanguage_('', { code: 'fr', name: 'Français', active: true, def: true });
  assert.equal(ctx.i18nLanguages_().find(l => l.def).code, 'fr');
  ctx.adminI18nDeleteLanguage_('es');
  assert.deepEqual(plain(ctx.i18nLanguages_()).map(l => l.code), ['en', 'fr']);
});

test('texts: an admin changes one, Spanish included, and can go back', () => {
  const { ctx, props } = load();
  const builtIn = ctx.getI18n('site', 'en')['Contacto'];
  ctx.adminI18nSaveText_('en', 'Contacto', 'Get in touch');
  assert.equal(ctx.getI18n('site', 'en')['Contacto'], 'Get in touch');
  ctx.adminI18nSaveText_('es', 'Contacto', 'Contáctanos');
  assert.equal(ctx.getI18n('site', 'es')['Contacto'], 'Contáctanos');
  assert.equal(ctx.i18nConfig_('site').has.es, true);
  assert.equal(ctx.i18nText_('es', 'Contacto'), 'Contáctanos');
  const before = props.I18N_VERSION;
  ctx.adminI18nSaveText_('en', 'Contacto', '');
  assert.equal(ctx.getI18n('site', 'en')['Contacto'], builtIn);
  assert.notEqual(props.I18N_VERSION, before, 'browsers read the texts again');
  assert.throws(() => ctx.adminI18nSaveText_('en', 'Página {} de {}', 'Page {}'), /llaves/);
  assert.throws(() => ctx.adminI18nSaveText_('en', 'Hola {nombre}', 'Hi {name}'), /llaves/);
  assert.throws(() => ctx.adminI18nSaveText_('zz', 'Contacto', 'x'), /ya no existe/);
});

test('products can be translated, one line at a time; the panel keeps the original', () => {
  const { ctx } = load();
  assert.deepEqual(plain(ctx.i18nContent_()).map(c => c.text), ['Recarga de diamantes', 'Línea uno', 'Línea dos']);
  ctx.adminI18nSaveText_('en', 'Recarga de diamantes', 'Diamond top-up');
  assert.equal(ctx.getI18n('site', 'en')['Recarga de diamantes'], 'Diamond top-up');
  assert.equal(ctx.getI18n('admin', 'en')['Recarga de diamantes'], undefined);
  assert.ok(ctx.getI18n('admin', 'en')['Idiomas']);
  assert.equal(ctx.getI18n('site', 'en')['Nuevo idioma'], undefined, 'panel texts are not sent to the site');
});

test('automatic translation keeps the spaces and does not overwrite corrections', () => {
  const { ctx } = load({ translate: t => (t === 'Mal {}' ? 'Bad' : 'EN ' + t) });
  ctx.adminI18nSaveText_('en', 'Corregido', 'Fixed');
  const r = plain(ctx.adminI18nAuto_('en', ['Uno', 'Corregido', 'Mal {}', 'Dos {}']));
  assert.equal(r.failed, 1);
  const d = ctx.getI18n('site', 'en');
  assert.equal(d['Uno'], 'EN Uno');
  assert.equal(d['Dos {}'], 'EN Dos {}');
  assert.equal(d['Corregido'], 'Fixed');
  assert.equal(d['Mal {}'], undefined);
  assert.throws(() => ctx.adminI18nAuto_('es', ['Uno']), /original/);
});

test('emails and messages: chosen language, default when it is not active, Spanish without translation', () => {
  const { ctx } = load();
  ctx.adminI18nSaveText_('en', 'Hola {nombre}', 'Hi {nombre}');
  assert.equal(ctx.i18nText_('en', 'Hola {nombre}\n\nTexto sin traducir'), 'Hi {nombre}\n\nTexto sin traducir');
  assert.equal(ctx.i18nText_('fr', 'Hola {nombre}'), 'Hola {nombre}');
  assert.equal(ctx.i18nText_(undefined, 'Hola {nombre}'), 'Hola {nombre}');
});

test('the settings in the page cannot close the script', () => {
  const { ctx } = load();
  ctx.adminI18nSaveLanguage_('', { code: 'xx', name: '</script><b>', active: true });
  assert.ok(!ctx.i18nBoot_('site').split('</script>')[0].includes('<b>'));
});

test('only getI18n can be called from the browser', () => {
  const names = [...read('I18n/I18nService.gs').matchAll(/^function (\w+)\(/gm)].map(m => m[1]).filter(n => !n.endsWith('_'));
  assert.deepEqual(names, ['getI18n']);
});

test('the tablet uses the same engine', t => {
  const tablet = path.join(ROOT, '../../gymbars-checkin/i18n.js');
  if (!fs.existsSync(tablet)) return t.skip('sibling gymbars-checkin repo not present');
  const engine = /<script>\n([\s\S]*?)<\/script>/.exec(read('I18n/I18n.html'))[1].replace(/^  /gm, '');
  const copy = fs.readFileSync(tablet, 'utf8');
  assert.equal(copy.slice(copy.indexOf('\n') + 1), engine);
});

test('attendance and ranking labels translate cleanly into English', () => {
  const { ctx } = load();
  const d = plain(ctx.getI18n('site', 'en'));
  assert.equal(d['Asistencia'], 'Attendance');
  assert.equal(d['Ranking de asistencia'], 'Attendance ranking');
  assert.equal(d['Sin visitas registradas'], 'No visits recorded');
  assert.equal(d['Sin asistencia en {}'], 'No attendance in {}');
  assert.equal(d['Última visita {}'], 'Last visit {}');
  assert.equal(d['· {} visita en 30 días'], '· {} visit in 30 days');
  assert.equal(d['· {} visitas en 30 días'], '· {} visits in 30 days');
  assert.equal(d['#{} de {}'], '#{} of {}');
  assert.equal(d['· {} día en {}'], '· {} day in {}');
  assert.equal(d['· {} días en {}'], '· {} days in {}');
  assert.equal(d['#{} de {} · {} día en {}'], '#{} of {} · {} day in {}');
  assert.equal(d['#{} de {} · {} días en {}'], '#{} of {} · {} days in {}');
});
