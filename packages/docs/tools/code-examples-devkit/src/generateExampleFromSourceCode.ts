import fs from 'node:fs/promises';
import path from 'node:path';

import type { SourceFile } from 'typescript/ast';
import { API, type RetainedSourceFile } from 'typescript/sync';

import findRelevantCommentPositions from './findRelevantCommentPositions.js';
import transformSourceFile from './transformSourceFile.js';
import { type RelevantCommentPositions } from './types.js';

let api: API | undefined;

function getApi(): API {
  api ??= new API();

  return api;
}

export default async function generateExampleFromSourceCode(
  sourcePath: string,
): Promise<string> {
  const fileContent: string = (await fs.readFile(sourcePath)).toString();

  const retainedSourceFile: RetainedSourceFile = getApi().createSourceFile(
    path.basename(sourcePath),
    fileContent,
  );

  try {
    const sourceFile: SourceFile = retainedSourceFile.sourceFile;

    const relevantCommentPositions: RelevantCommentPositions =
      findRelevantCommentPositions(fileContent, sourceFile);

    return transformSourceFile(sourceFile, relevantCommentPositions);
  } finally {
    retainedSourceFile.dispose();
  }
}
