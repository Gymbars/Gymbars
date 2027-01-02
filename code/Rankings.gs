/**
 * Rankings.gs — Ranking de asistencia, retos con puntajes y visitantes que pagan por día.
 *
 *   Asistencia: se cuentan los DÍAS distintos que vino cada miembro en el mes (dos escaneos el
 *               mismo día valen uno). Empates comparten puesto (1, 2, 2, 4).
 *   Retos:      el coach crea un reto (ej. «Máximo de dominadas», «Plancha más larga»), indica si
 *               gana el valor mayor o el menor y registra puntajes. Cuenta el MEJOR puntaje de
 *               cada miembro; los empates comparten puesto (en la lista va primero quien lo logró antes).
 *   Visitantes: personas que no son miembros y pagan la entrada del día (precio_visita, Q10).
 *               Se guardan aparte (pestaña Visitantes) para no ensuciar la lista de miembros ni
 *               los recordatorios de mensualidad.
 */

var GB_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                 'septiembre', 'octubre', 'noviembre', 'diciembre'];


// ============================================================
// ===  Utilidades de ranking  ================================
// ============================================================

/**
 * Asigna `posicion` con ranking de competencia (empates comparten puesto).
 * `items` ya debe venir ordenado; `same(a, b)` dice si dos están empatados.
 */
function gbAssignPositions_(items, same) {
  items.forEach(function (it, i) {
    it.posicion = (i > 0 && same(items[i - 1], it)) ? items[i - 1].posicion : i + 1;
  });
  return items;
}

/** Periodo de un mes: { desde, hasta (exclusivo), etiqueta: 'noviembre 2026', clave: '2026-11' }. */
function gbMonthPeriod_(offset) {
  var t = gbParseDate_(gbToday_());
  var from = new Date(t.getFullYear(), t.getMonth() + (offset || 0), 1, 12);
  var to = new Date(from.getFullYear(), from.getMonth() + 1, 1, 12);
  return {
    desde: from, hasta: to,
    etiqueta: GB_MONTHS[from.getMonth()] + ' ' + from.getFullYear(),
    clave: Utilities.formatDate(from, GB_TZ, 'yyyy-MM')
  };
}

/** Meses de diferencia entre una clave 'yyyy-MM' y el mes actual (0 si la clave no es válida). */
function gbMonthOffset_(key) {
  var m = String(key || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return 0;
  var t = gbParseDate_(gbToday_());
  return (+m[1] - t.getFullYear()) * 12 + (+m[2] - 1 - t.getMonth());
}

function gbMemberNames_() {
  var names = {};
  gbList_('members').forEach(function (m) { names[m.MemberID] = gbFullName_(m); });
  return names;
}


// ============================================================
// ===  Ranking de asistencia  ================================
// ============================================================

/**
 * Ranking de asistencia de un mes.
 * @param {Object[]} [attendance] Filas de Asistencia ya leídas (si no, se leen).
 * @param {Object} [names] MemberID → nombre.
 * @param {number} [offset] 0 = este mes, -1 = mes pasado.
 * @return {{mes:string, clave:string, items:Object[]}}
 */
function gbAttendanceRanking_(attendance, names, offset) {
  var period = gbMonthPeriod_(offset || 0);
  names = names || gbMemberNames_();
  var days = {};
  (attendance || gbListTail_('attendance', 6000)).forEach(function (a) {
    var d = gbParseDate_(a.Fecha);
    // Por día de calendario (a mediodía, como period): una visita del día 1 antes de las 12 o leída de la hoja a medianoche también cuenta.
    if (d) d = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
    if (!d || d < period.desde || d >= period.hasta || !names[a.MemberID]) return;
    var id = String(a.MemberID);
    (days[id] = days[id] || {})[gbFmtDate_(d)] = true;
  });
  var items = Object.keys(days).map(function (id) {
    return { memberId: id, nombre: names[id], dias: Object.keys(days[id]).length };
  });
  items.sort(function (a, b) { return b.dias - a.dias || a.nombre.localeCompare(b.nombre, 'es'); });
  gbAssignPositions_(items, function (a, b) { return a.dias === b.dias; });
  return { mes: period.etiqueta, clave: period.clave, items: items };
}

/** Acción del panel: ranking completo de asistencia ('mes' o 'mes_pasado'). */
function gbAttendanceRankingApi_(which) {
  var r = gbAttendanceRanking_(null, null, which === 'mes_pasado' ? -1 : 0);
  return { ok: true, mes: r.mes, clave: r.clave, items: r.items };
}


// ============================================================
// ===  Retos  ================================================
// ============================================================

function gbChallengeView_(c) {
  return {
    retoId: String(c.RetoID), nombre: String(c.Nombre), descripcion: String(c.Descripcion || ''),
    unidad: String(c.Unidad || ''), mejorEs: String(c.MejorEs) === 'Menor' ? 'Menor' : 'Mayor',
    estado: String(c.Estado) === 'Cerrado' ? 'Cerrado' : 'Activo', creadoEn: gbFmtDate_(c.CreadoEn)
  };
}

/** Número limpio para mostrar (sin decimales de más). */
function gbNumText_(n) {
  return String(Math.round(Number(n) * 100) / 100);
}

/** Valor con su unidad: «25 rep», «90 seg». */
function gbValueText_(value, unit) {
  return gbNumText_(value) + (unit ? ' ' + unit : '');
}

/**
 * Ranking de un reto: el mejor puntaje de cada miembro.
 * @param {Object} challenge Fila de Retos.
 * @param {Object[]} scores Puntajes de ESE reto.
 */
function gbChallengeRanking_(challenge, scores, names) {
  var lower = String(challenge.MejorEs) === 'Menor';
  var best = {};
  scores.forEach(function (s) {
    var v = Number(s.Valor);
    if (s.Valor === '' || isNaN(v) || !names[s.MemberID]) return;
    var d = gbParseDate_(s.Fecha);
    var cur = best[s.MemberID];
    var better = !cur || (lower ? v < cur.valor : v > cur.valor) ||
      (v === cur.valor && d && cur.fecha && d < cur.fecha);
    if (better) best[s.MemberID] = { valor: v, fecha: d };
  });
  var items = Object.keys(best).map(function (id) {
    return { memberId: id, nombre: names[id], valor: best[id].valor, fecha: gbFmtDate_(best[id].fecha) };
  });
  items.sort(function (a, b) {
    return (lower ? a.valor - b.valor : b.valor - a.valor) || String(a.fecha).localeCompare(String(b.fecha)) ||
      a.nombre.localeCompare(b.nombre, 'es');
  });
  return gbAssignPositions_(items, function (a, b) { return a.valor === b.valor; });
}

/** Puntajes agrupados por RetoID. */
function gbScoresByChallenge_() {
  var map = {};
  gbList_('scores').forEach(function (s) { (map[s.RetoID] = map[s.RetoID] || []).push(s); });
  return map;
}

/** Lista de retos con su top 3 (los activos primero). */
function gbChallengesList_() {
  var compute = function () {
    if (typeof gbPrefetchTables_ === 'function') {
      gbPrefetchTables_(['challenges', 'scores', 'members']);
    }
    return gbChallengesListCompute_();
  };
  return typeof gbCachedView_ === 'function'
    ? gbCachedView_('chal:' + gbToday_(), 120, compute)
    : compute();
}

function gbChallengesListCompute_() {
  var names = gbMemberNames_();
  var byChallenge = gbScoresByChallenge_();
  var items = gbList_('challenges').map(function (c) {
    var view = gbChallengeView_(c);
    var ranking = gbChallengeRanking_(c, byChallenge[c.RetoID] || [], names);
    view.participantes = ranking.length;
    view.puntajes = (byChallenge[c.RetoID] || []).length;
    view.top = ranking.slice(0, 3);
    return view;
  });
  items.sort(function (a, b) {
    return (a.estado === b.estado ? 0 : a.estado === 'Activo' ? -1 : 1) || b.retoId.localeCompare(a.retoId);
  });
  return { ok: true, items: items };
}

/** Detalle de un reto: ranking completo y últimos puntajes registrados. */
function gbChallengeGet_(retoId) {
  var c = gbFind_('challenges', 'RetoID', retoId);
  if (!c) throw new Error('No se encontró el reto.');
  var names = gbMemberNames_();
  var scores = gbList_('scores', function (s) { return s.RetoID === c.RetoID; });
  var recent = gbSortDesc_(scores, 'Fecha').slice(0, 30).map(function (s) {
    return { puntajeId: String(s.PuntajeID), memberId: String(s.MemberID), nombre: names[s.MemberID] || String(s.MemberID),
             fecha: gbFmtDate_(s.Fecha), valor: Number(s.Valor), nota: String(s.Nota || '') };
  });
  return { ok: true, reto: gbChallengeView_(c), ranking: gbChallengeRanking_(c, scores, names), recientes: recent };
}

/** Crea o edita un reto. */
function gbChallengeSave_(input) {
  input = input || {};
  var nombre = String(input.nombre || '').replace(/\s+/g, ' ').trim().substring(0, 80);
  var errors = {};
  if (!nombre) errors.nombre = 'Ponle un nombre al reto.';
  var mejorEs = input.mejorEs === 'Menor' ? 'Menor' : 'Mayor';
  if (Object.keys(errors).length) return { ok: false, errors: errors, message: 'Revisa los campos marcados.' };

  var patch = {
    Nombre: nombre,
    Descripcion: String(input.descripcion || '').trim().substring(0, 300),
    Unidad: String(input.unidad || '').trim().substring(0, 20),
    MejorEs: mejorEs
  };
  if (input.retoId) {
    var updated = gbUpdate_('challenges', input.retoId, patch);
    if (!updated) throw new Error('No se encontró el reto.');
    return { ok: true, reto: gbChallengeView_(updated) };
  }
  patch.Estado = 'Activo';
  patch.CreadoEn = new Date();
  var saved = gbAppend_('challenges', patch);
  log_('retos', 'OK', { alta: saved.RetoID, nombre: nombre, por: gbCtx_().email });
  return { ok: true, created: true, reto: gbChallengeView_(saved) };
}

function gbChallengeSetStatus_(retoId, estado) {
  if (['Activo', 'Cerrado'].indexOf(estado) === -1) throw new Error('Estado no válido.');
  var updated = gbUpdate_('challenges', retoId, { Estado: estado });
  if (!updated) throw new Error('No se encontró el reto.');
  return { ok: true, reto: gbChallengeView_(updated) };
}

/** Borra un reto y todos sus puntajes. Solo Admin. */
function gbChallengeDelete_(retoId) {
  var c = gbFind_('challenges', 'RetoID', retoId);
  if (!c) throw new Error('No se encontró el reto.');
  return gbWithLock_(function () {
    var removed = gbRemoveWhere_('scores', 'RetoID', c.RetoID);
    gbRemove_('challenges', c.RetoID);
    log_('retos', 'OK', { baja: c.RetoID, puntajes: removed, por: gbCtx_().email });
    return { ok: true, puntajes: removed };
  });
}

/** Registra un puntaje de un miembro en un reto. */
function gbChallengeAddScore_(input) {
  input = input || {};
  var c = gbFind_('challenges', 'RetoID', input.retoId);
  if (!c) throw new Error('No se encontró el reto.');
  if (String(c.Estado) === 'Cerrado') return { ok: false, message: 'El reto está cerrado. Reábrelo para registrar puntajes.' };
  var m = gbMemberOrThrow_(input.memberId);

  var errors = {};
  var value = Number(String(input.valor == null ? '' : input.valor).replace(',', '.'));
  if (input.valor === '' || input.valor == null || isNaN(value) || value < 0 || value > 1000000) errors.valor = 'Indica el resultado (número).';
  var date = gbParseDate_(input.fecha || gbToday_());
  if (!date) errors.fecha = 'Fecha no válida.';
  else if (gbDaysBetween_(gbParseDate_(gbToday_()), date) > 0) errors.fecha = 'No puede ser futura.';
  if (Object.keys(errors).length) return { ok: false, errors: errors, message: 'Revisa los campos marcados.' };

  var saved = gbAppend_('scores', {
    RetoID: c.RetoID, MemberID: m.MemberID, Fecha: date, Valor: value,
    Nota: String(input.nota || '').trim().substring(0, 200), RegistradoPor: gbCtx_().email
  });
  var ranking = gbChallengeRanking_(c, gbList_('scores', function (s) { return s.RetoID === c.RetoID; }), gbMemberNames_());
  var mine = ranking.filter(function (r) { return r.memberId === m.MemberID; })[0];
  return { ok: true, puntajeId: saved.PuntajeID, nombre: gbFullName_(m), posicion: mine ? mine.posicion : '', total: ranking.length };
}

function gbChallengeRemoveScore_(puntajeId) {
  if (!gbRemove_('scores', puntajeId)) throw new Error('No se encontró el puntaje.');
  return { ok: true };
}


// ============================================================
// ===  Ranking de un miembro (para su ficha)  ================
// ============================================================

/** Puesto de un miembro en el ranking de asistencia del mes actual (sin leer retos). */
function gbMemberAttendanceRank_(memberId, attendance, names) {
  var att = gbAttendanceRanking_(attendance || null, names || null, 0);
  var mine = att.items.filter(function (r) { return r.memberId === memberId; })[0];
  return { mes: att.mes, total: att.items.length, posicion: mine ? mine.posicion : '', dias: mine ? mine.dias : 0 };
}

function gbMemberRanking_(memberId) {
  var names = gbMemberNames_();
  var out = {
    asistencia: gbMemberAttendanceRank_(memberId, null, names),
    retos: []
  };
  var byChallenge = gbScoresByChallenge_();
  gbList_('challenges').forEach(function (c) {
    var ranking = gbChallengeRanking_(c, byChallenge[c.RetoID] || [], names);
    var r = ranking.filter(function (x) { return x.memberId === memberId; })[0];
    if (!r) return;
    var view = gbChallengeView_(c);
    out.retos.push({ retoId: view.retoId, nombre: view.nombre, unidad: view.unidad, estado: view.estado,
                     posicion: r.posicion, total: ranking.length, valor: r.valor });
  });
  out.retos.sort(function (a, b) { return (a.estado === b.estado ? 0 : a.estado === 'Activo' ? -1 : 1) || a.posicion - b.posicion; });
  return out;
}


// ============================================================
// ===  Resumen para el panorama (Progreso)  ==================
// ============================================================

/** Top 3 de asistencia (este mes y el pasado), top 3 de cada reto activo y visitantes del mes. */
function gbRankingOverview_(attendance) {
  var names = gbMemberNames_();
  var now = gbAttendanceRanking_(attendance, names, 0);
  var prev = gbAttendanceRanking_(attendance, names, -1);
  var byChallenge = {};
  var retos = [];
  try {
    byChallenge = gbScoresByChallenge_();
    gbList_('challenges', function (c) { return String(c.Estado) !== 'Cerrado'; }).forEach(function (c) {
      var ranking = gbChallengeRanking_(c, byChallenge[c.RetoID] || [], names);
      var view = gbChallengeView_(c);
      view.participantes = ranking.length;
      view.top = ranking.slice(0, 3);
      retos.push(view);
    });
  } catch (e) { log_('retos', 'ERROR', String(e.message || e).substring(0, 200)); }

  return {
    asistencia: { mes: now.mes, clave: now.clave, top: now.items.slice(0, 3), participantes: now.items.length },
    mesPasado: { mes: prev.mes, clave: prev.clave, top: prev.items.slice(0, 3) },
    retos: retos,
    visitantes: gbDropinSummary_()
  };
}


// ============================================================
// ===  Premios: mensaje para los ganadores  ==================
// ============================================================

/**
 * Variables para los mensajes premio_asistencia / premio_reto (las usa gbMessageContext_).
 * extra: { premio, periodo ('yyyy-MM', asistencia) | retoId (reto) }
 * @return {{ref:string, vars:Object}}
 */
function gbRewardContext_(type, member, extra) {
  var premio = String(extra.premio || '').trim().substring(0, 120);
  if (!premio) throw new Error('Indica el premio.');
  var names = gbMemberNames_();
  if (type === 'premio_asistencia') {
    var att = gbAttendanceRanking_(gbList_('attendance'), names, gbMonthOffset_(extra.periodo));
    var mine = att.items.filter(function (r) { return r.memberId === member.MemberID; })[0];
    if (!mine) throw new Error(gbFullName_(member) + ' no tiene asistencias en ' + att.mes + '.');
    return { ref: att.clave, vars: { posicion: mine.posicion, valor: mine.dias, mes: att.mes, premio: premio } };
  }
  var c = gbFind_('challenges', 'RetoID', extra.retoId);
  if (!c) throw new Error('No se encontró el reto.');
  var ranking = gbChallengeRanking_(c, gbList_('scores', function (s) { return s.RetoID === c.RetoID; }), names);
  var r = ranking.filter(function (x) { return x.memberId === member.MemberID; })[0];
  if (!r) throw new Error(gbFullName_(member) + ' no tiene puntajes en este reto.');
  return { ref: String(c.RetoID), vars: { posicion: r.posicion, valor: gbValueText_(r.valor, c.Unidad), reto: String(c.Nombre), premio: premio } };
}


// ============================================================
// ===  Visitantes (pago por día)  ============================
// ============================================================

function gbDropinView_(v, admin) {
  return {
    visitaId: String(v.VisitaID), nombre: String(v.Nombre), telefono: String(v.Telefono || ''),
    fecha: gbFmtDate_(v.Fecha), hora: gbHourText_(v.FechaHora),
    monto: admin ? (Number(v.Monto) || 0) : null, nota: String(v.Nota || '')
  };
}

/** Clave para reconocer a la misma persona en otras visitas: teléfono, o nombre si no dejó teléfono. */
function gbDropinKey_(v) {
  var phone = gbNormPhone_(v.Telefono);
  return phone.length === 8 ? 'T' + phone : 'N' + gbSearchText_(v.Nombre).replace(/\s+/g, ' ').trim();
}

/** Registra la visita de alguien que no es miembro y paga el día. */
function gbDropinRegister_(input) {
  input = input || {};
  var errors = {};
  var name = String(input.nombre || '').replace(/\s+/g, ' ').trim().substring(0, 80);
  if (name.length < 2) errors.nombre = 'Escribe el nombre del visitante.';
  var phone = gbNormPhone_(input.telefono);
  if (phone && phone.length !== 8) errors.telefono = 'El teléfono debe tener 8 dígitos (o déjalo vacío).';

  // El monto lo fija la configuración; solo un Admin puede cambiarlo en una visita (promoción, cortesía…).
  var price = gbConfigNumber_('precio_visita', 10);
  var amount = price;
  if (gbIsAdmin_() && input.monto !== '' && input.monto != null) {
    amount = Number(input.monto);
    if (isNaN(amount) || amount < 0 || amount > 10000) errors.monto = 'Monto no válido.';
  }
  if (Object.keys(errors).length) return { ok: false, errors: errors, message: 'Revisa los campos marcados.' };

  var saved = gbAppend_('dropins', {
    Fecha: gbParseDate_(gbToday_()), FechaHora: new Date(), Nombre: name, Telefono: phone,
    Monto: amount, Nota: String(input.nota || '').trim().substring(0, 200), RegistradoPor: gbCtx_().email
  });
  var period = gbMonthPeriod_(0);
  var key = gbDropinKey_(saved);
  var visits = gbList_('dropins', function (v) {
    var d = gbParseDate_(v.Fecha);
    return d && d >= period.desde && d < period.hasta && gbDropinKey_(v) === key;
  }).length;
  log_('visitantes', 'OK', { visita: saved.VisitaID, monto: amount, por: gbCtx_().email });
  return { ok: true, visita: gbDropinView_(saved, gbIsAdmin_()), visitasMes: visits, precio: price };
}

/** Borra una visita registrada por error. Solo Admin. */
function gbDropinRemove_(visitaId) {
  if (!gbRemove_('dropins', visitaId)) throw new Error('No se encontró la visita.');
  return { ok: true };
}

/** Visitantes de hoy (más reciente primero). */
function gbDropinsToday_() {
  var today = gbToday_();
  var admin = gbIsAdmin_();
  var rows = gbListTail_('dropins', 300, function (v) { return gbFmtDate_(v.Fecha) === today; });
  rows.sort(function (a, b) { return gbParseDate_(b.FechaHora) - gbParseDate_(a.FechaHora); });
  var total = 0;
  rows.forEach(function (v) { total += Number(v.Monto) || 0; });
  return { items: rows.map(function (v) { return gbDropinView_(v, admin); }), total: rows.length, monto: admin ? total : null };
}

/**
 * Personas distintas que han venido como visitantes por día y todavía no son miembros.
 * Sin montos: lo usan Admin y Coach en Asistencia para volver a registrarles el día o inscribirlos como miembro.
 */
function gbDropinPeople_() {
  var period = gbMonthPeriod_(0);
  var memberPhones = {}, memberNames = {};
  gbList_('members').forEach(function (m) {
    var mp = gbNormPhone_(m.Telefono);
    if (mp.length === 8) memberPhones[mp] = true;
    var mn = gbSearchText_(gbFullName_(m)).replace(/\s+/g, ' ').trim();
    if (mn) memberNames[mn] = true;
  });

  var people = {};
  gbListTail_('dropins', 3000).forEach(function (v) {
    var d = gbParseDate_(v.Fecha);
    var dateStr = gbFmtDate_(v.Fecha);
    var key = gbDropinKey_(v);
    var p = people[key];
    if (!p) {
      p = people[key] = { nombre: String(v.Nombre || '').trim(), telefono: gbNormPhone_(v.Telefono), visitas: 0, visitasMes: 0, ultima: '' };
    }
    p.visitas++;
    if (d && d >= period.desde && d < period.hasta) p.visitasMes++;
    if (!p.ultima || dateStr >= p.ultima) {
      p.ultima = dateStr;
      if (v.Nombre) p.nombre = String(v.Nombre).trim();
      if (gbNormPhone_(v.Telefono).length === 8) p.telefono = gbNormPhone_(v.Telefono);
    }
  });

  var items = Object.keys(people).map(function (k) { return people[k]; }).filter(function (p) {
    if (!p.nombre) return false;
    if (p.telefono.length === 8 && memberPhones[p.telefono]) return false;
    var norm = gbSearchText_(p.nombre).replace(/\s+/g, ' ').trim();
    if (!p.telefono && memberNames[norm]) return false;
    return true;
  });

  items.sort(function (a, b) {
    return String(b.ultima).localeCompare(String(a.ultima)) || a.nombre.localeCompare(b.nombre, 'es');
  });
  return { ok: true, items: items };
}

/**
 * Resumen del mes: visitas, personas distintas y visitantes frecuentes (a quienes conviene ofrecer la
 * mensualidad: `frecuentes` = 4 visitas o más). Sin montos: lo ve Progreso, y Progreso no muestra dinero
 * (los entrenadores también lo ven). Lo cobrado está en Asistencia, solo para Admin.
 */
function gbDropinSummary_() {
  var period = gbMonthPeriod_(0);
  var people = {}, visits = 0;
  gbListTail_('dropins', 3000).forEach(function (v) {
    var d = gbParseDate_(v.Fecha);
    if (!d || d < period.desde || d >= period.hasta) return;
    visits++;
    var key = gbDropinKey_(v);
    var p = people[key] = people[key] || { nombre: String(v.Nombre), telefono: String(v.Telefono || ''), visitas: 0 };
    p.visitas++;
    if (v.Telefono) p.telefono = String(v.Telefono);
  });
  var list = Object.keys(people).map(function (k) { return people[k]; });
  var frequent = list.filter(function (p) { return p.visitas >= 4; })
    .sort(function (a, b) { return b.visitas - a.visitas || a.nombre.localeCompare(b.nombre, 'es'); });
  return {
    mes: period.etiqueta, visitas: visits, personas: list.length, frecuentes: frequent.slice(0, 8)
  };
}
