// Begin-example
import {
  CqrsProvider,
  Query,
  QueryHandler,
  type CqrsQueryHandler,
} from '@inversifyjs/framework-cqrs';
import { Container } from 'inversify';

@Query({
  identifier: 'order.get',
})
class GetOrder {
  constructor(public readonly id: string) {}
}

@Query({
  identifier: 'order.get',
})
class ExternalGetOrder {
  constructor(public readonly id: string) {}
}

@QueryHandler({
  query: GetOrder,
})
class GetOrderHandler implements CqrsQueryHandler<GetOrder, string> {
  public handle(query: GetOrder): string {
    return `order:${query.id}`;
  }
}

export async function getOrder(): Promise<string> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(GetOrderHandler).toSelf();

  await provider.provide(container);

  return provider.getQueryBus().send<string>(new ExternalGetOrder('order-2'));
}
// End-example
