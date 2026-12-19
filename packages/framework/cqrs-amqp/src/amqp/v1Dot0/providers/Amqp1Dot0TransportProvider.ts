import '../types/rheaInternals.js';

import { isPromise, stringifyServiceIdentifier } from '@inversifyjs/common';
import {
  type HandlerConfig,
  type MessageRouteConfig,
  type TransportProvider,
  type TransportProviderConfig,
} from '@inversifyjs/framework-cqrs';
import { ConsoleLogger, type Logger } from '@inversifyjs/logger';
import { type Container, type ServiceIdentifier } from 'inversify';
import rhea, {
  type AmqpError,
  type Connection,
  type Delivery,
  type EventContext,
  type Message,
  type Container as RheaContainer,
  type Receiver,
  type Sender,
  type SenderOptions,
} from 'rhea';

import { waitForEvent } from '../actions/waitForEvent.js';
import { waitUnlessAborted } from '../actions/waitUnlessAborted.js';
import { buildAmqp1Dot0Message } from '../calculations/buildAmqp1Dot0Message.js';
import { buildRheaConnectionOptions } from '../calculations/buildRheaConnectionOptions.js';
import {
  buildRheaMessage,
  type RheaSendableMessage,
} from '../calculations/buildRheaMessage.js';
import { buildRheaSource } from '../calculations/buildRheaSource.js';
import { buildRheaTerminusOptions } from '../calculations/buildRheaTerminusOptions.js';
import { describeError } from '../calculations/describeError.js';
import { getAbortReason } from '../calculations/getAbortReason.js';
import { isAmqp1Dot0TransportDeclaration } from '../calculations/isAmqp1Dot0TransportDeclaration.js';
import { isNullTerminus } from '../calculations/isNullTerminus.js';
import { amqp1Dot0TransportIdentifier } from '../data/amqp1Dot0TransportIdentifier.js';
import { Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';
import { type Amqp1Dot0CloseOptions } from '../models/Amqp1Dot0CloseOptions.js';
import { type Amqp1Dot0ConnectionConfig } from '../models/Amqp1Dot0ConnectionConfig.js';
import { type Amqp1Dot0HandlerErrorOutcome } from '../models/Amqp1Dot0HandlerErrorOutcome.js';
import { type Amqp1Dot0Message } from '../models/Amqp1Dot0Message.js';
import { type Amqp1Dot0MessageHandler } from '../models/Amqp1Dot0MessageHandler.js';
import { type Amqp1Dot0SendFailure } from '../models/Amqp1Dot0SendFailure.js';
import { type Amqp1Dot0SendFailureReason } from '../models/Amqp1Dot0SendFailureReason.js';
import { type Amqp1Dot0Serializer } from '../models/Amqp1Dot0Serializer.js';
import { type Amqp1Dot0TransportParams } from '../models/Amqp1Dot0TransportParams.js';
import { type Amqp1Dot0TransportProviderOptions } from '../models/Amqp1Dot0TransportProviderOptions.js';
import { Amqp1Dot0JsonSerializer } from '../serializers/Amqp1Dot0JsonSerializer.js';

const CLOSE_TIMEOUT_MS: number = 5000;

// Node stores a timer delay in a signed 32-bit integer. A larger value is
// shortened, so it is rejected instead.
const MAX_TIMER_DELAY_MS: number = 2_147_483_647;

const DEFAULT_RETRY_BACKOFF_BASE_MS: number = 100;
const DEFAULT_RETRY_BACKOFF_CAP_MS: number = 10_000;
const DEFAULT_RETRY_BACKOFF_FACTOR: number = 2;
const DEFAULT_RETRY_MAX_ATTEMPTS: number = 10;
const DEFAULT_RETRY_MAX_PENDING: number = 10_000;

const RETRY_TIME_BUDGET_EXHAUSTED_NOTE: string =
  'the retry time budget is exhausted';

const PEER_SETTLED_FAILURE_REASONS: ReadonlySet<Amqp1Dot0SendFailureReason> =
  new Set<Amqp1Dot0SendFailureReason>([
    'modified',
    'rejected',
    'released',
    'undeliverable',
  ]);

const DEFAULT_CREDIT_WINDOW: number = 100;

const HANDLER_FAILURE_DESCRIPTION: string =
  'The handler failed to process the message';

const SETTLEMENT_FAILURE_OUTCOMES: readonly string[] = [
  'modified',
  'rejected',
  'released',
];

// AMQP outcome descriptor codes. `received` is not terminal.
const AMQP_OUTCOME_ACCEPTED: number = 0x24;
const AMQP_OUTCOME_MODIFIED: number = 0x27;
const AMQP_OUTCOME_RECEIVED: number = 0x23;
const AMQP_OUTCOME_REJECTED: number = 0x25;
const AMQP_OUTCOME_RELEASED: number = 0x26;

type ProviderState =
  | 'closed'
  | 'draining'
  | 'idle'
  | 'initialized'
  | 'initializing';

interface AttemptFailure {
  readonly cause: Error;
  readonly inDoubt: boolean;
  readonly reason: Amqp1Dot0SendFailureReason;
}

interface ConnectionEntry {
  readonly config: Amqp1Dot0ConnectionConfig;
  connection: Connection | undefined;
  readonly downController: AbortController;
  readonly listenersEnabled: boolean;
  readonly receivers: Receiver[];
  reconnecting: boolean;
  readonly senderEntries: Set<SenderEntry>;
  readonly senders: Map<string, Promise<SenderEntry>>;
  // Aborted when the provider closes or the connection is down for good.
  readonly signal: AbortSignal;
}

interface OutboundRoute {
  readonly params: Amqp1Dot0TransportParams;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  readonly type: Function;
}

interface RouteDestination {
  readonly declaration: Amqp1Dot0TransportParams;
  readonly entry: ConnectionEntry;
}

/**
 * Outbound routes already built by `#buildRoutes()`, so that a message type
 * declared on the same destination more than once is sent there once.
 */
interface OutboundRouteIndex {
  readonly connectionIds: Map<string | symbol, number>;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  readonly messageTypeIds: Map<Function, number>;
  // Types published to the same address share one params object.
  readonly params: Map<string, Amqp1Dot0TransportParams>;
  readonly routeKeys: Set<string>;
}

interface PendingDelivery {
  reject(error: Error): void;
  resolve(): void;
}

type RetryDecision =
  | { readonly delay: number; readonly kind: 'retry' }
  | { readonly kind: 'give-up'; readonly note: string | undefined };

interface SendAttempt {
  transferred: boolean;
}

interface SendRetryPolicy {
  readonly backoff: (attempt: number) => number;
  readonly maxAttempts: number;
  readonly maxElapsedTime: number | undefined;
  readonly maxPendingRetries: number;
  readonly shouldRetry: (error: Amqp1Dot0SendError) => boolean;
}

interface RheaOutgoingDelivery {
  id?: number;
  link?: {
    connection: Connection;
    credit: number;
    session: {
      outgoing?: {
        next_pending_delivery?: number;
      };
    };
  };
  remote_settled: boolean;
  settled: boolean;
}

interface SenderEntry {
  readonly address: string;
  readonly closed: AbortSignal;
  readonly pendingDeliveries: Map<Delivery, PendingDelivery>;
  readonly sender: Sender;
}

const outcomeFailureReasons: WeakMap<Error, Amqp1Dot0SendFailureReason> =
  new WeakMap();

function buildOutcomeError(
  message: string,
  reason: Amqp1Dot0SendFailureReason,
): Error {
  const error: Error = new Error(message);

  outcomeFailureReasons.set(error, reason);

  return error;
}

function buildDefaultRetryDelay(attempt: number): number {
  return (
    Math.random() *
    Math.min(
      DEFAULT_RETRY_BACKOFF_CAP_MS,
      DEFAULT_RETRY_BACKOFF_BASE_MS *
        DEFAULT_RETRY_BACKOFF_FACTOR ** (attempt - 1),
    )
  );
}

function isRetryableByDefault(error: Amqp1Dot0SendError): boolean {
  if (error.inDoubt) {
    return false;
  }

  switch (error.reason) {
    case 'disconnected':
    case 'modified':
    case 'released':
    case 'timeout':
      return true;
    default:
      return false;
  }
}

function isAmqp1Dot0MessageHandler(
  value: unknown,
): value is Amqp1Dot0MessageHandler {
  return (
    typeof value === 'object' &&
    value !== null &&
    'deserialize' in value &&
    typeof value.deserialize === 'function' &&
    'handle' in value &&
    typeof value.handle === 'function'
  );
}

function isAmqpError(error: unknown): error is AmqpError {
  return (
    typeof error === 'object' &&
    error !== null &&
    ('condition' in error || 'description' in error)
  );
}

function readCompositeType(state: object): unknown {
  const constructor: unknown = state.constructor;

  if (typeof constructor !== 'function' || !('composite_type' in constructor)) {
    return undefined;
  }

  return constructor.composite_type;
}

function isServiceIdentifier(value: unknown): value is ServiceIdentifier {
  return (
    typeof value === 'function' ||
    typeof value === 'string' ||
    typeof value === 'symbol'
  );
}

function readDefaultOutcome(source: object): unknown {
  if (!('default_outcome' in source)) {
    return undefined;
  }

  return source.default_outcome;
}

function readOutcomeDescriptor(state: object): unknown {
  if (!('descriptor' in state)) {
    return undefined;
  }

  return state.descriptor;
}

// Delivery.settled and Delivery.remote_settled are typed readonly. Rhea writes
// both while a transfer is in flight, and the session buffer only releases a
// delivery after both are true.
function readOutgoingDelivery(delivery: Delivery): RheaOutgoingDelivery {
  // The published Delivery type marks settled and remote_settled readonly.
  // Rhea writes both, and this view is the one the session buffer consults.
  return delivery;
}

export class Amqp1Dot0TransportProvider implements TransportProvider<Amqp1Dot0TransportParams> {
  #activeSendCount: number;
  readonly #closeController: AbortController;
  readonly #idleSendWaiters: Set<() => void>;
  #closePromise: Promise<void> | undefined;
  readonly #connectionEntries: Map<string | symbol, ConnectionEntry>;
  #container: Container | undefined;
  readonly #dispatchReady: Promise<void>;
  readonly #handlerErrorOutcome: Amqp1Dot0HandlerErrorOutcome;
  readonly #logger: Logger | undefined;
  readonly #onSendFailure:
    | ((failure: Amqp1Dot0SendFailure) => void | Promise<void>)
    | undefined;
  readonly #outboundRoutes: OutboundRoute[];
  #pendingRetryCount: number;
  #resolveDispatchReady: () => void;
  readonly #rheaContainer: RheaContainer;
  readonly #sendRetryPolicy: SendRetryPolicy;
  readonly #sendTimeout: number | undefined;
  readonly #serializer: Amqp1Dot0Serializer;
  #state: ProviderState;

  constructor(options: Amqp1Dot0TransportProviderOptions) {
    this.#activeSendCount = 0;
    this.#closeController = new AbortController();
    this.#idleSendWaiters = new Set();
    this.#closePromise = undefined;
    this.#connectionEntries = this.#buildConnectionEntries(options);
    this.#sendRetryPolicy = this.#buildSendRetryPolicy(options);
    this.#sendTimeout = this.#buildSendTimeout(options);
    this.#container = undefined;
    this.#resolveDispatchReady = (): void => {};
    this.#dispatchReady = new Promise<void>((resolve: () => void): void => {
      this.#resolveDispatchReady = resolve;
    });
    this.#handlerErrorOutcome = options.handlerErrorOutcome ?? 'reject';
    this.#logger = this.#buildLogger(options);
    this.#onSendFailure = options.onSendFailure;
    this.#outboundRoutes = [];
    this.#pendingRetryCount = 0;
    this.#rheaContainer = this.#buildRheaContainer();
    this.#serializer = options.serializer ?? new Amqp1Dot0JsonSerializer();
    this.#state = 'idle';
  }

  public async close(options?: Amqp1Dot0CloseOptions): Promise<void> {
    if (this.#closePromise === undefined) {
      const drainTimeout: number = this.#buildDrainTimeout(options);

      this.#closePromise = this.#close(drainTimeout);
    }

    await this.#closePromise;
  }

  public getConfigList(): Iterable<
    TransportProviderConfig<Amqp1Dot0TransportParams>
  > {
    return this.#outboundRoutes.map(
      (
        route: OutboundRoute,
      ): TransportProviderConfig<Amqp1Dot0TransportParams> => ({
        params: route.params,
        type: route.type,
      }),
    );
  }

  public getIdentifier(): string | symbol {
    return amqp1Dot0TransportIdentifier;
  }

  /**
   * Message routes are sent through. Handler routes receive messages on
   * connections with listeners enabled, and are never sent through.
   */
  public async initialize(
    container: Container,
    configList: Iterable<HandlerConfig>,
    messageRouteConfigList: Iterable<MessageRouteConfig>,
  ): Promise<void> {
    this.#throwIfClosed();

    if (this.#state !== 'idle') {
      throw new Error('AMQP 1.0 transport is already initialized');
    }

    this.#state = 'initializing';
    this.#container = container;

    try {
      const inboundRoutes: Map<
        ConnectionEntry,
        Map<string, ServiceIdentifier[]>
      > = this.#buildRoutes(configList, messageRouteConfigList);

      const referencedEntries: ConnectionEntry[] = Array.from(
        new Set([
          ...this.#outboundRoutes.map((route: OutboundRoute): ConnectionEntry =>
            this.#getConnectionEntry(route.params.connectionIdentifier),
          ),
          ...inboundRoutes.keys(),
        ]),
      );

      await Promise.all(
        referencedEntries.map(async (entry: ConnectionEntry): Promise<void> =>
          this.#openConnection(entry),
        ),
      );

      this.#throwIfClosed();

      await Promise.all(
        Array.from(inboundRoutes).flatMap(
          ([entry, addressRoutes]: [
            ConnectionEntry,
            Map<string, ServiceIdentifier[]>,
          ]): Promise<void>[] =>
            Array.from(addressRoutes).map(
              async ([address, serviceIdentifiers]: [
                string,
                ServiceIdentifier[],
              ]): Promise<void> =>
                this.#openReceiver(entry, address, serviceIdentifiers),
            ),
        ),
      );

      this.#throwIfClosed();
    } catch (error: unknown) {
      await this.close();

      throw error;
    }

    this.#state = 'initialized';

    setImmediate(this.#resolveDispatchReady);
  }

  public async send(
    message: object,
    params: Amqp1Dot0TransportParams,
  ): Promise<void> {
    const destination: Amqp1Dot0TransportParams = {
      address: params.address,
      connectionIdentifier: params.connectionIdentifier,
    };

    if (this.#state === 'closed') {
      return this.#giveUp(
        message,
        new Amqp1Dot0SendError(this.#buildClosedError().message, {
          attempts: 0,
          inDoubt: false,
          params: destination,
          reason: 'closed',
        }),
      );
    }

    if (this.#state !== 'initialized' && this.#state !== 'draining') {
      throw new Error('AMQP 1.0 transport is not initialized');
    }

    const entry: ConnectionEntry = this.#getConnectionEntry(
      destination.connectionIdentifier,
    );

    if (entry.connection === undefined) {
      throw this.#buildConnectionNotOpenError(entry);
    }

    const serializer: Amqp1Dot0Serializer =
      entry.config.serializers?.get(destination.address) ?? this.#serializer;

    const rheaMessage: RheaSendableMessage = buildRheaMessage(
      serializer.serialize(message),
    );

    await this.#trackSend(async (): Promise<void> =>
      this.#sendWithRetries(entry, message, destination, rheaMessage),
    );
  }

  async #attemptSend(
    entry: ConnectionEntry,
    params: Amqp1Dot0TransportParams,
    rheaMessage: RheaSendableMessage,
  ): Promise<AttemptFailure | undefined> {
    const attempt: SendAttempt = { transferred: false };
    const sendTimeout: number | undefined = this.#sendTimeout;
    const timeoutController: AbortController | undefined =
      sendTimeout === undefined ? undefined : new AbortController();

    const timeout: ReturnType<typeof setTimeout> | undefined =
      sendTimeout === undefined
        ? undefined
        : setTimeout((): void => {
            timeoutController?.abort(
              new Error(
                `AMQP 1.0 send to address "${params.address}" on connection "${String(params.connectionIdentifier)}" timed out after ${sendTimeout.toString()}ms`,
              ),
            );
          }, sendTimeout);

    try {
      const connection: Connection = this.#getUsableConnection(entry);

      await this.#sendMessage(
        entry,
        connection,
        params.address,
        rheaMessage,
        timeoutController === undefined
          ? entry.signal
          : AbortSignal.any([entry.signal, timeoutController.signal]),
        attempt,
      );

      return undefined;
    } catch (error: unknown) {
      const reason: Amqp1Dot0SendFailureReason = this.#attemptFailureReason(
        error,
        timeoutController?.signal,
      );

      return {
        cause: error instanceof Error ? error : new Error(describeError(error)),
        inDoubt:
          attempt.transferred && !PEER_SETTLED_FAILURE_REASONS.has(reason),
        reason,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  #attemptFailureReason(
    error: unknown,
    timeoutSignal: AbortSignal | undefined,
  ): Amqp1Dot0SendFailureReason {
    const outcomeReason: Amqp1Dot0SendFailureReason | undefined =
      error instanceof Error ? outcomeFailureReasons.get(error) : undefined;

    if (outcomeReason !== undefined) {
      return outcomeReason;
    }

    if (timeoutSignal?.aborted === true && error === timeoutSignal.reason) {
      return 'timeout';
    }

    if (this.#closeController.signal.aborted) {
      return 'closed';
    }

    return 'disconnected';
  }

  #acceptsMessages(): boolean {
    return this.#state !== 'closed' && this.#state !== 'draining';
  }

  #attachConnectionListeners(
    entry: ConnectionEntry,
    connection: Connection,
  ): void {
    connection.on('disconnected', (context: EventContext): void => {
      const connectionLostError: Error = new Error(
        `AMQP 1.0 connection "${String(entry.config.identifier)}" was lost before the message was settled`,
      );

      for (const senderEntry of entry.senderEntries) {
        this.#rejectPendingDeliveries(senderEntry, connectionLostError);
      }

      if (context.reconnecting !== true) {
        entry.reconnecting = false;
        this.#setConnectionDown(entry, context);
      } else {
        entry.reconnecting = true;

        if (this.#state !== 'closed') {
          this.#logger?.warn(
            `AMQP 1.0 connection "${String(entry.config.identifier)}" disconnected${this.#describeContextError(context)}, reconnecting`,
          );
        }
      }
    });

    connection.on('connection_open', (): void => {
      entry.reconnecting = false;
    });

    connection.on('connection_close', (context: EventContext): void => {
      if (!this.#willReconnectAfterClose(connection)) {
        this.#setConnectionDown(entry, context);
      }
    });

    connection.on('connection_error', (context: EventContext): void => {
      this.#logger?.error(
        `AMQP 1.0 connection "${String(entry.config.identifier)}" failed${this.#describeContextError(context)}`,
      );
    });
  }

  #buildClosedError(): Error {
    return new Error('AMQP 1.0 transport is closed');
  }

  #buildConnectionNotOpenError(entry: ConnectionEntry): Error {
    return new Error(
      `AMQP 1.0 connection "${String(entry.config.identifier)}" is not open`,
    );
  }

  #buildDrainTimeout(options: Amqp1Dot0CloseOptions | undefined): number {
    const drainTimeout: number = options?.drainTimeout ?? 0;

    if (!(
      Number.isInteger(drainTimeout) &&
      drainTimeout >= 0 &&
      drainTimeout <= MAX_TIMER_DELAY_MS
    )) {
      throw new Error(
        `AMQP 1.0 drainTimeout must be an integer between 0 and ${MAX_TIMER_DELAY_MS.toString()} milliseconds`,
      );
    }

    return drainTimeout;
  }

  #buildSendErrorMessage(
    cause: Error,
    attempts: number,
    note: string | undefined,
  ): string {
    if (attempts <= 1 && note === undefined) {
      return cause.message;
    }

    return `${cause.message} (gave up after ${attempts.toString()} ${attempts === 1 ? 'attempt' : 'attempts'}${note === undefined ? '' : `: ${note}`})`;
  }

  #buildSendRetryPolicy(
    options: Amqp1Dot0TransportProviderOptions,
  ): SendRetryPolicy {
    const sendRetry: Amqp1Dot0TransportProviderOptions['sendRetry'] =
      options.sendRetry;

    if (sendRetry === undefined) {
      return {
        backoff: buildDefaultRetryDelay,
        maxAttempts: 1,
        maxElapsedTime: undefined,
        maxPendingRetries: DEFAULT_RETRY_MAX_PENDING,
        shouldRetry: isRetryableByDefault,
      };
    }

    const maxAttempts: number =
      sendRetry.maxAttempts ?? DEFAULT_RETRY_MAX_ATTEMPTS;
    const maxPendingRetries: number =
      sendRetry.maxPendingRetries ?? DEFAULT_RETRY_MAX_PENDING;
    const maxElapsedTime: number | undefined = sendRetry.maxElapsedTime;

    this.#assertPositiveInteger(maxAttempts, 'sendRetry.maxAttempts');
    this.#assertPositiveInteger(
      maxPendingRetries,
      'sendRetry.maxPendingRetries',
    );

    if (maxElapsedTime !== undefined) {
      this.#assertPositiveInteger(maxElapsedTime, 'sendRetry.maxElapsedTime');
    }

    return {
      backoff: sendRetry.backoff ?? buildDefaultRetryDelay,
      maxAttempts,
      maxElapsedTime,
      maxPendingRetries,
      shouldRetry: sendRetry.shouldRetry ?? isRetryableByDefault,
    };
  }

  #assertPositiveInteger(value: number, name: string): void {
    if (!(Number.isSafeInteger(value) && value > 0)) {
      throw new Error(`AMQP 1.0 ${name} must be a positive integer`);
    }
  }

  async #close(drainTimeout: number): Promise<void> {
    if (drainTimeout > 0 && this.#state === 'initialized') {
      this.#state = 'draining';

      await this.#waitForIdleSends(drainTimeout);
    }

    await Promise.all([this.#teardown(), this.#waitForIdleSends(undefined)]);
  }

  #decideRetry(
    entry: ConnectionEntry,
    error: Amqp1Dot0SendError,
    startedAt: number,
  ): RetryDecision {
    const policy: SendRetryPolicy = this.#sendRetryPolicy;

    if (
      error.attempts >= policy.maxAttempts ||
      error.reason === 'closed' ||
      this.#isUnrecoverable(entry)
    ) {
      return { kind: 'give-up', note: undefined };
    }

    let delay: number;

    try {
      if (!policy.shouldRetry(error)) {
        return { kind: 'give-up', note: undefined };
      }

      delay = policy.backoff(error.attempts);
    } catch (callbackError: unknown) {
      this.#logger?.error(
        `AMQP 1.0 send retry policy failed: ${describeError(callbackError)}`,
      );

      return { kind: 'give-up', note: 'the retry policy failed' };
    }

    if (!(Number.isFinite(delay) && delay >= 0)) {
      this.#logger?.error(
        `AMQP 1.0 sendRetry.backoff returned an invalid delay: ${String(delay)}`,
      );

      return { kind: 'give-up', note: 'the retry policy failed' };
    }

    const retryDelay: number = Math.min(delay, MAX_TIMER_DELAY_MS);

    if (this.#isRetryTimeBudgetExceeded(startedAt, retryDelay)) {
      return { kind: 'give-up', note: RETRY_TIME_BUDGET_EXHAUSTED_NOTE };
    }

    if (this.#pendingRetryCount >= policy.maxPendingRetries) {
      return {
        kind: 'give-up',
        note: 'too many sends are waiting for a retry',
      };
    }

    return { delay: retryDelay, kind: 'retry' };
  }

  #isUnrecoverable(entry: ConnectionEntry): boolean {
    return (
      this.#closeController.signal.aborted ||
      entry.downController.signal.aborted
    );
  }

  async #trackSend(run: () => Promise<void>): Promise<void> {
    ++this.#activeSendCount;

    try {
      await run();
    } finally {
      --this.#activeSendCount;

      if (this.#activeSendCount === 0) {
        for (const resolve of this.#idleSendWaiters) {
          resolve();
        }
      }
    }
  }

  async #waitForIdleSends(timeout: number | undefined): Promise<void> {
    if (this.#activeSendCount === 0) {
      return;
    }

    let resolveIdle: () => void = (): void => {};
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await new Promise<void>((resolve: () => void): void => {
        resolveIdle = resolve;
        this.#idleSendWaiters.add(resolve);

        if (timeout !== undefined) {
          timer = setTimeout(resolve, timeout);
        }
      });
    } finally {
      clearTimeout(timer);
      this.#idleSendWaiters.delete(resolveIdle);
    }
  }

  async #giveUp(message: object, error: Amqp1Dot0SendError): Promise<never> {
    if (this.#onSendFailure !== undefined) {
      try {
        await this.#onSendFailure({ error, message });
      } catch (callbackError: unknown) {
        this.#logger?.error(
          `AMQP 1.0 onSendFailure failed: ${describeError(callbackError)}`,
        );
      }
    }

    throw error;
  }

  async #sendWithRetries(
    entry: ConnectionEntry,
    message: object,
    params: Amqp1Dot0TransportParams,
    rheaMessage: RheaSendableMessage,
  ): Promise<void> {
    const startedAt: number = performance.now();
    let anyAttemptInDoubt: boolean = false;

    for (let attempts: number = 1; ; ++attempts) {
      const failure: AttemptFailure | undefined = await this.#attemptSend(
        entry,
        params,
        rheaMessage,
      );

      if (failure === undefined) {
        return;
      }

      anyAttemptInDoubt ||= failure.inDoubt;

      const buildError = (
        note: string | undefined,
        reason: Amqp1Dot0SendFailureReason = failure.reason,
        cause: Error = failure.cause,
      ): Amqp1Dot0SendError =>
        new Amqp1Dot0SendError(
          this.#buildSendErrorMessage(cause, attempts, note),
          {
            attempts,
            cause: failure.cause,
            inDoubt: anyAttemptInDoubt,
            params,
            reason,
          },
        );

      const decision: RetryDecision = this.#decideRetry(
        entry,
        buildError(undefined),
        startedAt,
      );

      if (decision.kind === 'give-up') {
        return this.#giveUp(message, buildError(decision.note));
      }

      if (!(await this.#waitForRetry(decision.delay, entry.signal))) {
        return this.#giveUp(
          message,
          this.#closeController.signal.aborted
            ? buildError(
                'closed while waiting for a retry',
                'closed',
                this.#buildClosedError(),
              )
            : buildError(
                'the connection went down while waiting for a retry',
                'disconnected',
                getAbortReason(entry.signal),
              ),
        );
      }

      if (this.#isRetryTimeBudgetExceeded(startedAt, 0)) {
        return this.#giveUp(
          message,
          buildError(RETRY_TIME_BUDGET_EXHAUSTED_NOTE),
        );
      }
    }
  }

  #isRetryTimeBudgetExceeded(startedAt: number, delay: number): boolean {
    const maxElapsedTime: number | undefined =
      this.#sendRetryPolicy.maxElapsedTime;

    return (
      maxElapsedTime !== undefined &&
      performance.now() - startedAt + delay > maxElapsedTime
    );
  }

  async #waitForRetry(delay: number, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) {
      return false;
    }

    ++this.#pendingRetryCount;

    try {
      await new Promise<void>((resolve: () => void): void => {
        let timeout: ReturnType<typeof setTimeout> | undefined = undefined;

        const onAbort: () => void = (): void => {
          clearTimeout(timeout);
          resolve();
        };

        timeout = setTimeout((): void => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, delay);

        signal.addEventListener('abort', onAbort, { once: true });
      });
    } finally {
      --this.#pendingRetryCount;
    }

    return !signal.aborted;
  }

  #buildConnectionEntries(
    options: Amqp1Dot0TransportProviderOptions,
  ): Map<string | symbol, ConnectionEntry> {
    const connectionEntries: Map<string | symbol, ConnectionEntry> = new Map();

    for (const config of options.connections) {
      if (connectionEntries.has(config.identifier)) {
        throw new Error(
          `Duplicated AMQP 1.0 connection identifier "${String(config.identifier)}"`,
        );
      }

      const creditWindow: number | undefined =
        config.receiverOptions?.creditWindow;

      if (
        creditWindow !== undefined &&
        !(Number.isInteger(creditWindow) && creditWindow > 0)
      ) {
        throw new Error(
          `AMQP 1.0 creditWindow must be a positive integer (connection "${String(config.identifier)}")`,
        );
      }

      if (
        config.connectionOptions.sasl?.mechanism === 'external' &&
        config.connectionOptions.tls?.cert === undefined
      ) {
        throw new Error(
          `AMQP 1.0 SASL EXTERNAL requires a TLS client certificate (connection "${String(config.identifier)}")`,
        );
      }

      const downController: AbortController = new AbortController();

      connectionEntries.set(config.identifier, {
        config,
        connection: undefined,
        downController,
        listenersEnabled:
          config.listenersEnabled ?? options.listenersEnabled ?? false,
        receivers: [],
        reconnecting: false,
        senderEntries: new Set(),
        senders: new Map(),
        signal: AbortSignal.any([
          this.#closeController.signal,
          downController.signal,
        ]),
      });
    }

    return connectionEntries;
  }

  #buildLogger(options: Amqp1Dot0TransportProviderOptions): Logger | undefined {
    const loggerOption: boolean | Logger = options.logger ?? true;

    if (typeof loggerOption === 'boolean') {
      return loggerOption ? new ConsoleLogger() : undefined;
    }

    return loggerOption;
  }

  #buildRheaContainer(): RheaContainer {
    const rheaContainer: RheaContainer = rhea.create_container();

    rheaContainer.on('error', (error: unknown): void => {
      this.#logger?.error(`AMQP 1.0 transport error: ${describeError(error)}`);
    });

    // rhea writes unhandled "disconnected" events to console.warn. Only
    // connections that never opened reach this listener, and their failure
    // is already reported by initialize().
    rheaContainer.on('disconnected', (): void => {});

    for (const eventName of ['receiver_error', 'sender_error']) {
      rheaContainer.on(eventName, (context: EventContext): void => {
        this.#logger?.error(
          `AMQP 1.0 ${eventName.replace('_error', '')} link failed${this.#describeContextError(context)}`,
        );
      });
    }

    return rheaContainer;
  }

  #addOutboundRoute(
    index: OutboundRouteIndex,
    config: MessageRouteConfig,
    origin: string,
  ): void {
    const { declaration }: RouteDestination = this.#resolveDestination(
      config,
      origin,
    );

    const messageTypeId: number = this.#getOrSetId(
      index.messageTypeIds,
      config.message.type,
    );
    const connectionId: number = this.#getOrSetId(
      index.connectionIds,
      declaration.connectionIdentifier,
    );
    const destinationKey: string = JSON.stringify([
      connectionId,
      declaration.address,
    ]);
    const routeKey: string = JSON.stringify([messageTypeId, destinationKey]);

    if (index.routeKeys.has(routeKey)) {
      return;
    }

    index.routeKeys.add(routeKey);

    let params: Amqp1Dot0TransportParams | undefined =
      index.params.get(destinationKey);

    if (params === undefined) {
      params = {
        address: declaration.address,
        connectionIdentifier: declaration.connectionIdentifier,
      };

      index.params.set(destinationKey, params);
    }

    this.#outboundRoutes.push({
      params,
      type: config.message.type,
    });
  }

  /**
   * Builds the outbound routes and returns the inbound ones. Message routes
   * are outbound. Handler routes are inbound, on connections with listeners
   * enabled, and never outbound: a message is not always sent where its
   * handlers receive it.
   */
  #buildRoutes(
    configList: Iterable<HandlerConfig>,
    messageRouteConfigList: Iterable<MessageRouteConfig>,
  ): Map<ConnectionEntry, Map<string, ServiceIdentifier[]>> {
    const inboundRoutes: Map<
      ConnectionEntry,
      Map<string, ServiceIdentifier[]>
    > = new Map();
    const outboundRouteIndex: OutboundRouteIndex = {
      connectionIds: new Map(),
      messageTypeIds: new Map(),
      params: new Map(),
      routeKeys: new Set(),
    };

    for (const config of configList) {
      const { declaration, entry }: RouteDestination = this.#resolveDestination(
        config,
        `handler "${config.handler.name}" for message "${config.message.type.name}"`,
      );

      if (entry.listenersEnabled) {
        const serviceIdentifier: unknown =
          config.serviceIdentifier ?? config.handler;

        if (!isServiceIdentifier(serviceIdentifier)) {
          throw new Error(
            `Handler "${config.handler.name}" for message "${config.message.type.name}" is not a service identifier`,
          );
        }

        this.#pushInboundRoute(
          inboundRoutes,
          entry,
          declaration.address,
          serviceIdentifier,
        );
      }
    }

    for (const config of messageRouteConfigList) {
      this.#addOutboundRoute(
        outboundRouteIndex,
        config,
        `message "${config.message.type.name}"`,
      );
    }

    return inboundRoutes;
  }

  #buildSendTimeout(
    options: Amqp1Dot0TransportProviderOptions,
  ): number | undefined {
    const sendTimeout: number | undefined = options.sendTimeout;

    if (sendTimeout === undefined) {
      return undefined;
    }

    if (!(Number.isInteger(sendTimeout) && sendTimeout > 0)) {
      throw new Error('AMQP 1.0 sendTimeout must be a positive integer');
    }

    if (sendTimeout > MAX_TIMER_DELAY_MS) {
      throw new Error(
        `AMQP 1.0 sendTimeout must be at most ${MAX_TIMER_DELAY_MS.toString()} milliseconds`,
      );
    }

    return sendTimeout;
  }

  async #closeConnection(connection: Connection): Promise<void> {
    // A connection waiting to reconnect ignores close(), and its scheduled
    // reconnection would open it again.
    connection.set_reconnect(false);
    clearTimeout(connection.scheduled_reconnect);
    connection.scheduled_reconnect = undefined;

    const wasOpen: boolean = connection.is_open();

    connection.close();

    if (!wasOpen) {
      this.#forceCloseSocket(connection);

      return;
    }

    try {
      await waitForEvent<EventContext>({
        emitter: connection,
        resolveOn: ['connection_close', 'connection_error', 'disconnected'],
        signal: AbortSignal.timeout(CLOSE_TIMEOUT_MS),
      });
    } catch (_error: unknown) {
      this.#logger?.warn(
        `AMQP 1.0 connection did not close within ${CLOSE_TIMEOUT_MS.toString()}ms`,
      );
      this.#forceCloseSocket(connection);
    }
  }

  #forceCloseSocket(connection: Connection): void {
    if (connection.socket === undefined) {
      return;
    }

    try {
      connection.abort_socket(connection.socket);
    } catch (error: unknown) {
      this.#logger?.warn(
        `Failed to destroy an AMQP 1.0 socket: ${describeError(error)}`,
      );
    }
  }

  #describeContextError(context: EventContext | undefined): string {
    if (context === undefined) {
      return '';
    }

    const error: AmqpError | Error | undefined =
      context.error ??
      context.sender?.error ??
      context.receiver?.error ??
      context.connection.error;

    if (error === undefined) {
      return '';
    }

    return `: ${this.#describeAmqpError(error)}`;
  }

  #describeAmqpError(error: AmqpError | Error): string {
    const condition: string | undefined =
      'condition' in error && typeof error.condition === 'string'
        ? error.condition
        : undefined;
    const description: string | undefined =
      'description' in error && typeof error.description === 'string'
        ? error.description
        : undefined;
    const protocol: string = [condition, description]
      .filter(
        (value: string | undefined): value is string =>
          value !== undefined && value !== '',
      )
      .join(' - ');

    if (protocol !== '') {
      return protocol;
    }

    return error instanceof Error ? error.message : '';
  }

  async #dispatch(
    entry: ConnectionEntry,
    address: string,
    serviceIdentifiers: readonly ServiceIdentifier[],
    context: EventContext,
  ): Promise<void> {
    await this.#dispatchReady;

    if (!this.#acceptsMessages()) {
      return;
    }

    const container: Container | undefined = this.#container;
    const delivery: Delivery | undefined = context.delivery;
    const rheaMessage: Message | undefined = context.message;

    if (
      container === undefined ||
      delivery === undefined ||
      rheaMessage === undefined
    ) {
      return;
    }

    let handled: boolean = false;

    try {
      const message: Amqp1Dot0Message = buildAmqp1Dot0Message(rheaMessage);

      for (const serviceIdentifier of serviceIdentifiers) {
        handled =
          (await this.#runHandler(container, serviceIdentifier, message)) ||
          handled;
      }
    } catch (error: unknown) {
      this.#logger?.error(
        `AMQP 1.0 handler failed for a message received on address "${address}" (connection "${String(entry.config.identifier)}"): ${describeError(error)}`,
      );

      this.#settle((): void => {
        this.#settleHandlerFailure(delivery);
      });

      return;
    }

    if (!handled) {
      const description: string = `No handler accepted the message received on address "${address}"`;

      this.#logger?.error(
        `${description} (connection "${String(entry.config.identifier)}")`,
      );

      this.#settle((): void => {
        delivery.reject({ condition: 'amqp:not-found', description });
      });

      return;
    }

    this.#settle((): void => {
      delivery.accept();
    });
  }

  #getConnectionEntry(identifier: string | symbol): ConnectionEntry {
    const entry: ConnectionEntry | undefined =
      this.#connectionEntries.get(identifier);

    if (entry === undefined) {
      throw new Error(
        `AMQP 1.0 connection "${String(identifier)}" is not registered`,
      );
    }

    return entry;
  }

  #getOrSetId<TKey>(ids: Map<TKey, number>, key: TKey): number {
    let id: number | undefined = ids.get(key);

    if (id === undefined) {
      id = ids.size;

      ids.set(key, id);
    }

    return id;
  }

  async #getSenderEntry(
    entry: ConnectionEntry,
    connection: Connection,
    address: string,
  ): Promise<SenderEntry> {
    let senderEntryPromise: Promise<SenderEntry> | undefined =
      entry.senders.get(address);

    if (senderEntryPromise === undefined) {
      const openingSenderEntry: Promise<SenderEntry> = this.#openSender(
        entry,
        connection,
        address,
      );

      senderEntryPromise = openingSenderEntry;

      entry.senders.set(address, openingSenderEntry);

      openingSenderEntry.catch((): void => {
        if (entry.senders.get(address) === openingSenderEntry) {
          entry.senders.delete(address);
        }
      });
    }

    return senderEntryPromise;
  }

  #getUsableConnection(entry: ConnectionEntry): Connection {
    const connection: Connection | undefined = entry.connection;

    if (connection === undefined) {
      throw this.#buildConnectionNotOpenError(entry);
    }

    if (entry.signal.aborted) {
      throw getAbortReason(entry.signal);
    }

    return connection;
  }

  async #openConnection(entry: ConnectionEntry): Promise<void> {
    const connection: Connection = this.#rheaContainer.connect({
      ...buildRheaConnectionOptions(entry.config.connectionOptions),
      reconnect: false,
    });

    entry.connection = connection;

    await waitForEvent<EventContext>({
      buildError: (eventName: string, context: EventContext): Error =>
        new Error(
          `Failed to open AMQP 1.0 connection "${String(entry.config.identifier)}" (${eventName})${this.#describeContextError(context)}`,
        ),
      emitter: connection,
      rejectOn: ['connection_close', 'connection_error', 'disconnected'],
      resolveOn: ['connection_open'],
      signal: this.#closeController.signal,
    });

    // set_reconnect() reads the backoff settings from the connection options.
    connection.set_reconnect(
      entry.config.connectionOptions.reconnect !== false,
    );

    this.#attachConnectionListeners(entry, connection);
  }

  async #openReceiver(
    entry: ConnectionEntry,
    address: string,
    serviceIdentifiers: readonly ServiceIdentifier[],
  ): Promise<void> {
    const connection: Connection | undefined = entry.connection;

    if (connection === undefined) {
      throw new Error(
        `AMQP 1.0 connection "${String(entry.config.identifier)}" is not open`,
      );
    }

    const creditWindow: number =
      entry.config.receiverOptions?.creditWindow ?? DEFAULT_CREDIT_WINDOW;

    const receiver: Receiver = connection.open_receiver({
      autoaccept: false,
      autosettle: true,
      // rhea's credit window refills on arrival, so credit is managed here
      // and returned on settlement to bound the messages being handled.
      credit_window: 0,
      source: buildRheaSource(address, entry.config.receiverOptions?.source),
    });

    entry.receivers.push(receiver);

    let inFlight: number = 0;

    // rhea resets the link credit on reconnection and emits receiver_open
    // again once the link is attached back.
    receiver.on('receiver_open', (): void => {
      if (this.#acceptsMessages() && !isNullTerminus(receiver.source)) {
        receiver.add_credit(creditWindow - inFlight);
      }
    });

    receiver.on('message', (context: EventContext): void => {
      ++inFlight;

      void this.#dispatch(entry, address, serviceIdentifiers, context).finally(
        (): void => {
          --inFlight;

          if (this.#acceptsMessages() && receiver.is_open()) {
            receiver.add_credit(1);
          }
        },
      );
    });

    const sessionEnded: AbortController = new AbortController();
    const attachSignal: AbortSignal = AbortSignal.any([
      entry.signal,
      sessionEnded.signal,
    ]);

    const onSessionEnded: (context: EventContext) => void = (
      context: EventContext,
    ): void => {
      sessionEnded.abort(
        new Error(
          `Failed to open AMQP 1.0 receiver for address "${address}" on connection "${String(entry.config.identifier)}" (session ended)${this.#describeContextError(context)}`,
        ),
      );
    };

    receiver.session.on('session_close', onSessionEnded);
    receiver.session.on('session_error', onSessionEnded);

    // waitForEvent removes its close listener when the link opens. A detach
    // in that same read has to be remembered by a listener that outlives it.
    let closedDuringAttach: Error | undefined;

    const rememberClosedReceiver =
      (eventName: string) =>
      (context: EventContext): void => {
        closedDuringAttach ??= new Error(
          `Failed to open AMQP 1.0 receiver for address "${address}" on connection "${String(entry.config.identifier)}" (${eventName})${this.#describeContextError(context)}`,
        );
      };
    const onReceiverClose: (context: EventContext) => void =
      rememberClosedReceiver('receiver_close');
    const onReceiverError: (context: EventContext) => void =
      rememberClosedReceiver('receiver_error');

    receiver.on('receiver_close', onReceiverClose);
    receiver.on('receiver_error', onReceiverError);

    try {
      await this.#waitForLinkAttach(
        entry,
        receiver,
        'receiver',
        address,
        attachSignal,
      );
    } finally {
      receiver.session.removeListener('session_close', onSessionEnded);
      receiver.session.removeListener('session_error', onSessionEnded);
      receiver.removeListener('receiver_close', onReceiverClose);
      receiver.removeListener('receiver_error', onReceiverError);
    }

    if (attachSignal.aborted) {
      throw getAbortReason(attachSignal);
    }

    if (closedDuringAttach !== undefined || !receiver.is_open()) {
      throw (
        closedDuringAttach ??
        new Error(
          `Failed to open AMQP 1.0 receiver for address "${address}" on connection "${String(entry.config.identifier)}" (receiver_close)`,
        )
      );
    }

    let receiverClosureReported: boolean = false;

    const onReceiverClosed: (context: EventContext) => void = (
      context: EventContext,
    ): void => {
      if (receiverClosureReported || this.#state === 'closed') {
        return;
      }

      receiverClosureReported = true;

      this.#logger?.error(
        `AMQP 1.0 receiver for address "${address}" on connection "${String(entry.config.identifier)}" was closed by the peer${this.#describeContextError(context)}`,
      );
    };

    receiver.on('receiver_close', onReceiverClosed);
    receiver.on('receiver_error', onReceiverClosed);
  }

  async #openSender(
    entry: ConnectionEntry,
    connection: Connection,
    address: string,
  ): Promise<SenderEntry> {
    if (entry.reconnecting && !connection.is_open()) {
      await waitForEvent<EventContext>({
        emitter: connection,
        resolveOn: ['connection_open'],
        signal: entry.signal,
      });
    }

    const senderOptions: SenderOptions = {
      autosettle: true,
      target: {
        ...buildRheaTerminusOptions(entry.config.senderOptions?.target),
        address,
      },
      treat_modified_as_released: false,
    };
    const sender: Sender = connection.open_sender(senderOptions);

    const senderClosed: AbortController = new AbortController();
    const senderEntry: SenderEntry = {
      address,
      closed: senderClosed.signal,
      pendingDeliveries: new Map(),
      sender,
    };

    const senderState: { evicted: boolean; evictionError: Error | undefined } =
      {
        evicted: false,
        evictionError: undefined,
      };

    const evictSender: (error: Error) => void = (error: Error): void => {
      if (senderState.evicted) {
        return;
      }

      senderState.evicted = true;
      senderState.evictionError = error;
      sender.session.removeListener('session_close', onSessionEnded);
      sender.session.removeListener('session_error', onSessionEnded);
      sender.removeListener('sender_close', onSenderClosed);
      sender.removeListener('sender_error', onSenderClosed);
      entry.senders.delete(address);
      entry.senderEntries.delete(senderEntry);
      this.#rejectPendingDeliveries(senderEntry, error);

      // Wake attach and credit waits that have already missed the close event.
      // The cache entry is gone, so the next send opens a new link.
      senderClosed.abort(error);
    };

    const closedError: (context: EventContext) => Error = (
      context: EventContext,
    ): Error =>
      new Error(
        `AMQP 1.0 sender for address "${address}" on connection "${String(entry.config.identifier)}" was closed before the message was settled${this.#describeContextError(context)}`,
      );

    const onSenderClosed: (context: EventContext) => void = (
      context: EventContext,
    ): void => {
      evictSender(closedError(context));
    };

    const onSessionEnded: (context: EventContext) => void = (
      context: EventContext,
    ): void => {
      evictSender(closedError(context));
    };

    sender.session.on('session_close', onSessionEnded);
    sender.session.on('session_error', onSessionEnded);
    sender.on('sender_close', onSenderClosed);
    sender.on('sender_error', onSenderClosed);

    try {
      await this.#waitForLinkAttach(
        entry,
        sender,
        'sender',
        address,
        AbortSignal.any([entry.signal, senderClosed.signal]),
      );
    } catch (error: unknown) {
      evictSender(
        error instanceof Error
          ? error
          : new Error(
              `Failed to open AMQP 1.0 sender for address "${address}" on connection "${String(entry.config.identifier)}"`,
            ),
      );

      this.#settle((): void => {
        sender.close();
      });

      throw error;
    }

    if (senderState.evicted) {
      this.#settle((): void => {
        sender.close();
      });

      throw (
        senderState.evictionError ??
        new Error(
          `AMQP 1.0 sender for address "${address}" on connection "${String(entry.config.identifier)}" was closed before the message was settled`,
        )
      );
    }

    sender.on('accepted', (context: EventContext): void => {
      if (this.#settleOutgoingIfReceiverSettlesSecond(sender, context)) {
        this.#takePendingDelivery(senderEntry, context)?.resolve();
      }
    });

    sender.on('settled', (context: EventContext): void => {
      this.#completeSettledSend(entry, senderEntry, address, context);
    });

    for (const outcome of SETTLEMENT_FAILURE_OUTCOMES) {
      sender.on(outcome, (context: EventContext): void => {
        this.#settleOutgoingIfReceiverSettlesSecond(sender, context);

        this.#takePendingDelivery(senderEntry, context)?.reject(
          this.#buildOutcomeError(entry, address, outcome, context),
        );
      });
    }

    entry.senderEntries.add(senderEntry);

    return senderEntry;
  }

  #completeSettledSend(
    entry: ConnectionEntry,
    senderEntry: SenderEntry,
    address: string,
    context: EventContext,
  ): void {
    const remoteOutcome: string | undefined = this.#outcomeName(
      context.delivery?.remote_state,
    );
    const outcome: string | undefined = this.#isTerminalOutcome(remoteOutcome)
      ? remoteOutcome
      : this.#defaultTerminalOutcome(senderEntry.sender);
    const pendingDelivery: PendingDelivery | undefined =
      this.#takePendingDelivery(senderEntry, context);

    if (pendingDelivery === undefined) {
      return;
    }

    if (outcome === 'accepted') {
      pendingDelivery.resolve();

      return;
    }

    pendingDelivery.reject(
      outcome !== undefined && this.#isTerminalOutcome(outcome)
        ? this.#buildOutcomeError(entry, address, outcome, context)
        : buildOutcomeError(
            `AMQP 1.0 sender for address "${address}" on connection "${String(entry.config.identifier)}" was settled without a recognized outcome`,
            'unknown',
          ),
    );
  }

  #isTerminalOutcome(
    outcome: string | undefined,
  ): outcome is 'accepted' | 'modified' | 'rejected' | 'released' {
    return (
      outcome === 'accepted' ||
      outcome === 'modified' ||
      outcome === 'rejected' ||
      outcome === 'released'
    );
  }

  #defaultTerminalOutcome(sender: Sender): string | undefined {
    const source: unknown = sender.source;

    if (typeof source !== 'object' || source === null) {
      return 'accepted';
    }

    const defaultOutcome: unknown = readDefaultOutcome(source);

    if (this.#isAbsentDefaultOutcome(defaultOutcome)) {
      return 'accepted';
    }

    return this.#outcomeName(defaultOutcome);
  }

  #isAbsentDefaultOutcome(defaultOutcome: unknown): boolean {
    if (defaultOutcome === undefined || defaultOutcome === null) {
      return true;
    }

    if (typeof defaultOutcome !== 'object' || !('value' in defaultOutcome)) {
      return false;
    }

    if (defaultOutcome.value !== null) {
      return false;
    }

    return this.#outcomeName(defaultOutcome) === undefined;
  }

  #outcomeName(state: unknown): string | undefined {
    if (typeof state === 'string') {
      return this.#normalizeOutcomeName(state);
    }

    if (typeof state === 'number') {
      return this.#outcomeNameFromCode(state);
    }

    if (typeof state !== 'object' || state === null) {
      return undefined;
    }

    const compositeType: unknown = readCompositeType(state);

    if (typeof compositeType === 'string') {
      return this.#normalizeOutcomeName(compositeType);
    }

    return this.#outcomeNameFromDescriptor(readOutcomeDescriptor(state));
  }

  #outcomeNameFromCode(code: number): string | undefined {
    switch (code) {
      case AMQP_OUTCOME_ACCEPTED:
        return 'accepted';
      case AMQP_OUTCOME_MODIFIED:
        return 'modified';
      case AMQP_OUTCOME_RECEIVED:
        return 'received';
      case AMQP_OUTCOME_REJECTED:
        return 'rejected';
      case AMQP_OUTCOME_RELEASED:
        return 'released';
      default:
        return undefined;
    }
  }

  #outcomeNameFromDescriptor(descriptor: unknown): string | undefined {
    if (typeof descriptor === 'string' || typeof descriptor === 'number') {
      return this.#outcomeName(descriptor);
    }

    if (typeof descriptor !== 'object' || descriptor === null) {
      return undefined;
    }

    const record: { numeric?: unknown; symbolic?: unknown; value?: unknown } =
      descriptor;

    if (typeof record.symbolic === 'string') {
      return this.#normalizeOutcomeName(record.symbolic);
    }

    if (typeof record.numeric === 'number') {
      return this.#outcomeNameFromCode(record.numeric);
    }

    if (typeof record.value === 'string' || typeof record.value === 'number') {
      return this.#outcomeName(record.value);
    }

    return undefined;
  }

  #normalizeOutcomeName(value: string): string {
    switch (value) {
      case 'accepted':
      case 'amqp:accepted:list':
        return 'accepted';
      case 'modified':
      case 'amqp:modified:list':
        return 'modified';
      case 'received':
      case 'amqp:received:list':
        return 'received';
      case 'rejected':
      case 'amqp:rejected:list':
        return 'rejected';
      case 'released':
      case 'amqp:released:list':
        return 'released';
      default:
        return value;
    }
  }

  #settleOutgoingIfReceiverSettlesSecond(
    sender: Sender,
    context: EventContext,
  ): boolean {
    if (sender.rcv_settle_mode !== 1) {
      return false;
    }

    const delivery: Delivery | undefined = context.delivery;

    if (delivery === undefined || delivery.settled) {
      return false;
    }

    let settledLocally: boolean = false;

    this.#settle((): void => {
      delivery.update(true);
      // rhea frees an outgoing delivery only after both sides have settled.
      // The disposition is already queued, so marking the peer settled lets
      // the next turn reclaim the slot while the peer remains unsettled.
      readOutgoingDelivery(delivery).remote_settled = true;
      settledLocally = true;
    });

    return settledLocally;
  }

  #buildOutcomeError(
    entry: ConnectionEntry,
    address: string,
    outcome: string,
    context: EventContext,
  ): Error {
    const remoteError: unknown = context.delivery?.remote_state?.['error'];

    const details: string =
      remoteError instanceof Error || isAmqpError(remoteError)
        ? `: ${this.#describeAmqpError(remoteError)}`
        : '';

    return buildOutcomeError(
      `AMQP 1.0 peer ${outcome} the message sent to address "${address}" on connection "${String(entry.config.identifier)}"${details}`,
      this.#outcomeFailureReason(outcome, context),
    );
  }

  #outcomeFailureReason(
    outcome: string,
    context: EventContext,
  ): Amqp1Dot0SendFailureReason {
    switch (outcome) {
      case 'modified':
        return context.delivery?.remote_state?.['undeliverable_here'] === true
          ? 'undeliverable'
          : 'modified';
      case 'rejected':
        return 'rejected';
      case 'released':
        return 'released';
      default:
        return 'unknown';
    }
  }

  /**
   * `origin` names who declared the route, for errors.
   */
  #resolveDestination(
    config: MessageRouteConfig,
    origin: string,
  ): RouteDestination {
    const declaration: MessageRouteConfig['transport'] = config.transport;

    if (!isAmqp1Dot0TransportDeclaration(declaration)) {
      throw new Error(
        `${origin.charAt(0).toUpperCase()}${origin.slice(1)} is routed to the AMQP 1.0 transport without an AMQP 1.0 transport declaration`,
      );
    }

    const entry: ConnectionEntry | undefined = this.#connectionEntries.get(
      declaration.connectionIdentifier,
    );

    if (entry === undefined) {
      throw new Error(
        `AMQP 1.0 connection "${String(declaration.connectionIdentifier)}" is not registered (declared by ${origin})`,
      );
    }

    return {
      declaration,
      entry,
    };
  }

  #pushInboundRoute(
    inboundRoutes: Map<ConnectionEntry, Map<string, ServiceIdentifier[]>>,
    entry: ConnectionEntry,
    address: string,
    serviceIdentifier: ServiceIdentifier,
  ): void {
    let addressRoutes: Map<string, ServiceIdentifier[]> | undefined =
      inboundRoutes.get(entry);

    if (addressRoutes === undefined) {
      addressRoutes = new Map();

      inboundRoutes.set(entry, addressRoutes);
    }

    let serviceIdentifiers: ServiceIdentifier[] | undefined =
      addressRoutes.get(address);

    if (serviceIdentifiers === undefined) {
      serviceIdentifiers = [];

      addressRoutes.set(address, serviceIdentifiers);
    }

    serviceIdentifiers.push(serviceIdentifier);
  }

  #rejectPendingDeliveries(senderEntry: SenderEntry, error: Error): void {
    const pendingDeliveries: [Delivery, PendingDelivery][] = Array.from(
      senderEntry.pendingDeliveries.entries(),
    );

    senderEntry.pendingDeliveries.clear();

    const connections: Set<Connection> = new Set();

    for (const [delivery, pendingDelivery] of pendingDeliveries) {
      let connection: Connection | undefined;

      this.#settle((): void => {
        connection = this.#retireClosedSenderDelivery(delivery);
      });

      if (connection !== undefined) {
        connections.add(connection);
      }

      pendingDelivery.reject(error);
    }

    for (const connection of connections) {
      this.#settle((): void => {
        connection._register();
      });
    }
  }

  // Rhea drops an outgoing delivery only when it is settled on both sides and
  // sitting at the head of the session buffer. Marking just this link's
  // deliveries does that without discarding any other link's.
  #retireClosedSenderDelivery(delivery: Delivery): Connection | undefined {
    const outgoing: RheaOutgoingDelivery = readOutgoingDelivery(delivery);
    const link: RheaOutgoingDelivery['link'] = outgoing.link;
    const nextPending: number | undefined =
      link?.session.outgoing?.next_pending_delivery;
    const transferred: boolean =
      outgoing.id !== undefined &&
      nextPending !== undefined &&
      outgoing.id < nextPending;

    // Not transferred yet: leave it unsendable so the session does not write
    // it out as a presettled transfer before the buffer drops it.
    if (link !== undefined && !transferred) {
      link.credit = 0;
    }

    outgoing.settled = true;
    outgoing.remote_settled = true;

    return link?.connection;
  }

  async #runHandler(
    container: Container,
    serviceIdentifier: ServiceIdentifier,
    message: Amqp1Dot0Message,
  ): Promise<boolean> {
    const resolved: unknown = await container.getAsync(serviceIdentifier);

    if (!isAmqp1Dot0MessageHandler(resolved)) {
      throw new Error(
        `Handler "${stringifyServiceIdentifier(serviceIdentifier)}" must implement Amqp1Dot0MessageHandler (deserialize and handle) to receive AMQP 1.0 messages`,
      );
    }

    const handler: Amqp1Dot0MessageHandler = resolved;

    const deserialization: Promise<object | undefined> | object | undefined =
      handler.deserialize(message);

    const deserialized: object | undefined = isPromise<object | undefined>(
      deserialization,
    )
      ? await deserialization
      : deserialization;

    if (deserialized === undefined) {
      return false;
    }

    const execution: Promise<void> | void = handler.handle(deserialized);

    if (isPromise(execution)) {
      await execution;
    }

    return true;
  }

  async #sendMessage(
    entry: ConnectionEntry,
    connection: Connection,
    address: string,
    message: RheaSendableMessage,
    signal: AbortSignal,
    attempt: SendAttempt,
  ): Promise<void> {
    const senderEntry: SenderEntry = await waitUnlessAborted(
      this.#getSenderEntry(entry, connection, address),
      signal,
    );
    const sendSignal: AbortSignal = AbortSignal.any([
      signal,
      senderEntry.closed,
    ]);

    while (!senderEntry.sender.is_open() || !senderEntry.sender.sendable()) {
      if (sendSignal.aborted) {
        throw getAbortReason(sendSignal);
      }

      const waitingForAttach: boolean = !senderEntry.sender.is_open();

      await waitForEvent<EventContext>({
        buildError: (eventName: string): Error =>
          new Error(
            `AMQP 1.0 sender for address "${address}" was closed (${eventName}) before the message could be sent`,
          ),
        emitter: senderEntry.sender,
        rejectOn: ['sender_close', 'sender_error'],
        resolveOn: waitingForAttach ? ['sender_open'] : ['sendable'],
        shouldResolve: (): boolean =>
          waitingForAttach ? !isNullTerminus(senderEntry.sender.target) : true,
        signal: sendSignal,
      });
    }

    if (sendSignal.aborted) {
      throw getAbortReason(sendSignal);
    }

    attempt.transferred = true;

    const delivery: Delivery = senderEntry.sender.send(message);

    try {
      await waitUnlessAborted(
        new Promise<void>(
          (resolve: () => void, reject: (error: Error) => void): void => {
            senderEntry.pendingDeliveries.set(delivery, { reject, resolve });
          },
        ),
        sendSignal,
      );
    } finally {
      senderEntry.pendingDeliveries.delete(delivery);
    }
  }

  #setConnectionDown(entry: ConnectionEntry, context: EventContext): void {
    if (this.#state === 'closed' || entry.downController.signal.aborted) {
      return;
    }

    const error: Error = new Error(
      `AMQP 1.0 connection "${String(entry.config.identifier)}" is down and will not reconnect${this.#describeContextError(context)}`,
    );

    this.#logger?.error(error.message);

    entry.downController.abort(error);
  }

  #settle(settlement: () => void): void {
    try {
      settlement();
    } catch (error: unknown) {
      this.#logger?.error(
        `Failed to settle an AMQP 1.0 message: ${describeError(error)}`,
      );
    }
  }

  #settleHandlerFailure(delivery: Delivery): void {
    switch (this.#handlerErrorOutcome) {
      case 'modified':
        delivery.modified({ delivery_failed: true });
        break;
      case 'reject':
        delivery.reject({
          condition: 'amqp:internal-error',
          description: HANDLER_FAILURE_DESCRIPTION,
        });
        break;
      case 'release':
        delivery.release();
        break;
    }
  }

  #takePendingDelivery(
    senderEntry: SenderEntry,
    context: EventContext,
  ): PendingDelivery | undefined {
    const delivery: Delivery | undefined = context.delivery;

    if (delivery === undefined) {
      return undefined;
    }

    const pendingDelivery: PendingDelivery | undefined =
      senderEntry.pendingDeliveries.get(delivery);

    senderEntry.pendingDeliveries.delete(delivery);

    return pendingDelivery;
  }

  async #waitForLinkAttach(
    entry: ConnectionEntry,
    link: Receiver | Sender,
    kind: 'receiver' | 'sender',
    address: string,
    signal: AbortSignal,
  ): Promise<void> {
    const buildError: (eventName: string, context: EventContext) => Error = (
      eventName: string,
      context: EventContext,
    ): Error =>
      new Error(
        `Failed to open AMQP 1.0 ${kind} for address "${address}" on connection "${String(entry.config.identifier)}" (${eventName})${this.#describeContextError(context)}`,
      );

    await waitForEvent<EventContext>({
      buildError,
      emitter: link,
      rejectOn: [`${kind}_close`, `${kind}_error`],
      resolveOn: [`${kind}_open`],
      // A peer refusing a link attaches with a null terminus and detaches right
      // after, so the link is only usable once the terminus is set.
      shouldResolve: (): boolean =>
        !isNullTerminus(kind === 'receiver' ? link.source : link.target),
      signal,
    });
  }

  async #teardown(): Promise<void> {
    this.#state = 'closed';

    this.#closeController.abort(this.#buildClosedError());

    // Held messages are left unsettled, so the peer redelivers them.
    this.#resolveDispatchReady();

    for (const entry of this.#connectionEntries.values()) {
      for (const receiver of entry.receivers) {
        this.#settle((): void => {
          receiver.close();
        });
      }

      for (const senderEntry of entry.senderEntries) {
        this.#settle((): void => {
          senderEntry.sender.close();
        });
      }
    }

    await Promise.all(
      Array.from(this.#connectionEntries.values()).map(
        async (entry: ConnectionEntry): Promise<void> => {
          if (entry.connection !== undefined) {
            await this.#closeConnection(entry.connection);
          }
        },
      ),
    );
  }

  #throwIfClosed(): void {
    if (this.#state === 'closed') {
      throw this.#buildClosedError();
    }
  }

  #willReconnectAfterClose(connection: Connection): boolean {
    const error: { condition: string } | undefined = connection.get_error();

    return (
      error !== undefined &&
      Boolean(connection.options.reconnect) &&
      !connection._is_fatal(error.condition)
    );
  }
}
