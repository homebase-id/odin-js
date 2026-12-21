// WebKit loads the images inside an SVG image only when it is first drawn, so that draw lacks them; ceiling tries × waitMs
export const drawUntilStill = async (
  draw: () => string,
  { tries = 20, waitMs = 100 }: { tries?: number; waitMs?: number } = {}
) => {
  let last = draw();
  for (let i = 1; i < tries; i++) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const next = draw();
    if (next === last) return;
    last = next;
  }
};
