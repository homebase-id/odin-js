import { t } from '@homebase-id/common-app';
import Links from '../../components/ui/Layout/Links/Links';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';

const LinksPage = () => {
  useDocumentTitle('', t('Links'));

  return (
    <>
      <section className="py-5">
        <div className="container mx-auto max-w-3xl px-5">
          <Links direction={'col'} includeSocials={true} />
        </div>
      </section>
    </>
  );
};

export default LinksPage;
