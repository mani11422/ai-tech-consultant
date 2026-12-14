import { useState } from 'react';

const workspaces = ['Knowledge', 'Inbox', 'Scopes', 'Evals'] as const;
type Workspace = (typeof workspaces)[number];

export function App() {
  const [active, setActive] = useState<Workspace>('Knowledge');

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Workspaces">
        <div className="sidebar-title">AI Tech Consultant</div>
        {workspaces.map((name) => (
          <button
            key={name}
            type="button"
            className="sidebar-item"
            aria-current={name === active ? 'page' : undefined}
            onClick={() => {
              setActive(name);
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <header className="topbar">
        <h1 className="topbar-title">{active}</h1>
      </header>
      <main className="content">
        <p className="empty-state">{active} is not built yet.</p>
      </main>
    </div>
  );
}
