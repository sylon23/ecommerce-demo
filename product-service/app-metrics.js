'use strict';

const { metrics } = require('@opentelemetry/api');

const meter = metrics.getMeter('ecommerce-product-service', '1.0.0');

const listRequests = meter.createCounter('ecommerce.products.list.requests', {
  description: 'GET /products invocations',
});

function recordProductListRequest() {
  listRequests.add(1);
}

module.exports = { recordProductListRequest };
