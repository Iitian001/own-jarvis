import { createRoot } from 'react-dom/client';
import '@fontsource-variable/mona-sans/wdth.css';
import '@fontsource-variable/martian-mono/wdth.css';
import { App } from './App.tsx';
import './tokens.css';
import './hud.css';
createRoot(document.getElementById('root')!).render(<App />);
