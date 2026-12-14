import type { Feasibility } from '../../api/scoping';
import type { Tone } from '../../ui/Badge';

export const feasibilityLabels: Record<Feasibility, string> = {
  existing_configuration: 'Existing setting',
  existing_with_limitation: 'Existing, with limits',
  custom_development: 'Custom development',
  needs_clarification: 'Needs clarification',
};

export const feasibilityTones: Record<Feasibility, Tone> = {
  existing_configuration: 'approved',
  existing_with_limitation: 'review',
  custom_development: 'neutral',
  needs_clarification: 'failed',
};

export const tabs = [
  { id: 'requirements', label: 'Requirements' },
  { id: 'estimate', label: 'Estimate' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'changes', label: 'Changes' },
  { id: 'history', label: 'History' },
] as const;

export type TabId = (typeof tabs)[number]['id'];
