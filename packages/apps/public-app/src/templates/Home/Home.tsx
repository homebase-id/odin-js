import { HomePageTheme } from '@homebase-id/js-lib/public';
import HomeClassic from './Classic/HomeClassic';
import HomeContent from './Content/HomeContent';
import HomeCover from './Cover/HomeCover';
import { t, ThemeCoverSettings, useSiteData } from '@homebase-id/common-app';
import HomeLinks from './Links/HomeLinks';
import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';

const TAB_TITLES: Record<string, string> = {
  about: 'About',
  links: 'Links',
  posts: 'Posts',
  connections: 'Connections',
};

const Home = () => {
  const { home } = useSiteData().data ?? {};
  const tabTitle = TAB_TITLES[useLocation().pathname.split('/')[1]];
  useDocumentTitle('', tabTitle ? t(tabTitle) : 'Homebase.id');

  const body = useMemo(() => {
    const themeId = home?.templateSettings?.themeId;
    if (themeId === HomePageTheme.VerticalPosts.toString()) {
      return <HomeClassic />;
    } else if (themeId === HomePageTheme.HorizontalPosts.toString()) {
      return <HomeContent />;
    } else if (themeId === HomePageTheme.Links.toString()) {
      return <HomeLinks />;
    } else {
      return (
        <>
          <HomeCover templateSettings={home?.templateSettings as ThemeCoverSettings} />
          {/* Three parts of the room around it: it stands at a third, not in the middle */}
          <div className="mt-auto" />
        </>
      );
    }
  }, [home]);

  if (!home) return null;

  return body;
};

export default Home;
