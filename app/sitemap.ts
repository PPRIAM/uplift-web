import { MetadataRoute } from 'next';
import { createPublicClient } from '@/utils/supabase/public';
import { listSitemapArticlesAndAuthors } from '@/lib/articles/queries';

/**
 * Génère le sitemap XML incluant les pages statiques, événements, articles publiés et auteurs actifs.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://ayibuzz-media.com';

  // Routes statiques principales
  const routes: MetadataRoute.Sitemap = [
    '',
    '/events',
    '/speakers',
    '/articles',
    '/about',
    '/auth/login',
    '/auth/register',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: 'daily' as const,
    priority: route === '' ? 1 : 0.8,
  }));

  try {
    const supabase = createPublicClient();
    const [{ data: events }, { articles, authors }] = await Promise.all([
      supabase.from('events').select('id, updated_at').eq('published', true),
      listSitemapArticlesAndAuthors(),
    ]);

    const eventRoutes: MetadataRoute.Sitemap = (events || []).map((event) => ({
      url: `${baseUrl}/events/${event.id}`,
      lastModified: event.updated_at ? new Date(event.updated_at) : new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));

    const articleRoutes: MetadataRoute.Sitemap = articles.map((article) => ({
      url: `${baseUrl}/articles/${article.slug}`,
      lastModified: article.lastModified,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));

    const authorRoutes: MetadataRoute.Sitemap = authors.map((author) => ({
      url: `${baseUrl}/authors/${author.slug}`,
      lastModified: author.lastModified,
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    }));

    return [...routes, ...eventRoutes, ...articleRoutes, ...authorRoutes];
  } catch (error) {
    console.error('Erreur génération sitemap:', error);
  }

  return routes;
}
