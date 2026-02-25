
export type TaskResult = {
  status: string;
  gemini: string;
  openai: string;
  elevenlabs: string;
  filename: string;
};

// Use globalThis to persist across hot reloads in dev
// Note: In Vercel serverless, this memory is ephemeral and not shared between checks.
// For production, use Redis or a Database.
const globalStore = global as unknown as { sttStore: Record<string, TaskResult> };
if (!globalStore.sttStore) {
  globalStore.sttStore = {};
}

export const resultsStore = globalStore.sttStore;
