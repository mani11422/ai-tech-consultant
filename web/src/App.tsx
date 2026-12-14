import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { RouterProvider, type createBrowserRouter } from 'react-router';

import { ApiProvider, type Api } from './api/context';
import { PasscodeRequired, isRetryable } from './api/errors';
import { createPasscodeGate, type PasscodeGate } from './shell/passcodeGate';
import { PasscodeScreen } from './shell/PasscodeScreen';

type Router = ReturnType<typeof createBrowserRouter>;

const maxQueryRetries = 1;

export function createQueryClient(gate: PasscodeGate): QueryClient {
  const onError = (error: unknown) => {
    if (error instanceof PasscodeRequired) {
      gate.require();
    }
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failures, error) =>
          !(error instanceof PasscodeRequired) && isRetryable(error) && failures < maxQueryRetries,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

export function App({ api, router }: { api: Api; router: Router }) {
  const [gate] = useState(createPasscodeGate);
  const [queryClient] = useState(() => createQueryClient(gate));

  return (
    <ApiProvider api={api}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <PasscodeScreen gate={gate} />
      </QueryClientProvider>
    </ApiProvider>
  );
}
