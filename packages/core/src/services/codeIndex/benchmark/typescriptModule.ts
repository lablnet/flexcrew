import type * as TypeScript from 'typescript';
import ts from 'typescript';

/**
 * The TypeScript compiler as `parseCode` takes it. A default import carries an extra `default`
 * member the namespace type lacks, so the two do not match by type although they are one object.
 */
export const typescript = ts as unknown as typeof TypeScript;
