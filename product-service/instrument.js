'use strict';

const tracesEndpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const metricsEndpoint = process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const logsEndpoint = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
if (!tracesEndpoint && !metricsEndpoint && !logsEndpoint) return;

const { diag, DiagConsoleLogger, DiagLogLevel } = require('@opentelemetry/api');
const verbose = process.env.OTEL_DIAG_DEBUG === '1' || process.env.OTEL_DIAG_DEBUG === 'true';
diag.setLogger(new DiagConsoleLogger(), verbose ? DiagLogLevel.DEBUG : DiagLogLevel.INFO);

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-http');
const { Resource } = require('@opentelemetry/resources');
const { SimpleSpanProcessor } = require('@opentelemetry/sdk-trace-base');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { SimpleLogRecordProcessor } = require('@opentelemetry/sdk-logs');
const { SEMRESATTRS_SERVICE_NAME } = require('@opentelemetry/semantic-conventions');

const serviceName = process.env.OTEL_SERVICE_NAME || process.env.OTEL_RESOURCE_ATTRIBUTES?.match(/service\.name=([^,]+)/)?.[1] || 'product-service';

const traceUrl = tracesEndpoint
  ? ((base) => (base.includes('/v1/') ? base : `${base}/v1/traces`))(tracesEndpoint.replace(/\/$/, ''))
  : null;

const metricsUrl = metricsEndpoint
  ? ((base) => (base.includes('/v1/') ? base : `${base}/v1/metrics`))(metricsEndpoint.replace(/\/$/, ''))
  : null;

const logsUrl = logsEndpoint
  ? ((base) => (base.includes('/v1/') ? base : `${base}/v1/logs`))(logsEndpoint.replace(/\/$/, ''))
  : null;

const spanProcessors = [];
if (traceUrl) {
  const traceExporter = new OTLPTraceExporter({ url: traceUrl, timeoutMillis: 15_000 });
  spanProcessors.push(new SimpleSpanProcessor(traceExporter));
}

const metricReader = metricsUrl
  ? new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ url: metricsUrl, timeoutMillis: 15_000 }),
      exportIntervalMillis: Math.max(parseInt(process.env.OTEL_METRIC_EXPORT_INTERVAL_MS || '10000', 10) || 10000, 1000),
    })
  : undefined;

const logRecordProcessors = logsUrl
  ? [new SimpleLogRecordProcessor(new OTLPLogExporter({ url: logsUrl, timeoutMillis: 15_000 }))]
  : [];

const sdk = new NodeSDK({
  resource: new Resource({ [SEMRESATTRS_SERVICE_NAME]: serviceName }),
  spanProcessors,
  metricReader,
  logRecordProcessors,
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-winston': { disableLogSending: true },
      '@opentelemetry/instrumentation-http': {
        // Kubelet by User-Agent, not path, so real /health and /config stay
        // traced. No server span also means no express child spans.
        ignoreIncomingRequestHook: (req) => (req.headers['user-agent'] || '').startsWith('kube-probe/'),
      },
    }),
  ],
});
sdk.start();
console.log(
  `[otel] ${serviceName}: OTLP HTTP → traces=${traceUrl || 'disabled'} metrics=${metricsUrl || 'disabled'} logs=${logsUrl || 'disabled'} ` +
    `(set OTEL_DIAG_DEBUG=1 for verbose logs)`
);

const shutdown = () => sdk.shutdown().catch(() => {});
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
