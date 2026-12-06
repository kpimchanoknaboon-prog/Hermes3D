// Every build stamps its own number (next.config.ts), added as ?v= to the
// scene and character files. A fresh build makes browsers (iPad Safari too)
// fetch the new files instead of their cached copies, no hard refresh needed.
const ASSET_VERSION = process.env.NEXT_PUBLIC_ASSET_VERSION ?? "dev";

export const withAssetVersion = (url: string): string =>
  `${url}${url.includes("?") ? "&" : "?"}v=${ASSET_VERSION}`;
