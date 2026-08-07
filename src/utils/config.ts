export type Env = {
  WEBHOOK_VERIFY_TOKEN: string;
  META_APP_SECRET: string;
  INSTAGRAM_ACCESS_TOKEN: string;
  INSTAGRAM_USER_ID: string;
  OPENROUTER_API_KEY: string;
  KV: KVNamespace;
};

export type AppBindings = { Bindings: Env };
