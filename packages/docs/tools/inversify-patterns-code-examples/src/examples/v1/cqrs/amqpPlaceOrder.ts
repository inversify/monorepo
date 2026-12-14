// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
} from '@inversifyjs/framework-cqrs';
import {
  type Amqp1Dot0CommandHandler,
  type Amqp1Dot0Message,
  Amqp1Dot0TransportDeclaration,
  Amqp1Dot0TransportProvider,
} from '@inversifyjs/framework-cqrs-amqp/v1Dot0';
import { Container } from 'inversify';

const placedOrderIds: string[] = [];

interface PlaceOrderPayload {
  id: string;
  sku: string;
}

@Command({
  identifier: 'order.place',
})
class PlaceOrder {
  constructor(
    public readonly id: string,
    public readonly sku: string,
  ) {}
}

function isPlaceOrderPayload(value: unknown): value is PlaceOrderPayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'sku' in value &&
    typeof value.id === 'string' &&
    typeof value.sku === 'string'
  );
}

@CommandHandler({
  command: PlaceOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders',
      connectionIdentifier: 'orders',
    }),
  ],
})
class PlaceOrderHandler implements Amqp1Dot0CommandHandler<PlaceOrder> {
  public deserialize(message: Amqp1Dot0Message): PlaceOrder | undefined {
    if (message.body.kind !== 'data') {
      return undefined;
    }

    const section: Uint8Array | undefined = message.body.sections[0];

    if (section === undefined) {
      return undefined;
    }

    const payload: unknown = JSON.parse(Buffer.from(section).toString('utf8'));

    if (!isPlaceOrderPayload(payload)) {
      return undefined;
    }

    return new PlaceOrder(payload.id, payload.sku);
  }

  public handle(command: PlaceOrder): void {
    placedOrderIds.push(command.id);
  }
}

export function readPlacedOrderIds(): string[] {
  return [...placedOrderIds];
}

export interface OrdersCqrs {
  provider: CqrsProvider;
  transport: Amqp1Dot0TransportProvider;
}

export async function startOrders(
  listenersEnabled: boolean,
): Promise<OrdersCqrs> {
  const transport: Amqp1Dot0TransportProvider = new Amqp1Dot0TransportProvider({
    connections: [
      {
        connectionOptions: {
          host: 'localhost',
        },
        identifier: 'orders',
        listenersEnabled,
      },
    ],
  });
  const provider: CqrsProvider = new CqrsProvider([transport]);
  const container: Container = new Container();

  container.bind(PlaceOrderHandler).toSelf();

  await provider.provide(container);

  return {
    provider,
    transport,
  };
}

export async function publishPlaceOrder(provider: CqrsProvider): Promise<void> {
  await provider.getCommandBus().send(new PlaceOrder('order-1', 'sku-1'));
}

export async function stopOrders(
  transport: Amqp1Dot0TransportProvider,
): Promise<void> {
  await transport.close();
}
// End-example
