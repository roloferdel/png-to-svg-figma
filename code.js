// PNG to SVG — a Figma plugin by Pixeloper
// Copyright (C) 2026 Rolando Fernández
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 2 of the License, or
// (at your option) any later version. See the LICENSE file.

// code.js — runs in Figma's sandbox (no DOM). Only handles Figma API work.

figma.showUI(__html__, { width: 340, height: 560 });

// Remembers where the source layer was, so the result can be placed on top
// of it instead of dumped in the middle of the viewport.
let sourceInfo = null;

const MAX_TRACE_PX = 1800;   // matches the UI's own downscale cap

function firstImagePaint(node) {
  if (!('fills' in node)) return null;
  const fills = node.fills;
  if (!Array.isArray(fills)) return null;   // can be figma.mixed
  for (const f of fills) {
    if (f && f.type === 'IMAGE' && f.visible !== false && f.imageHash) return f;
  }
  return null;
}

// Reads the selected layer as PNG bytes.
// Preference order:
//   1) raw bytes of an image fill  -> original resolution, alpha intact
//   2) rendered export of the node -> works for ANY layer (vectors, frames...)
async function readSelection() {
  const sel = figma.currentPage.selection;
  if (sel.length !== 1) {
    return { ok: false, reason: sel.length === 0 ? 'none' : 'many' };
  }
  const node = sel[0];

  const paint = firstImagePaint(node);
  if (paint) {
    try {
      const img = figma.getImageByHash(paint.imageHash);
      const bytes = await img.getBytesAsync();
      return { ok: true, bytes: bytes, name: node.name, id: node.id, mode: 'fill' };
    } catch (e) {
      // fall through to export
    }
  }

  if (typeof node.exportAsync !== 'function') {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    const w = node.width || 1, h = node.height || 1;
    // Export near the trace resolution: enough detail, no giant buffers.
    let scale = MAX_TRACE_PX / Math.max(w, h);
    scale = Math.max(0.25, Math.min(4, scale));
    const bytes = await node.exportAsync({
      format: 'PNG',
      constraint: { type: 'SCALE', value: scale }
    });
    return { ok: true, bytes: bytes, name: node.name, id: node.id, mode: 'export' };
  } catch (e) {
    return { ok: false, reason: 'export-failed' };
  }
}

async function pushSelection() {
  const res = await readSelection();
  if (res.ok) {
    const node = await figma.getNodeByIdAsync(res.id);
    sourceInfo = node ? {
      id: res.id,
      x: node.x, y: node.y,
      w: node.width, h: node.height
    } : null;
    figma.ui.postMessage({
      type: 'selection-image',
      bytes: res.bytes,
      name: res.name,
      mode: res.mode
    });
  } else {
    sourceInfo = null;
    figma.ui.postMessage({ type: 'selection-empty', reason: res.reason });
  }
}

figma.on('selectionchange', function () { pushSelection(); });
pushSelection();   // also run once on open

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'request-selection') {
    await pushSelection();
    return;
  }

  if (msg.type === 'insert-svg') {
    try {
      const node = figma.createNodeFromSvg(msg.svg);
      if (msg.name) node.name = msg.name;

      let placed = false;

      // If the image came from a canvas layer, drop the vector right on top
      // of it at the same size so the swap is visually seamless.
      if (msg.fromSelection && sourceInfo) {
        const src = await figma.getNodeByIdAsync(sourceInfo.id);
        if (src && src.parent) {
          try {
            const idx = src.parent.children.indexOf(src);
            src.parent.insertChild(idx + 1, node);
          } catch (e) {
            src.parent.appendChild(node);
          }
          try {
            if (node.width && node.height) {
              node.resize(sourceInfo.w, sourceInfo.h);
            }
          } catch (e) { /* some nodes refuse resize */ }
          // In auto-layout parents x/y are managed by the layout engine.
          const parentAuto = src.parent.layoutMode &&
                             src.parent.layoutMode !== 'NONE';
          if (!parentAuto) {
            node.x = sourceInfo.x;
            node.y = sourceInfo.y;
          }
          placed = true;
        }
      }

      if (!placed) {
        node.x = Math.round(figma.viewport.center.x - node.width / 2);
        node.y = Math.round(figma.viewport.center.y - node.height / 2);
      }

      figma.currentPage.selection = [node];
      figma.viewport.scrollAndZoomIntoView([node]);

      figma.ui.postMessage({ type: 'done' });
      figma.notify(placed
        ? 'SVG placed over the original layer'
        : 'SVG inserted — now scales as a vector');
    } catch (e) {
      figma.ui.postMessage({ type: 'error', message: String(e) });
      figma.notify('Could not insert the SVG', { error: true });
    }
    return;
  }

  if (msg.type === 'close') {
    figma.closePlugin();
  }
};
