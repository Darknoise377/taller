/**
 * Shared by the panel and by the notice shown while it downloads, so opening the chat does not jump.
 * On a phone 100vh counts what the browser's own bars cover, and the top of the panel would end up out of sight.
 * There it also goes over the header, which has no room to spare; on wide screens it stays below, where the menus open.
 */
export const CHAT_FRAME = "pop-in fixed bottom-20 md:bottom-4 left-4 md:left-auto md:right-4 z-[51] md:z-40 w-[calc(100vw-2rem)] max-w-sm [--screen:100vh] supports-[height:100dvh]:[--screen:100dvh] [--around:6.5rem] md:[--around:7rem] max-h-[min(520px,calc(var(--screen)-var(--around)))] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700";
