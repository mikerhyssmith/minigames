import { render } from 'preact';
import '../shared/theme.css';
import './play.css';
import { App } from './App';
import { reloadWhenStale } from '../client/freshen';
import { Guard } from '../ui/guard';

reloadWhenStale();
render(<Guard><App /></Guard>, document.getElementById('app')!);
