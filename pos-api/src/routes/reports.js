const router = require('express').Router();
const { Op }  = require('sequelize');
const auth    = require('../middleware/auth');

function dateRange(req) {
  const from = req.query.date_from || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const to   = req.query.date_to   || new Date().toISOString().slice(0, 10);
  return [`${from} 00:00:00`, `${to} 23:59:59`];
}

// GET /api/reports/today
router.get('/today', auth, async (req, res) => {
  const db   = req.db;
  const today = new Date().toISOString().slice(0, 10);

  const [sales, byPayment] = await Promise.all([
    db.query(`SELECT id, invoice_no, total, discount, tax, paid, balance, created_at FROM sales WHERE DATE(created_at) = ? AND status != 'held' ORDER BY id DESC`, { replacements: [today], type: db.QueryTypes.SELECT }),
    db.query(`SELECT p.method, SUM(p.amount) as total, COUNT(DISTINCT p.sale_id) as count FROM payments p JOIN sales s ON p.sale_id = s.id WHERE DATE(s.created_at) = ? AND s.status != 'held' GROUP BY p.method`, { replacements: [today], type: db.QueryTypes.SELECT }),
  ]);

  const summary = {
    total_sales:    sales.length,
    total_revenue:  sales.reduce((a, s) => a + parseFloat(s.total), 0),
    total_discount: sales.reduce((a, s) => a + parseFloat(s.discount), 0),
    total_tax:      sales.reduce((a, s) => a + parseFloat(s.tax), 0),
  };
  res.json({ sales, summary, byPayment, date: today });
});

// GET /api/reports/day-end?date=
router.get('/day-end', auth, async (req, res) => {
  const db   = req.db;
  const date = req.query.date || new Date().toISOString().slice(0, 10);

  const [sales, byPayment, costRows, saleCosts] = await Promise.all([
    db.query(`SELECT s.*, u.name as user_name FROM sales s JOIN users u ON s.user_id = u.id WHERE DATE(s.created_at) = ? AND s.status != 'held' ORDER BY s.id`, { replacements: [date], type: db.QueryTypes.SELECT }),
    db.query(`SELECT p.method, SUM(p.amount) as total, COUNT(DISTINCT p.sale_id) as count FROM payments p JOIN sales s ON p.sale_id = s.id WHERE DATE(s.created_at) = ? AND s.status != 'held' GROUP BY p.method`, { replacements: [date], type: db.QueryTypes.SELECT }),
    db.query(`SELECT SUM(IF(si.cost_price > 0, si.cost_price, si.unit_price) * si.qty) as total_cost FROM sale_items si JOIN sales s ON si.sale_id = s.id WHERE DATE(s.created_at) = ? AND s.status != 'held'`, { replacements: [date], type: db.QueryTypes.SELECT }),
    db.query(`SELECT si.sale_id, SUM(IF(si.cost_price > 0, si.cost_price, si.unit_price) * si.qty) as cost FROM sale_items si JOIN sales s ON si.sale_id = s.id WHERE DATE(s.created_at) = ? AND s.status != 'held' GROUP BY si.sale_id`, { replacements: [date], type: db.QueryTypes.SELECT }),
  ]);

  const total_cost = parseFloat(costRows[0]?.total_cost || 0);
  const costBySale = {};
  for (const r of saleCosts) costBySale[r.sale_id] = parseFloat(r.cost || 0);
  const salesWithCost = sales.map(s => ({ ...s, cost: costBySale[s.id] || 0 }));
  const summary = {
    total_bills:    sales.length,
    total_revenue:  sales.reduce((a, s) => a + parseFloat(s.total), 0),
    total_discount: sales.reduce((a, s) => a + parseFloat(s.discount), 0),
    total_paid:     sales.reduce((a, s) => a + parseFloat(s.paid), 0),
    total_balance:  sales.reduce((a, s) => a + parseFloat(s.balance), 0),
    total_cost,
  };
  res.json({ sales: salesWithCost, summary, byPayment, date });
});

// GET /api/reports/monthly?month=2026-07
router.get('/monthly', auth, async (req, res) => {
  const db = req.db;
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const [year, mo] = month.split('-');
  const start = `${month}-01 00:00:00`;
  const end   = new Date(year, mo, 0).toISOString().slice(0, 10) + ' 23:59:59';

  const byDay = await db.query(`
    SELECT DATE(created_at) as date, SUM(total) as total, SUM(discount) as discount, COUNT(*) as count
    FROM sales WHERE created_at BETWEEN ? AND ? AND status != 'held'
    GROUP BY DATE(created_at) ORDER BY date
  `, { replacements: [start, end], type: db.QueryTypes.SELECT });

  res.json({ byDay, summary: { month, total_revenue: byDay.reduce((a, d) => a + parseFloat(d.total), 0), total_sales: byDay.reduce((a, d) => a + d.count, 0) } });
});

// GET /api/reports/top-products
router.get('/top-products', auth, async (req, res) => {
  const db = req.db;
  const from = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const topProducts = await db.query(`
    SELECT si.product_id, si.product_name, SUM(si.qty) as total_qty,
           SUM(si.total) as total_revenue, COUNT(DISTINCT si.sale_id) as sale_count
    FROM sale_items si JOIN sales s ON si.sale_id = s.id
    WHERE s.created_at >= ? AND s.status != 'held'
    GROUP BY si.product_id, si.product_name ORDER BY total_qty DESC LIMIT 10
  `, { replacements: [`${from} 00:00:00`], type: db.QueryTypes.SELECT });

  res.json({ topProducts, from, to: new Date().toISOString().slice(0, 10) });
});

// GET /api/reports/low-stock
router.get('/low-stock', auth, async (req, res) => {
  const { Product, Category } = req.models;
  const db = req.db;
  const products = await Product.findAll({
    where: {
      active: true,
      [Op.or]: [
        { stock_qty: { [Op.lte]: 0 } },
        db.literal('(alert_qty > 0 AND stock_qty <= alert_qty)'),
      ],
    },
    include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
    order: [['stock_qty', 'ASC']],
  });
  res.json({ products });
});

// GET /api/reports/profit?date_from=&date_to=
router.get('/profit', auth, async (req, res) => {
  const db = req.db;
  const [from, to] = dateRange(req);

  const [items, salesSummary] = await Promise.all([
    db.query(`
      SELECT si.product_id, si.product_name, si.unit_price,
             IF(si.cost_price > 0, si.cost_price, si.unit_price) as cost_price,
             (si.unit_price - IF(si.cost_price > 0, si.cost_price, si.unit_price)) as unit_profit,
             SUM(si.qty) as total_qty,
             SUM(si.unit_price * si.qty) as gross_revenue,
             SUM(si.discount) as total_item_discount,
             SUM(si.total) as net_revenue,
             SUM(IF(si.cost_price > 0, si.cost_price, si.unit_price) * si.qty) as total_cost,
             SUM((si.unit_price - IF(si.cost_price > 0, si.cost_price, si.unit_price)) * si.qty) as gross_profit
      FROM sale_items si JOIN sales s ON si.sale_id = s.id
      WHERE s.created_at BETWEEN ? AND ? AND s.status != 'held'
      GROUP BY si.product_id, si.product_name, si.unit_price, si.cost_price
      ORDER BY si.product_name
    `, { replacements: [from, to], type: db.QueryTypes.SELECT }),
    db.query(`SELECT COUNT(*) as total_bills, SUM(subtotal) as subtotal, SUM(discount) as bill_discount, SUM(total) as net_total FROM sales WHERE created_at BETWEEN ? AND ? AND status != 'held'`, { replacements: [from, to], type: db.QueryTypes.SELECT }),
  ]);

  const ss          = salesSummary[0] || {};
  const grossRevenue  = items.reduce((a, i) => a + parseFloat(i.gross_revenue), 0);
  const itemDiscount  = items.reduce((a, i) => a + parseFloat(i.total_item_discount), 0);
  const billDiscount  = parseFloat(ss.bill_discount || 0);
  const totalDiscount = itemDiscount + billDiscount;
  const totalCost     = items.reduce((a, i) => a + parseFloat(i.total_cost), 0);
  const grossProfit   = items.reduce((a, i) => a + parseFloat(i.gross_profit), 0);

  res.json({
    items,
    summary: {
      total_bills: parseInt(ss.total_bills || 0),
      gross_revenue: grossRevenue, item_discount: itemDiscount, bill_discount: billDiscount,
      total_discount: totalDiscount, net_revenue: grossRevenue - totalDiscount,
      total_cost: totalCost, gross_profit: grossProfit, net_profit: grossProfit - totalDiscount,
    },
    date_from: req.query.date_from, date_to: req.query.date_to,
  });
});

// GET /api/reports/credit-customers
router.get('/credit-customers', auth, async (req, res) => {
  const { Customer } = req.models;
  const customers = await Customer.findAll({
    where: { credit_balance: { [Op.gt]: 0 } },
    order: [['credit_balance', 'DESC']],
  });
  const totalCredit = customers.reduce((a, c) => a + parseFloat(c.credit_balance), 0);
  res.json({ customers, totalCredit });
});

// GET /api/reports/stock-summary
router.get('/stock-summary', auth, async (req, res) => {
  const { Product, Category } = req.models;
  const { Op } = require('sequelize');
  const where = { active: true };
  if (req.query.search) {
    const s = req.query.search;
    where[Op.or] = [{ name: { [Op.like]: `%${s}%` } }, { sku: { [Op.like]: `%${s}%` } }];
  }
  if (req.query.category_id) where.category_id = req.query.category_id;

  const page  = parseInt(req.query.page || '1');
  const limit = Math.min(parseInt(req.query.limit || '50'), 9999);
  const { count, rows } = await Product.findAndCountAll({
    where,
    include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
    order: [['id', 'ASC']],
    limit,
    offset: (page - 1) * limit,
  });

  const all = await Product.findOne({
    where: { active: true },
    attributes: [
      [Product.sequelize.fn('COUNT', Product.sequelize.col('id')), 'total_products'],
      [Product.sequelize.fn('SUM', Product.sequelize.col('stock_qty')), 'total_units'],
      [Product.sequelize.literal('SUM(cost_price * stock_qty)'), 'total_cost_value'],
      [Product.sequelize.literal('SUM(selling_price * stock_qty)'), 'total_retail_value'],
    ],
    raw: true,
  });

  res.json({ products: { data: rows, total: count, page, last_page: Math.ceil(count / limit) }, summary: all });
});

// GET /api/reports/revenue
router.get('/revenue', auth, async (req, res) => {
  const db = req.db;
  const [from, to] = dateRange(req);

  const [byDay, billDiscountsByDay, byPayment] = await Promise.all([
    db.query(`
      SELECT DATE(s.created_at) as date, COUNT(DISTINCT s.id) as total_bills,
             SUM(si.unit_price * si.qty) as gross_revenue, SUM(si.discount) as item_discount,
             SUM(si.total) as net_revenue, SUM(IF(si.cost_price > 0, si.cost_price, si.unit_price) * si.qty) as total_cost,
             SUM((si.unit_price - IF(si.cost_price > 0, si.cost_price, si.unit_price)) * si.qty) as gross_profit
      FROM sale_items si JOIN sales s ON si.sale_id = s.id
      WHERE s.created_at BETWEEN ? AND ? AND s.status != 'held'
      GROUP BY DATE(s.created_at) ORDER BY date
    `, { replacements: [from, to], type: db.QueryTypes.SELECT }),
    db.query(`SELECT DATE(created_at) as date, SUM(discount) as bill_discount FROM sales WHERE created_at BETWEEN ? AND ? AND status != 'held' GROUP BY DATE(created_at)`, { replacements: [from, to], type: db.QueryTypes.SELECT }),
    db.query(`SELECT p.method, SUM(p.amount) as total FROM payments p JOIN sales s ON p.sale_id = s.id WHERE s.created_at BETWEEN ? AND ? AND s.status != 'held' GROUP BY p.method`, { replacements: [from, to], type: db.QueryTypes.SELECT }),
  ]);

  const discMap = Object.fromEntries(billDiscountsByDay.map(r => [r.date, parseFloat(r.bill_discount)]));
  byDay.forEach(row => {
    row.bill_discount  = discMap[row.date] || 0;
    row.total_discount = parseFloat(row.item_discount) + row.bill_discount;
    row.net_profit     = parseFloat(row.gross_profit) - row.total_discount;
  });

  res.json({ byDay, byPayment, date_from: req.query.date_from, date_to: req.query.date_to });
});

// GET /api/reports/stock-movements?date_from=&date_to=&type=&search=&page=
router.get('/stock-movements', auth, async (req, res) => {
  const db = req.db;
  const [from, to] = dateRange(req);

  const conditions = ['sm.created_at BETWEEN ? AND ?'];
  const replacements = [from, to];

  if (req.query.type && req.query.type !== 'all') {
    conditions.push('sm.type = ?');
    replacements.push(req.query.type);
  }
  if (req.query.search) {
    conditions.push('p.name LIKE ?');
    replacements.push(`%${req.query.search}%`);
  }

  const page  = parseInt(req.query.page || '1');
  const limit = 50;
  const offset = (page - 1) * limit;

  const where = conditions.join(' AND ');

  const [rows, [{ total }]] = await Promise.all([
    db.query(`
      SELECT sm.id, sm.type, sm.qty, sm.stock_before, sm.stock_after,
             sm.reference, sm.note, sm.created_at,
             p.name as product_name, p.unit,
             u.name as user_name
      FROM stock_movements sm
      JOIN products p ON sm.product_id = p.id
      JOIN users u ON sm.user_id = u.id
      WHERE ${where}
      ORDER BY sm.id DESC
      LIMIT ? OFFSET ?
    `, { replacements: [...replacements, limit, offset], type: db.QueryTypes.SELECT }),
    db.query(`
      SELECT COUNT(*) as total
      FROM stock_movements sm
      JOIN products p ON sm.product_id = p.id
      WHERE ${where}
    `, { replacements, type: db.QueryTypes.SELECT }),
  ]);

  res.json({ data: rows, total: parseInt(total), page, last_page: Math.ceil(parseInt(total) / limit) });
});

// GET /api/reports/stock-sheet — per product: in hand, purchases, sold, balance for a date range
router.get('/stock-sheet', auth, async (req, res) => {
  const db = req.db;
  const [from, to] = dateRange(req);

  const where = ['p.active = 1'];
  const repl = [to, from, to];
  if (req.query.search)      { where.push('p.name LIKE ?');  repl.push(`%${req.query.search}%`); }
  if (req.query.category_id) { where.push('p.category_id = ?'); repl.push(req.query.category_id); }

  const rows = await db.query(`
    SELECT p.id, p.name, p.unit, p.selling_price AS price, p.stock_qty,
           COALESCE(a.delta, 0)    AS after_delta,
           COALESCE(m.purchase, 0) AS purchase,
           COALESCE(m.sold, 0)     AS sold,
           COALESCE(m.moves, 0)    AS moves,
           COALESCE(m.net, 0)      AS net
    FROM products p
    LEFT JOIN (
      SELECT product_id, SUM(stock_after - stock_before) AS delta
      FROM stock_movements WHERE created_at > ? GROUP BY product_id
    ) a ON a.product_id = p.id
    LEFT JOIN (
      SELECT product_id, COUNT(*) AS moves, SUM(stock_after - stock_before) AS net,
             SUM(CASE WHEN type = 'in' THEN stock_after - stock_before
                      WHEN type = 'out' AND reference LIKE 'DEL-%' THEN stock_after - stock_before
                      ELSE 0 END) AS purchase,
             SUM(CASE WHEN (type = 'out' AND COALESCE(reference, '') NOT LIKE 'DEL-%')
                        OR (type = 'return' AND stock_after > stock_before)
                      THEN stock_before - stock_after ELSE 0 END) AS sold
      FROM stock_movements WHERE created_at BETWEEN ? AND ? GROUP BY product_id
    ) m ON m.product_id = p.id
    WHERE ${where.join(' AND ')}
    ORDER BY p.name
  `, { replacements: repl, type: db.QueryTypes.SELECT });

  const data = rows.map(r => {
    const balance  = Number(r.stock_qty) - Number(r.after_delta);
    const purchase = Number(r.purchase);
    const sold     = Number(r.sold);
    const net      = Number(r.net);
    const inHand   = balance - net;
    // anything not explained by purchases/sales (adjustments, supplier returns)
    return { id: r.id, name: r.name, unit: r.unit, price: Number(r.price), moves: Number(r.moves),
             purchase, sold, balance, in_hand: inHand, adj: net - purchase + sold, value: sold * Number(r.price) };
  }).filter(r => r.moves > 0 || r.balance !== 0);

  res.json({ data, from: from.slice(0, 10), to: to.slice(0, 10) });
});

// GET /api/reports/daily-sales — pivot: product × date
router.get('/daily-sales', auth, async (req, res) => {
  const db = req.db;
  const [from, to] = dateRange(req);

  const rows = await db.query(`
    SELECT
      si.product_name,
      ROUND(MAX(si.unit_price), 2)    AS unit_price,
      DATE(s.created_at)              AS sale_date,
      ROUND(SUM(si.qty), 3)           AS day_qty,
      ROUND(SUM(si.total), 2)         AS day_total
    FROM sale_items si
    JOIN sales s ON si.sale_id = s.id
    WHERE s.status != 'held'
      AND s.created_at BETWEEN ? AND ?
    GROUP BY si.product_name, DATE(s.created_at)
    ORDER BY si.product_name, DATE(s.created_at)
  `, { replacements: [from, to], type: db.QueryTypes.SELECT });

  const dateSet = new Set(rows.map(r => r.sale_date));
  const dates   = [...dateSet].sort();

  const productMap = {};
  for (const r of rows) {
    if (!productMap[r.product_name]) {
      productMap[r.product_name] = {
        product_name: r.product_name,
        unit_price:   parseFloat(r.unit_price),
        total_qty:    0,
        total_value:  0,
        by_date:      {},
      };
    }
    const p = productMap[r.product_name];
    p.by_date[r.sale_date] = parseFloat(r.day_qty);
    p.total_qty   += parseFloat(r.day_qty);
    p.total_value += parseFloat(r.day_total);
  }

  res.json({ dates, rows: Object.values(productMap) });
});

// GET /api/reports/free-items?date_from=&date_to=&supplier_id=
router.get('/free-items', auth, async (req, res) => {
  const db   = req.db;
  const from = req.query.date_from || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const to   = req.query.date_to   || new Date().toISOString().slice(0, 10);
  const supplierFilter = req.query.supplier_id ? ' AND p.supplier_id = ?' : '';
  const replacements   = req.query.supplier_id ? [from, to, req.query.supplier_id] : [from, to];

  const [grnRows, productRows] = await Promise.all([
    db.query(`
      SELECT p.id as purchase_id, p.grn_no, p.purchase_date, s.name as supplier_name,
             pi.product_id, pi.product_name, pi.qty, pi.free_qty, pi.cost_price, pi.selling_price,
             (pi.free_qty * pi.cost_price) as free_value
      FROM purchase_items pi
      JOIN purchases p ON pi.purchase_id = p.id
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      WHERE pi.free_qty > 0 AND p.purchase_date BETWEEN ? AND ?${supplierFilter}
      ORDER BY p.purchase_date DESC, p.id DESC
    `, { replacements, type: db.QueryTypes.SELECT }),

    db.query(`
      SELECT pi.product_id, pi.product_name,
             SUM(pi.qty) as total_qty, SUM(pi.free_qty) as total_free_qty,
             SUM(pi.free_qty * pi.cost_price) as total_free_value,
             GROUP_CONCAT(DISTINCT p.grn_no ORDER BY p.id SEPARATOR ', ') as grn_nos
      FROM purchase_items pi
      JOIN purchases p ON pi.purchase_id = p.id
      WHERE pi.free_qty > 0 AND p.purchase_date BETWEEN ? AND ?${supplierFilter}
      GROUP BY pi.product_id, pi.product_name
      ORDER BY total_free_qty DESC
    `, { replacements, type: db.QueryTypes.SELECT }),
  ]);

  res.json({ grnRows, productRows, date_from: from, date_to: to });
});

module.exports = router;
