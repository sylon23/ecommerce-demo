'use strict';

const { metrics } = require('@opentelemetry/api');

const meter = metrics.getMeter('ecommerce-api-gateway', '1.0.0');

const proxyRequests = meter.createCounter('ecommerce.gateway.proxy.requests', {
  description: 'Requests handled by the API gateway (before upstream response)',
});

const proxyDurationMs = meter.createHistogram('ecommerce.gateway.proxy.duration_ms', {
  unit: 'ms',
  description: 'Time from gateway request start until response finish event',
});

function normalizeRoute(urlPath) {
  const p = (urlPath || '').split('?')[0];
  if (p.startsWith('/api/products')) return '/api/products';
  if (p.startsWith('/api/cart')) return '/api/cart';
  if (p.startsWith('/api/orders')) return '/api/orders';
  if (p.startsWith('/api/debug')) return '/api/debug';
  if (p === '/health') return '/health';
  return p.slice(0, 120) || 'unknown';
}

function expressMiddleware() {
  return (req, res, next) => {
    const start = Date.now();
    const route = normalizeRoute(req.originalUrl || req.url || '');
    res.on('finish', () => {
      const ms = Date.now() - start;
      const attrs = {
        http_method: req.method,
        http_route: route,
        http_status_code: String(res.statusCode),
      };
      proxyRequests.add(1, attrs);
      proxyDurationMs.record(ms, attrs);
    });
    next();
  };
}

module.exports = { expressMiddleware };
