import { validateRestDay, validateTrainingDay, type SchemaError } from './generated/validators';
import { strings } from '../config/strings';

export interface Issue {
  path: string;
  message: string;
}

export const formatIssue = (issue: Issue): string =>
  issue.path ? `${issue.path}: ${issue.message}` : issue.message;

/** `/weeks/3/days/1` becomes `weeks[3].days[1]`. */
export function toPath(pointer: string): string {
  return pointer
    .split('/')
    .slice(1)
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((path, s) => (/^\d+$/.test(s) ? `${path}[${s}]` : path ? `${path}.${s}` : s), '');
}

const t = strings.validation;

const UNION_MESSAGES: [RegExp, string][] = [
  [/reps$/, t.reps],
  [/count$/, t.count],
  [/(weightKg|restSec|defaultRestSec)$/, t.range],
];

/** Turns raw Ajv errors into one readable message per location. */
export function describeErrors(errors: SchemaError[], base = ''): Issue[] {
  const unions: string[] = [];
  const days = new Map<string, unknown>();
  for (const e of errors) {
    if (e.keyword !== 'oneOf') continue;
    if (/\/days\/\d+$/.test(e.instancePath)) days.set(e.instancePath, e.data);
    else unions.push(e.instancePath);
  }
  const within = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

  const issues: Issue[] = [];
  for (const e of errors) {
    const at = e.instancePath;
    if ([...days.keys()].some((d) => within(at, d))) continue;
    // Errors from inside the branches of a number-or-object union are noise.
    const union = unions.find((u) => within(at, u));
    if (union !== undefined) {
      if (e.keyword === 'oneOf' && at === union) {
        const match = UNION_MESSAGES.find(([re]) => re.test(union));
        issues.push({ path: toPath(base + union), message: match ? match[1] : t.invalid });
      }
      continue;
    }
    issues.push({ path: toPath(base + at), message: describeOne(e) });
  }

  // A day is a training day or a rest day: report against the kind it was meant to be.
  for (const [at, data] of days) {
    const isRest = (data as { rest?: unknown } | null)?.rest === true;
    const validator = isRest ? validateRestDay : validateTrainingDay;
    if (validator(data)) issues.push({ path: toPath(base + at), message: t.invalid });
    else issues.push(...describeErrors(validator.errors ?? [], base + at));
  }

  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = formatIssue(i);
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

function describeOne(e: SchemaError): string {
  const p = e.params;
  switch (e.keyword) {
    case 'required':
      return t.required(String(p.missingProperty));
    case 'type':
      return t.expectedType(String(p.type));
    case 'enum':
      return t.oneOf((p.allowedValues as unknown[]).map(String).join(', '));
    case 'const':
      return t.oneOf(String(p.allowedValue));
    case 'minLength':
      return t.empty;
    case 'minItems':
      return t.minItems(Number(p.limit));
    case 'minimum':
      return t.atLeast(Number(p.limit));
    case 'maximum':
      return t.atMost(Number(p.limit));
    case 'format':
      return t.dateTime;
    case 'pattern':
    case 'propertyNames':
      return t.pattern;
    case 'additionalProperties':
      return t.unknownField(String(p.additionalProperty));
    default:
      return e.message ?? t.invalid;
  }
}
