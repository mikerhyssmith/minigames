import { render } from 'preact';
import '../shared/theme.css';
import './play.css';
import { App } from './App';

render(<App />, document.getElementById('app')!);
