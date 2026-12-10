const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** Where the site is published, for links that have to be absolute. Server only. */
export const siteUrl =
  process.env.SITE_URL || (productionHost ? `https://${productionHost}` : "http://localhost:3000");
