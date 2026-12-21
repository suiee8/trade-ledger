// Generate the public, empty journal at build time. No runtime server or private trade data.
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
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

// Start decoding while the remaining CSS and markup are still arriving.
const faces = [];
css = css.replace(/@font-face\{[^}]*data:font[^}]*\}/g, face => {
  faces.push(face.replace("font-display:swap", "font-display:block"));
  return "";
});
if (faces.length !== 4) throw Error("Missing landing fonts");
const decode = "for(const face of document.fonts)face.load().catch(()=>{})";

// Paint as soon as the canvas is parsed, before the rest of the HTML arrives.
// Only the exact bootstrap scripts are permitted by the production policy.
const wave = `(${paint.toString()})(document.currentScript.previousElementSibling);document.currentScript.remove()`;
const config = await readFile("vercel.json", "utf8");
for (const script of [decode, wave]) {
  const hash = "sha256-" + createHash("sha256").update(script).digest("base64");
  if (!config.includes(`'${hash}'`))
    throw Error(`Update the bootstrap script hash in vercel.json to '${hash}'`);
}

const markup = renderToString(createElement(App));
const canvas = '<div class="tidal-field" aria-hidden="true"><canvas></canvas>';
if (!markup.includes(canvas)) throw Error("Missing landing wave");
// Remove the bootstrap tag after painting to leave the original React tree intact.
const page = markup.replace(canvas, () => `${canvas}<script>${wave}</script>`);
await writeFile(
  file,
  template
    .replace(stylesheet[0], () => `<style>${faces.join("")}</style><script>${decode}</script><style>${css}</style>`)
    .replace(root, () => `<div id="root">${page}</div>`),
);

// Ship the copyright notices with the Vercel build, including self-hosted fonts.
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const notices = [await readFile("LICENSE", "utf8")];
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev) continue;
  const files = await readdir(path);
  const license = files.find(name => /^licen[sc]e(\.(md|txt))?$/i.test(name));
  if (!license) throw Error(`Missing license for ${path}`);
  notices.push(`${path.split("node_modules/").pop()} ${pkg.version}\n\n` +
    await readFile(`${path}/${license}`, "utf8"));
}
await writeFile("dist/licenses.txt", notices.join("\n\n"));
