'use strict';

const { context, trace } = require('@opentelemetry/api');

const service = process.env.OTEL_SERVICE_NAME || process.env.SERVICE_NAME || 'app';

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

function write(level, msg, ctx) {
  const payload = {
    timestamp: new Date().toISOString(),
    service,
    level,
    event: msg,
    ...getTraceContext(),
    ...(ctx && typeof ctx === 'object' ? ctx : ctx === undefined ? {} : { value: ctx }),
  };
  const line = JSON.stringify(payload);
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);
}

function info(msg, ctx) {
  write('INFO', msg, ctx);
}

function warn(msg, ctx) {
  write('WARN', msg, ctx);
}

function error(msg, ctx) {
  write('ERROR', msg, ctx);
}

/** One line per request when the response finishes (skips /health and OPTIONS). */
function requestLogMiddleware() {
  return (req, res, next) => {
    if (req.method === 'OPTIONS') return next();
    const pathOnly = (req.originalUrl || req.url || '').split('?')[0];
    if (pathOnly === '/health') return next();
    const start = Date.now();
    res.on('finish', () => {
      info('http_request', {
        method: req.method,
        path: pathOnly,
        status: res.statusCode,
        duration_ms: Date.now() - start,
      });
    });
    next();
  };
}

module.exports = { info, warn, error, requestLogMiddleware };
