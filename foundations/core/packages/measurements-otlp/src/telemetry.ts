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
  type Context,
  type Gauge,
  type Histogram,
  type Meter,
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
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-node'

function histogramAttrs (attrs: Record<string, any>): Record<string, any> {
  const result = { ...attrs }
  delete result._class
  delete result.class
  delete result.domain
  return result
}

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
  private failure: any
  private readonly startTime = Date.now()
  private createSpan = false
  private inheritSpan = false

  private ensureSpan (): void {
    if (!this.createSpan || this.span !== undefined || this.isDone) return
    let parentContext = this.context ?? context.active()
    if (!this.inheritSpan && this.parent instanceof OpenTelemetryMetricsContext) {
      const parent = this.parent
      if (!parent.isDone && platformNow() - parent.st >= SLOW_OPERATION_MS) parent.ensureSpan()
      if (parent.span !== undefined) parentContext = trace.setSpan(parentContext, parent.span)
    }
    this.span = this.tracer.startSpan(this.name, { startTime: this.startTime }, parentContext)
  }

  private done (value?: number, override?: boolean): void {
    if (!this.isDone) {
      const elapsed = platformNow() - this.st
      if (elapsed >= SLOW_OPERATION_MS) this.ensureSpan()
      this.isDone = true
      const fullParams = typeof this.fullParams === 'function' ? this.fullParams() : this.fullParams
      updateMeasure(this.metrics, this.st, this.params, fullParams, (spend) => {}, value, override)
      if (this.span !== undefined) {
        for (const [k, v] of Object.entries({ ...this.params, ...fullParams })) {
          this.span.setAttribute(k, typeof v === 'object' ? JSON.stringify(v) : (v as any))
        }
        if (this.failure !== undefined) {
          this.span.recordException(
            this.failure instanceof Error || typeof this.failure === 'string' ? this.failure : String(this.failure)
          )
          this.span.setStatus({ code: SpanStatusCode.ERROR, message: this.failure?.message })
        }
        this.span.end(this.startTime + elapsed)
      }
    }
  }

  constructor (
    name: string,
    readonly tracer: Tracer,
    readonly context: Context | undefined,
    public span: Span | undefined,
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
      h.record(ms, histogramAttrs({ ...this.params, ...(labels ?? {}) }))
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
    let childContext: Context | undefined
    let extractedSpan = false
    if (opt?.span === true || opt?.span === 'inherit') {
      childContext = opt.span === 'inherit' ? context.active() : (this.context ?? context.active())
      if (opt.meta !== undefined && Object.keys(opt.meta).length > 0) {
        const previousSpan = trace.getSpanContext(childContext)
        childContext = propagation.extract(childContext, opt.meta)
        extractedSpan = trace.getSpanContext(childContext) !== previousSpan
      }
    }
    if (opt?.span === 'disable') {
      childContext = suppressTracing(childContext ?? context.active())
    }

    const result = new OpenTelemetryMetricsContext(
      name,
      this.tracer,
      childContext,
      undefined,
      params,
      opt?.fullParams ?? {},
      childMetrics(this.metrics, [name]),
      opt?.logger ?? this.logger,
      this,
      this.logParams,
      this.otlpLogger,
      this.meter
    )
    result.createSpan = opt?.span === true || opt?.span === 'inherit'
    result.inheritSpan = opt?.span === 'inherit' || extractedSpan
    result.id = this.id
    result.contextData = this.contextData
    return result
  }

  extractMeta (): Record<string, string | number | boolean> {
    const headers: Record<string, string> = {}
    if (platformNow() - this.st >= SLOW_OPERATION_MS) this.ensureSpan()
    if (this.context !== undefined) {
      let activeContext = this.context
      if (this.span !== undefined) activeContext = trace.setSpan(activeContext, this.span)
      else if (
        this.createSpan &&
        !this.inheritSpan &&
        this.parent instanceof OpenTelemetryMetricsContext &&
        this.parent.span !== undefined
      ) {
        activeContext = trace.setSpan(activeContext, this.parent.span)
      }
      propagation.inject(activeContext, headers)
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
    const child = c as OpenTelemetryMetricsContext
    const finish = (): number => {
      const elapsed = platformNowDiff(child.st)
      c.end()
      if (opt?.metric !== undefined) this.recordDuration(opt.metric, elapsed, { op: name, ...params })
      return elapsed
    }
    let value: T | Promise<T>
    try {
      value = child.context !== undefined ? context.with(child.context, () => op(c)) : op(c)
    } catch (err) {
      if (opt?.suspendErrors !== true) child.failure = err
      finish()
      throw err
    }
    if (value instanceof Promise) {
      return value
        .catch((err) => {
          if (opt?.suspendErrors !== true) child.failure = err
          throw err
        })
        .finally(() => {
          const elapsed = finish()
          if (opt?.log === true) this.logger.logOperation(name, elapsed, { ...params, ...fullParams })
        })
    }
    finish()
    return value == null ? (nullPromise as Promise<T>) : Promise.resolve(value)
  }

  withSync<T>(
    name: string,
    params: ParamsType,
    op: (ctx: MeasureContext) => T,
    fullParams?: ParamsType | (() => FullParamsType),
    opt?: WithOptions
  ): T {
    const c = this.newChild(name, opt?.inheritParams === true ? { ...this.params, ...params } : params, {
      fullParams,
      logger: this.logger,
      span: opt?.span ?? true,
      meta: opt?.meta
    }) as OpenTelemetryMetricsContext
    try {
      return c.context !== undefined ? context.with(c.context, () => op(c)) : op(c)
    } catch (err) {
      if (opt?.suspendErrors !== true) c.failure = err
      throw err
    } finally {
      const elapsed = platformNowDiff(c.st)
      c.end()
      if (opt?.metric !== undefined) this.recordDuration(opt.metric, elapsed, { op: name, ...params })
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
    headers: metricsHeaders,
    compression:
      (process.env.OTEL_EXPORTER_OTLP_COMPRESSION as CompressionAlgorithm) ??
      (process.env.OTEL_EXPORTER_OTLP_METRICS_COMPRESSION as CompressionAlgorithm) ??
      CompressionAlgorithm.GZIP,
    keepAlive: true
  })
  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricsExporter,
    exportIntervalMillis: getMetricsExportInterval()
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
    externalMetricsCtx.getHistogram(name)?.record(value, histogramAttrs(labels))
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

function getMetricsExportInterval (): number {
  const value = Number(process.env.OTEL_METRIC_EXPORT_INTERVAL)
  return Number.isFinite(value) && value > 0 ? value : 120000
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
