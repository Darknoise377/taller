import type { UIMessage } from 'ai';

const STORAGE_KEY = 'ar-chat-messages';
const MAX_STORED_MESSAGES = 40; // keep last 40 to avoid bloat

export function loadChatHistory(): UIMessage[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed as UIMessage[] : [];
  } catch {
    return [];
  }
}

export function saveChatHistory(messages: UIMessage[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
  } catch {
    // ignore storage errors (quota, private mode, etc.)
  }
}

export function clearChatHistory() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
}
