// Renders .drawio files to SVG with draw.io's own viewer, in the headless browser build.mjs already runs, so the
// PDF shows exactly what the Draw.io extension shows. The viewer comes from the installed extension
// (hediet.vscode-drawio), or from DRAWIO_VIEWER (a path or URL to viewer-static.min.js), else from diagrams.net.

import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function viewerUrl() {
  if (process.env.DRAWIO_VIEWER) {
    return /^https?:/.test(process.env.DRAWIO_VIEWER) ? process.env.DRAWIO_VIEWER : pathToFileURL(process.env.DRAWIO_VIEWER).href
  }
  const extensions = path.join(homedir(), '.vscode', 'extensions')
  const found = existsSync(extensions) && readdirSync(extensions).filter((d) => d.startsWith('hediet.vscode-drawio-')).sort().at(-1)
  const local = found && path.join(extensions, found, 'drawio', 'src', 'main', 'webapp', 'js', 'viewer-static.min.js')
  return local && existsSync(local) ? pathToFileURL(local).href : 'https://viewer.diagrams.net/js/viewer-static.min.js'
}

// Runs in the page: every <diagram> of one .drawio file → an SVG string.
const IN_PAGE = `window.renderDrawio = (xml) => {
  const doc = mxUtils.parseXml(xml);
  return [...doc.documentElement.getElementsByTagName('diagram')].map((d) => {
    // Each page is decoded from a document of its own: the codec resolves ids document-wide, and every page
    // repeats the ids "0" and "1".
    const inline = d.getElementsByTagName('mxGraphModel')[0];
    const model = mxUtils.parseXml(inline ? mxUtils.getXml(inline) : Graph.decompress(mxUtils.getTextContent(d))).documentElement;
    const box = document.createElement('div');
    document.body.appendChild(box);
    const graph = new Graph(box);
    graph.resetViewOnRootChange = false;
    new mxCodec(model.ownerDocument).decode(model, graph.getModel());
    const svg = graph.getSvg('#ffffff', 1, 8, false, null, true);
    graph.destroy();
    box.remove();
    return { name: d.getAttribute('name'), svg: new XMLSerializer().serializeToString(svg) };
  });
};`

/** Opens a page with the viewer loaded; returns render(xml) → [{ name, svg }]. */
export async function drawioRenderer(browser, scratchDir) {
  const page = new URL('drawio-render.html', scratchDir)
  writeFileSync(page, `<!DOCTYPE html><html><head><meta charset="utf-8"><script src="${viewerUrl()}"></script><script>${IN_PAGE}</script></head><body></body></html>`)
  await browser.cdp('Page.navigate', { url: page.href })
  await browser.until("document.readyState === 'complete' && typeof window.Graph === 'function' && typeof window.renderDrawio === 'function'", 'the draw.io viewer to load', 30_000)
  return (xml) => browser.evaluate(`renderDrawio(${JSON.stringify(xml)})`)
}
