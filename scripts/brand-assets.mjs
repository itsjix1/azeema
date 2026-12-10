// Makes the images of the brand from public/icon.svg and the name and tagline
// in messages/. Needs Google Chrome and the internet, for the fonts.
// Run it again after changing any of them: node scripts/brand-assets.mjs
import { readFile, writeFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const write = (path, content) => writeFile(new URL(path, root), content);

const icon = await read("public/icon.svg");
const { ar, en } = Object.fromEntries(
  await Promise.all(
    ["ar", "en"].map(async (locale) => [
      locale,
      JSON.parse(await read(`messages/${locale}.json`)).Site,
    ]),
  ),
);

const toPng = (svg, size) =>
  sharp(Buffer.from(svg), { density: (72 * size) / 64 }).resize(size, size).png().toBuffer();

/** The background up to the edges, for systems that cut out a shape themselves. */
const fullBleed = (scale) =>
  icon
    .replace(' rx="14"', "")
    .replace(/(<rect[^>]*\/>)(.*)<\/svg>/s, (_, background, glyph) => {
      const move = `translate(32 32) scale(${scale}) translate(-32 -32)`;
      return `${background}<g transform="${move}">${glyph}</g></svg>`;
    });

/** An icon file that contains PNG images. */
function toIco(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

const icoImages = [];
for (const size of [16, 32, 48]) icoImages.push({ size, png: await toPng(icon, size) });
await write("public/favicon.ico", toIco(icoImages));
await write("public/apple-touch-icon.png", await toPng(fullBleed(0.9), 180));
// The safe zone is a circle with a radius of 40%: the glyph's corners have to be in it.
await write("public/icon-maskable.png", await toPng(fullBleed(0.8), 512));

const html = `<!doctype html>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=Fraunces:wght@700&family=IBM+Plex+Sans+Arabic:wght@400&display=block">
<style>
  body { margin: 0; width: 1200px; height: 630px; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 36px; background: #fbf5ee; color: #2b1a14;
    border-bottom: 24px solid #7a2e1f; box-sizing: border-box; text-align: center; }
  svg { width: 168px; }
  h1 { margin: 0; color: #7a2e1f; display: flex; align-items: center; gap: 48px; line-height: 1.2; }
  .ar { font: 700 100px Amiri } .en { font: 700 84px Fraunces }
  p { margin: 0; font: 400 38px/1.6 "IBM Plex Sans Arabic" }
</style>
${icon}
<h1 dir="rtl"><span class="ar">${ar.name}</span><span class="en">${en.name}</span></h1>
<div><p dir="rtl">${ar.tagline}</p><p>${en.tagline}</p></div>`;
const browser = await puppeteer.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630 });
await page.setContent(html, { waitUntil: "networkidle0" });
const fonts = ["700 84px Amiri", "700 84px Fraunces", '400 38px "IBM Plex Sans Arabic"'];
const areLoaded = await page.evaluate(async (fonts) => {
  await document.fonts.ready;
  return fonts.every((font) => document.fonts.check(font)) && document.fonts.size > 0;
}, fonts);
if (!areLoaded) throw new Error("The fonts could not be loaded");
const screenshot = await page.screenshot({ type: "png" });
await browser.close();
await write("public/og.png", await sharp(screenshot).png({ palette: true }).toBuffer());
