export interface ApiBases {
  knowledge: string;
  inbox: string;
  scoping: string;
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is not set; see .env.example`);
  }
  return value.replace(/\/$/, '');
}

export const apiBases: ApiBases = {
  knowledge: required('VITE_KNOWLEDGE_API_BASE', import.meta.env.VITE_KNOWLEDGE_API_BASE),
  inbox: required('VITE_INBOX_API_BASE', import.meta.env.VITE_INBOX_API_BASE),
  scoping: required('VITE_SCOPING_API_BASE', import.meta.env.VITE_SCOPING_API_BASE),
};
