// Writes public/homepage-templates/templates.json, the list the Homepage app reads, from src/site/examples.
// Run it after changing an example: npm run templates -w packages/apps/public-app
import { readFileSync, writeFileSync } from 'node:fs';

// In the order they are shown. The picture beside it, `<id>.webp`, is a phone's screenshot of the example.
const NAMES = {
  posts: 'Posts',
  channels: 'Channels',
  profile: 'Profile',
  links: 'Links',
  photographer: 'Photographer',
  business: 'Small business',
  invitation: 'Invitation',
};

const at = (path) => new URL(`../${path}`, import.meta.url);
const templates = Object.entries(NAMES).map(([id, name]) => ({
  id,
  name,
  picture: `${id}.webp`,
  site: JSON.parse(readFileSync(at(`src/site/examples/${id}.json`), 'utf8')),
}));
// A line for each, so that a change shows which one it is in
writeFileSync(
  at('public/homepage-templates/templates.json'),
  `[\n${templates.map((template) => JSON.stringify(template)).join(',\n')}\n]\n`
);
