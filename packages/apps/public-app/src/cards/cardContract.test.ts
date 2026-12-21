import { describe, expect, it, vi } from 'vitest';
import { BuiltInAttributes, LinkFields } from '@homebase-id/js-lib/profile';
import { Book, Github } from '@homebase-id/common-app/icons';
import { applyFields, applyOverrides, readImageRef } from './overrides';
import { resolveRequestDesign } from './resolveDesign';
import { pickCard } from './pickCard';
import { CARD_PRESETS, presetFromParam } from './presets';
import saveCircleRaw from './__fixtures__/save-circle-card.json?raw';
import savePublicRaw from './__fixtures__/save-public-card.json?raw';
import renderPayloadRaw from './__fixtures__/render-payload.json?raw';
import renderPublicRaw from './__fixtures__/render-payload-public.json?raw';
import renderCircleRaw from './__fixtures__/render-payload-circle.json?raw';
import storedSetRaw from './__fixtures__/stored-card-set.json?raw';
import saveGradientRaw from './__fixtures__/save-public-card-gradient.json?raw';
import saveMeshRaw from './__fixtures__/save-public-card-mesh.json?raw';
import savePatternStrengthRaw from './__fixtures__/save-public-card-pattern-strength.json?raw';
import savePatternColourRaw from './__fixtures__/save-public-card-pattern-colour.json?raw';
import saveFeaturedRaw from './__fixtures__/save-public-card-featured.json?raw';
import renderLinkVisualsRaw from './__fixtures__/render-payload-link-visuals.json?raw';
import linkAttributeRaw from './__fixtures__/link-attribute.json?raw';
import { toCardData } from './toCardData';
import { featuredLink } from './parts/Blocks';
import { linkMark } from './parts/linkMark';
import type { CardData, CardLink } from './useCardData';

/*
 * The fixtures are written by chat-kmp (CardContractGoldenTest) and are byte-identical copies of the ones
 * checked in beside the chat-kmp and odin-core tests.
 */

type StoredEntry = {
  visibility: string;
  priority: number;
  circleIds?: string[];
  data: { label?: string; overrides?: unknown };
};
const savePublic = JSON.parse(savePublicRaw);
const saveCircle = JSON.parse(saveCircleRaw);
const renderPayload = JSON.parse(renderPayloadRaw);
const renderPublic = JSON.parse(renderPublicRaw);
const renderCircle = JSON.parse(renderCircleRaw);
const storedSet: StoredEntry[] = JSON.parse(storedSetRaw);

// AppData in CardApp.tsx (not exported)
const APP_DATA_KEYS = [
  'odinId',
  'firstName',
  'surName',
  'displayName',
  'headline',
  'bio',
  'photo',
  'header',
  'own',
  'links',
  'socials',
  'posts',
];

vi.mock('@homebase-id/common-app', () => ({
  HOME_ROOT_PATH: '/home/',
  t: (text: string) => text,
  toSocialLink: ({ type, username }: { type: string; username: string }) => ({
    type,
    link: `https://${type}.com/${username}`,
  }),
}));

// AppLink in toCardData.ts; header and text items carry kind instead
const APP_LINK_KEYS = ['id', 'text', 'target', 'style', 'icon', 'thumb', 'featured'];

describe('type id', () => {
  it('matches the shared contract guid', () => {
    expect(BuiltInAttributes.ProfileCard).toBe('9832dc5dd4ba12dd60acb853e7588f49');
    expect(savePublic.type).toBe(BuiltInAttributes.ProfileCard);
    expect(saveCircle.type).toBe(BuiltInAttributes.ProfileCard);
  });
});

describe('render payload chat-kmp sends', () => {
  it('names a design the page knows and only data fields the page reads', () => {
    expect(presetFromParam(renderPayload.design)).toBe('board');
    expect(renderPayload.data.odinId).toBeTruthy();
    for (const key of Object.keys(renderPayload.data)) expect(APP_DATA_KEYS).toContain(key);
    expect(Object.keys(renderPayload).sort()).toEqual(['data', 'design']);
  });
});

describe('render request validation on the exact chat-kmp payload', () => {
  it('resolves to the board preset untouched, as the payload carries no overrides', () => {
    expect(resolveRequestDesign(renderPayload)).toEqual(CARD_PRESETS.board);
  });

  it('keeps every stored override when the same request also carries them', () => {
    const design = resolveRequestDesign({ ...renderPayload, overrides: savePublic.data.overrides });
    expect(design.palette).toEqual(savePublic.data.overrides.palette);
    expect(design.blocks).toEqual(savePublic.data.overrides.blocks);
    expect(design.socials).toBe('handles');
  });
});

describe('overrides chat-kmp stores, applied by the page', () => {
  const overrides = savePublic.data.overrides;
  const design = applyOverrides(CARD_PRESETS[savePublic.data.design as 'board'], overrides);

  it('drops no field', () => {
    expect(design.palette).toEqual(overrides.palette);
    expect(design.type).toEqual(overrides.type);
    expect(design.portraits).toEqual([
      {
        source: 'photo',
        shape: 'square',
        ring: 2,
        shadow: 'soft',
        tilt: 5,
        tape: true,
        mono: true,
      },
    ]);
    expect(design.blocks).toEqual(overrides.blocks);
    expect(design.socials).toBe(overrides.socials);
    expect(design.buttons).toEqual(overrides.buttons);
  });

  it('keeps every key of the stored overrides object', () => {
    expect(Object.keys(overrides).sort()).toEqual([
      'blocks',
      'buttons',
      'palette',
      'portraits',
      'socials',
      'type',
    ]);
  });

  it('applies the circle card overrides the same way', () => {
    const circle = applyOverrides(CARD_PRESETS.dossier, saveCircle.data.overrides);
    expect(circle.palette).toEqual(saveCircle.data.overrides.palette);
    expect(circle.socials).toBe('handles');
  });
});

describe('stored set chat-kmp writes, read by the card picker', () => {
  const attribute = (entry: StoredEntry) => ({
    fileMetadata: { appData: { content: { priority: entry.priority, data: entry.data } } },
    serverMetadata: { accessControlList: { circleIdList: entry.circleIds } },
  });

  it('has a public card plus two circle cards', () => {
    expect(storedSet.map((e) => e.visibility)).toEqual(['anonymous', 'connected', 'connected']);
    expect(storedSet[0].priority).toBe(1000);
    expect(storedSet[0].data.label).toBeUndefined();
  });

  it('picks the lowest-priority circle card with design and overrides, no label', () => {
    const picked = pickCard(storedSet.map(attribute));
    expect(picked).toEqual({
      kind: 'circle',
      design: 'dossier',
      label: undefined,
      overrides: undefined,
      priority: 2,
    });
  });

  it('does not depend on the order the server returns', () => {
    expect(pickCard([...storedSet].reverse().map(attribute))).toMatchObject({
      kind: 'circle',
      design: 'dossier',
      priority: 2,
    });
  });

  it('falls back to the public card, with its overrides, when the viewer sees no circle card', () => {
    const picked = pickCard([attribute(storedSet[0])]);
    expect(picked).toMatchObject({ kind: 'public', design: 'board', priority: 1000 });
    expect(picked?.label).toBeUndefined();
    expect(picked?.overrides).toEqual(storedSet[0].data.overrides);
  });

  it('with the circle ACL hidden and no label stored, still takes the circle card design', () => {
    const hidden = { ...attribute(storedSet[2]), serverMetadata: undefined };
    expect(pickCard([attribute(storedSet[0]), hidden])).toMatchObject({
      design: 'dossier',
      priority: 2,
    });
  });
});

describe('render requests built by chat-kmp with overrides and audience', () => {
  it.each([
    ['public', renderPublic, 'board'],
    ['circle', renderCircle, 'dossier'],
  ])('%s: validates and applies every override, drops none', (_name, request, layout) => {
    expect(Object.keys(request).sort()).toEqual(['audience', 'data', 'design', 'overrides']);
    for (const key of Object.keys(request.data)) expect(APP_DATA_KEYS).toContain(key);
    const design = resolveRequestDesign(request);
    expect(design.layout).toBe(layout);
    const o = request.overrides;
    expect(design.palette).toEqual(o.palette);
    expect(design.type).toEqual(o.type);
    expect(design.blocks).toEqual(o.blocks);
    expect(design.socials).toBe(o.socials);
    expect(design.portraits[0]).toEqual(o.portraits[0]);
  });

  it('carries an audience the page keeps (kind only)', () => {
    expect(renderPublic.audience).toEqual({ kind: 'public' });
    expect(renderCircle.audience).toEqual({ kind: 'circle' });
  });

  it('shares its overrides byte for byte with the stored card', () => {
    expect(renderPublic.overrides).toEqual(savePublic.data.overrides);
    expect(renderCircle.overrides).toEqual(saveCircle.data.overrides);
  });
});

describe('gradient noise and animate chat-kmp stores', () => {
  it('keeps both on the gradient backdrop', () => {
    const { data } = JSON.parse(saveGradientRaw);
    expect(applyOverrides(CARD_PRESETS[data.design as 'links'], data.overrides).backdrop).toEqual({
      kind: 'gradient',
      from: '#FF8A65',
      to: '#C2185B',
      direction: 'diagonal',
      noise: true,
      animate: true,
    });
  });
});

describe('gradient mesh chat-kmp stores', () => {
  it('keeps the stops, with from and to the first and last', () => {
    const { data } = JSON.parse(saveMeshRaw);
    expect(applyOverrides(CARD_PRESETS[data.design as 'links'], data.overrides).backdrop).toEqual({
      kind: 'gradient',
      from: '#C8B6FF',
      to: '#FFD6A5',
      direction: 'diagonal',
      stops: ['#C8B6FF', '#FFC8DD', '#FFD6A5'],
      noise: true,
    });
  });
});

describe('pattern strength chat-kmp stores', () => {
  it('keeps a number strength', () => {
    const { data } = JSON.parse(savePatternStrengthRaw);
    const design = applyOverrides(CARD_PRESETS[data.design as 'links'], data.overrides);
    expect(design.background).toBe('dots');
    expect(design.patternStrength).toBe(0.45);
  });
});

describe('pattern colour chat-kmp stores', () => {
  it('keeps the colour beside the strength', () => {
    const { data } = JSON.parse(savePatternColourRaw);
    const design = applyOverrides(CARD_PRESETS[data.design as 'links'], data.overrides);
    expect(design.patternColour).toBe('#3D5AFE');
    expect(design.patternStrength).toBe(0.45);
  });
});

describe('featured link chat-kmp stores', () => {
  it('marks the link fields.featured names', () => {
    const { data } = JSON.parse(saveFeaturedRaw);
    const id = (n: number) => `bbbbbbbb00004000800000000000000${n}`;
    const site = {
      odinId: 'frodo.dotyou.cloud',
      links: [
        { id: id(3), text: 'Shire Weekly', target: 'https://shire.example/weekly' },
        { id: id(4), text: 'Bree Times', target: 'https://bree.example/times' },
      ],
      socials: [],
      posts: [],
    } as unknown as CardData;
    expect(Object.keys(data.overrides.fields)).toEqual(['featured']);
    expect(featuredLink(applyFields(site, data.overrides, {}).links)?.id).toBe(id(4));
  });
});

describe('link visuals chat-kmp sends in app mode', () => {
  const request = JSON.parse(renderLinkVisualsRaw);

  it('names only link fields the page reads', () => {
    for (const key of Object.keys(request.data)) expect(APP_DATA_KEYS).toContain(key);
    for (const link of request.data.links)
      for (const key of Object.keys(link)) expect(APP_LINK_KEYS).toContain(key);
  });

  it('draws the thumbnail, the brand glyph, the chosen icon and nothing, featuring the flagged link', () => {
    const dropped = vi.fn();
    const links = toCardData(request.data, dropped).links as CardLink[];
    expect(dropped).not.toHaveBeenCalled();
    expect(links.map(linkMark)).toEqual([
      { kind: 'thumb', image: { src: 'data:image/png;base64,iVBORw0KGgo=' } },
      { kind: 'glyph', icon: Github },
      { kind: 'glyph', icon: Book },
      { kind: 'none' },
    ]);
    expect(featuredLink(links)?.id).toBe('3');
  });
});

describe('link attribute chat-kmp writes', () => {
  it('uses the data keys the page reads', () => {
    const data = JSON.parse(linkAttributeRaw);
    expect(Object.keys(data).sort()).toEqual(
      [
        LinkFields.LinkText,
        LinkFields.LinkTarget,
        LinkFields.LinkStyle,
        LinkFields.LinkIcon,
        LinkFields.LinkThumb,
      ].sort()
    );
    expect(readImageRef(data[LinkFields.LinkThumb])).toEqual(data.link_thumb);
  });
});
