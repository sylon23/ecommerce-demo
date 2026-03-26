const express = require('express');
const app = express();
const PORT = process.env.PORT || 3002;

const products = [
  { id: '1', name: 'Wireless Headphones', price: 49.99 },
  { id: '2', name: 'USB-C Hub', price: 29.99 },
  { id: '3', name: 'Mechanical Keyboard', price: 89.99 },
  { id: '4', name: 'Monitor Stand', price: 39.99 },
  { id: '5', name: 'Webcam HD', price: 59.99 },
];

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'product-service' });
});

app.get('/products', (req, res) => {
  res.json(products);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Product service listening on port ${PORT}`);
});
