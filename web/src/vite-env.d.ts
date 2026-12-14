/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_KNOWLEDGE_API_BASE?: string;
  readonly VITE_INBOX_API_BASE?: string;
  readonly VITE_SCOPING_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
