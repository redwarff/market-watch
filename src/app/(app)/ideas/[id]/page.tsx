import { notFound } from 'next/navigation';
import { PairStudy } from '@/components/pair-study';
import { getIdea } from '@/lib/ideas';

type Context = { params: Promise<{ id: string }> };

export default async function IdeaPage(context: Context) {
  const idea = getIdea((await context.params).id);
  if (!idea) notFound();
  if (idea.kind === 'pair') return <PairStudy idea={idea} />;
  notFound();
}
