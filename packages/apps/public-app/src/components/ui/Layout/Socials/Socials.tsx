import { useSocials } from '@homebase-id/common-app';
import { socialLabel } from '../../../../cards/parts/socialLabel';

const Socials = ({ className }: { className: string }) => {
  const { data: socials } = useSocials();

  return (
    <span className={`inline-flex ${className}`}>
      {socials
        ?.filter((link) => !!link.link)
        .map((socialLink, index) => (
          <a
            className="ml-3 text-muted-foreground hover:text-primary"
            href={socialLink.link}
            target="_blank"
            rel="noreferrer noopener"
            key={index}
          >
            <socialLink.icon className="h-5 w-5" />
            <span className="sr-only">{socialLabel(socialLink)}</span>
          </a>
        ))}
    </span>
  );
};

export default Socials;
