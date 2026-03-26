'use strict';

const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
if (!endpoint) return;

const { diag, DiagConsoleLogger, DiagLogLevel } = require('@opentelemetry/api');
const verbose = process.env.OTEL_DIAG_DEBUG === '1' || process.env.OTEL_DIAG_DEBUG === 'true';
diag.setLogger(new DiagConsoleLogger(), verbose ? DiagLogLevel.DEBUG : DiagLogLevel.INFO);

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { Resource } = require('@opentelemetry/resources');
const { SimpleSpanProcessor } = require('@opentelemetry/sdk-trace-base');
const { SEMRESATTRS_SERVICE_NAME } = require('@opentelemetry/semantic-conventions');

const serviceName = process.env.OTEL_SERVICE_NAME || process.env.OTEL_RESOURCE_ATTRIBUTES?.match(/service\.name=([^,]+)/)?.[1] || 'product-service';
const base = endpoint.replace(/\/$/, '');
const traceUrl = base.includes('/v1/') ? base : `${base}/v1/traces`;

const exporter = new OTLPTraceExporter({
  url: traceUrl,
  timeoutMillis: 15_000,
});

const sdk = new NodeSDK({
  resource: new Resource({ [SEMRESATTRS_SERVICE_NAME]: serviceName }),
  spanProcessors: [new SimpleSpanProcessor(exporter)],
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
    }),
  ],
});
sdk.start();
console.log(`[otel] ${serviceName}: OTLP HTTP → ${traceUrl} (SimpleSpanProcessor; set OTEL_DIAG_DEBUG=1 for verbose logs)`);

const shutdown = () => sdk.shutdown().catch(() => {});
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
