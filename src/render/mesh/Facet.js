// ===== src/render/mesh/Facet.js =====
// Tier 0 (close-up) look for the beasts built from smooth lofts and spheres
// (hound, chargob, tuskbeast): the same model, built at a mid ring count, with
// its hide cut into flat facets - the chiselled style of the BlockyHead heads
// and the tier 0 horse head. Vertex colours are kept per facet corner.
//
// The faceted copy of a geometry is made once and shared (WeakMap on the
// source, which is itself a cached geometry).
const _faceted = new WeakMap();

export function facetedGeometry(geometry) {
  let g = _faceted.get(geometry);
  if (!g) {
    g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    _faceted.set(geometry, g);
  }
  return g;
}

// Facets every mesh under `root` (eyes too: they read as cut glass).
export function facetModel(root) {
  root.traverse((o) => {
    if (o.isMesh && o.geometry) o.geometry = facetedGeometry(o.geometry);
  });
  return root;
}
