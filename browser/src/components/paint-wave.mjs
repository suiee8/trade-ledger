// Project successive depth slices of a folded surface. Paint once at display
// resolution and move the composite in CSS, rather than redrawing on every frame.
/** @param {HTMLCanvasElement} canvas */
export function paint(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return;
  const scale = Math.min(2, devicePixelRatio, 3000 / width);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  // The parser can already have painted this canvas before React attaches.
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  ctx.scale(scale, scale);
  let seed = 17491;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const { sin, cos, exp } = Math;
  const phone = width < 750;
  const ridge = (x, z) => {
    const u = phone ? 0.46 + x * 0.63 : x;
    const summit = exp(
      -(((u - 0.805 + 0.21 * z + 0.03 * sin(z * 8)) / 0.133) ** 2),
    );
    const fold = sin(u * 9.5 - 4.2 * z + 0.6 * sin(u * 11 + z * 3));
    const y =
      0.59 +
      0.28 * z -
      0.43 * summit * (1 - 0.65 * z) +
      0.092 * fold +
      0.038 * cos(u * 16 + 4 * z) +
      0.028 * sin(u * 22 - z * 7);
    return phone ? 0.505 + 0.55 * y : y;
  };
  // Fine, irregular particles and occasional brighter specks above the crest.
  for (let i = 0; i < width * 4; i++) {
    const x = rand(),
      y = rand();
    const r = rand() ** 5 * 1.25 + 0.22;
    ctx.fillStyle = "rgba(183,210,255," + (0.12 + rand() ** 4 * 0.72) + ")";
    ctx.fillRect(x * width, y * height, r, r);
  }
  // A second, wider swell curls in from the opposite edge. It shares the
  // palette with the first but has a different wavelength and depth profile.
  const steps = Math.ceil(width / 6);
  for (let j = -30; j <= 180; j++) {
    const z = j / 180,
      y = (x) => height * ridge(x, z);
    const strength = j < 0 ? 0.16 * (1 + j / 30) : exp(-z * 2.6);
    const path = new Path2D();
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      path.lineTo(x * width, y(x));
    }
    if (j % 5 === 0 && j >= 0) {
      const curtain = new Path2D(path);
      curtain.lineTo(width, height);
      curtain.lineTo(0, height);
      curtain.closePath();
      ctx.fillStyle = "rgba(3,10,38,.079)";
      ctx.fill(curtain);
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.lineWidth = phone ? 1.35 : 2.6;
    ctx.globalAlpha = strength * 0.12;
    ctx.strokeStyle = "#1a52ff";
    ctx.stroke(path);
    ctx.lineWidth = 0.45 + rand() * 0.5;
    ctx.globalAlpha = strength * (0.09 + rand() * 0.34);
    ctx.strokeStyle = j % 7 === 0 ? "#b4deff" : "#457dff";
    ctx.stroke(path);
    const gap = 3.6 + z * 3;
    for (let i = 0; i < width / gap; i++) {
      const x = ((i + rand() * 0.55) * gap) / width;
      const radius = (0.35 + rand() ** 3 * 1.32) * (1 + 0.35 * z);
      const py = y(x) + (rand() - 0.5) * (j % 4 === 0 ? 28 : 2.5);
      ctx.globalAlpha = Math.min(1, (strength + 0.12) * (0.24 + rand() * 0.85));
      ctx.fillStyle = i % 5 === 0 ? "#adcfff" : "#5392ff";
      ctx.fillRect(x * width, py, radius, radius);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  const light = ctx.createLinearGradient(0, 0, width, 0);
  light.addColorStop(0, "#2764f6");
  light.addColorStop(0.34, "#0e257a");
  light.addColorStop(0.68, "#307bff");
  light.addColorStop(0.88, "#8abaff");
  light.addColorStop(1, "#2559ed");
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = light;
  for (let i = 0; i < 97; i++) {
    const t = i / 96;
    ctx.beginPath();
    for (let k = 0; k <= steps; k++) {
      const x = k / steps;
      const y =
        0.585 +
        0.16 * sin(6.7 * x - 1.95 + t * 1.2) +
        0.045 * sin(17 * x - 1.35 * t) +
        0.15 * t +
        0.14 * sin(11 * x - 2.4 * t + 0.65);
      ctx.lineTo(x * width, (phone ? 0.47 + 0.5 * y : y) * height);
    }
    ctx.lineWidth = i % 5 === 0 ? 1 : 0.6;
    ctx.globalAlpha = (0.06 + rand() * 0.23) * (1 - t);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // A satin fold passes in front of the luminous ridge and recedes into the base.
  const silk = ctx.createLinearGradient(0, 0, 0, height);
  silk.addColorStop(0, "#232326");
  silk.addColorStop(phone ? 0.65 : 0.42, "#232326");
  silk.addColorStop(phone ? 0.88 : 0.8, "#151517");
  silk.addColorStop(1, "#15151700");
  const rim = ctx.createLinearGradient(0, 0, width, 0);
  rim.addColorStop(0, "#15151700");
  rim.addColorStop(phone ? 0.58 : 0.76, "#858ea4");
  rim.addColorStop(phone ? 0.75 : 0.87, "#c5d9ff");
  rim.addColorStop(1, "#898b94");
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    ctx.beginPath();
    if (phone) {
      ctx.moveTo(0, 0.72 * height);
      ctx.bezierCurveTo(
        width * 0.46, height * (1.04 + t * 0.1),
        width * 0.72, height * (0.64 + t * 0.23),
        width, height * (0.65 + t * 0.07),
      );
    } else {
      ctx.moveTo(0, 0.83 * height);
      ctx.bezierCurveTo(
        width * 0.6, height * (0.39 + t * 0.19),
        width * 0.57, height * (1.08 + t * 0.21),
        width, height * (0.29 + t * 0.13),
      );
    }
    ctx.lineWidth = i === 0 ? 1 : 0.55;
    ctx.globalAlpha = i === 0 ? 0.65 : 0.24 * (1 - t) ** 2;
    ctx.strokeStyle = rim;
    ctx.stroke();
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fillStyle = silk;
    ctx.globalAlpha = 0.079;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
