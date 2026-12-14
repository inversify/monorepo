import { CorsMiddleware, type HonoMiddleware } from '@inversifyjs/http-hono';
import { type Context, type HonoRequest, type Next } from 'hono';
import { injectable } from 'inversify';

@injectable()
export class CorsHonoMiddleware implements HonoMiddleware {
  readonly #corsMiddleware: CorsMiddleware = new CorsMiddleware();

  public async execute(
    request: HonoRequest,
    ctx: Context,
    next: Next,
  ): Promise<Response | undefined> {
    return this.#corsMiddleware.execute(request, ctx, next);
  }
}
