import type { CommentRange, Node } from 'typescript/ast';

export enum RelevantCommentKind {
  begin,
  end,
  exclude,
  isInversifyImport,
  shiftLineSpaces2,
}

export interface RelevantCommentPosition<
  TKind extends RelevantCommentKind = RelevantCommentKind,
> {
  kind: TKind;
  node: Node;
  range: CommentRange;
}

export interface RelevantCommentPositions {
  kindToPositionsMap: {
    [TKind in RelevantCommentKind]: RelevantCommentPosition<TKind>[];
  };
  list: RelevantCommentPosition[];
}

export interface ReplaceRange {
  deleteRange: [number, number];
  replacement: string | ((text: string) => string) | undefined;
}
