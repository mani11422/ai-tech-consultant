import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';

import { createApi } from './api/context';
import type { Transport } from './api/http';
import { App } from './App';
import { apiBases, mockLatencyMs, mockPasscode, useMocks } from './config';
import { routes } from './routes';

async function loadTransport(): Promise<Transport> {
  if (!useMocks) {
    return (url, init) => fetch(url, init);
  }
  // Imported lazily so the mock layer and its fixtures stay out of the production bundle.
  const { createMockTransport } = await import('./mocks/transport');
  return createMockTransport({ bases: apiBases, passcode: mockPasscode, latencyMs: mockLatencyMs });
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('#root element missing from index.html');
}

void loadTransport().then((transport) => {
  const router = createBrowserRouter(routes);
  createRoot(root).render(
    <StrictMode>
      <App api={createApi(transport)} router={router} />
    </StrictMode>,
  );
});
