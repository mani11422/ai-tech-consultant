import { EmptyState } from '../ui/states';

export function NotBuilt({ name, phase }: { name: string; phase: string }) {
  return (
    <EmptyState>
      {name} is not built yet. It is planned for phase {phase} in PLAN.md.
    </EmptyState>
  );
}

export function NotFound() {
  return <EmptyState>No page at this address. Pick a workspace from the sidebar.</EmptyState>;
}
