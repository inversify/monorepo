export function generatePrismaTodoPersistenceAdapterSource(): string {
  return `import { injectPrismaClient } from '@inversifyjs/prisma';
import {
  type CreateInput,
  optionalFilters,
  type OptionalFilters,
  type ScalarUpdateInput,
} from '@prisma/orm-postgres/orm-client';
import { type PostgresClient } from '@prisma/orm-postgres/runtime';
import { inject, injectable } from 'inversify';

import { type Contract } from '../../../../generated/prisma/contract.d.js';
import {
  type CreateTodoData,
  type FindTodoQuery,
  type FindTodosQuery,
  type FindTodosResult,
  type TodoPersistencePort,
  type UpdateTodoData,
} from '../../../application/ports/TodoPersistencePort.js';
import { type Todo } from '../../../domain/models/Todo.js';
import { TodoFromPrismaTodoBuilder } from '../builders/TodoFromPrismaTodoBuilder.js';
import { type PrismaTodo } from '../models/PrismaTodo.js';

interface PrismaTodoFilters {
  deleted_at: Date | null | undefined;
  id: string | undefined;
}

@injectable()
export class PrismaTodoPersistenceAdapter implements TodoPersistencePort {
  readonly #prismaClient: PostgresClient<Contract>;
  readonly #todoFromPrismaTodoBuilder: TodoFromPrismaTodoBuilder;

  constructor(
    @injectPrismaClient prismaClient: PostgresClient<Contract>,
    @inject(TodoFromPrismaTodoBuilder)
    todoFromPrismaTodoBuilder: TodoFromPrismaTodoBuilder,
  ) {
    this.#prismaClient = prismaClient;
    this.#todoFromPrismaTodoBuilder = todoFromPrismaTodoBuilder;
  }

  public async create(data: CreateTodoData): Promise<Todo> {
    const createInput: CreateInput<Contract, 'Todo'> = {
      description: data.description,
      title: data.title,
    };

    const prismaTodo: PrismaTodo =
      await this.#prismaClient.orm.public.Todo.create(createInput);

    return this.#todoFromPrismaTodoBuilder.build(prismaTodo);
  }

  public async delete(query: FindTodoQuery): Promise<Todo | undefined> {
    return this.#updateOne(query, { deleted_at: new Date() });
  }

  public async findOne(query: FindTodoQuery): Promise<Todo | undefined> {
    const prismaTodo: PrismaTodo | null = await this.#findPrismaTodo(query);

    return this.#buildOptionalTodo(prismaTodo);
  }

  public async findMany(query: FindTodosQuery): Promise<FindTodosResult> {
    const filters: OptionalFilters<PrismaTodoFilters> =
      this.#toTodoFilters(query);

    const [prismaTodos, { totalItems }]: [
      PrismaTodo[],
      { totalItems: number },
    ] = await Promise.all([
      this.#prismaClient.orm.public.Todo.with(filters)
        .orderBy((todo) => todo.created_at.desc())
        .offset((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .all(),
      this.#prismaClient.orm.public.Todo.with(filters).aggregate(
        (aggregate) => ({ totalItems: aggregate.count() }),
      ),
    ]);

    return {
      items: prismaTodos.map((prismaTodo: PrismaTodo): Todo =>
        this.#todoFromPrismaTodoBuilder.build(prismaTodo),
      ),
      totalItems,
    };
  }

  public async update(
    query: FindTodoQuery,
    data: UpdateTodoData,
  ): Promise<Todo | undefined> {
    const updateInput: ScalarUpdateInput<Contract, 'Todo'> = {};

    if (('title' satisfies keyof UpdateTodoData) in data) {
      updateInput.title = data.title;
    }

    if (('description' satisfies keyof UpdateTodoData) in data) {
      updateInput.description = data.description;
    }

    if (('completed' satisfies keyof UpdateTodoData) in data) {
      updateInput.completed = data.completed;
    }

    return this.#updateOne(query, updateInput);
  }

  #buildOptionalTodo(prismaTodo: PrismaTodo | null): Todo | undefined {
    if (prismaTodo === null) {
      return undefined;
    }

    return this.#todoFromPrismaTodoBuilder.build(prismaTodo);
  }

  async #findPrismaTodo(query: FindTodoQuery): Promise<PrismaTodo | null> {
    return this.#prismaClient.orm.public.Todo.with(
      this.#toTodoFilters(query),
    ).first();
  }

  #toTodoFilters(
    query: FindTodoQuery,
  ): OptionalFilters<PrismaTodoFilters> {
    return optionalFilters({
      deleted_at: query.deletedAt,
      id: query.id,
    });
  }

  async #updateOne(
    query: FindTodoQuery,
    updateInput: ScalarUpdateInput<Contract, 'Todo'>,
  ): Promise<Todo | undefined> {
    const prismaTodo: PrismaTodo | null = await this.#findPrismaTodo(query);

    if (prismaTodo === null) {
      return undefined;
    }

    const updatedPrismaTodo: PrismaTodo | null =
      await this.#prismaClient.orm.public.Todo.where({
        id: prismaTodo.id,
      }).updateFirst(updateInput);

    return this.#buildOptionalTodo(updatedPrismaTodo);
  }
}
`;
}
