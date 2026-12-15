// Generate the public, empty journal at build time. No runtime server or private trade data.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./node_modules/.cache/ledger-render/main.js";
import { paint } from "./src/components/paint-wave.mjs";

const file = "dist/index.html";
const template = await readFile(file, "utf8");
const root = '<div id="root"></div>';
const stylesheet = template.match(
  /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/,
);
if (!template.includes(root) || !stylesheet)
  throw Error("Missing Vite app entry or stylesheet");

// Embed only the four faces visible on the landing page. Other screens keep
// their own cacheable font assets.
let css = await readFile("dist" + stylesheet[1], "utf8");
const fonts = css.matchAll(/url\((\/assets\/(?:dm-sans|source-serif-4|jetbrains-mono)[^)]*\.woff2)\)/g);
for (const [url, path] of fonts) {
  const bytes = await readFile("dist" + path);
  css = css.replace(url, () => `url(data:font/woff2;base64,${bytes.toString("base64")})`);
}

// Paint as soon as the canvas is parsed, before the rest of the HTML arrives.
// Only this exact script is permitted by the production policy.
const wave = `(${paint.toString()})(document.currentScript.previousElementSibling);document.currentScript.remove()`;
const hash = "sha256-" + createHash("sha256").update(wave).digest("base64");
const config = await readFile("vercel.json", "utf8");
if (!config.includes(`'${hash}'`))
  throw Error(`Update the wave script hash in vercel.json to '${hash}'`);

const markup = renderToString(createElement(App));
const canvas = '<div class="tidal-field" aria-hidden="true"><canvas></canvas>';
if (!markup.includes(canvas)) throw Error("Missing landing wave");
// Remove the bootstrap tag after painting to leave the original React tree intact.
const page = markup.replace(canvas, () => `${canvas}<script>${wave}</script>`);
await writeFile(
  file,
  template
    .replace(stylesheet[0], () => `<style>${css}</style>`)
    .replace(root, () => `<div id="root">${page}</div>`),
);
