import { toast } from 'sonner';

type Kind = 'success' | 'error' | 'warning' | 'info' | 'loading';
interface Notice { content: string; /** Another one with the same key takes its place. */ key?: string; /** In seconds. */ duration?: number }

function say(kind: Kind, notice: string | Notice, seconds?: number) {
  const { content, key, duration = seconds } = typeof notice === 'string' ? { content: notice } as Notice : notice;
  toast[kind](content, { ...(key && { id: key }), ...(duration !== undefined && { duration: duration * 1000 }) });
}

/** The notices of the module, in the same place and with the same look as in the rest of the panel. */
export const message = {
  success: (notice: string | Notice, seconds?: number) => say('success', notice, seconds),
  error: (notice: string | Notice, seconds?: number) => say('error', notice, seconds),
  warning: (notice: string | Notice, seconds?: number) => say('warning', notice, seconds),
  info: (notice: string | Notice, seconds?: number) => say('info', notice, seconds),
  loading: (notice: string | Notice, seconds?: number) => say('loading', notice, seconds),
  open: ({ type, ...notice }: Notice & { type: Kind }) => say(type, notice),
};
