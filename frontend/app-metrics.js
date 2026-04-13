'use strict';

const { metrics } = require('@opentelemetry/api');

const meter = metrics.getMeter('ecommerce-frontend', '1.0.0');

const httpRequests = meter.createCounter('ecommerce.frontend.http.requests', {
  description: 'HTTP requests handled by the frontend Express server',
});

const httpDurationMs = meter.createHistogram('ecommerce.frontend.http.duration_ms', {
  unit: 'ms',
  description: 'Duration of HTTP requests on the frontend Express server',
});

function routeKind(path) {
  const p = path || '';
  if (p.startsWith('/api')) return 'api_proxy';
  if (p === '/' || p === '') return 'root';
  return 'static';
}

function expressMiddleware() {
  return (req, res, next) => {
    const start = Date.now();
    const kind = routeKind(req.path || '');
    res.on('finish', () => {
      const ms = Date.now() - start;
      const attrs = {
        http_method: req.method,
        http_route_kind: kind,
        http_status_code: String(res.statusCode),
      };
      httpRequests.add(1, attrs);
      httpDurationMs.record(ms, attrs);
    });
    next();
  };
}

module.exports = { expressMiddleware };
