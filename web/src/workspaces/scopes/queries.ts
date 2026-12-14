import { useQuery } from '@tanstack/react-query';

import { useApi } from '../../api/context';

export const scopingKeys = {
  all: ['scoping'] as const,
  projects: ['scoping', 'projects'] as const,
  project: (id: string) => ['scoping', 'project', id] as const,
  version: (id: string, number: number) => ['scoping', 'version', id, number] as const,
};

export function useProjects() {
  const api = useApi();
  return useQuery({
    queryKey: scopingKeys.projects,
    queryFn: ({ signal }) => api.scoping.listProjects(signal),
  });
}

export function useProject(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: scopingKeys.project(id),
    queryFn: ({ signal }) => api.scoping.getProject(id, signal),
  });
}

export function useVersion(id: string, number: number) {
  const api = useApi();
  return useQuery({
    queryKey: scopingKeys.version(id, number),
    queryFn: ({ signal }) => api.scoping.getVersion(id, number, signal),
  });
}
