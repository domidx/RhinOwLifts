import { render } from 'preact';
import { settingsService, syncService } from './services';
import { App } from './ui/App';
import './ui/styles.css';

void settingsService.load().then(() => syncService.start());
render(<App />, document.getElementById('app')!);
