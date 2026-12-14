// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
  SyncTransportDeclaration,
  type CqrsCommandHandler,
} from '@inversifyjs/framework-cqrs';
import { Container, injectable, type ServiceIdentifier } from 'inversify';

const placedOrderIds: string[] = [];

const placeOrderHandlerServiceIdentifier: ServiceIdentifier =
  Symbol.for('placeOrderHandler');

@Command({
  identifier: 'order.place',
})
class PlaceOrder {
  constructor(public readonly id: string) {}
}

@injectable()
@CommandHandler({
  command: PlaceOrder,
  serviceIdentifier: placeOrderHandlerServiceIdentifier,
  transports: [new SyncTransportDeclaration()],
})
class PlaceOrderHandler implements CqrsCommandHandler<PlaceOrder> {
  public handle(command: PlaceOrder): void {
    placedOrderIds.push(command.id);
  }
}

export async function placeOrder(): Promise<string[]> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(placeOrderHandlerServiceIdentifier).to(PlaceOrderHandler);

  await provider.provide(container);

  await provider.getCommandBus().send(new PlaceOrder('order-1'));

  return [...placedOrderIds];
}
// End-example
