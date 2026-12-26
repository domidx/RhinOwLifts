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
  | { name: 'schedule'; planId: string }
  | { name: 'planProgression'; planId: string }
  | { name: 'logProgression'; logId: string }
  | { name: 'planLoad'; planId: string }
  | { name: 'planManage'; planId: string }
  | { name: 'logManage'; logId: string }
  | { name: 'logLoad'; logId: string }
  | { name: 'edit'; planId: string; edit: EditView }
  | { name: 'history' }
  | { name: 'calendar'; month?: string }
  | { name: 'log'; logId: string }
  | { name: 'logDay'; logId: string; dayId: string }
  | { name: 'logDayEdit'; logId: string; dayId: string; entryId?: string }
  | { name: 'session'; sessionId: string }
  | { name: 'sessionDetail'; sessionId: string }
  | { name: 'exercise'; key: string }
  | { name: 'summary'; sessionId: string }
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
      if (s[2] === 'schedule') return { name: 'schedule', planId };
      if (s[2] === 'progression') return { name: 'planProgression', planId };
      if (s[2] === 'load') return { name: 'planLoad', planId };
      if (s[2] === 'manage') return { name: 'planManage', planId };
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
      if (s[1] === 'logs' && s[2]) {
        if (s[3] === 'progression') return { name: 'logProgression', logId: s[2] };
        if (s[3] === 'load') return { name: 'logLoad', logId: s[2] };
        if (s[3] === 'manage') return { name: 'logManage', logId: s[2] };
        if (s[3] === 'days' && s[4] && s[5] === 'edit') return { name: 'logDayEdit', logId: s[2], dayId: s[4], ...(s[6] ? { entryId: s[6] } : {}) };
        return s[3] === 'days' && s[4]
          ? { name: 'logDay', logId: s[2], dayId: s[4] }
          : { name: 'log', logId: s[2] };
      }
      if (s[1] === 'calendar') return { name: 'calendar', ...(s[2] && /^\d{4}-\d{2}$/.test(s[2]) ? { month: s[2] } : {}) };
      if (s[1] === 'sessions' && s[2]) return { name: 'sessionDetail', sessionId: s[2] };
      if (s[1] === 'exercise' && s[2]) return { name: 'exercise', key: s[2] };
      return { name: 'history' };
    case 'session':
      if (!s[1]) return { name: 'today' };
      return s[2] === 'summary' ? { name: 'summary', sessionId: s[1] } : { name: 'session', sessionId: s[1] };
    case 'settings':
      return s[1] === 'data' ? { name: 'data' } : { name: 'settings' };
    default:
      return { name: 'today' };
  }
}

const enc = encodeURIComponent;
export const planHref = (planId: string) => `#/plans/${enc(planId)}`;
export const scheduleHref = (planId: string) => `#/plans/${enc(planId)}/schedule`;
export const editHref = (planId: string, ...segments: string[]) =>
  `#/plans/${enc(planId)}/edit${segments.map((x) => `/${enc(x)}`).join('')}`;
export const logHref = (logId: string) => `#/history/logs/${enc(logId)}`;
export const logDayHref = (logId: string, dayId: string) => `#/history/logs/${enc(logId)}/days/${enc(dayId)}`;
export const sessionHref = (sessionId: string) => `#/session/${enc(sessionId)}`;
export const summaryHref = (sessionId: string) => `#/session/${enc(sessionId)}/summary`;
export const sessionDetailHref = (sessionId: string) => `#/history/sessions/${enc(sessionId)}`;
export const exerciseHref = (key: string) => `#/history/exercise/${enc(key)}`;
export const planProgressionHref = (planId: string) => `#/plans/${enc(planId)}/progression`;
export const logProgressionHref = (logId: string) => `#/history/logs/${enc(logId)}/progression`;
export const planLoadHref = (planId: string) => `#/plans/${enc(planId)}/load`;
export const logLoadHref = (logId: string) => `#/history/logs/${enc(logId)}/load`;
export const planManageHref = (planId: string) => `#/plans/${enc(planId)}/manage`;
export const logManageHref = (logId: string) => `#/history/logs/${enc(logId)}/manage`;
export const logDayEditHref = (logId: string, dayId: string, entryId?: string) =>
  `#/history/logs/${enc(logId)}/days/${enc(dayId)}/edit${entryId ? `/${enc(entryId)}` : ''}`;
export const calendarHref = '#/history/calendar';
