/**
 * Finances.gs — Finanzas del gimnasio: ingresos (mensualidades, visitantes y productos),
 * catálogo de productos con promociones y stock opcional, ventas rápidas y gastos.
 *
 * Tanto Admin como Coach tienen acceso completo a este módulo según la operación del gimnasio.
 */

var GB_EXPENSE_CATEGORIES = ['Productos', 'Servicios', 'Equipo', 'Mantenimiento', 'Otro'];

/** Redondea a 2 decimales para evitar residuos de punto flotante. */
function gbRoundMoney_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Calcula el total de vender `qty` unidades de `product`, aplicando su promoción por volumen
 * si la tiene (por ejemplo: Q3 c/u y 2 × Q5 → 1 = Q3, 2 = Q5, 3 = Q8, 4 = Q10).
 */
function gbCalcProductTotal_(product, qty) {
  var q = Math.max(1, Math.floor(Number(qty) || 1));
  var unit = Number(product.Precio !== undefined ? product.Precio : product.precio) || 0;
  var pQty = parseInt(product.PromoCantidad !== undefined ? product.PromoCantidad : product.promoCantidad, 10);
  var pPrice = Number(product.PromoPrecio !== undefined ? product.PromoPrecio : product.promoPrecio);
  if (pQty >= 2 && pPrice > 0) {
    return gbRoundMoney_(Math.floor(q / pQty) * pPrice + (q % pQty) * unit);
  }
  return gbRoundMoney_(q * unit);
}

function gbHasStock_(p) {
  return p.Stock !== '' && p.Stock !== null && p.Stock !== undefined && !isNaN(Number(p.Stock));
}

function gbProductView_(p) {
  var hasPromo = parseInt(p.PromoCantidad, 10) >= 2 && Number(p.PromoPrecio) > 0;
  var tracked = gbHasStock_(p);
  return {
    productoId: String(p.ProductoID),
    nombre: String(p.Nombre || ''),
    precio: gbRoundMoney_(p.Precio),
    promoCantidad: hasPromo ? parseInt(p.PromoCantidad, 10) : '',
    promoPrecio: hasPromo ? gbRoundMoney_(p.PromoPrecio) : '',
    stock: tracked ? Math.max(0, Math.floor(Number(p.Stock))) : '',
    activo: String(p.Activo) !== 'No'
  };
}

function gbSaleView_(s) {
  return {
    ventaId: String(s.VentaID),
    fecha: gbFmtDate_(s.Fecha),
    hora: gbHourText_(s.FechaHora),
    productoId: String(s.ProductoID || ''),
    producto: String(s.Producto || ''),
    cantidad: Number(s.Cantidad) || 1,
    total: gbRoundMoney_(s.Total),
    nota: String(s.Nota || ''),
    registradoPor: String(s.RegistradoPor || '')
  };
}

function gbExpenseView_(g) {
  return {
    gastoId: String(g.GastoID),
    fecha: gbFmtDate_(g.Fecha),
    concepto: String(g.Concepto || ''),
    categoria: String(g.Categoria || 'Otro'),
    monto: gbRoundMoney_(g.Monto),
    nota: String(g.Nota || ''),
    registradoPor: String(g.RegistradoPor || '')
  };
}


// ============================================================
// ===  Productos (catálogo, promociones y stock opcional)  ===
// ============================================================

function gbEnsureProductsSeeded_() {
  var rows = gbList_('products');
  if (!rows.length) {
    var sheet = gbSheet_('products');
    if (sheet.getLastRow() <= 1 && typeof gbProductSeed_ === 'function') {
      gbSeedIfEmpty_(ss_(), gbSpec_('products'), gbProductSeed_());
      if (typeof gbInvalidateTableLists_ === 'function') gbInvalidateTableLists_('products');
      rows = gbList_('products');
    }
  }
  return rows;
}

function gbProductsList_() {
  var items = gbEnsureProductsSeeded_().map(gbProductView_);
  items.sort(function (a, b) {
    return (a.activo === b.activo ? 0 : a.activo ? -1 : 1) || a.nombre.localeCompare(b.nombre, 'es');
  });
  return { ok: true, items: items };
}

/** Crea o actualiza un producto. */
function gbProductSave_(input) {
  input = input || {};
  var errors = {};
  var nombre = String(input.nombre == null ? '' : input.nombre).replace(/\s+/g, ' ').trim().substring(0, 80);
  if (!nombre) errors.nombre = 'Escribe el nombre del producto.';

  var precio = Number(String(input.precio == null ? '' : input.precio).replace(',', '.'));
  if (input.precio === '' || input.precio == null || isNaN(precio) || !(precio > 0) || precio > 100000) {
    errors.precio = 'Indica el precio unitario.';
  }

  var rawPQty = String(input.promoCantidad == null ? '' : input.promoCantidad).trim();
  var rawPPrice = String(input.promoPrecio == null ? '' : input.promoPrecio).replace(',', '.').trim();
  var promoCantidad = '', promoPrecio = '';
  if (rawPQty !== '' || rawPPrice !== '') {
    var pq = Number(rawPQty);
    var pp = Number(rawPPrice);
    if (!rawPQty || isNaN(pq) || Math.floor(pq) !== pq || pq < 2 || pq > 100) {
      errors.promoCantidad = 'Mínimo 2 unidades (o deja ambos vacíos).';
    } else {
      promoCantidad = pq;
    }
    if (!rawPPrice || isNaN(pp) || !(pp > 0) || pp > 100000) {
      errors.promoPrecio = 'Indica el precio de la promoción.';
    } else if (!errors.precio && !errors.promoCantidad && pp >= precio * pq) {
      errors.promoPrecio = 'Debe ser menor que Q' + gbRoundMoney_(precio * pq) + ' (' + pq + ' × Q' + gbRoundMoney_(precio) + ').';
    } else {
      promoPrecio = gbRoundMoney_(pp);
    }
  }

  var rawStock = String(input.stock == null ? '' : input.stock).trim();
  var stock = '';
  if (rawStock !== '') {
    var st = Number(rawStock);
    if (isNaN(st) || Math.floor(st) !== st || st < 0 || st > 1000000) {
      errors.stock = 'Usa un entero (0 o más) o déjalo vacío.';
    } else {
      stock = st;
    }
  }

  if (Object.keys(errors).length) {
    return { ok: false, errors: errors, message: 'Revisa los campos marcados.' };
  }

  var patch = {
    Nombre: nombre,
    Precio: gbRoundMoney_(precio),
    PromoCantidad: promoCantidad,
    PromoPrecio: promoPrecio,
    Stock: stock
  };

  return gbWithLock_(function () {
    gbEnsureProductsSeeded_();
    if (input.productoId) {
      if (input.activo !== undefined) patch.Activo = input.activo === false || input.activo === 'No' ? 'No' : 'Si';
      var updated = gbUpdate_('products', input.productoId, patch);
      if (!updated) throw new Error('No se encontró el producto.');
      log_('productos', 'EDITADO', { id: updated.ProductoID, nombre: nombre, por: gbCtx_().email });
      return { ok: true, producto: gbProductView_(updated) };
    }
    patch.Activo = 'Si';
    patch.CreadoEn = new Date();
    var saved = gbAppend_('products', patch);
    log_('productos', 'ALTA', { id: saved.ProductoID, nombre: nombre, por: gbCtx_().email });
    return { ok: true, created: true, producto: gbProductView_(saved) };
  });
}

function gbProductSetStatus_(productoId, activo) {
  var flag = activo === false || activo === 'No' ? 'No' : 'Si';
  var updated = gbUpdate_('products', productoId, { Activo: flag });
  if (!updated) throw new Error('No se encontró el producto.');
  return { ok: true, producto: gbProductView_(updated) };
}

/** Activa o desactiva varios productos a la vez. */
function gbProductsBulkStatus_(ids, activo) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('No hay productos seleccionados.');
  if (ids.length > 200) throw new Error('Demasiados productos a la vez.');
  var flag = activo === false || activo === 'No' ? 'No' : 'Si';
  var changed = gbBatchUpdateField_('products', ids, 'Activo', flag);
  log_('productos', 'OK', { activoMasivo: flag, cambiados: changed, por: gbCtx_().email });
  return { ok: true, cambiados: changed };
}

/**
 * Anula varias ventas y gastos. Usa las mismas reglas que anular uno por uno.
 * @param {Array<{tipo:string,id:string}>} items
 */
function gbFinancesBulkRemove_(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('No hay movimientos seleccionados.');
  if (items.length > 50) throw new Error('Demasiados movimientos a la vez.');
  return gbWithLock_(function () {
    var done = 0, skipped = 0;
    items.forEach(function (m) {
      var isSale = m && m.tipo === 'venta';
      // Las mensualidades y los visitantes no se anulan desde aquí; los que ya no existen se omiten.
      if (!m || (!isSale && m.tipo !== 'gasto') || !gbFind_(isSale ? 'sales' : 'expenses', isSale ? 'VentaID' : 'GastoID', m.id)) { skipped++; return; }
      if (isSale) gbSaleRemove_(m.id); else gbExpenseRemove_(m.id);
      done++;
    });
    return { ok: true, cambiados: done, omitidos: skipped };
  });
}

function gbProductDelete_(productoId) {
  if (!gbRemove_('products', productoId)) throw new Error('No se encontró el producto.');
  log_('productos', 'BAJA', { id: productoId, por: gbCtx_().email });
  return { ok: true };
}


// ============================================================
// ===  Ventas de productos  ==================================
// ============================================================

/** Registra una venta de producto, aplica la promoción si corresponde y descuenta stock si se controla. */
/** Una venta igual dentro de este tiempo se toma como doble clic y se confirma antes. */
var GB_SALE_REPEAT_MS_ = 60 * 1000;

function gbSaleRegister_(input) {
  input = input || {};
  return gbWithLock_(function () {
    gbEnsureProductsSeeded_();
    var product = gbFind_('products', 'ProductoID', input.productoId);
    if (!product) throw new Error('No se encontró el producto.');
    if (String(product.Activo) === 'No') return { ok: false, message: 'Este producto está inactivo.' };

    var errors = {};
    var qty = Number(input.cantidad == null || input.cantidad === '' ? 1 : input.cantidad);
    if (isNaN(qty) || Math.floor(qty) !== qty || qty < 1 || qty > 1000) {
      errors.cantidad = 'Indica una cantidad válida (1 o más).';
    }

    var today = gbParseDate_(gbToday_());
    var date = gbParseDate_(input.fecha || gbToday_());
    if (!date) errors.fecha = 'Fecha no válida.';
    else if (gbDaysBetween_(today, date) > 1) errors.fecha = 'La fecha no puede ser futura.';

    if (!errors.cantidad && gbHasStock_(product)) {
      var available = Math.max(0, Math.floor(Number(product.Stock)));
      if (available < qty) {
        errors.cantidad = available === 0 ? 'Producto agotado (stock 0).' : 'Solo quedan ' + available + ' en stock.';
      }
    }

    var total = !errors.cantidad ? gbCalcProductTotal_(product, qty) : 0;
    if (input.total !== undefined && input.total !== null && String(input.total).trim() !== '') {
      var custom = Number(String(input.total).replace(',', '.'));
      if (isNaN(custom) || custom < 0 || custom > 1000000) errors.total = 'Total no válido.';
      else total = gbRoundMoney_(custom);
    }

    if (Object.keys(errors).length) {
      return { ok: false, errors: errors, message: errors.cantidad || 'Revisa los campos marcados.' };
    }

    // Protección contra doble clic: la misma venta (producto, cantidad y total)
    // registrada por la misma persona en el último minuto se confirma antes.
    if (!input.force) {
      var by = gbCtx_().email;
      var since = Date.now() - GB_SALE_REPEAT_MS_;
      var repeated = gbList_('sales', function (s) {
        var at = s.FechaHora instanceof Date ? s.FechaHora.getTime() : new Date(s.FechaHora).getTime();
        return s.ProductoID === product.ProductoID && Number(s.Cantidad) === qty && Number(s.Total) === total &&
          String(s.RegistradoPor || '') === String(by || '') && at >= since;
      })[0];
      if (repeated) {
        return { ok: false, duplicate: true, venta: gbSaleView_(repeated),
                 message: 'Hace un momento se registró la misma venta (' + String(product.Nombre) + (qty > 1 ? ' × ' + qty : '') + ').' };
      }
    }

    if (gbHasStock_(product)) {
      product = gbUpdate_('products', product.ProductoID, { Stock: Math.max(0, Math.floor(Number(product.Stock)) - qty) });
    }

    var saved = gbAppend_('sales', {
      Fecha: date,
      FechaHora: new Date(),
      ProductoID: product.ProductoID,
      Producto: String(product.Nombre),
      Cantidad: qty,
      Total: total,
      Nota: String(input.nota || '').trim().substring(0, 200),
      RegistradoPor: gbCtx_().email
    });
    log_('ventas', 'OK', { venta: saved.VentaID, producto: product.ProductoID, cantidad: qty, total: total, por: gbCtx_().email });
    return { ok: true, venta: gbSaleView_(saved), producto: gbProductView_(product) };
  });
}

/** Anula una venta y devuelve las unidades al stock si el producto controla inventario. */
function gbSaleRemove_(ventaId) {
  return gbWithLock_(function () {
    var existing = gbFind_('sales', 'VentaID', ventaId);
    if (!existing) throw new Error('No se encontró la venta.');
    if (existing.ProductoID) {
      var product = gbFind_('products', 'ProductoID', existing.ProductoID);
      if (product && gbHasStock_(product)) {
        gbUpdate_('products', product.ProductoID, { Stock: Math.max(0, Math.floor(Number(product.Stock))) + (Number(existing.Cantidad) || 0) });
      }
    }
    gbRemove_('sales', existing.VentaID);
    log_('ventas', 'ANULADA', { venta: existing.VentaID, total: existing.Total, por: gbCtx_().email });
    return { ok: true };
  });
}


// ============================================================
// ===  Gastos  ===============================================
// ============================================================

function gbExpenseRegister_(input) {
  input = input || {};
  var errors = {};
  var concepto = String(input.concepto == null ? '' : input.concepto).replace(/\s+/g, ' ').trim().substring(0, 120);
  if (!concepto) errors.concepto = 'Escribe en qué se gastó.';

  var categoria = String(input.categoria || 'Productos').trim();
  if (GB_EXPENSE_CATEGORIES.indexOf(categoria) === -1) categoria = 'Otro';

  var monto = Number(String(input.monto == null ? '' : input.monto).replace(',', '.'));
  if (input.monto === '' || input.monto == null || isNaN(monto) || !(monto > 0) || monto > 1000000) {
    errors.monto = 'Indica el monto del gasto.';
  }

  var today = gbParseDate_(gbToday_());
  var date = gbParseDate_(input.fecha || gbToday_());
  if (!date) errors.fecha = 'Fecha no válida.';
  else if (gbDaysBetween_(today, date) > 1) errors.fecha = 'La fecha no puede ser futura.';

  if (Object.keys(errors).length) {
    return { ok: false, errors: errors, message: 'Revisa los campos marcados.' };
  }

  return gbWithLock_(function () {
  // Protección contra doble clic: mismo concepto, categoría, monto y fecha.
  var amount = gbRoundMoney_(monto);
  var dateText = gbFmtDate_(date);
  var repeated = input.force ? null : gbList_('expenses', function (g) {
    return gbFmtDate_(g.Fecha) === dateText && Number(g.Monto) === amount &&
      String(g.Concepto).toLowerCase() === concepto.toLowerCase() && String(g.Categoria) === categoria;
  })[0];
  if (repeated) {
    return { ok: false, duplicate: true, gasto: gbExpenseView_(repeated),
             message: 'Ya hay un gasto de Q' + amount + ' por «' + concepto + '» registrado ese día.' };
  }

  var saved = gbAppend_('expenses', {
    Fecha: date,
    Concepto: concepto,
    Categoria: categoria,
    Monto: gbRoundMoney_(monto),
    Nota: String(input.nota || '').trim().substring(0, 200),
    RegistradoPor: gbCtx_().email
  });
  log_('gastos', 'OK', { gasto: saved.GastoID, monto: saved.Monto, por: gbCtx_().email });
  return { ok: true, gasto: gbExpenseView_(saved) };
  });
}

function gbExpenseRemove_(gastoId) {
  var existing = gbFind_('expenses', 'GastoID', gastoId);
  if (!existing) throw new Error('No se encontró el gasto.');
  gbRemove_('expenses', existing.GastoID);
  log_('gastos', 'ANULADO', { gasto: existing.GastoID, monto: existing.Monto, por: gbCtx_().email });
  return { ok: true };
}


// ============================================================
// ===  Resumen financiero (ingresos, gastos y ganancia)  =====
// ============================================================

/** Resuelve el rango [desde, hasta] (inclusive, yyyy-MM-dd) y su etiqueta legible. */
function gbFinancePeriod_(filters) {
  filters = filters || {};
  var todayStr = gbToday_();
  var t = gbParseDate_(todayStr);
  var kind = String(filters.periodo || 'mes');
  var from, to, label;

  if (kind === 'hoy') {
    from = t; to = t;
    label = 'Hoy · ' + gbHumanDate_(todayStr);
  } else if (kind === 'semana') {
    from = gbWeekStart_(todayStr);
    to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6, 12);
    label = 'Semana del ' + gbHumanDate_(from);
  } else if (kind === 'mes_pasado') {
    from = new Date(t.getFullYear(), t.getMonth() - 1, 1, 12);
    to = new Date(t.getFullYear(), t.getMonth(), 0, 12);
    label = GB_MONTHS[from.getMonth()] + ' ' + from.getFullYear();
  } else if (kind === 'anio') {
    from = new Date(t.getFullYear(), 0, 1, 12);
    to = new Date(t.getFullYear(), 11, 31, 12);
    label = 'Año ' + t.getFullYear();
  } else if (kind === 'rango') {
    from = gbParseDate_(filters.desde) || new Date(t.getFullYear(), t.getMonth(), 1, 12);
    to = gbParseDate_(filters.hasta) || t;
    if (from > to) { var tmp = from; from = to; to = tmp; }
    label = gbHumanDate_(from) + ' al ' + gbHumanDate_(to);
  } else {
    kind = 'mes';
    from = new Date(t.getFullYear(), t.getMonth(), 1, 12);
    to = new Date(t.getFullYear(), t.getMonth() + 1, 0, 12);
    label = GB_MONTHS[from.getMonth()] + ' ' + from.getFullYear();
  }
  return { periodo: kind, desde: gbFmtDate_(from), hasta: gbFmtDate_(to), etiqueta: label };
}

function gbFinancesOverview_(filters) {
  var f = filters || {};
  var compute = function () {
    if (typeof gbPrefetchTables_ === 'function') {
      gbPrefetchTables_(['members', 'payments', 'dropins', 'sales', 'expenses', 'products', 'config']);
    }
    return gbFinancesOverviewCompute_(f);
  };
  if (typeof gbCachedView_ === 'function') {
    var roleKey = gbIsAdmin_() ? 'A' : 'C';
    var fKey = [f.periodo || '', f.desde || '', f.hasta || ''].join('|');
    return gbCachedView_('fin:' + gbToday_() + ':' + roleKey + ':' + fKey, 120, compute);
  }
  return compute();
}

function gbFinancesOverviewCompute_(filters) {
  var range = gbFinancePeriod_(filters);
  var todayStr = gbToday_();
  var t = gbParseDate_(todayStr);

  var names = {};
  gbList_('members').forEach(function (m) { names[m.MemberID] = gbFullName_(m); });

  var products = gbEnsureProductsSeeded_().map(gbProductView_);
  products.sort(function (a, b) {
    return (a.activo === b.activo ? 0 : a.activo ? -1 : 1) || a.nombre.localeCompare(b.nombre, 'es');
  });

  var payments = gbList_('payments');
  var dropins = gbList_('dropins');
  var sales = gbList_('sales');
  var expenses = gbList_('expenses');

  // Últimos 6 meses para la gráfica de tendencia
  var months = [];
  var monthIndex = {};
  for (var i = 5; i >= 0; i--) {
    var md = new Date(t.getFullYear(), t.getMonth() - i, 1, 12);
    var key = Utilities.formatDate(md, GB_TZ, 'yyyy-MM');
    var mName = GB_MONTHS[md.getMonth()];
    monthIndex[key] = months.length;
    months.push({
      clave: key,
      corto: mName.slice(0, 3),
      mes: mName + ' ' + md.getFullYear(),
      ingresos: 0, mensualidades: 0, visitantes: 0, productos: 0, gastos: 0, neto: 0
    });
  }

  var pMens = { monto: 0, cantidad: 0 };
  var pVis = { monto: 0, cantidad: 0 };
  var pProd = { monto: 0, ventas: 0, unidades: 0 };
  var pGas = { monto: 0, cantidad: 0 };
  var todayBox = { fecha: todayStr, mensualidades: 0, visitantes: 0, productos: 0, ingresos: 0, gastos: 0, neto: 0 };
  var byProduct = {};
  var movements = [];

  function inPeriod(dateStr) {
    return dateStr && dateStr >= range.desde && dateStr <= range.hasta;
  }

  payments.forEach(function (p) {
    var d = gbFmtDate_(p.Fecha);
    var amount = gbRoundMoney_(p.Monto);
    if (!d || !(amount > 0)) return;
    var mk = d.slice(0, 7);
    if (monthIndex[mk] !== undefined) months[monthIndex[mk]].mensualidades = gbRoundMoney_(months[monthIndex[mk]].mensualidades + amount);
    if (d === todayStr) todayBox.mensualidades = gbRoundMoney_(todayBox.mensualidades + amount);
    if (inPeriod(d)) {
      pMens.monto = gbRoundMoney_(pMens.monto + amount);
      pMens.cantidad++;
      movements.push({
        id: String(p.PagoID), tipo: 'mensualidad', fecha: d, sort: d + 'T12:00:00',
        concepto: names[p.MemberID] || String(p.MemberID),
        detalle: 'Mensualidad' + (p.Nota ? ' · ' + String(p.Nota) : ''),
        monto: amount, signo: 1, canDelete: false
      });
    }
  });

  dropins.forEach(function (v) {
    var d = gbFmtDate_(v.Fecha);
    var amount = gbRoundMoney_(v.Monto);
    if (!d) return;
    var mk = d.slice(0, 7);
    if (monthIndex[mk] !== undefined) months[monthIndex[mk]].visitantes = gbRoundMoney_(months[monthIndex[mk]].visitantes + amount);
    if (d === todayStr) todayBox.visitantes = gbRoundMoney_(todayBox.visitantes + amount);
    if (inPeriod(d)) {
      pVis.monto = gbRoundMoney_(pVis.monto + amount);
      pVis.cantidad++;
      movements.push({
        id: String(v.VisitaID), tipo: 'visitante', fecha: d, sort: gbFmtDateTime_(v.FechaHora) || (d + 'T12:00:00'),
        concepto: String(v.Nombre || 'Visitante'),
        detalle: 'Visitante por día' + (v.Nota ? ' · ' + String(v.Nota) : ''),
        monto: amount, signo: 1, canDelete: false
      });
    }
  });

  sales.forEach(function (s) {
    var d = gbFmtDate_(s.Fecha);
    var amount = gbRoundMoney_(s.Total);
    var qty = Number(s.Cantidad) || 1;
    if (!d) return;
    var mk = d.slice(0, 7);
    if (monthIndex[mk] !== undefined) months[monthIndex[mk]].productos = gbRoundMoney_(months[monthIndex[mk]].productos + amount);
    if (d === todayStr) todayBox.productos = gbRoundMoney_(todayBox.productos + amount);
    if (inPeriod(d)) {
      pProd.monto = gbRoundMoney_(pProd.monto + amount);
      pProd.ventas++;
      pProd.unidades += qty;
      var pid = String(s.ProductoID || s.Producto);
      var stat = byProduct[pid] = byProduct[pid] || { unidades: 0, monto: 0 };
      stat.unidades += qty;
      stat.monto = gbRoundMoney_(stat.monto + amount);
      movements.push({
        id: String(s.VentaID), tipo: 'venta', fecha: d, sort: gbFmtDateTime_(s.FechaHora) || (d + 'T12:00:00'),
        concepto: String(s.Producto || 'Producto') + (qty > 1 ? ' × ' + qty : ''),
        detalle: 'Producto' + (s.Nota ? ' · ' + String(s.Nota) : ''),
        monto: amount, signo: 1, canDelete: true
      });
    }
  });

  expenses.forEach(function (g) {
    var d = gbFmtDate_(g.Fecha);
    var amount = gbRoundMoney_(g.Monto);
    if (!d || !(amount > 0)) return;
    var mk = d.slice(0, 7);
    if (monthIndex[mk] !== undefined) months[monthIndex[mk]].gastos = gbRoundMoney_(months[monthIndex[mk]].gastos + amount);
    if (d === todayStr) todayBox.gastos = gbRoundMoney_(todayBox.gastos + amount);
    if (inPeriod(d)) {
      pGas.monto = gbRoundMoney_(pGas.monto + amount);
      pGas.cantidad++;
      movements.push({
        id: String(g.GastoID), tipo: 'gasto', fecha: d, sort: d + 'T12:00:00',
        concepto: String(g.Concepto || 'Gasto'),
        detalle: 'Gasto · ' + String(g.Categoria || 'Otro') + (g.Nota ? ' · ' + String(g.Nota) : ''),
        monto: amount, signo: -1, canDelete: true
      });
    }
  });

  months.forEach(function (m) {
    m.ingresos = gbRoundMoney_(m.mensualidades + m.visitantes + m.productos);
    m.neto = gbRoundMoney_(m.ingresos - m.gastos);
  });

  todayBox.ingresos = gbRoundMoney_(todayBox.mensualidades + todayBox.visitantes + todayBox.productos);
  todayBox.neto = gbRoundMoney_(todayBox.ingresos - todayBox.gastos);

  products.forEach(function (p) {
    var st = byProduct[p.productoId] || { unidades: 0, monto: 0 };
    p.vendidosPeriodo = st.unidades;
    p.ingresosPeriodo = st.monto;
  });

  movements.sort(function (a, b) {
    return String(b.sort).localeCompare(String(a.sort)) || String(b.id).localeCompare(String(a.id));
  });

  var totalIncome = gbRoundMoney_(pMens.monto + pVis.monto + pProd.monto);
  return {
    ok: true,
    rango: range,
    ingresos: {
      total: totalIncome,
      mensualidades: pMens,
      visitantes: pVis,
      productos: pProd
    },
    gastos: pGas,
    neto: gbRoundMoney_(totalIncome - pGas.monto),
    hoy: todayBox,
    meses: months,
    productos: products,
    categoriasGasto: GB_EXPENSE_CATEGORIES,
    movimientos: movements.slice(0, 250),
    totalMovimientos: movements.length
  };
}
