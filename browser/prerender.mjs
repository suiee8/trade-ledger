// Generate the public, empty journal at build time. No runtime server or trade data.
import { readFile, writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./node_modules/.cache/ledger-render/main.js";

const file = "dist/index.html";
const template = await readFile(file, "utf8");
const root = '<div id="root"></div>';
const stylesheet = template.match(
  /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/,
);
if (!template.includes(root) || !stylesheet)
  throw Error("Missing Vite app entry or stylesheet");
const css = await readFile("dist" + stylesheet[1], "utf8");
const markup = renderToString(createElement(App));
await writeFile(
  file,
  template
    .replace(stylesheet[0], () => `<style>${css}</style>`)
    .replace(root, () => `<div id="root">${markup}</div>`),
);
