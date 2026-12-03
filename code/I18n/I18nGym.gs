/** I18nGym.gs — Textos de las plantillas de mensajes, para traducirlos en la pestaña Idiomas. */
function i18nExtraContent_() {
  var out = [];
  gbList_('templates').concat(gbTemplateSeed_().map(function (r) { return { Asunto: r[2], Texto: r[3] }; })).forEach(function (r) {
    [r.Asunto, r.Texto].forEach(function (t) { out.push({ area: 'Mensajes', text: String(t || '') }); });
  });
  return out;
}
