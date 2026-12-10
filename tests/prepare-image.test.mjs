// Proves that no metadata, above all no GPS position, survives prepareImage().
// Canvas encoding is the browser's work, so this runs in an installed Chrome.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { after, before, test } from "node:test";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const source = new URL("../src/lib/vendor-images/prepare-image.ts", import.meta.url);
const exif = {
  IFD0: { Make: "SecretMake", Model: "SecretModel" },
  IFD3: {
    GPSLatitudeRef: "N",
    GPSLatitude: "31/1 3/1 2857/100",
    GPSLongitudeRef: "E",
    GPSLongitude: "46/1 15/1 2628/100",
  },
};
const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="31,3.4762N"/></rdf:RDF></x:xmpmeta>`;

let browser;
let page;

before(async () => {
  browser = await puppeteer.launch({ channel: "chrome", headless: true });
  page = await browser.newPage();
  const code = stripTypeScriptTypes(await readFile(source, "utf8"));
  await page.evaluate(async (code) => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    window.prepareImage = (await import(url)).prepareImage;
    window.originalToBlob = HTMLCanvasElement.prototype.toBlob;
  }, code);
});

after(() => browser?.close());

/** Runs prepareImage in the page. `webp: false` imitates Safari, which encodes PNG instead. */
async function prepare(buffer, { type = "image/jpeg", webp = true, padding = 0 } = {}) {
  const result = await page.evaluate(
    async (base64, type, webp, padding) => {
      HTMLCanvasElement.prototype.toBlob = webp
        ? window.originalToBlob
        : function (callback, type, quality) {
            const actual = type === "image/webp" ? "image/png" : type;
            window.originalToBlob.call(this, callback, actual, quality);
          };
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const file = new Blob([bytes, new Uint8Array(padding)], { type });
      try {
        const { blob, ...rest } = await window.prepareImage(file);
        const output = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (const byte of output) binary += String.fromCharCode(byte);
        return { ...rest, type: blob.type, base64: btoa(binary) };
      } catch (error) {
        return { error: error.key ?? String(error) };
      }
    },
    buffer.toString("base64"),
    type,
    webp,
    padding,
  );
  return result.error ? result : { ...result, buffer: Buffer.from(result.base64, "base64") };
}

function webpChunks(buffer) {
  assert.equal(buffer.toString("latin1", 0, 4) + buffer.toString("latin1", 8, 12), "RIFFWEBP");
  const chunks = [];
  let offset = 12;
  while (offset < buffer.length) {
    chunks.push(buffer.toString("latin1", offset, offset + 4));
    const size = buffer.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  assert.equal(offset, buffer.length, "nothing follows the image");
  return chunks;
}

/** The markers before the pixel data, apart from pixel density (JFIF) and colour profile. */
function jpegMetadataMarkers(buffer) {
  assert.equal(buffer.readUInt16BE(0), 0xffd8);
  assert.equal(buffer.readUInt16BE(buffer.length - 2), 0xffd9, "nothing follows the image");
  const markers = [];
  let offset = 2;
  while (buffer[offset + 1] !== 0xda) {
    const marker = buffer[offset + 1];
    const isAllowed = /^(JFIF|ICC_PROFILE)\0/.test(buffer.toString("latin1", offset + 4, offset + 16));
    if (((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) && !isAllowed) markers.push(marker);
    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  return markers;
}

async function assertNoMetadata(buffer) {
  const { format, exif, xmp, iptc } = await sharp(buffer).metadata();
  assert.deepEqual({ exif, xmp, iptc }, { exif: undefined, xmp: undefined, iptc: undefined });
  if (format === "webp") {
    for (const chunk of webpChunks(buffer)) assert.ok(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"].includes(chunk), chunk);
  } else {
    assert.deepEqual(jpegMetadataMarkers(buffer), []);
  }
  for (const text of ["Exif", "GPS", "SecretM", "xmpmeta"]) assert.ok(!buffer.includes(text), text);
}

function photo({ width = 400, height = 300, noise = false } = {}) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: "#a33",
      ...(noise && { noise: { type: "gaussian", mean: 128, sigma: 12 } }),
    },
  });
}

const withGps = (image) => image.withExif(exif).withXmp(xmp).withIccProfile("p3");

const inputs = {
  "image/jpeg": () => withGps(photo()).jpeg().toBuffer(),
  "image/webp": () => withGps(photo()).webp().toBuffer(),
  "image/png": () => withGps(photo()).png().toBuffer(),
};

for (const [type, create] of Object.entries(inputs)) {
  for (const webp of [true, false]) {
    test(`${type} with GPS: no metadata in the ${webp ? "WebP" : "JPEG fallback"}`, async () => {
      const input = await create();
      // The test is worth nothing unless the input really has a position.
      const before = await sharp(input).metadata();
      const gpsTag = Buffer.from([0x25, 0x88]); // the tag pointing to the GPS block
      assert.ok(before.exif.includes(gpsTag) || before.exif.includes(Buffer.from([0x88, 0x25])));
      assert.ok(before.exif.includes("SecretMake"));
      assert.ok(before.xmp.includes("GPSLatitude"));

      const output = await prepare(input, { type, webp });
      assert.equal(output.type, webp ? "image/webp" : "image/jpeg");
      assert.equal(output.extension, webp ? "webp" : "jpg");
      await assertNoMetadata(output.buffer);

      // The browser adds a colour profile of its own: the same for every image.
      assert.ok(before.icc);
      const plain = await prepare(await photo().png().toBuffer(), { type: "image/png", webp });
      const [profile, plainProfile] = await Promise.all(
        [output, plain].map(async ({ buffer }) => (await sharp(buffer).metadata()).icc),
      );
      assert.deepEqual(profile, plainProfile);
    });
  }
}

test("a rotated phone photo is turned upright", async () => {
  const input = await photo().withExif(exif).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const output = await prepare(input);
  const { width, height, orientation } = await sharp(output.buffer).metadata();
  assert.deepEqual([width, height, orientation], [300, 400, undefined]);
});

test("the longest side is at most 1600px, and small images are not enlarged", async () => {
  const sizes = [
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [400, 300, 400, 300],
  ];
  for (const [width, height, ...expected] of sizes) {
    const output = await prepare(await photo({ width, height }).jpeg().toBuffer());
    const result = await sharp(output.buffer).metadata();
    assert.deepEqual([result.width, result.height], expected);
  }
});

test("a detailed photo is brought down to about 300 KB", async () => {
  const input = await photo({ width: 4000, height: 3000, noise: true }).jpeg({ quality: 95 }).toBuffer();
  for (const webp of [true, false]) {
    const { buffer } = await prepare(input, { webp });
    assert.ok(buffer.length <= 330 * 1024, `${webp ? "WebP" : "JPEG"}: ${buffer.length} bytes`);
  }
});

test("transparency becomes white", async () => {
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  const input = await sharp({ create: { width: 10, height: 10, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  for (const webp of [true, false]) {
    const { buffer } = await prepare(input, { type: "image/png", webp });
    const { channels } = await sharp(buffer).stats();
    assert.ok(channels.slice(0, 3).every((channel) => channel.min > 250));
  }
});

test("errors", async () => {
  const gif = await photo().gif().toBuffer();
  assert.equal((await prepare(gif, { type: "image/gif" })).error, "wrongType");
  assert.equal((await prepare(Buffer.from("<svg/>"), { type: "image/svg+xml" })).error, "wrongType");
  assert.equal((await prepare(Buffer.from("not an image"))).error, "wrongType");
  const jpeg = await photo().jpeg().toBuffer();
  assert.equal((await prepare(jpeg, { padding: 31 * 1024 * 1024 })).error, "tooLarge");
  assert.equal((await prepare(jpeg, { type: "" })).extension, "webp");
});
