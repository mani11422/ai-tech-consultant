import { Navigate, type RouteObject } from 'react-router';

import { Shell, type RouteHandle } from './shell/Shell';
import { AskView } from './workspaces/knowledge/AskView';
import { InboxView } from './workspaces/inbox/InboxView';
import { EscalationsView } from './workspaces/knowledge/EscalationsView';
import { KnowledgeLayout } from './workspaces/knowledge/KnowledgeLayout';
import { NotBuilt, NotFound } from './workspaces/NotBuilt';

const handle = (title: string): RouteHandle => ({ title });

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { index: true, element: <Navigate to="/knowledge" replace /> },
      {
        path: 'knowledge',
        element: <KnowledgeLayout />,
        handle: handle('Knowledge'),
        children: [
          { index: true, element: <AskView /> },
          { path: 'escalations', element: <EscalationsView /> },
          { path: 'escalations/:id', element: <EscalationsView /> },
        ],
      },
      {
        path: 'inbox',
        handle: handle('Inbox'),
        children: [
          { index: true, element: <InboxView /> },
          { path: ':id', element: <InboxView /> },
        ],
      },
      { path: 'scopes', element: <NotBuilt name="Scopes" phase="P3" />, handle: handle('Scopes') },
      { path: 'evals', element: <NotBuilt name="Evals" phase="P4" />, handle: handle('Evals') },
      { path: '*', element: <NotFound />, handle: handle('Not found') },
    ],
  },
];
