import { type HttpRequest } from 'uWebSockets.js';

import { type routeParamNameListSymbol } from '../data/routeParamNameListSymbol.js';

export interface CustomHttpRequest extends HttpRequest {
  [routeParamNameListSymbol]?: string[] | undefined;
}
