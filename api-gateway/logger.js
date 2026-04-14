'use strict';

const { context, trace } = require('@opentelemetry/api');
const winston = require('winston');

const service = process.env.OTEL_SERVICE_NAME || process.env.SERVICE_NAME || 'app';
const level = (process.env.LOG_LEVEL || 'info').toLowerCase();
const logHttpStart = process.env.LOG_HTTP_START === '1' || process.env.LOG_HTTP_START === 'true';

function newRequestId() {
  return `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`;
}

function getTraceContext() {
  try {
    const span = trace.getSpan(context.active());
    const sc = span && span.spanContext ? span.spanContext() : null;
    if (!sc || !sc.traceId) return {};
    return { trace_id: sc.traceId, span_id: sc.spanId };
  } catch (_) {
    return {};
  }
}

const logger = winston.createLogger({
  level,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format((info) => {
      info.service = service;
      const tc = getTraceContext();
      if (tc.trace_id) info.trace_id = tc.trace_id;
      if (tc.span_id) info.span_id = tc.span_id;
      return info;
    })(),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()],
});

function info(event, ctx) {
  logger.info(event, ctx && typeof ctx === 'object' ? ctx : ctx === undefined ? {} : { value: ctx });
}

function warn(event, ctx) {
  logger.warn(event, ctx && typeof ctx === 'object' ? ctx : ctx === undefined ? {} : { value: ctx });
}

function error(event, ctx) {
  logger.error(event, ctx && typeof ctx === 'object' ? ctx : ctx === undefined ? {} : { value: ctx });
}

function domainEventFor(method, pathOnly, status) {
  // Gateway domain routes
  if (method === 'POST' && pathOnly === '/api/orders') return status >= 400 ? 'checkout_failed' : 'checkout_completed';
  if (method === 'GET' && pathOnly === '/api/cart') return status >= 400 ? 'cart_fetch_failed' : 'cart_fetched';
  if (method === 'POST' && pathOnly === '/api/cart') return status >= 400 ? 'cart_save_failed' : 'cart_saved';
  if (method === 'GET' && pathOnly === '/api/products') return status >= 400 ? 'products_fetch_failed' : 'products_fetched';
  return null;
}

function requestLogMiddleware() {
  return (req, res, next) => {
    if (req.method === 'OPTIONS') return next();
    const pathOnly = (req.originalUrl || req.url || '').split('?')[0];
    if (pathOnly === '/health') return next();
    const start = Date.now();
    const request_id = req.headers['x-request-id'] || newRequestId();
    req.request_id = request_id;
    res.setHeader('X-Request-Id', request_id);

    const baseCtx = {
      request_id,
      method: req.method,
      path: pathOnly,
      remote_ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress,
      user_agent: req.headers['user-agent'],
    };

    if (logHttpStart) info('http_request_started', baseCtx);
    res.on('finish', () => {
      const duration_ms = Date.now() - start;
      const status = res.statusCode;
      const ctx = { ...baseCtx, status, duration_ms };
      const domainEvent = domainEventFor(req.method, pathOnly, status);
      if (domainEvent) {
        if (status >= 500) error(domainEvent, ctx);
        else if (status >= 400) warn(domainEvent, ctx);
        else info(domainEvent, ctx);
        return;
      }
      if (status >= 500) error('http_request_failed', ctx);
      else if (status >= 400) warn('http_request_client_error', ctx);
      else info('http_request_completed', ctx);
    });
    next();
  };
}

module.exports = { info, warn, error, requestLogMiddleware };

