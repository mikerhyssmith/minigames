import { render } from 'preact';
import '../shared/theme.css';
import './practice.css';
import { App } from './app';
import { reloadWhenStale } from '../client/freshen';
import { Guard } from '../ui/guard';

reloadWhenStale();
render(<Guard><App /></Guard>, document.getElementById('app')!);
