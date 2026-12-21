import { Component, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { DotYouClientContext } from '@homebase-id/common-app';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import type { CardDesign, LayoutId } from './CardDesign';
import type { CardOverrides } from './overrides';
import { CardPage } from './CardPage';
import { HomebaseCard } from './HomebaseCard';
import { resolveRequestDesign } from './resolveDesign';
import { useMinWidth } from './useMinWidth';
import { snapshotFilter } from './snapshotFilter';
import { drawUntilStill } from './drawUntilStill';
import { decodeImages } from './decodeImages';
import { toCardData, type AppData } from './toCardData';
import type { CardAudience, CardData } from './useCardData';

export type CardHost = 'app' | 'frame';

type CardEvent =
  | { type: 'loaded' }
  | { type: 'ready'; layout: LayoutId; ms: number }
  | { type: 'link'; href: string }
  | { type: 'png'; base64: string; width: number; height: number }
  | { type: 'error'; message: string };

type RenderRequest = {
  design: string;
  data: AppData;
  audience?: CardAudience;
  overrides?: CardOverrides;
};

declare global {
  interface Window {
    homebaseCard?: { render: (request: RenderRequest) => void; exportPng: () => void };
    // Installed by the app hosts before any page script runs
    homebaseCardHost?: { post: (json: string) => void };
  }
}

const ARABIC_FACES = /IBM Plex Sans Arabic|Aref Ruqaa|Reem Kufi/;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The owner is looking at their own card: nothing here may reach the network
const ownerClient = (odinId: string) =>
  ({
    isOwner: () => true,
    isAuthenticated: () => true,
    getHostIdentity: () => odinId,
    getLoggedInIdentity: () => odinId,
  }) as unknown as DotYouClient;

// Chrome settles decode() and rAF only on a frame, and a WebView that draws none (off screen,
// headless virtual time) never gets one: wait for it, but not forever
const untilFrame = (work: Promise<unknown>, ms: number) =>
  Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms))]);
const nextFrame = () => untilFrame(new Promise((resolve) => requestAnimationFrame(resolve)), 100);

// One image failing is not the card failing: the host shows an error for every error event
const imageFailed = (src: string) =>
  console.warn(`card image ${src.slice(0, 80)} failed to decode`);

const whenPainted = async (element: HTMLElement) => {
  await document.fonts.ready;
  await untilFrame(decodeImages(element, imageFailed), 500);
  // a banner reads its colours from the photo after it mounts
  const deadline = performance.now() + 500;
  while (element.querySelector('[data-card-pending]') && performance.now() < deadline)
    await nextFrame();
  await nextFrame();
};

// html-to-image's toCanvas, minus its unbounded decode() and rAF waits (see untilFrame)
const rasterize = async (element: HTMLElement) => {
  const { toSvg } = await import('html-to-image');
  const { offsetWidth: width, offsetHeight: height } = element;
  const svg = await toSvg(element, { filter: snapshotFilter });
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('the card snapshot did not load'));
    image.src = svg;
  });
  await nextFrame();
  const ratio = Math.max(2, 1080 / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2d canvas');
  const thumb = document.createElement('canvas');
  thumb.width = thumb.height = 32;
  const thumbContext = thumb.getContext('2d', { willReadFrequently: true });
  if (!thumbContext) throw new Error('no 2d canvas');
  await drawUntilStill(() => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    thumbContext.clearRect(0, 0, 32, 32);
    thumbContext.drawImage(canvas, 0, 0, 32, 32);
    return thumbContext.getImageData(0, 0, 32, 32).data.join();
  });
  return canvas;
};

// exportPng always draws the compact card here, off screen at a phone's size, clear of the padding the host puts on the on-screen one
const EXPORT_FRAME: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: -10000,
  width: 390,
  height: 844,
  pointerEvents: 'none',
};

// The router's own boundary would unmount the whole page, and with it the host API
class CardBoundary extends Component<
  { children: ReactNode; onError: (error: unknown) => void; resetKey: unknown },
  { failed: boolean }
> {
  state = { failed: false };
  componentDidUpdate(prev: { resetKey: unknown }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey)
      this.setState({ failed: false });
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Rendered = { design: CardDesign; data: CardData };

const CompactCard = ({ card }: { card: Rendered }) => (
  <HomebaseCard
    design={card.design}
    data={card.data}
    className="flex min-h-full flex-col [&>*]:flex-grow"
  />
);

const CardApp = ({ host }: { host: CardHost }) => {
  // the full page on wide screens, the compact card on phones
  const wide = useMinWidth(768);
  const [card, setCard] = useState<Rendered>();
  const [exporting, setExporting] = useState(false);
  const main = useRef<HTMLElement>(null);
  const snapshot = useRef<HTMLDivElement>(null);
  const failure = useRef<unknown>(undefined);
  const onCardError = (error: unknown) => {
    failure.current = error;
  };

  useEffect(() => {
    const post = (event: CardEvent) => {
      if (host === 'app') window.homebaseCardHost?.post(JSON.stringify(event));
      else window.parent.postMessage({ homebaseCard: event }, '*');
    };
    const postError = (error: unknown) => post({ type: 'error', message: message(error) });
    const rendered = () => main.current?.firstElementChild as HTMLElement | null | undefined;

    let owner = '';
    let renders = 0;
    let painted: Promise<unknown> = Promise.resolve();

    const render = (request: RenderRequest) => {
      const started = performance.now();
      const id = ++renders;
      try {
        const design = resolveRequestDesign(request);
        const data = toCardData(request.data, postError, request.audience);
        owner = data.odinId;
        failure.current = undefined;
        flushSync(() => setCard({ design, data }));
        const element = rendered();
        if (!element) throw failure.current ?? new Error('the card did not render');
        painted = whenPainted(element).then(() => {
          // a newer render() owns the next ready
          if (id === renders)
            post({
              type: 'ready',
              layout: design.layout,
              ms: Math.round(performance.now() - started),
            });
        });
      } catch (error) {
        postError(error);
      }
    };

    const capture = async () => {
      failure.current = undefined;
      flushSync(() => setExporting(true));
      let canvas: HTMLCanvasElement;
      try {
        const element = snapshot.current?.firstElementChild as HTMLElement | null | undefined;
        if (!element) throw failure.current ?? new Error('exportPng before render');
        await whenPainted(element);
        canvas = await rasterize(element);
      } finally {
        flushSync(() => setExporting(false));
      }
      post({
        type: 'png',
        base64: canvas.toDataURL('image/png').slice('data:image/png;base64,'.length),
        width: canvas.width,
        height: canvas.height,
      });
    };
    // one export at a time: they share the off-screen card
    const exportPng = () => {
      painted = painted.then(capture).catch(postError);
    };

    // Taps go to the host; the page itself never navigates
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!anchor) return;
      event.preventDefault();
      try {
        const href = new URL(anchor.getAttribute('href') ?? '', `https://${owner}/`).href;
        post({ type: 'link', href });
      } catch (error) {
        postError(error);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      if (event.data?.homebaseCardCommand === 'render') render(event.data.request);
      else if (event.data?.homebaseCardCommand === 'exportPng') exportPng();
    };
    const onError = (event: ErrorEvent) => postError(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => postError(event.reason);

    const container = main.current;
    container?.addEventListener('click', onClick, true);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    if (host === 'app') window.homebaseCard = { render, exportPng };
    else window.addEventListener('message', onMessage);

    // Start fetching every card font now, so the first render() only waits for what is still in flight.
    // The Arabic faces are skipped: unicode-range fetches them only when a card shows Arabic text
    document.fonts.forEach((face) => {
      if (ARABIC_FACES.test(face.family)) return;
      face.load().catch((error) => postError(`font ${face.family}: ${message(error)}`));
    });

    post({ type: 'loaded' });
    return () => {
      container?.removeEventListener('click', onClick, true);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('message', onMessage);
      delete window.homebaseCard;
    };
  }, [host]);

  return (
    <>
      {/* No vh units: Android's WebView resolves them to 0 unless it is laid out MATCH_PARENT */}
      <style>{'html, body, #root { height: 100%; }'}</style>
      <main ref={main} className="h-full">
        {card ? (
          <DotYouClientContext.Provider value={ownerClient(card.data.odinId)}>
            <CardBoundary resetKey={card} onError={onCardError}>
              {wide ? (
                <CardPage design={card.design} data={card.data} />
              ) : (
                <CompactCard card={card} />
              )}
            </CardBoundary>
          </DotYouClientContext.Provider>
        ) : null}
      </main>
      {card && exporting ? (
        <div ref={snapshot} aria-hidden style={EXPORT_FRAME}>
          <DotYouClientContext.Provider value={ownerClient(card.data.odinId)}>
            <CardBoundary resetKey={card} onError={onCardError}>
              <CompactCard card={card} />
            </CardBoundary>
          </DotYouClientContext.Provider>
        </div>
      ) : null}
    </>
  );
};

export default CardApp;
