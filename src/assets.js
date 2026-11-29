export function assetUrl(path) {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && chrome.runtime.getURL) return chrome.runtime.getURL(path);
  return new URL('../' + path, import.meta.url).href;
}
