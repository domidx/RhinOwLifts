import { strings } from '../config/strings';
import { timing, type DayStatus } from '../domain/schedule';
import { Tag } from './components';

/** Status of a scheduled day: finished states, or how a planned day stands against today. */
export function DayTag({ status, date, today }: { status: DayStatus; date: string; today: string }) {
  if (status !== 'planned') return <Tag tone={status === 'skipped' ? 'test' : undefined}>{strings.log.day[status]}</Tag>;
  const t = timing(date, today);
  if (t.timing === 'today') return <Tag>{strings.today.today}</Tag>;
  if (t.timing === 'overdue') return <Tag tone="warm">{strings.today.overdue(t.daysLate)}</Tag>;
  return <Tag tone="deload">{strings.today.upcoming}</Tag>;
}
