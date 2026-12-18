import { strings } from '../config/strings';
import { pwa } from '../services/pwaService';
import { useOnline, usePwa, useRoute } from './hooks';
import { parseRoute, type Route } from './route';
import { Data } from './screens/Data';
import { History } from './screens/History';
import { PlanDetail } from './screens/PlanDetail';
import { Plans } from './screens/Plans';
import { Settings } from './screens/Settings';
import { Today } from './screens/Today';
import { Editor } from './editor/Editor';

type Tab = keyof typeof strings.tabs;
const TABS = Object.keys(strings.tabs) as Tab[];

const tabOf = (route: Route): Tab =>
  route.name === 'plan' || route.name === 'edit' ? 'plans' : route.name === 'data' ? 'settings' : route.name;

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'plans':
      return <Plans />;
    case 'plan':
      return <PlanDetail planId={route.planId} />;
    case 'edit':
      return <Editor key={route.planId} planId={route.planId} edit={route.edit} />;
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
  const online = useOnline();
  const { updateReady } = usePwa();

  return (
    // Phones: top bar and bottom tabs. Wide screens: a side rail beside the content. The editor hides the bottom tabs on phones.
    <div class={`shell${route.name === 'edit' ? ' immersive' : ''}`}>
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
        </header>
        {updateReady && (
          <div class="banner" role="status">
            <span>{strings.status.updateAvailable}</span>
            <button type="button" class="button" onClick={() => void pwa.applyUpdate()}>
              {strings.status.reload}
            </button>
          </div>
        )}
        <main>
          <Screen route={route} />
        </main>
      </div>
    </div>
  );
}
