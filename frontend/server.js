const express = require('express');
const path = require('path');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { expressMiddleware: frontendMetricsMiddleware } = require('./app-metrics');
const { info, error, requestLogMiddleware } = require('./logger');
const PORT = process.env.PORT || 4000;

const app = express();
const GATEWAY_URL = process.env.GATEWAY_URL || process.env.API_URL || 'http://localhost:3001';

app.use(requestLogMiddleware());
app.use(frontendMetricsMiddleware());

// Proxy API calls to the gateway so the browser only talks to this server (no CORS issues)
app.use('/api', createProxyMiddleware({
  target: GATEWAY_URL,
  pathRewrite: { '^/api': '/api' },
  changeOrigin: true,
  onError(err, req, res) {
    error('api_proxy_error', { message: err.message, path: req.originalUrl || req.url });
    if (!res.headersSent) res.status(502).json({ error: 'Bad gateway', detail: 'Could not reach API' });
  },
}));

app.use(express.static(path.join(__dirname, 'public')));

app.get('/config', (req, res) => {
  res.json({ apiUrl: '' });
});

app.listen(PORT, '0.0.0.0', () => {
  info('server_listening', { port: PORT, gateway_url: GATEWAY_URL });
});
