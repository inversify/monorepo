import type { Container } from 'inversify';

import { type HandlerConfig } from './HandlerConfig.js';
import { type TransportProviderConfig } from './TransportProviderConfig.js';

export interface TransportProvider<TParams> {
  getConfigList(): Iterable<TransportProviderConfig<TParams>>;
  getIdentifier(): string | symbol;
  initialize(
    container: Container,
    configList: Iterable<HandlerConfig>,
  ): Promise<void>;
  send(message: object, params: TParams): Promise<void>;
}
