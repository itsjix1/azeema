// Runs the app in development mode, and an installed Chrome, for the tests.
// Only one test file can use it at a time.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const projectDir = fileURLToPath(new URL("..", import.meta.url));

/** @returns the port */
const listen = (server) =>
  new Promise((resolve) => server.listen(0, () => resolve(server.address().port)));

/**
 * `supabase` is a server that imitates Supabase, not started yet. `onRequest`
 * is called with each request to the app.
 */
export async function startApp({ supabase, onRequest, chromeArgs = [] }) {
  // These take precedence over .env.local, so no real project is contacted.
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://localhost:${await listen(supabase)}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";
  process.env.TEST_PAGES = "1";
  process.env.NODE_ENV = "development";
  const { default: next } = await import("next");
  let handle;
  const appServer = createServer((request, response) => {
    onRequest?.(request);
    handle(request, response);
  });
  const port = await listen(appServer);
  const app = next({ dev: true, dir: projectDir, port, httpServer: appServer });
  await app.prepare();
  handle = app.getRequestHandler();

  const browser = await puppeteer.launch({ channel: "chrome", headless: true, args: chromeArgs });

  return {
    appUrl: `http://localhost:${port}`,
    browser,
    async close() {
      await browser.close();
      await app.close();
      for (const server of [appServer, supabase]) {
        server.closeAllConnections();
        server.close();
      }
    },
  };
}
