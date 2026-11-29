var assert = require('node:assert/strict');
var test = require('node:test');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');

test('invoice uses HSN GST and matches the ledger after coupon apportionment', function () {
  var items = [
    {
      id: 6,
      sku: 'DRY-001',
      name: 'Ghee',
      hsn: '0405',
      price: 450,
      qty: 2
    },
    {
      id: 9,
      sku: 'BEV-002',
      name: 'Coffee',
      hsn: '0901',
      price: 310,
      qty: 1
    }
  ];
  var ledger = pricing.computeTotals(items, 'WELCOME');
  var figures = invoice.computeInvoiceFigures({ items: items, coupon: 'WELCOME' });

  assert.deepStrictEqual({
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    total: figures.total,
    gstRates: figures.rows.map(function (row) { return row.gstPercent; })
  }, {
    subtotal: ledger.subtotal,
    discount: ledger.discount,
    tax: ledger.tax,
    total: ledger.total,
    gstRates: [12, 18]
  });
});

test('invoice preserves stored totals when a historical coupon is now inactive', function () {
  var items = [{
    id: 1,
    sku: 'GRN-001',
    name: 'Rice',
    hsn: '1006',
    price: 2000,
    qty: 1
  }];
  var order = {
    items: items,
    coupon: 'DIWALI20',
    subtotal: 2000,
    discount: 250,
    tax: 87.5,
    total: 1837.5
  };
  var figures = invoice.computeInvoiceFigures(order, { useStoredTotals: true });
  var rendered = invoice.render(order);

  assert.deepStrictEqual({
    discount: figures.discount,
    tax: figures.tax,
    total: figures.total,
    lineTax: figures.rows[0].lineTax
  }, {
    discount: 250,
    tax: 87.5,
    total: 1837.5,
    lineTax: 87.5
  });
  assert.match(rendered, /Invoice Total<\/td><td class="r">₹1837\.50/);
  assert.match(rendered, /Invoice computed total \(₹2100\.00\).*Order Ledger recorded total \(₹1837\.50\) by \+₹262\.50/);
});

test('historical invoice warns when current HSN rules differ from stored totals', function () {
  var rendered = invoice.render({
    id: 42,
    items: [{
      name: 'Rice',
      hsn: '1006',
      price: 100,
      qty: 1
    }],
    coupon: '',
    subtotal: 100,
    discount: 0,
    tax: 18,
    total: 118
  });

  assert.match(rendered, /Invoice Total<\/td><td class="r">₹105\.00/);
  assert.match(rendered, /Invoice computed total \(₹105\.00\).*Order Ledger recorded total \(₹118\.00\) by -₹13\.00/);
});

test('GST reconciliation recomputes instead of trusting persisted totals', function () {
  var order = {
    id: 1001,
    date: '2026-11-29',
    items: [{
      id: 1,
      name: 'Rice',
      hsn: '1006',
      price: 100,
      qty: 2
    }],
    coupon: '',
    subtotal: 200,
    discount: 0,
    tax: 36,
    total: 236
  };
  var reconciliation = require('../lib/reports').getGstReconciliation({ orders: [order] });

  assert.equal(reconciliation.mismatchCount, 1);
  assert.equal(reconciliation.rows[0].invoiceTax, 10);
  assert.equal(reconciliation.rows[0].invoiceTotal, 210);
});
