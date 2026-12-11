import {
  childMetrics,
  consoleLogger,
  MeasureContext,
  MeasureMetricsContext,
  newMetrics,
  noParamsLogger,
  nullPromise,
  platformNow,
  platformNowDiff,
  updateMeasure,
  type FullParamsType,
  type MeasureLogger,
  type Metrics,
  type ParamsType,
  type WithOptions
} from '@hcengineering/measurements'
import {
  context,
  metrics as otelMetrics,
  propagation,
  Span,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Gauge,
  type Histogram,
  type Link,
  type Meter,
  type SpanKind,
  type Tracer
} from '@opentelemetry/api'
import { Logger, SeverityNumber } from '@opentelemetry/api-logs'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { suppressTracing } from '@opentelemetry/core'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { AWSXRayIdGenerator } from '@opentelemetry/id-generator-aws-xray'
import { CompressionAlgorithm } from '@opentelemetry/otlp-exporter-base'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { NodeSDK } from '@opentelemetry/sdk-node'
import {
  AlwaysOffSampler,
  AlwaysOnSampler,
  BatchSpanProcessor,
  ParentBasedSampler,
  SamplingDecision,
  TraceIdRatioBasedSampler,
  type Sampler,
  type SamplingResult
} from '@opentelemetry/sdk-trace-node'

class MetricsContext {
  // One Gauge per counter name. We do NOT skip equal values: OTLP periodic reader
  // needs fresh observations per export window, otherwise gauges disappear from the stream.
  counters = new Map<string, { counter: Gauge }>()
  histograms = new Map<string, Histogram>()
  constructor (readonly meter?: Meter) {}

  getCounter (name: string): { counter: Gauge } | undefined {
    if (this.meter === undefined) {
      return undefined
    }
    let counter = this.counters.get(name)
    if (counter === undefined) {
      counter = { counter: this.meter.createGauge(name) }
      this.counters.set(name, counter)
    }
    return counter
  }

  getHistogram (name: string): Histogram | undefined {
    if (this.meter === undefined) {
      return undefined
    }
    let h = this.histograms.get(name)
    if (h === undefined) {
      h = this.meter.createHistogram(name, { unit: 'ms' })
      this.histograms.set(name, h)
    }
    return h
  }
}

/**
 * @public
 */
export class OpenTelemetryMetricsContext implements MeasureContext {
  private readonly name: string
  private readonly params: ParamsType

  private readonly fullParams: FullParamsType | (() => FullParamsType) = {}
  logger: MeasureLogger
  metrics: Metrics
  id?: string

  st = platformNow()
  contextData: object = {}
  isDone = false
  private failed = false

  private done (value?: number, override?: boolean): void {
    if (!this.isDone) {
      this.isDone = true
      // The detailed params (SQL text, query) are only useful for slow or failed operations;
      // evaluating them for every findAll was the largest source of trace/metric cardinality.
      const elapsed = platformNowDiff(this.st)
      const fullParams =
        this.failed || elapsed > SLOW_OPERATION_MS
          ? typeof this.fullParams === 'function'
            ? this.fullParams()
            : this.fullParams
          : {}
      updateMeasure(this.metrics, this.st, this.params, fullParams, (spend) => {}, value, override)
      this.span?.end()
    }
  }

  constructor (
    name: string,
    readonly tracer: Tracer,
    readonly context: Context | undefined,
    readonly span: Span | undefined,
    params: ParamsType,
    fullParams: FullParamsType | (() => FullParamsType) = {},
    metrics: Metrics = newMetrics(),
    logger?: MeasureLogger,
    readonly parent?: MeasureContext,
    readonly logParams?: ParamsType,

    readonly otlpLogger?: Logger,
    readonly meter?: MetricsContext
  ) {
    this.name = name
    this.params = params
    this.fullParams = fullParams
    this.metrics = metrics
    this.metrics.namedParams = this.metrics.namedParams ?? {}
    for (const [k, v] of Object.entries(params)) {
      if (this.metrics.namedParams[k] !== v) {
        this.metrics.namedParams[k] = v
      } else {
        this.metrics.namedParams[k] = '*'
      }
    }

    this.logger = logger ?? (this.logParams != null ? consoleLogger(this.logParams ?? {}) : noParamsLogger)
  }

  measure (name: string, value: number, labelsOrOverride?: ParamsType | boolean, override?: boolean): void {
    const isLabels = typeof labelsOrOverride === 'object' && labelsOrOverride !== null
    const labels = isLabels ? labelsOrOverride : undefined
    const cnt = this.meter?.getCounter(name)
    if (cnt !== undefined) {
      const attrs: Record<string, any> = { ...this.params, ...(labels ?? {}) }
      cnt.counter.record(value, attrs)
    }
  }

  recordDuration (name: string, ms: number, labels?: ParamsType): void {
    const h = this.meter?.getHistogram(name)
    if (h !== undefined) {
      const attrs: Record<string, any> = { ...this.params, ...(labels ?? {}) }
      h.record(ms, attrs)
    }
  }

  newChild (
    name: string,
    params: ParamsType,
    opt?: {
      fullParams?: FullParamsType
      logger?: MeasureLogger
      span?: WithOptions['span'] // By default true
      meta?: Record<string, string | number | boolean>
    }
  ): MeasureContext {
    let _span: Span | undefined
    let childContext: Context | undefined
    if (opt?.span === true || opt?.span === 'inherit') {
      childContext = opt?.span === 'inherit' ? context.active() : (this.context ?? context.active())

      if (opt.meta !== undefined && Object.keys(opt.meta).length > 0) {
        // We need to set meta params
        childContext = propagation.extract(childContext ?? context.active(), opt.meta)
      }
      _span = this.tracer.startSpan(name, undefined, childContext)

      const spanParams = [...Object.entries(params)]
      for (const [k, v] of spanParams) {
        _span?.setAttribute(k, v as any)
      }
    }
    if (opt?.span === 'disable') {
      childContext = suppressTracing(childContext ?? context.active())
    }
    if (childContext !== undefined && _span !== undefined) {
      childContext = trace.setSpan(childContext, _span)
    }

    const result = new OpenTelemetryMetricsContext(
      name,
      this.tracer,
      childContext,
      _span,
      params,
      opt?.fullParams ?? {},
      childMetrics(this.metrics, [name]),
      opt?.logger ?? this.logger,
      this,
      this.logParams,
      this.otlpLogger,
      this.meter
    )
    result.id = this.id
    result.contextData = this.contextData
    return result
  }

  extractMeta (): Record<string, string | number | boolean> {
    const headers: Record<string, string> = {}
    if (this.context !== undefined) {
      propagation.inject(this.context, headers)
    }
    return headers
  }

  with<T>(
    name: string,
    params: ParamsType,
    op: (ctx: MeasureContext) => T | Promise<T>,
    fullParams?: ParamsType | (() => FullParamsType),
    opt?: WithOptions
  ): Promise<T> {
    const c = this.newChild(name, opt?.inheritParams === true ? { ...this.params, ...params } : params, {
      fullParams,
      logger: this.logger,
      span: opt?.span ?? true,
      meta: opt?.meta
    })
    let needFinally = true
    try {
      const _context = (c as OpenTelemetryMetricsContext).context

      const span = (c as OpenTelemetryMetricsContext).span

      const value = _context !== undefined ? context.with(_context, () => op(c)) : op(c)
      if (value instanceof Promise) {
        needFinally = false
        let failed = false
        if (span !== undefined && opt?.suspendErrors !== true) {
          void value.catch((err) => {
            failed = true
            ;(c as OpenTelemetryMetricsContext).failed = true
            span?.recordException(err)
            span?.setStatus({
              code: SpanStatusCode.ERROR,
              message: err.message
            })
          })
        }
        return value.finally(() => {
          const elapsed = platformNowDiff((c as OpenTelemetryMetricsContext).st)
          if (span !== undefined && (failed || elapsed > SLOW_OPERATION_MS)) {
            const fParams = typeof fullParams === 'function' ? fullParams() : fullParams
            const spanParams = [...Object.entries(params), ...Object.entries(fParams ?? {})]
            for (const [k, v] of spanParams) {
              span?.setAttribute(k, typeof v === 'object' ? JSON.stringify(v) : v)
            }
          }
          c.end()
          if (opt?.metric !== undefined) {
            this.recordDuration(opt.metric, elapsed, { op: name, ...params })
          }
          if (opt?.log === true) {
            this.logger.logOperation(name, elapsed, {
              ...params,
              ...fullParams
            })
          }
        })
      } else {
        if (value == null) {
          return nullPromise as Promise<T>
        }
        return Promise.resolve(value)
      }
    } finally {
      if (needFinally) {
        if (opt?.metric !== undefined) {
          this.recordDuration(opt.metric, platformNowDiff((c as OpenTelemetryMetricsContext).st), {
            op: name,
            ...params
          })
        }
        c.end()
      }
    }
  }

  withSync<T>(
    name: string,
    params: ParamsType,
    op: (ctx: MeasureContext) => T,
    fullParams?: ParamsType | (() => FullParamsType),
    opt?: WithOptions
  ): T {
    const c = this.newChild(name, params, { fullParams, logger: this.logger, span: opt?.span ?? true })
    const _context = (c as OpenTelemetryMetricsContext).context
    try {
      return _context !== undefined ? context.with(_context, () => op(c)) : op(c)
    } finally {
      c.end()
    }
  }

  error (message: string, args?: Record<string, any>): void {
    if (this.otlpLogger !== undefined) {
      this.otlpLogger.emit({
        severityNumber: SeverityNumber.ERROR,
        severityText: 'error',
        context: this.context,
        body: message,
        attributes: {
          'service.name': sdkServiceName,
          ...(args ?? {})
        }
      })
    }
    this.logger.error(message, { ...this.params, ...args, ...(this.logParams ?? {}) })
  }

  info (message: string, args?: Record<string, any>): void {
    if (this.otlpLogger !== undefined) {
      this.otlpLogger.emit({
        context: this.context,
        severityNumber: SeverityNumber.INFO,
        severityText: 'info',
        body: message,
        attributes: {
          'service.name': sdkServiceName,
          ...(args ?? {})
        }
      })
    }
    this.logger.info(message, { ...this.params, ...args, ...(this.logParams ?? {}) })
  }

  warn (message: string, args?: Record<string, any>): void {
    if (this.otlpLogger !== undefined) {
      this.otlpLogger.emit({
        severityNumber: SeverityNumber.WARN,
        severityText: 'warn',
        context: this.context,
        body: message,
        attributes: {
          'service.name': sdkServiceName,
          ...(args ?? {})
        }
      })
    }
    this.logger.warn(message, { ...this.params, ...args, ...(this.logParams ?? {}) })
  }

  end (): void {
    this.done()
  }

  getParams (): ParamsType {
    return this.params
  }
}

/**
 * Parse W3C baggage header format to Record<string, string>
 *
 * W3C baggage format: "key1=value1,key2=value2;property=value,key3=value3"
 * Returns only the key-value pairs, ignoring properties
 */
function parseBaggage (baggageHeader?: string): Record<string, string> {
  if (baggageHeader == null || typeof baggageHeader !== 'string') {
    return {}
  }

  const result: Record<string, string> = {}

  // Split by comma to get individual baggage members
  const members = baggageHeader.split(',')

  for (const member of members) {
    const trimmedMember = member.trim()
    if (trimmedMember === '') continue

    // Split by semicolon to separate key=value from properties
    const parts = trimmedMember.split(';')
    const keyValuePart = parts[0]?.trim()

    if (keyValuePart == null) continue

    // Split by equals to get key and value
    const equalIndex = keyValuePart.indexOf('=')
    if (equalIndex === -1) continue

    const key = keyValuePart.substring(0, equalIndex).trim()
    const value = keyValuePart.substring(equalIndex + 1).trim()

    if (key != null) {
      // URL decode the key and value
      try {
        const decodedKey = decodeURIComponent(key)
        const decodedValue = decodeURIComponent(value)
        result[decodedKey] = decodedValue
      } catch (error) {
        // If decoding fails, use the original values
        result[key] = value
      }
    }
  }

  return result
}

let sdk: NodeSDK | undefined
let sdkServiceName: string | undefined
let sdkServiceVersion: string | undefined
let loggerProvider: LoggerProvider | undefined

const SLOW_OPERATION_MS = 100

const INTERNAL_SPAN_NAMES = new Set(['setup-collaborators', 'set-collaborators-on-doc-create'])

function isInternalSpan (spanName: string): boolean {
  // Fulltext's process-document is the actual indexing work; the other process-* spans are
  // per-trigger bookkeeping (move/remove/collection/sync/async wrappers) created for every tx.
  if (spanName === 'process-document') return false
  if (spanName.startsWith('process-')) return true
  if (spanName.startsWith('server-') && spanName.includes(':trigger:')) return true
  if (spanName.startsWith('derivedTx ->')) return true
  return INTERNAL_SPAN_NAMES.has(spanName)
}

class InternalSpanSampler implements Sampler {
  constructor (readonly base: Sampler) {}

  shouldSample (
    parentContext: Context,
    traceId: string,
    spanName: string,
    spanKind: SpanKind,
    attributes: Attributes,
    links: Link[]
  ): SamplingResult {
    if (isInternalSpan(spanName)) {
      return { decision: SamplingDecision.NOT_RECORD }
    }
    return this.base.shouldSample(parentContext, traceId, spanName, spanKind, attributes, links)
  }

  toString (): string {
    return `InternalSpanSampler(${this.base.toString()})`
  }
}

function createInternalSpanSampler (): Sampler {
  const ratio = Number.parseFloat(process.env.OTEL_TRACES_SAMPLER_ARG ?? '1')
  const samplerName = process.env.OTEL_TRACES_SAMPLER ?? 'parentbased_always_on'
  const safeRatio = Number.isFinite(ratio) ? ratio : 1
  let base: Sampler
  switch (samplerName) {
    case 'always_off':
      base = new AlwaysOffSampler()
      break
    case 'traceidratio':
      base = new TraceIdRatioBasedSampler(safeRatio)
      break
    case 'parentbased_traceidratio':
      base = new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(safeRatio) })
      break
    case 'parentbased_always_off':
      base = new ParentBasedSampler({ root: new AlwaysOffSampler() })
      break
    default:
      base = new ParentBasedSampler({ root: new AlwaysOnSampler() })
      break
  }
  return new InternalSpanSampler(base)
}

export function initOpenTelemetrySDK (serviceName: string, version: string): boolean {
  if (sdk !== undefined) {
    return true
  }
  process.env.OTEL_SERVICE_NAME = serviceName
  process.env.OTEL_SERVICE_VERSION = version

  sdkServiceName = serviceName
  sdkServiceVersion = version
  const tracesUrl = getTracesUrl()

  if (tracesUrl === undefined) {
    return false
  }

  const traceHeaders = parseTraceExporterHeaders()

  const exporter = new OTLPTraceExporter({
    url: tracesUrl,
    headers: traceHeaders,
    compression:
      (process.env.OTEL_EXPORTER_OTLP_COMPRESSION as CompressionAlgorithm) ??
      (process.env.OTEL_EXPORTER_OTLP_TRACES_COMPRESSION as CompressionAlgorithm) ??
      CompressionAlgorithm.GZIP,
    keepAlive: true
  })

  const batchSpanProcessor = new BatchSpanProcessor(exporter, {
    maxExportBatchSize: parseInt(process.env.OTEL_EXPORTER_OTLP_TRACES_MAX_EXPORT_BATCH_SIZE ?? '1000'),
    maxQueueSize: parseInt(process.env.OTEL_EXPORTER_OTLP_TRACES_MAX_QUEUE_SIZE ?? '1000')
  })

  // Logs
  const logsEndpoint = getLogsUrl()
  const logHeaders = parseLogsExporterHeaders()
  const logExporter = new OTLPLogExporter({
    url: logsEndpoint,
    headers: logHeaders,
    compression:
      (process.env.OTEL_EXPORTER_OTLP_COMPRESSION as CompressionAlgorithm) ??
      (process.env.OTEL_EXPORTER_OTLP_LOGS_COMPRESSION as CompressionAlgorithm) ??
      CompressionAlgorithm.GZIP,
    keepAlive: true
  })

  const batchLogProcessor = new BatchLogRecordProcessor({
    exporter: logExporter,
    maxExportBatchSize: parseInt(process.env.OTEL_EXPORTER_OTLP_LOGS_MAX_EXPORT_BATCH_SIZE ?? '1000'),
    maxQueueSize: parseInt(process.env.OTEL_EXPORTER_OTLP_LOGS_MAX_QUEUE_SIZE ?? '1000')
  })

  // Metrics

  const metricsUrl = getMetricsUrl()
  const metricsHeaders = parseMetricsExporterHeaders()
  const metricsExporter = new OTLPMetricExporter({
    url: metricsUrl,
    headers: metricsHeaders
  })
  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricsExporter,
    exportIntervalMillis: 15000
  })

  // SDK

  sdk = new NodeSDK({
    spanProcessors: [batchSpanProcessor],
    serviceName,
    traceExporter: exporter,
    resource: resourceFromAttributes({
      'service-name': serviceName,
      'service-version': version ?? '0.7',
      'deployment-environment': process.env.OTEL_ENVIRONMENT
    }),
    instrumentations: [getNodeAutoInstrumentations()],
    idGenerator: new AWSXRayIdGenerator(),
    sampler: createInternalSpanSampler(),
    logRecordProcessors: [batchLogProcessor],
    metricReader
  })

  sdk.start()

  loggerProvider = new LoggerProvider({
    processors: [batchLogProcessor]
  })

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk
      ?.shutdown()
      .then(() => {
        console.log('Tracing terminated')
      })
      .catch((error) => {
        console.log('Error terminating tracing', error)
      })
      .finally(() => process.exit(0))
  })
  console.log('Using open telemetry metrics context', {
    traceEndpoint: tracesUrl,
    tracerHeadersSet: Array.from(Object.keys(traceHeaders)),
    logsEndpoint,
    logHeadersSet: Array.from(Object.keys(logHeaders))
  })
  return true
}

export function reportOTELError (error: Error, attributes?: Record<string, any>): void {
  if (sdkServiceName !== undefined && sdkServiceVersion !== undefined && loggerProvider !== undefined) {
    const otlpLogger = loggerProvider?.getLogger(sdkServiceName, sdkServiceVersion)
    otlpLogger?.emit({
      severityNumber: SeverityNumber.ERROR,
      severityText: 'error',
      body: error.message,
      context: context.active(),
      attributes: {
        ...attributes,
        'service.name': sdkServiceName,
        'service.version': sdkServiceVersion,
        'error.stack': error.stack
      }
    })
  }
}

let externalMetricsCtx: MetricsContext | undefined

/**
 * Record an external metric observation (from browser clients, external sources, etc.).
 * - Names ending with `.duration`, `_duration`, `.ms` or `_ms` use a Histogram.
 * - Otherwise a Gauge is used.
 */
export function recordOTELMetric (scope: string, name: string, value: number, labels: Record<string, any> = {}): void {
  if (sdkServiceName === undefined) return
  externalMetricsCtx ??= new MetricsContext(otelMetrics.getMeter(scope, sdkServiceVersion))
  const isDuration = /(\.duration|_duration|\.ms|_ms)$/.test(name)
  if (isDuration) {
    externalMetricsCtx.getHistogram(name)?.record(value, labels)
  } else {
    externalMetricsCtx.getCounter(name)?.counter.record(value, labels)
  }
}

export function reportOTEL (
  severity: 'info' | 'warning',
  message: string,
  time: number,
  attributes?: Record<string, any>
): void {
  if (sdkServiceName !== undefined && sdkServiceVersion !== undefined && loggerProvider !== undefined) {
    const otlpLogger = loggerProvider?.getLogger(sdkServiceName, sdkServiceVersion)
    otlpLogger?.emit({
      severityNumber: severity === 'info' ? SeverityNumber.INFO : SeverityNumber.WARN,
      body: message,
      severityText: severity,
      timestamp: time,
      context: context.active(),
      attributes: {
        ...attributes,
        'service.name': sdkServiceName,
        'service.version': sdkServiceVersion
      }
    })
  }
}

export function createOpenTelemetryMetricsContext (
  name: string,
  params: ParamsType,
  fullParams: FullParamsType | (() => FullParamsType) = {},
  metrics: Metrics = newMetrics(),
  logger?: MeasureLogger,
  version?: string
): MeasureContext {
  if (!initOpenTelemetrySDK(name, version ?? '')) {
    console.warn('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is not set, OpenTelemetry metrics will not be sent')
    return new MeasureMetricsContext(name, params, fullParams, metrics, logger)
  }

  // Traces

  const tracer = trace.getTracer(name)

  const otlpLogger =
    process.env.OTEL_LOGGER_ENABLED === 'true' ? loggerProvider?.getLogger(sdkServiceName ?? name, version) : undefined

  const meter = otelMetrics.getMeter(name, version)

  const ctx = new OpenTelemetryMetricsContext(
    name,
    tracer,
    undefined,
    undefined,
    params,
    fullParams,
    metrics,
    logger,
    undefined,
    undefined,
    otlpLogger,
    new MetricsContext(meter)
  )
  return ctx
}
function parseTraceExporterHeaders (): Record<string, string> {
  const headers: Record<string, string> = parseBaggage(process.env.OTEL_EXPORTER_OTLP_HEADERS) ?? {}

  if (process.env.OTEL_EXPORTER_OTLP_TRACES_HEADERS !== undefined) {
    const extraHeaders = parseBaggage(process.env.OTEL_EXPORTER_OTLP_TRACES_HEADERS)
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers[key] = value
    }
  }
  return headers
}

function getTracesUrl (): string | undefined {
  let tracesUrl = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT

  if (tracesUrl !== undefined && !tracesUrl.endsWith('/v1/traces')) {
    if (tracesUrl.endsWith('/')) {
      tracesUrl += 'v1/traces'
    } else {
      tracesUrl += '/v1/traces'
    }
  }
  return tracesUrl
}

function getLogsUrl (): string | undefined {
  let logsUrl = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT

  if (logsUrl !== undefined && !logsUrl.endsWith('/v1/logs')) {
    if (logsUrl.endsWith('/')) {
      logsUrl += 'v1/logs'
    } else {
      logsUrl += '/v1/logs'
    }
  }
  return logsUrl
}
function parseLogsExporterHeaders (): Record<string, string> {
  const headers: Record<string, string> = parseBaggage(process.env.OTEL_EXPORTER_OTLP_HEADERS) ?? {}

  if (process.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS !== undefined) {
    const extraHeaders = parseBaggage(process.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS)
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers[key] = value
    }
  }
  return headers
}

function getMetricsUrl (): string | undefined {
  let metricsUrl = process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT

  if (metricsUrl !== undefined && !metricsUrl.endsWith('/v1/metrics')) {
    if (metricsUrl.endsWith('/')) {
      metricsUrl += 'v1/metrics'
    } else {
      metricsUrl += '/v1/metrics'
    }
  }
  return metricsUrl
}
function parseMetricsExporterHeaders (): Record<string, string> {
  const headers: Record<string, string> = parseBaggage(process.env.OTEL_EXPORTER_OTLP_HEADERS) ?? {}

  if (process.env.OTEL_EXPORTER_OTLP_METRICS_HEADERS !== undefined) {
    const extraHeaders = parseBaggage(process.env.OTEL_EXPORTER_OTLP_METRICS_HEADERS)
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers[key] = value
    }
  }
  return headers
}
