/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_MSW?: string;
  readonly VITE_SOP_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
