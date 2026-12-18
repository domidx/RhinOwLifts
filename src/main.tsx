import { render } from 'preact';
import { settingsService } from './services';
import { App } from './ui/App';
import './ui/styles.css';

void settingsService.load();
render(<App />, document.getElementById('app')!);
