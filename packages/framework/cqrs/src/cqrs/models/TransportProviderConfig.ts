export interface TransportProviderConfig<TParams> {
  /**
   * Where the transport sends messages of `type`. Configs reaching the same
   * destination must share one `params` value (the same object, for objects):
   * a message routed there through several types is sent there once.
   */
  readonly params: TParams;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  readonly type: Function;
}
