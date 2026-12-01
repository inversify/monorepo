import { type Scenario } from '@inversifyjs/benchmark-utils';
import { type AwilixContainer, createContainer, InjectionMode } from 'awilix';

import { Platform } from '../models/Platform.js';

export abstract class AwilixBaseScenario implements Scenario<string> {
  public readonly name: Platform;

  protected _container!: AwilixContainer;

  constructor() {
    this.name = Platform.awilix;
  }

  public async setUp(): Promise<void> {
    this._container = createContainer({
      injectionMode: InjectionMode.CLASSIC,
    });
  }

  public async tearDown(): Promise<void> {
    await this._container.dispose();
  }

  public abstract execute(): Promise<void>;
}
