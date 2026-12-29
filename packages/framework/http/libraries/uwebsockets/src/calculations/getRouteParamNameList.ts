const PARAM_SEGMENT_PREFIX: string = ':';

export function getRouteParamNameList(routePath: string): string[] {
  return routePath
    .split('/')
    .filter((segment: string): boolean =>
      segment.startsWith(PARAM_SEGMENT_PREFIX),
    )
    .map((segment: string): string =>
      segment.substring(PARAM_SEGMENT_PREFIX.length),
    );
}
