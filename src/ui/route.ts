export type EditView =
  | { view: 'overview' }
  | { view: 'library' }
  | { view: 'week'; weekId: string }
  | { view: 'day'; weekId: string; dayId: string }
  | { view: 'entry'; weekId: string; dayId: string; entryId: string };

export type Route =
  | { name: 'today' }
  | { name: 'plans' }
  | { name: 'plan'; planId: string }
  | { name: 'edit'; planId: string; edit: EditView }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'data' };

/** Parses the part of the hash after `#/`. Unknown routes fall back to Today. */
export function parseRoute(route: string): Route {
  const s = route
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  switch (s[0]) {
    case 'plans': {
      const planId = s[1];
      if (!planId) return { name: 'plans' };
      if (s[2] !== 'edit') return { name: 'plan', planId };
      const [, , , a, b, c, d, e, f] = s;
      let edit: EditView = { view: 'overview' };
      if (a === 'library') edit = { view: 'library' };
      else if (a === 'w' && b) {
        edit = { view: 'week', weekId: b };
        if (c === 'd' && d) {
          edit = { view: 'day', weekId: b, dayId: d };
          if (e === 'e' && f) edit = { view: 'entry', weekId: b, dayId: d, entryId: f };
        }
      }
      return { name: 'edit', planId, edit };
    }
    case 'history':
      return { name: 'history' };
    case 'settings':
      return s[1] === 'data' ? { name: 'data' } : { name: 'settings' };
    default:
      return { name: 'today' };
  }
}

const enc = encodeURIComponent;
export const planHref = (planId: string) => `#/plans/${enc(planId)}`;
export const editHref = (planId: string, ...segments: string[]) =>
  `#/plans/${enc(planId)}/edit${segments.map((x) => `/${enc(x)}`).join('')}`;
