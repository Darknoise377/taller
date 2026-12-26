import { dayWords } from '@/lib/panel/period';
import { placeOf, postState, stillOf, type SocialPost } from '@/lib/panel/social';
import { Empty, FOCUS, Photo, Pill } from '../ui/kit';

/** What has been published, the last thing first. */
export default function PostList({ posts, now, onOpen }: { posts: SocialPost[]; now: number; onOpen: (id: string) => void }) {
  if (!posts.length) return <Empty title="Aún no has publicado">Lo que publiques desde aquí queda en esta lista, con lo que le pasó a cada publicación.</Empty>;
  return (
    <ul className="divide-y divide-(--line) overflow-hidden rounded-2xl border border-(--line) bg-(--card)">
      {posts.map((post) => {
        const { label, tone } = postState(post, now);
        return (
          <li key={post.id}>
            <button type="button" onClick={() => onOpen(post.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-(--faint) ${FOCUS} focus-visible:ring-inset`}>
              <Photo src={stillOf(post.mediaUrl)} className="size-14" />
              <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
                <span className="line-clamp-2 min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{post.caption}</span>{' '}
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 sm:mt-0 sm:w-64 sm:shrink-0 sm:flex-col sm:items-start"><span className="text-(--soft)">{placeOf(post)}, {dayWords(Date.parse(post.createdAt), now)}</span> <Pill tone={tone}>{label}</Pill></span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
