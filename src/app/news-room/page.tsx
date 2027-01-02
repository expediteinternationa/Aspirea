import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { externalBlogFeedUrl } from '@/data/site';
import { fetchFeedPosts } from '@/lib/blogFeed';
import { NewsBoard } from '@/components/sections/NewsBoard';
import { CmsCallout, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'News Room' };

export default async function NewsRoom() {
  const externalPosts = externalBlogFeedUrl ? await fetchFeedPosts(externalBlogFeedUrl) : [];

  return (
    <>
      <CmsPageHero
        pageSlug="news-room"
        fallback={{
          eyebrow: 'News room',
          title: 'Ideas, updates, and <span>points of view.</span>',
          body: 'The Aspirea blog — stories from our projects plus the latest posts pulled from the company’s external blog.',
          image: pageImages.newsRoom,
        }}
      />
      <NewsBoard externalPosts={externalPosts} feedUrl={externalBlogFeedUrl} />
      <CmsCallout
        pageSlug="news-room"
        fallback={{
          eyebrow: 'Stay connected',
          title: 'Let’s talk about what’s next.',
          body: 'For press enquiries, project stories or updates, reach out to our team.',
          actionLabel: 'Contact us',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
