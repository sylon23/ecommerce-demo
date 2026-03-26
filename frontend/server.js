const express = require('express');
const path = require('path');
const { createProxyMiddleware } = require('http-proxy-middleware');
const PORT = process.env.PORT || 4000;

const app = express();
const GATEWAY_URL = process.env.GATEWAY_URL || process.env.API_URL || 'http://localhost:3001';

// Proxy API calls to the gateway so the browser only talks to this server (no CORS issues)
app.use('/api', createProxyMiddleware({
  target: GATEWAY_URL,
  pathRewrite: { '^/api': '/api' },
  changeOrigin: true,
}));

app.use(express.static(path.join(__dirname, 'public')));

app.get('/config', (req, res) => {
  res.json({ apiUrl: '' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend listening on port ${PORT}`);
});
