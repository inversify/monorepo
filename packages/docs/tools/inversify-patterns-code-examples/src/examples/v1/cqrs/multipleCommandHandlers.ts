// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
  SyncTransportDeclaration,
  type CqrsCommandHandler,
} from '@inversifyjs/framework-cqrs';
import { Container } from 'inversify';

const handled: string[] = [];

@Command({
  identifier: 'order.place',
})
class PlaceOrder {
  constructor(public readonly id: string) {}
}

@CommandHandler({
  command: PlaceOrder,
  transports: [new SyncTransportDeclaration()],
})
class ReserveStockHandler implements CqrsCommandHandler<PlaceOrder> {
  public handle(command: PlaceOrder): void {
    handled.push(`reserve:${command.id}`);
  }
}

@CommandHandler({
  command: PlaceOrder,
  transports: [new SyncTransportDeclaration()],
})
class ChargePaymentHandler implements CqrsCommandHandler<PlaceOrder> {
  public async handle(command: PlaceOrder): Promise<void> {
    await Promise.resolve();

    handled.push(`charge:${command.id}`);
  }
}

export async function placeOrder(): Promise<string[]> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(ReserveStockHandler).toSelf();
  container.bind(ChargePaymentHandler).toSelf();

  await provider.provide(container);

  await provider.getCommandBus().send(new PlaceOrder('order-1'));

  return [...handled];
}
// End-example
