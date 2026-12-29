import { beforeAll, describe, expect, it } from 'vitest';

import { PrismaTodoPersistenceAdapterSourceFixtures } from '../fixtures/PrismaTodoPersistenceAdapterSourceFixtures.js';
import { generatePrismaTodoPersistenceAdapterSource } from './generatePrismaTodoPersistenceAdapterSource.js';

describe(generatePrismaTodoPersistenceAdapterSource, () => {
  describe('when called', () => {
    let result: string;

    beforeAll(() => {
      result = PrismaTodoPersistenceAdapterSourceFixtures.any;
    });

    it('should generate a Prisma adapter that implements TodoPersistencePort', () => {
      expect(result).toContain(
        "import { type Contract } from '../../../../generated/prisma/contract.d.js';",
      );
      expect(result).toContain(
        "import { TodoFromPrismaTodoBuilder } from '../builders/TodoFromPrismaTodoBuilder.js';",
      );
      expect(result).toContain(
        'export class PrismaTodoPersistenceAdapter implements TodoPersistencePort',
      );
      expect(result).toContain(
        "import { injectPrismaClient } from '@inversifyjs/prisma';",
      );
      expect(result).toContain(
        '@injectPrismaClient prismaClient: PostgresClient<Contract>',
      );
      expect(result).toContain('@inject(TodoFromPrismaTodoBuilder)');
      expect(result).toContain('this.#prismaClient.orm.public.Todo.create(');
      expect(result).toContain('.first()');
      expect(result).toContain('.all()');
      expect(result).toContain('aggregate.count()');
      expect(result).toContain('.updateFirst(updateInput)');
      expect(result).toContain(
        "const createInput: CreateInput<Contract, 'Todo'>",
      );
      expect(result).toContain(
        "const updateInput: ScalarUpdateInput<Contract, 'Todo'>",
      );
      expect(result).toContain('return optionalFilters({');
      expect(result).toContain('deleted_at: new Date()');
      expect(result).toContain('deleted_at: query.deletedAt');
      expect(result).not.toContain('deleted_at: null');
      expect(result).toContain('public async delete(query: FindTodoQuery)');
      expect(result).toContain('public async findOne(query: FindTodoQuery)');
      expect(result).not.toContain('findById');
      expect(result).toContain('public async findMany(query: FindTodosQuery)');
      expect(result).toContain('public async update(');
      expect(result).toContain(
        "('title' satisfies keyof UpdateTodoData) in data",
      );
      expect(result).toContain(
        "('description' satisfies keyof UpdateTodoData) in data",
      );
      expect(result).toContain(
        "('completed' satisfies keyof UpdateTodoData) in data",
      );
      expect(result).not.toContain('!== undefined');
      expect(result).toContain(
        'this.#todoFromPrismaTodoBuilder.build(prismaTodo)',
      );
      expect(result).not.toContain('#mapTodo');
    });
  });
});
