import ArticleEditorForm from '@/components/studio/ArticleEditorForm';
import { listCategoriesAndTags } from '@/app/actions/article-taxonomy-actions';
import { getCurrentUserProfile } from '@/lib/auth/roles';

/**
 * Page de création d'un nouvel article dans le Studio.
 */
export default async function NewStudioArticlePage() {
  const [taxonomyRes, profile] = await Promise.all([
    listCategoriesAndTags(),
    getCurrentUserProfile(),
  ]);

  return (
    <ArticleEditorForm
      categories={taxonomyRes.data?.categories || []}
      initialTags={taxonomyRes.data?.tags || []}
      isAdminUser={profile?.role === 'admin'}
    />
  );
}
