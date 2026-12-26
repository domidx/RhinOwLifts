import { strings } from '../config/strings';
import { pwa } from '../services/pwaService';
import { syncService } from '../services';
import { useSync } from '../sync/syncService';
import { SyncChoice, SyncPill } from './SyncCard';
import { useOnline, usePwa, useRoute } from './hooks';
import { parseRoute, type Route } from './route';
import { Data } from './screens/Data';
import { LogDay } from './screens/LogDay';
import { LogDetail } from './screens/LogDetail';
import { Scheduler } from './screens/Scheduler';
import { ExerciseHistory } from './screens/ExerciseHistory';
import { SessionDetail } from './screens/SessionDetail';
import { Runner } from './runner/Runner';
import { Summary } from './runner/Summary';
import { History } from './screens/History';
import { PlanDetail } from './screens/PlanDetail';
import { LogDayEditor } from './screens/LogDayEditor';
import { Calendar } from './screens/Calendar';
import { Progression } from './screens/Progression';
import { Plans } from './screens/Plans';
import { Settings } from './screens/Settings';
import { Today } from './screens/Today';
import { WeeklyLoad } from './screens/WeeklyLoad';
import { Editor } from './editor/Editor';

type Tab = keyof typeof strings.tabs;
const TABS = Object.keys(strings.tabs) as Tab[];

const tabOf = (route: Route): Tab => {
  switch (route.name) {
    case 'plan':
    case 'planProgression':
    case 'planLoad':
    case 'planManage':
    case 'schedule':
    case 'edit':
      return 'plans';
    case 'log':
    case 'logProgression':
    case 'logLoad':
    case 'logManage':
    case 'calendar':
    case 'logDay':
    case 'logDayEdit':
    case 'sessionDetail':
    case 'exercise':
      return 'history';
    case 'data':
      return 'settings';
    case 'session':
    case 'summary':
      return 'today';
    default:
      return route.name;
  }
};

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'plans':
      return <Plans />;
    case 'plan':
      return <PlanDetail planId={route.planId} view="weeks" />;
    case 'planManage':
      return <PlanDetail planId={route.planId} view="manage" />;
    case 'schedule':
      return <Scheduler planId={route.planId} />;
    case 'planProgression':
      return <Progression planId={route.planId} />;
    case 'logProgression':
      return <Progression logId={route.logId} />;
    case 'planLoad':
      return <WeeklyLoad planId={route.planId} />;
    case 'logLoad':
      return <WeeklyLoad logId={route.logId} />;
    case 'log':
      return <LogDetail logId={route.logId} view="weeks" />;
    case 'logManage':
      return <LogDetail logId={route.logId} view="manage" />;
    case 'sessionDetail':
      return <SessionDetail sessionId={route.sessionId} />;
    case 'exercise':
      return <ExerciseHistory exerciseKey={route.key} />;
    case 'logDayEdit':
      return <LogDayEditor key={`${route.logId}/${route.dayId}`} logId={route.logId} dayId={route.dayId} {...(route.entryId ? { entryId: route.entryId } : {})} />;
    case 'logDay':
      return <LogDay logId={route.logId} dayId={route.dayId} />;
    case 'session':
      return <Runner sessionId={route.sessionId} />;
    case 'summary':
      return <Summary sessionId={route.sessionId} />;
    case 'edit':
      return <Editor key={route.planId} planId={route.planId} edit={route.edit} />;
    case 'calendar':
      return <Calendar {...(route.month ? { month: route.month } : {})} />;
    case 'history':
      return <History />;
    case 'settings':
      return <Settings />;
    case 'data':
      return <Data />;
    default:
      return <Today />;
  }
}

export function App() {
  const route = parseRoute(useRoute());
  const tab = tabOf(route);
  const immersive = route.name === 'edit' || route.name === 'session' || route.name === 'summary';
  const online = useOnline();
  const { updateReady } = usePwa();
  const { dataVersion } = useSync(syncService);

  return (
    // Phones: top bar and bottom tabs. Wide screens: a side rail beside the content. The editor hides the bottom tabs on phones.
    <div class={`shell${immersive ? ' immersive' : ''}`}>
      <nav class="tabs" aria-label="Main">
        <span class="brand">{strings.appName}</span>
        {TABS.map((key) => (
          <a key={key} href={`#/${key}`} aria-current={key === tab ? 'page' : undefined}>
            {strings.tabs[key]}
          </a>
        ))}
      </nav>
      <div class="content">
        <header class="header">
          <h1>{strings.tabs[tab]}</h1>
          {!online && (
            <span class="badge" role="status">
              {strings.status.offline}
            </span>
          )}
          <SyncPill />
          <img class="logo" src="./icons/icon-192.png" alt="" width="40" height="40" />
        </header>
        <SyncChoice />
        {updateReady && route.name !== 'session' && route.name !== 'summary' && (
          <div class="banner" role="status">
            <span>{strings.status.updateAvailable}</span>
            <button type="button" class="button" onClick={() => void pwa.applyUpdate()}>
              {strings.status.reload}
            </button>
          </div>
        )}
        <main>
          <Screen key={immersive ? 'fixed' : dataVersion} route={route} />
        </main>
      </div>
    </div>
  );
}
