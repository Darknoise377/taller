'use client';

import { Suspense, useEffect, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import type { Platform } from '@/lib/meta/graphApi';
import { metaConnectionError } from '@/lib/meta/oauthState';
import { partSubject, PLACES, type Connection, type SocialPost } from '@/lib/panel/social';
import { Card, Failure, PageHeader, PRIMARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import Composer, { about, againFrom } from './Composer';
import ConnectionCard from './ConnectionCard';
import PostList from './PostList';
import PostView from './PostView';

const Waiting = () => <div role="status" aria-label="Cargando las publicaciones" className="grid gap-4"><Skeleton className="h-36" /><Skeleton className="h-96" /></div>;
type ComposerProps = Omit<Parameters<typeof Composer>[0], 'id' | 'start'>;

/** The post of a part that was chosen in another screen. */
function AboutPart({ id, ...props }: ComposerProps & { id: string }) {
  const { data, error, reload } = usePanelData<Parameters<typeof partSubject>[0]>(`/api/admin/products/${encodeURIComponent(id)}`);
  return data ? <Composer id={`repuesto ${id}`} start={about(partSubject(data), props.site)} {...props} /> : error ? <Failure message={error} onRetry={reload} /> : <Skeleton className="mt-2 h-96" />;
}

function Screen() {
  const { params, show, open, close } = useAddress(), now = useMemo(() => Date.now(), []);
  const status = usePanelData<Connection>('/api/meta/status'), posts = usePanelData<SocialPost[]>('/api/meta/posts');
  const connection = status.data, making = params.get('publicar'), shown = params.get('publicacion'), part = params.get('repuesto');
  const again = posts.data?.find(({ id }) => id === making), selected = posts.data?.find(({ id }) => id === shown);

  // Facebook sends the browser back here with the result of the connection.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search);
    if (result.has('meta_success')) toast.success('Página de Facebook conectada');
    else if (result.has('meta_error')) toast.error(metaConnectionError(result.get('meta_error') ?? ''), { duration: 10_000 });
    else return;
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const published = (platform: Platform, problem?: string) => {
    if (problem) toast.warning(`Salió en Facebook. ${problem}`, { duration: 10_000 });
    else toast.success(`Publicada en ${PLACES[platform]}`);
    posts.reload();
  };
  const changeText = (id: string) => async (caption: string) => {
    await askPanel('/api/meta/publish', { method: 'PUT', body: JSON.stringify({ postId: id, caption }) });
    posts.change((before) => before.map((post) => post.id === id ? { ...post, caption } : post));
  };
  const composer = connection && { connection, now, site: typeof window === 'undefined' ? '' : window.location.origin, onPublished: published };

  return (
    <>
      <PageHeader title="Redes sociales" text="Publica tus repuestos, combos y ofertas en tu página, con sus fotos y su enlace para comprar.">
        {connection?.connected && <button type="button" onClick={() => open('publicar', 'nueva')} className={PRIMARY}><Plus aria-hidden="true" className="size-4" />Nueva publicación</button>}
      </PageHeader>
      <div className="grid gap-5">
        {status.error && <Failure message={status.error} onRetry={status.reload} />}
        {connection ? <ConnectionCard connection={connection}
          onDisconnect={async () => { await askPanel('/api/meta/oauth/disconnect', { method: 'POST', body: JSON.stringify({ storeId: 'default' }) }); status.reload(); }}
          onManual={async (key) => { await askPanel('/api/meta/oauth/manual', { method: 'POST', body: JSON.stringify(key) }); status.reload(); }} /> : !status.error && <Skeleton className="h-36" />}
        {posts.error && <Failure message={posts.error} onRetry={posts.reload} />}
        {posts.data ? posts.data.length || connection?.connected ? <section aria-label="Lo que has publicado"><h2 className="mb-3 text-base font-semibold">Lo que has publicado</h2><PostList posts={posts.data} now={now} onOpen={(id) => open('publicacion', id)} /></section> : null
          : !posts.error && <Skeleton className="h-96" />}
      </div>
      {shown && posts.data && (
        <Sheet key={shown} side="right" title="Publicación" onClose={() => close('publicacion')}>
          {selected ? <PostView post={selected} now={now} onText={changeText(selected.id)} onAgain={() => show({ publicacion: null, publicar: selected.id })} /> : <p className="py-6 text-sm">Esa publicación no está entre las más recientes.</p>}
        </Sheet>
      )}
      {making && composer && posts.data && (
        <Sheet key={making} side="wide" title={again ? 'Publicar otra vez' : 'Nueva publicación'} onClose={() => { if (part) show({ publicar: null, repuesto: null }); else close('publicar'); }}>
          {!connection.connected ? <Card title="Primero conecta tu página" text="Cierra esta ventana y usa «Conectar con Facebook»."><span /></Card>
            : part ? <AboutPart id={part} {...composer} /> : <Composer id={again?.id ?? 'nueva'} start={again && againFrom(again)} {...composer} />}
        </Sheet>
      )}
    </>
  );
}

export default function SocialPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
