const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { expressMiddleware: gatewayMetricsMiddleware } = require('./app-metrics');
const { info, error, requestLogMiddleware } = require('./logger');
const PORT = process.env.PORT || 3001;

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://product-service:3002';
const CHECKOUT_SERVICE_URL = process.env.CHECKOUT_SERVICE_URL || 'http://checkout-service:3003';

const app = express();

// CORS and health first (no body read)
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, X-Simulate-Outcome');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(requestLogMiddleware());
app.use(gatewayMetricsMiddleware());

function proxyOnError(err, req, res) {
  error('upstream_proxy_error', { message: err.message, path: req.originalUrl || req.url });
  if (!res.headersSent) res.status(502).json({ error: 'Bad gateway' });
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'api-gateway' });
});

// Proxies before express.json() so POST body is still available to forward
app.use(
  '/api/products',
  createProxyMiddleware({
    target: PRODUCT_SERVICE_URL,
    pathRewrite: { '^/api/products': '/products' },
    changeOrigin: true,
    onError: proxyOnError,
  })
);

app.use(
  '/api/orders',
  createProxyMiddleware({
    target: CHECKOUT_SERVICE_URL,
    pathRewrite: { '^/api/orders': '/orders' },
    changeOrigin: true,
    onError: proxyOnError,
  })
);

app.use(
  '/api/cart',
  createProxyMiddleware({
    target: CHECKOUT_SERVICE_URL,
    pathRewrite: { '^/api/cart': '/cart' },
    changeOrigin: true,
    onError: proxyOnError,
  })
);

app.use(
  '/api/debug',
  createProxyMiddleware({
    target: CHECKOUT_SERVICE_URL,
    pathRewrite: { '^/api/debug': '/debug' },
    changeOrigin: true,
    onError: proxyOnError,
  })
);

app.use(express.json());

app.listen(PORT, '0.0.0.0', () => {
  info('server_listening', {
    port: PORT,
    product_service: PRODUCT_SERVICE_URL,
    checkout_service: CHECKOUT_SERVICE_URL,
  });
});
