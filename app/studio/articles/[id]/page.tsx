import { notFound } from 'next/navigation';
import ArticleEditorForm from '@/components/studio/ArticleEditorForm';
import { getEditableArticle } from '@/app/actions/studio-article-actions';
import { listCategoriesAndTags } from '@/app/actions/article-taxonomy-actions';
import { getCurrentUserProfile } from '@/lib/auth/roles';

/**
 * Page d'édition d'un article existant dans le Studio.
 */
export default async function EditStudioArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [articleRes, taxonomyRes, profile] = await Promise.all([
    getEditableArticle(id),
    listCategoriesAndTags(),
    getCurrentUserProfile(),
  ]);

  if (!articleRes.success || !articleRes.data) {
    notFound();
  }

  return (
    <ArticleEditorForm
      initialArticle={articleRes.data}
      categories={taxonomyRes.data?.categories || []}
      initialTags={taxonomyRes.data?.tags || []}
      isAdminUser={profile?.role === 'admin'}
    />
  );
}
