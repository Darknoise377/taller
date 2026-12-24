import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { UIMessage } from 'ai';
import { clearChatHistory, loadChatHistory, saveChatHistory } from '../src/lib/chatHistory';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  Object.assign(globalThis, { localStorage: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  } });
  return data;
}
const message = (id: number) => ({ id: String(id), role: 'user', parts: [{ type: 'text', text: `mensaje ${id}` }] }) as UIMessage;
afterEach(() => { Reflect.deleteProperty(globalThis, 'localStorage'); });

test('recupera la conversación que el cliente dejó antes de este cambio', () => {
  fakeStorage({ 'ar-chat-messages': JSON.stringify([message(1), message(2)]) });
  assert.deepEqual(loadChatHistory().map(item => item.id), ['1', '2']);
});

test('guarda los últimos 40 mensajes', () => {
  fakeStorage();
  saveChatHistory(Array.from({ length: 45 }, (_, index) => message(index)));
  const saved = loadChatHistory();
  assert.equal(saved.length, 40);
  assert.equal(saved[0].id, '5');
  clearChatHistory();
  assert.deepEqual(loadChatHistory(), []);
});

test('un historial dañado o un navegador sin almacenamiento no rompen la tienda', () => {
  for (const broken of ['{', '"texto"', 'null', '{"a":1}']) {
    fakeStorage({ 'ar-chat-messages': broken });
    assert.deepEqual(loadChatHistory(), []);
  }
  Reflect.deleteProperty(globalThis, 'localStorage');
  assert.deepEqual(loadChatHistory(), []);
  assert.doesNotThrow(() => { saveChatHistory([message(1)]); clearChatHistory(); });
});
