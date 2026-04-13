'use strict';

const { metrics } = require('@opentelemetry/api');

const meter = metrics.getMeter('ecommerce-checkout-service', '1.0.0');

const cartReads = meter.createCounter('ecommerce.checkout.cart.reads', {
  description: 'GET /cart requests',
});

const cartWrites = meter.createCounter('ecommerce.checkout.cart.writes', {
  description: 'POST /cart requests',
});

const cartLineItems = meter.createHistogram('ecommerce.checkout.cart.line_items', {
  description: 'Number of distinct line items in cart on POST /cart',
});

const orderOutcomes = meter.createCounter('ecommerce.checkout.orders.outcomes', {
  description: 'POST /orders results',
});

function recordCartRead() {
  cartReads.add(1);
}

function recordCartWrite(lineItemCount) {
  const n = Number(lineItemCount) || 0;
  cartWrites.add(1, { empty: n === 0 ? 'true' : 'false' });
  cartLineItems.record(n);
}

function recordOrderOutcome(outcome) {
  orderOutcomes.add(1, { outcome });
}

module.exports = {
  recordCartRead,
  recordCartWrite,
  recordOrderOutcome,
};
