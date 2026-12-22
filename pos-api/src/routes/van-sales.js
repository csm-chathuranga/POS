const router = require('express').Router();
const auth   = require('../middleware/auth');
const role   = require('../middleware/role');

async function requireModule(req, res, next) {
  const s = await req.models.Setting.findOne({ where: { key: 'module.van_sales.enabled' } });
  if (s?.value !== 'true') return res.status(403).json({ error: 'Van Sales module is not enabled' });
  next();
}

// Run any pending column migrations once per process per tenant
const migratedTenants = new Set();
router.use(auth, async (req, res, next) => {
  const tenant = req.tenant || '_default';
  if (!migratedTenants.has(tenant)) {
    migratedTenants.add(tenant);
    try { await require('../lib/vanSales').ensureVanSalesTables(req.db); } catch {}
  }
  next();
});

router.use(auth, (req, res, next) => requireModule(req, res, next).catch(next));

// ── Stock helpers ─────────────────────────────────────────────────────────────

async function checkStock(models, items) {
  const { Product } = models;
  const errors = [];
  for (const item of items) {
    if (!item.variant_name || !item.quantity) continue;
    const product = await Product.findOne({ where: { name: item.variant_name } });
    if (!product) { errors.push(`${item.variant_name}: no product with this exact name`); continue; }
    const available = parseFloat(product.stock_qty);
    const requested = parseFloat(item.quantity);
    if (requested > available) {
      errors.push(`${item.variant_name}: requested ${requested}, available ${available}`);
    }
  }
  if (errors.length) throw Object.assign(new Error('Insufficient stock'), { stockErrors: errors });
}

async function deductStock(models, items, userId, reference) {
  const { Product, StockMovement } = models;
  for (const item of items) {
    if (!item.variant_name || !item.quantity) continue;
    const product = await Product.findOne({ where: { name: item.variant_name } });
    if (!product) continue;
    const before = parseFloat(product.stock_qty);
    const after  = Math.max(0, before - parseFloat(item.quantity));
    await product.update({ stock_qty: after });
    await StockMovement.create({
      product_id: product.id,
      user_id:    userId,
      type:       'out',
      qty:        parseFloat(item.quantity),
      stock_before: before,
      stock_after:  after,
      reference,
      note: 'Van load',
    });
  }
}

async function returnStock(models, items, userId, reference) {
  const { Product, StockMovement } = models;
  for (const item of items) {
    const qty = parseFloat(item.qty_returned);
    if (!item.variant_name || !qty) continue;
    const product = await Product.findOne({ where: { name: item.variant_name } });
    if (!product) continue;
    const before = parseFloat(product.stock_qty);
    const after  = before + qty;
    await product.update({ stock_qty: after });
    await StockMovement.create({
      product_id: product.id,
      user_id:    userId,
      type:       'return',
      qty,
      stock_before: before,
      stock_after:  after,
      reference,
      note: 'Van unload — returned stock',
    });
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildSettlement(trip) {
  const loadMap = {};
  for (const load of trip.loads || []) {
    for (const item of load.items || []) {
      const k = item.variant_name;
      if (!loadMap[k]) loadMap[k] = { loaded: 0, unit_price: Number(item.unit_price) };
      loadMap[k].loaded += item.quantity;
    }
  }
  const transferMap = {};
  for (const tr of trip.transfer_outs || []) {
    for (const item of tr.items || []) {
      transferMap[item.variant_name] = (transferMap[item.variant_name] || 0) + item.quantity;
    }
  }
  const returnMap  = {};
  const damageMap  = {};
  const carryMap   = {};
  for (const u of trip.unload_items || []) {
    returnMap[u.variant_name] = (returnMap[u.variant_name] || 0) + u.qty_returned;
    damageMap[u.variant_name] = (damageMap[u.variant_name] || 0) + (u.qty_damaged || 0);
    carryMap[u.variant_name]  = (carryMap[u.variant_name]  || 0) + (u.qty_carry_forward || 0);
  }
  const variants = Object.entries(loadMap).map(([name, d]) => {
    const returned       = returnMap[name]   || 0;
    const damaged        = damageMap[name]   || 0;
    const transferred    = transferMap[name] || 0;
    const carried_forward = carryMap[name]   || 0;
    const sold           = Math.max(0, d.loaded - returned - damaged - transferred - carried_forward);
    return { name, loaded: d.loaded, returned, damaged, transferred, carried_forward, sold, unit_price: d.unit_price, sales_value: sold * d.unit_price };
  });
  const gross_sales    = variants.reduce((s, v) => s + v.sales_value, 0);
  const total_advances = (trip.daily_records || []).reduce((s, r) => s + Number(r.advance_given), 0);
  const total_cash     = (trip.daily_records || []).reduce((s, r) => s + Number(r.cash_handover), 0);
  return { variants, gross_sales, total_advances, total_cash, balance: gross_sales - total_advances - total_cash };
}

async function loadTrip(models, id) {
  const { VanTrip, VanLoad, VanLoadItem, VanDailyRecord, VanUnloadItem, VanTransfer, VanTransferItem } = models;
  const trip = await VanTrip.findByPk(id, { raw: false });
  if (!trip) return null;
  const t = trip.toJSON();
  const loads = await VanLoad.findAll({ where: { trip_id: id }, order: [['date', 'ASC']], raw: true });
  for (const load of loads) {
    load.items = await VanLoadItem.findAll({ where: { load_id: load.id }, raw: true });
  }
  t.loads         = loads;
  t.daily_records = await VanDailyRecord.findAll({ where: { trip_id: id }, order: [['date', 'ASC']], raw: true });
  t.unload_items  = await VanUnloadItem.findAll({ where: { trip_id: id }, raw: true });
  const transfer_outs = await VanTransfer.findAll({ where: { from_trip_id: id }, order: [['date', 'ASC']], raw: true });
  for (const tr of transfer_outs) {
    tr.items = await VanTransferItem.findAll({ where: { transfer_id: tr.id }, raw: true });
  }
  t.transfer_outs = transfer_outs;
  return t;
}

// ── GET /api/van-sales ─────────────────────────────────────────────────────────

router.get('/', async (req, res) => {
  const { VanTrip, VanDailyRecord } = req.models;
  const trips = await VanTrip.findAll({ order: [['id', 'DESC']], raw: true });
  const ids = trips.map(t => t.id);
  let dailyMap = {};
  if (ids.length) {
    const records = await VanDailyRecord.findAll({ where: { trip_id: ids }, raw: true });
    for (const r of records) {
      if (!dailyMap[r.trip_id]) dailyMap[r.trip_id] = { days: 0, total_advance: 0, total_cash: 0 };
      dailyMap[r.trip_id].days++;
      dailyMap[r.trip_id].total_advance += Number(r.advance_given);
      dailyMap[r.trip_id].total_cash    += Number(r.cash_handover);
    }
  }
  res.json(trips.map(t => ({ ...t, summary: dailyMap[t.id] || { days: 0, total_advance: 0, total_cash: 0 } })));
});

// ── POST /api/van-sales ────────────────────────────────────────────────────────

router.post('/', async (req, res) => {
  const { driver_name, vehicle_no, start_date, notes, items, carry_forward_ids } = req.body;
  if (!driver_name || !start_date) return res.status(422).json({ error: 'driver_name and start_date are required' });
  if (!Array.isArray(items) || items.length === 0) return res.status(422).json({ error: 'At least one item is required for the initial load' });

  try { await checkStock(req.models, items); } catch (e) { return res.status(422).json({ error: e.stockErrors.join('; ') }); }

  const { VanTrip, VanLoad, VanLoadItem } = req.models;
  const trip = await VanTrip.create({ driver_name, vehicle_no: vehicle_no || '', start_date, notes: notes || '', status: 'active' });
  const load = await VanLoad.create({ trip_id: trip.id, date: start_date, type: 'initial' });
  const loadedItems = items.map(i => ({
    load_id: load.id,
    variant_name: i.variant_name,
    quantity: Number(i.quantity) || 0,
    unit_price: Number(i.unit_price) || 0,
    unit_cost: Number(i.unit_cost) || 0,
  }));
  await VanLoadItem.bulkCreate(loadedItems);
  await deductStock(req.models, loadedItems, req.user?.id, `VAN-${trip.id}`);

  // Load carry-forward (freezer) items into new trip — no warehouse deduction
  if (Array.isArray(carry_forward_ids) && carry_forward_ids.length > 0) {
    const cfRows = await req.db.query(
      `SELECT * FROM van_carry_forward WHERE id IN (${carry_forward_ids.map(() => '?').join(',')}) AND consumed = 0`,
      { replacements: carry_forward_ids, type: req.db.QueryTypes.SELECT }
    );
    if (cfRows.length > 0) {
      const cfLoad = await VanLoad.create({ trip_id: trip.id, date: start_date, type: 'carry_forward', notes: 'From van freezer' });
      await VanLoadItem.bulkCreate(cfRows.map(r => ({
        load_id: cfLoad.id, variant_name: r.variant_name,
        quantity: r.quantity, unit_price: r.unit_price, unit_cost: 0,
      })));
      await req.db.query(
        `UPDATE van_carry_forward SET consumed = 1 WHERE id IN (${carry_forward_ids.map(() => '?').join(',')})`,
        { replacements: carry_forward_ids, type: req.db.QueryTypes.UPDATE }
      );
    }
  }

  res.status(201).json(await loadTrip(req.models, trip.id));
});

// ── Vans CRUD ─────────────────────────────────────────────────────────────────

router.get('/vans', async (req, res) => {
  const rows = await req.db.query('SELECT * FROM vans WHERE active = 1 ORDER BY name ASC', { type: req.db.QueryTypes.SELECT });
  res.json(rows);
});

router.post('/vans', async (req, res) => {
  const { name, vehicle_no } = req.body;
  if (!name?.trim()) return res.status(422).json({ error: 'name is required' });
  const [id] = await req.db.query(
    'INSERT INTO vans (name, vehicle_no) VALUES (?, ?)',
    { replacements: [name.trim(), (vehicle_no || '').trim()], type: req.db.QueryTypes.INSERT }
  );
  const [van] = await req.db.query('SELECT * FROM vans WHERE id = ?', { replacements: [id], type: req.db.QueryTypes.SELECT });
  res.status(201).json(van);
});

router.put('/vans/:id', async (req, res) => {
  const { name, vehicle_no } = req.body;
  if (!name?.trim()) return res.status(422).json({ error: 'name is required' });
  await req.db.query(
    'UPDATE vans SET name = ?, vehicle_no = ?, updated_at = NOW() WHERE id = ?',
    { replacements: [name.trim(), (vehicle_no || '').trim(), req.params.id], type: req.db.QueryTypes.UPDATE }
  );
  const [van] = await req.db.query('SELECT * FROM vans WHERE id = ?', { replacements: [req.params.id], type: req.db.QueryTypes.SELECT });
  if (!van) return res.status(404).json({ error: 'Van not found' });
  res.json(van);
});

router.delete('/vans/:id', async (req, res) => {
  await req.db.query('UPDATE vans SET active = 0, updated_at = NOW() WHERE id = ?',
    { replacements: [req.params.id], type: req.db.QueryTypes.UPDATE });
  res.json({ ok: true });
});

// ── Load edit / delete ────────────────────────────────────────────────────────

router.put('/loads/:loadId', async (req, res) => {
  const { VanLoad, VanLoadItem } = req.models;
  const load = await VanLoad.findByPk(req.params.loadId);
  if (!load) return res.status(404).json({ error: 'Load not found' });
  const { date, notes, items } = req.body;
  if (!Array.isArray(items) || items.length === 0) return res.status(422).json({ error: 'At least one item is required' });
  const oldItems = await VanLoadItem.findAll({ where: { load_id: load.id }, raw: true });
  await returnStock(req.models, oldItems.map(i => ({ variant_name: i.variant_name, qty_returned: i.quantity })), req.user?.id, `VAN-LOAD-EDIT-${load.id}`);
  const newItems = items.filter(i => i.variant_name?.trim() && i.quantity).map(i => ({
    load_id: load.id, variant_name: i.variant_name, quantity: Number(i.quantity) || 0,
    unit_price: Number(i.unit_price) || 0, unit_cost: Number(i.unit_cost) || 0,
  }));
  try { await checkStock(req.models, newItems); } catch (e) {
    await deductStock(req.models, oldItems.map(i => ({ variant_name: i.variant_name, quantity: i.quantity })), req.user?.id, `VAN-LOAD-EDIT-ROLLBACK-${load.id}`);
    return res.status(422).json({ error: e.stockErrors.join('; ') });
  }
  await VanLoadItem.destroy({ where: { load_id: load.id } });
  await VanLoadItem.bulkCreate(newItems);
  await deductStock(req.models, newItems, req.user?.id, `VAN-${load.trip_id}`);
  await load.update({ date: date || load.date, notes: notes ?? load.notes });
  res.json(await loadTrip(req.models, load.trip_id));
});

router.delete('/loads/:loadId', async (req, res) => {
  const { VanLoad, VanLoadItem } = req.models;
  const load = await VanLoad.findByPk(req.params.loadId);
  if (!load) return res.status(404).json({ error: 'Load not found' });
  const items = await VanLoadItem.findAll({ where: { load_id: load.id }, raw: true });
  await returnStock(req.models, items.map(i => ({ variant_name: i.variant_name, qty_returned: i.quantity })), req.user?.id, `VAN-LOAD-DEL-${load.id}`);
  await VanLoadItem.destroy({ where: { load_id: load.id } });
  const tripId = load.trip_id;
  await load.destroy();
  res.json(await loadTrip(req.models, tripId));
});

// ── GET /api/van-sales/stock ──────────────────────────────────────────────────

router.get('/stock', async (req, res) => {
  const { VanTrip, VanLoad, VanLoadItem, VanTransfer, VanTransferItem, Product } = req.models;

  const activeTrips = await VanTrip.findAll({ where: { status: 'active' }, raw: true });

  const vans = [];
  for (const trip of activeTrips) {
    const loads = await VanLoad.findAll({ where: { trip_id: trip.id }, raw: true });
    const stock = {};
    for (const load of loads) {
      const items = await VanLoadItem.findAll({ where: { load_id: load.id }, raw: true });
      for (const item of items) {
        stock[item.variant_name] = (stock[item.variant_name] || 0) + item.quantity;
      }
    }
    const transfers = await VanTransfer.findAll({ where: { from_trip_id: trip.id }, raw: true });
    for (const tr of transfers) {
      const items = await VanTransferItem.findAll({ where: { transfer_id: tr.id }, raw: true });
      for (const item of items) {
        stock[item.variant_name] = (stock[item.variant_name] || 0) - item.quantity;
      }
    }
    for (const k of Object.keys(stock)) { if (stock[k] <= 0) delete stock[k]; }
    vans.push({ trip_id: trip.id, driver_name: trip.driver_name, vehicle_no: trip.vehicle_no, stock });
  }

  const products = await Product.findAll({ where: { active: 1 }, attributes: ['name', 'stock_qty'], raw: true });
  const vanNames = new Set(vans.flatMap(v => Object.keys(v.stock)));
  const warehouse = products
    .filter(p => parseFloat(p.stock_qty) > 0 || vanNames.has(p.name))
    .map(p => ({ name: p.name, stock_qty: parseFloat(p.stock_qty) || 0 }));

  res.json({ warehouse, vans });
});

// ── Transfers ─────────────────────────────────────────────────────────────────

router.get('/transfers', async (req, res) => {
  const { VanTransfer, VanTransferItem, VanTrip } = req.models;
  const transfers = await VanTransfer.findAll({ order: [['date', 'DESC'], ['id', 'DESC']], raw: true });
  for (const tr of transfers) {
    tr.items     = await VanTransferItem.findAll({ where: { transfer_id: tr.id }, raw: true });
    tr.from_trip = await VanTrip.findByPk(tr.from_trip_id, { raw: true });
    tr.to_trip   = await VanTrip.findByPk(tr.to_trip_id,   { raw: true });
  }
  res.json(transfers);
});

router.post('/transfers', async (req, res) => {
  const { from_trip_id, to_trip_id, date, notes, items } = req.body;
  if (!from_trip_id || !to_trip_id) return res.status(422).json({ error: 'from_trip_id and to_trip_id are required' });
  if (Number(from_trip_id) === Number(to_trip_id)) return res.status(422).json({ error: 'Cannot transfer to the same trip' });
  if (!date) return res.status(422).json({ error: 'date is required' });
  if (!Array.isArray(items) || items.length === 0) return res.status(422).json({ error: 'At least one item is required' });

  const { VanTrip, VanLoad, VanLoadItem, VanTransfer, VanTransferItem } = req.models;
  const fromTrip = await VanTrip.findByPk(from_trip_id);
  if (!fromTrip) return res.status(404).json({ error: 'Source trip not found' });
  if (fromTrip.status !== 'active') return res.status(400).json({ error: 'Source trip must be active' });

  const toTrip = await VanTrip.findByPk(to_trip_id);
  if (!toTrip) return res.status(404).json({ error: 'Destination trip not found' });
  if (toTrip.status !== 'active') return res.status(400).json({ error: 'Destination trip must be active' });

  const validItems = items
    .filter(i => i.variant_name?.trim() && Number(i.quantity) > 0)
    .map(i => ({ variant_name: i.variant_name.trim(), quantity: Number(i.quantity), unit_price: Number(i.unit_price) || 0 }));
  if (!validItems.length) return res.status(422).json({ error: 'No valid items to transfer' });

  const transfer = await VanTransfer.create({ from_trip_id, to_trip_id, date, notes: notes || '' });
  await VanTransferItem.bulkCreate(validItems.map(i => ({ transfer_id: transfer.id, ...i })));

  // Add a 'transfer' type load on the destination trip (no warehouse stock movement)
  const load = await VanLoad.create({ trip_id: to_trip_id, date, type: 'transfer', notes: `Transfer from Trip #${from_trip_id}${notes ? ': ' + notes : ''}` });
  await VanLoadItem.bulkCreate(validItems.map(i => ({ load_id: load.id, variant_name: i.variant_name, quantity: i.quantity, unit_price: i.unit_price, unit_cost: 0 })));
  await transfer.update({ dest_load_id: load.id });

  res.status(201).json({ transfer_id: transfer.id, ok: true });
});

router.delete('/transfers/:transferId', async (req, res) => {
  const { VanTransfer, VanTransferItem, VanLoad, VanLoadItem } = req.models;
  const transfer = await VanTransfer.findByPk(req.params.transferId);
  if (!transfer) return res.status(404).json({ error: 'Transfer not found' });

  if (transfer.dest_load_id) {
    await VanLoadItem.destroy({ where: { load_id: transfer.dest_load_id } });
    await VanLoad.destroy({ where: { id: transfer.dest_load_id } });
  }
  await VanTransferItem.destroy({ where: { transfer_id: transfer.id } });
  await transfer.destroy();
  res.json({ ok: true });
});

// ── GET /api/van-sales/carry-forward?vehicle_no=X ─────────────────────────────

router.get('/carry-forward', async (req, res) => {
  const { vehicle_no } = req.query;
  if (!vehicle_no?.trim()) return res.json([]);
  const rows = await req.db.query(
    'SELECT * FROM van_carry_forward WHERE vehicle_no = ? AND consumed = 0 ORDER BY id ASC',
    { replacements: [vehicle_no.trim()], type: req.db.QueryTypes.SELECT }
  );
  res.json(rows);
});

// ── PUT /api/van-sales/:id ────────────────────────────────────────────────────

router.put('/:id', async (req, res) => {
  const { VanTrip } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  const { driver_name, vehicle_no, start_date, notes } = req.body;
  if (!driver_name?.trim()) return res.status(422).json({ error: 'driver_name is required' });
  await trip.update({ driver_name: driver_name.trim(), vehicle_no: (vehicle_no || '').trim(), start_date: start_date || trip.start_date, notes: notes ?? trip.notes });
  res.json(await loadTrip(req.models, trip.id));
});

// ── GET /api/van-sales/:id ────────────────────────────────────────────────────

router.get('/:id', async (req, res) => {
  const trip = await loadTrip(req.models, req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  res.json(trip);
});

// ── POST /api/van-sales/:id/daily ─────────────────────────────────────────────

router.post('/:id/daily', async (req, res) => {
  const { VanTrip, VanDailyRecord } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status === 'closed') return res.status(400).json({ error: 'Trip is closed' });

  const { date, advance_given, cash_handover, notes } = req.body;
  if (!date) return res.status(422).json({ error: 'date is required' });

  const [record] = await VanDailyRecord.upsert({
    trip_id: trip.id,
    date,
    advance_given: advance_given !== undefined ? Number(advance_given) : 5000,
    cash_handover: Number(cash_handover) || 0,
    notes: notes || '',
  });
  res.json(record);
});

// ── POST /api/van-sales/:id/refill ────────────────────────────────────────────

router.post('/:id/refill', async (req, res) => {
  const { VanTrip, VanLoad, VanLoadItem } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status === 'closed') return res.status(400).json({ error: 'Trip is closed' });

  const { date, items, notes } = req.body;
  if (!date) return res.status(422).json({ error: 'date is required' });
  if (!Array.isArray(items) || items.length === 0) return res.status(422).json({ error: 'At least one item is required' });

  try { await checkStock(req.models, items); } catch (e) { return res.status(422).json({ error: e.stockErrors.join('; ') }); }

  const load = await VanLoad.create({ trip_id: trip.id, date, type: 'refill', notes: notes || '' });
  const refillItems = items.map(i => ({
    load_id: load.id,
    variant_name: i.variant_name,
    quantity: Number(i.quantity) || 0,
    unit_price: Number(i.unit_price) || 0,
    unit_cost: Number(i.unit_cost) || 0,
  }));
  await VanLoadItem.bulkCreate(refillItems);
  await deductStock(req.models, refillItems, req.user?.id, `VAN-${trip.id}`);
  res.json(await loadTrip(req.models, trip.id));
});

// ── POST /api/van-sales/:id/unload ────────────────────────────────────────────

router.post('/:id/unload', async (req, res) => {
  const { VanTrip, VanUnloadItem } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status === 'closed') return res.status(400).json({ error: 'Trip is already closed' });

  const { date, items } = req.body;
  if (!date) return res.status(422).json({ error: 'date is required' });
  if (!Array.isArray(items) || items.length === 0) return res.status(422).json({ error: 'At least one unload item is required' });

  await VanUnloadItem.destroy({ where: { trip_id: trip.id } });
  const unloadItems = items.map(i => ({
    trip_id:           trip.id,
    date,
    variant_name:      i.variant_name,
    qty_returned:      Number(i.qty_returned)      || 0,
    qty_damaged:       Number(i.qty_damaged)       || 0,
    qty_carry_forward: Number(i.qty_carry_forward) || 0,
  }));
  await VanUnloadItem.bulkCreate(unloadItems);
  // Only return warehouse stock for qty_returned (carry_forward items stay in the van)
  await returnStock(req.models, unloadItems, req.user?.id, `VAN-${trip.id}`);

  // Save carry-forward items to van_carry_forward for the next trip
  const cfItems = unloadItems.filter(i => i.qty_carry_forward > 0);
  if (cfItems.length > 0) {
    // Build unit_price map from trip loads
    const loads = await req.models.VanLoad.findAll({ where: { trip_id: trip.id }, raw: true });
    const priceMap = {};
    for (const ld of loads) {
      const ldItems = await req.models.VanLoadItem.findAll({ where: { load_id: ld.id }, raw: true });
      for (const it of ldItems) priceMap[it.variant_name] = Number(it.unit_price);
    }
    const ph = cfItems.map(() => '(?,?,?,?,?)').join(',');
    const vals = cfItems.flatMap(i => [trip.id, trip.vehicle_no || '', i.variant_name, i.qty_carry_forward, priceMap[i.variant_name] || 0]);
    await req.db.query(
      `INSERT INTO van_carry_forward (from_trip_id, vehicle_no, variant_name, quantity, unit_price) VALUES ${ph}`,
      { replacements: vals, type: req.db.QueryTypes.INSERT }
    );
  }

  await trip.update({ status: 'closed', end_date: date });
  res.json(await loadTrip(req.models, trip.id));
});

// ── POST /api/van-sales/:id/reopen ───────────────────────────────────────────
router.post('/:id/reopen', async (req, res) => {
  const { VanTrip, VanUnloadItem } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status !== 'closed') return res.status(400).json({ error: 'Trip is not closed' });

  const unloadItems = await VanUnloadItem.findAll({ where: { trip_id: trip.id }, raw: true });

  // Reverse the stock that was returned during unload
  const { Product, StockMovement } = req.models;
  for (const item of unloadItems) {
    const qty = parseFloat(item.qty_returned) || 0;
    if (!item.variant_name || !qty) continue;
    const product = await Product.findOne({ where: { name: item.variant_name } });
    if (!product) continue;
    const before = parseFloat(product.stock_qty);
    const after  = Math.max(0, before - qty);
    await product.update({ stock_qty: after });
    await StockMovement.create({
      product_id: product.id,
      user_id:    req.user.id,
      type:       'out',
      qty,
      stock_before: before,
      stock_after:  after,
      reference:  `VAN-${trip.id}`,
      note:       'Van trip reopened — reversed unload',
    });
  }

  await VanUnloadItem.destroy({ where: { trip_id: trip.id } });
  await trip.update({ status: 'active', end_date: null });
  res.json(await loadTrip(req.models, trip.id));
});

// ── GET /api/van-sales/:id/settlement ─────────────────────────────────────────

router.get('/:id/settlement', async (req, res) => {
  const trip = await loadTrip(req.models, req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status !== 'closed') return res.status(400).json({ error: 'Trip must be unloaded before settlement' });
  res.json(buildSettlement(trip));
});

// ── DELETE /api/van-sales/:id ─────────────────────────────────────────────────

router.delete('/:id', role('admin'), async (req, res) => {
  const { VanTrip, VanLoad, VanLoadItem, VanDailyRecord, VanUnloadItem } = req.models;
  const trip = await VanTrip.findByPk(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.status === 'closed') return res.status(400).json({ error: 'Cannot delete a closed trip' });

  // Restore stock for all loaded items before deleting
  const loads = await VanLoad.findAll({ where: { trip_id: trip.id } });
  for (const load of loads) {
    const items = await VanLoadItem.findAll({ where: { load_id: load.id }, raw: true });
    const restoreItems = items.map(i => ({ variant_name: i.variant_name, qty_returned: i.quantity }));
    await returnStock(req.models, restoreItems, req.user?.id, `VAN-DELETE-${trip.id}`);
  }

  for (const l of loads) await VanLoadItem.destroy({ where: { load_id: l.id } });
  await VanLoad.destroy({ where: { trip_id: trip.id } });
  await VanUnloadItem.destroy({ where: { trip_id: trip.id } });
  await VanDailyRecord.destroy({ where: { trip_id: trip.id } });
  await trip.destroy();
  res.json({ ok: true });
});

module.exports = router;
