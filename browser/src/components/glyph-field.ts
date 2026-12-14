export const CONFIG = {
  glyphs: ["+", "=", "*"],
  cell: 24,
  fontSize: 15,
  baseAlpha: 0.1,
  hoverAlpha: 0.85,
  radius: 190,
  follow: 0.12,
  speed: 0.45,
  push: 5,
} as const;

export const influence = (distanceSquared: number, radius: number = CONFIG.radius) =>
  Math.exp((-2.2 * distanceSquared) / (radius * radius));

export const easing = (dt: number) => 1 - (1 - CONFIG.follow) ** (dt / 16.67);

export function glyphIndex(i: number, j: number, t: number, k = 0, hoverTime = t, count: number = CONFIG.glyphs.length) {
  const n = Math.sin(i * 0.31 + t * 2.1)
    + Math.cos(j * 0.27 - t * 1.7)
    + Math.sin((i + j) * 0.14 + t * 1.1)
    + k * 1.6 * Math.sin(hoverTime * 6 + i * 0.5 - j * 0.5);
  return ((Math.floor((n + 3.2) * 0.9) % count) + count) % count;
}

export function readGlyphStyle(root: HTMLElement) {
  const style = getComputedStyle(root);
  return {
    color: style.getPropertyValue("--palette-white").trim(),
    font: `400 ${CONFIG.fontSize}px ${style.getPropertyValue("--font-mono").trim()}`,
  };
}

export const isPaused = (hidden: boolean, focused: boolean, visible: boolean, disabled: boolean) =>
  hidden || !focused || !visible || disabled;

const LEVELS = 24;
const SIZE = CONFIG.cell;

export function createAtlas(color: string, font: string, dpr: number, glyphs: readonly string[] = CONFIG.glyphs, luminous = false) {
  const canvas = document.createElement("canvas");
  const tile = Math.round((luminous ? SIZE : CONFIG.fontSize) * dpr);
  canvas.width = tile * glyphs.length;
  canvas.height = tile * LEVELS;
  const context = canvas.getContext("2d")!;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.font = font;
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let level = 0; level < LEVELS; level++) {
    context.globalAlpha = CONFIG.baseAlpha + CONFIG.hoverAlpha * level / (LEVELS - 1);
    // Bake the halo into the sprite so each frame only blits changed cells.
    const lit = luminous && level > 0;
    context.shadowColor = lit ? "#78bcff" : "transparent";
    context.shadowBlur = lit ? 3 * dpr : 0;
    context.fillStyle = lit ? "#fff" : color;
    glyphs.forEach((glyph, index) => {
      const x = (index + 0.5) * tile / dpr, y = (level + 0.5) * tile / dpr;
      if (lit) {
        context.strokeStyle = "#e6f5ff";
        context.lineWidth = 0.65;
        context.strokeText(glyph, x, y);
      }
      context.fillText(glyph, x, y);
    });
  }
  return (target: CanvasRenderingContext2D, index: number, k: number, x: number, y: number) =>
    target.drawImage(canvas, index * tile, Math.round(k * (LEVELS - 1)) * tile, tile, tile,
      x - tile / dpr / 2, y - tile / dpr / 2, tile / dpr, tile / dpr);
}

// Move a single crest from above the first cell to beyond the last one.
export function trailLevel(x: number, y: number, width: number, height: number, progress: number) {
  const start = -width * 0.72 - 80;
  const front = start + progress * (height + 140 - start);
  const distance = y - x * 0.72 - 42 * Math.sin(x / 96 + progress * 3) - front;
  const spread = distance > 0 ? 9 : 28;
  return Math.round((LEVELS - 1) * Math.exp(-((distance / spread) ** 2)));
}

type Hover = { x: number; y: number; radius: number; strength: number; time: number };

export function paintGlyphs(
  ctx: CanvasRenderingContext2D,
  sprite: ReturnType<typeof createAtlas>,
  width: number,
  height: number,
  t: number,
  hover?: Hover,
  indices?: Uint8Array,
  mirror?: CanvasRenderingContext2D,
  glyphCount: number = CONFIG.glyphs.length,
  sweepProgress?: number,
) {
  const cols = Math.ceil(width / SIZE);
  const rows = Math.ceil(height / SIZE);
  const reach = hover ? hover.radius * Math.sqrt(-Math.log(0.01) / 2.2) : 0;
  const fromCol = hover ? Math.max(0, Math.floor((hover.x - reach) / SIZE)) : 0;
  const fromRow = hover ? Math.max(0, Math.floor((hover.y - reach) / SIZE)) : 0;
  const toCol = hover ? Math.min(cols, Math.ceil((hover.x + reach) / SIZE)) : cols;
  const toRow = hover ? Math.min(rows, Math.ceil((hover.y + reach) / SIZE)) : rows;
  const cells: { i: number; j: number; x: number; y: number; k: number }[] = [];
  for (let j = fromRow; j <= toRow; j++) {
    for (let i = fromCol; i <= toCol; i++) {
      const x = i * SIZE;
      const y = j * SIZE;
      if (!hover) {
        const index = glyphIndex(i, j, t, 0, t, glyphCount);
        const level = sweepProgress === undefined ? 0 : trailLevel(x, y, width, height, sweepProgress);
        const brightness = level / (LEVELS - 1);
        const stamp = level * glyphCount + index;
        const offset = j * (cols + 1) + i;
        if (indices) {
          if (indices[offset] === stamp) continue;
          if (indices[offset] !== 255) {
            ctx.clearRect(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
            mirror?.clearRect(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
          }
          indices[offset] = stamp;
        }
        sprite(ctx, index, brightness, x, y);
        if (mirror) sprite(mirror, index, brightness, x, y);
        continue;
      }
      const dx = x - hover.x;
      const dy = y - hover.y;
      const distanceSquared = dx * dx + dy * dy;
      const k = influence(distanceSquared, hover.radius) * hover.strength;
      if (k < 0.01) continue;
      const push = CONFIG.push * k / (Math.sqrt(distanceSquared) || 1);
      ctx.clearRect(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
      cells.push({ i, j, k, x: x + dx * push, y: y + dy * push });
    }
  }
  for (const { i, j, k, x, y } of cells) sprite(ctx, glyphIndex(i, j, t, k, hover?.time, glyphCount), k, x, y);
}
