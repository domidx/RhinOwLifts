// Compiles the JSON Schemas ahead of time: runtime Ajv needs `new Function`, which the CSP blocks.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';
import addFormats from 'ajv-formats';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const plan = read('src/domain/schemas/plan.schema.json');
const log = read('src/domain/schemas/training-log.schema.json');

const ajv = new Ajv2020({
  allErrors: true,
  verbose: true,
  strict: false,
  code: { source: true, esm: true },
});
addFormats(ajv, ['date-time']);
ajv.addSchema(plan);
ajv.addSchema(log);
const code = standaloneCode(ajv, {
  validatePlan: plan.$id,
  validateLog: log.$id,
  // Used to give precise messages when a day matches neither kind.
  validateTrainingDay: `${plan.$id}#/$defs/TrainingDay`,
  validateRestDay: `${plan.$id}#/$defs/RestDay`,
});

const outDir = join(root, 'src/domain/generated');
mkdirSync(outDir, { recursive: true });
await build({
  stdin: { contents: code, resolveDir: root, loader: 'js' },
  bundle: true,
  format: 'esm',
  outfile: join(outDir, 'validators.js'),
});
writeFileSync(
  join(outDir, 'validators.d.ts'),
  `export interface SchemaError {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: Record<string, unknown>;
  data?: unknown;
  message?: string;
}
export interface SchemaValidator {
  (data: unknown): boolean;
  errors?: SchemaError[] | null;
}
export declare const validatePlan: SchemaValidator;
export declare const validateLog: SchemaValidator;
export declare const validateTrainingDay: SchemaValidator;
export declare const validateRestDay: SchemaValidator;
`,
);
