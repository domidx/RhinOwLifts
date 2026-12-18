import type { Plan } from './types';

export const serialize = (file: object): string => `${JSON.stringify(file, null, 2)}\n`;

/** `Morning strength` becomes `Morning strength.plan.json`; characters the desktop app may rewrite are dropped. */
export function exportFileName(name: string, kind: 'plan' | 'log'): string {
  const clean = name
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return `${clean || kind}.${kind}.json`;
}

export const planFile = (plan: Plan) => ({
  name: exportFileName(plan.name, 'plan'),
  text: serialize(plan),
});
