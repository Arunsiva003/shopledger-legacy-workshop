var assert = require('node:assert/strict');
var test = require('node:test');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function routeShapedItem(overrides) {
  var item = {
    id: 1,
    sku: 'RICE-1KG',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  };

  Object.keys(overrides || {}).forEach(function (key) {
    item[key] = overrides[key];
  });

  return item;
}

function storedOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');

  return {
    id: 1001,
    date: '2026-11-29',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice uses the HSN slab when route-shaped items have no gstRate', function () {
  var items = [routeShapedItem()];
  var ledger = pricing.computeTotals(items, '');
  var invoiceFigures = invoice.computeInvoiceFigures({ items: items, coupon: '' });

  assert.deepStrictEqual({
    subtotal: ledger.subtotal,
    tax: ledger.tax,
    cgst: ledger.cgst,
    sgst: ledger.sgst,
    total: ledger.total,
    gstPercent: ledger.lines[0].gstPercent
  }, {
    subtotal: 200,
    tax: 10,
    cgst: 5,
    sgst: 5,
    total: 210,
    gstPercent: 5
  });

  assert.deepStrictEqual({
    subtotal: invoiceFigures.subtotal,
    tax: invoiceFigures.tax,
    cgst: invoiceFigures.cgst,
    sgst: invoiceFigures.sgst,
    total: invoiceFigures.total,
    gstPercent: invoiceFigures.rows[0].gstPercent
  }, {
    subtotal: 200,
    tax: 10,
    cgst: 5,
    sgst: 5,
    total: 210,
    gstPercent: 5
  });
});
test('invoice matches the stored ledger total for a 5% HSN order', function () {
  var order = storedOrder([routeShapedItem()], '');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(order.subtotal, 200);
  assert.equal(order.tax, 10);
  assert.equal(order.total, 210);
  assert.equal(invoiceFigures.total, order.total);
  assert.equal(invoiceFigures.tax, order.tax);
  assert.equal(invoiceFigures.total - order.total, 0);
});

test('invoice applies a percentage coupon to subtotal before GST', function () {
  var item = routeShapedItem({
    price: 600,
    qty: 1,
    gstRate: 5
  });
  var order = storedOrder([item], 'WELCOME');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepStrictEqual({
    discount: order.discount,
    tax: order.tax,
    total: order.total
  }, {
    discount: 30,
    tax: 28.5,
    total: 598.5
  });

  assert.deepStrictEqual({
    discount: invoiceFigures.discount,
    tax: invoiceFigures.tax,
    total: invoiceFigures.total
  }, {
    discount: 30,
    tax: 28.5,
    total: 598.5
  });
});

test('GST reconciliation matches invoice and ledger tax and totals using in-memory orders', function () {
  var order = storedOrder([routeShapedItem()], '');
  var db = {
    orders: [order]
  };
  var reconciliation = reports.getGstReconciliation(db);

  assert.equal(reconciliation.totalChecked, 1);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.totalDelta, 0);
  assert.deepStrictEqual(reconciliation.rows[0], {
    orderId: 1001,
    date: '2026-11-29',
    customer: 'Test Customer',
    coupon: '',
    ledgerSubtotal: 200,
    ledgerDiscount: 0,
    ledgerTax: 10,
    ledgerTotal: 210,
    invoiceDiscount: 0,
    invoiceTax: 10,
    invoiceTotal: 210,
    delta: 0,
    matched: true
  });
});
