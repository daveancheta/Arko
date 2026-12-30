import {
  BufferAttribute,
  type BufferGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

// One repeat spans 'scale' metres. Keep the building origin as the reference
// for flat faces so a cut at a doorway never resets the floor pattern.
export function projectUV(
  geometry: BufferGeometry,
  scale: number,
  vertical = false,
) {
  const p = geometry.getAttribute("position");
  let uv = geometry.getAttribute("uv");
  if (!uv) {
    uv = new BufferAttribute(new Float32Array(p.count * 2), 2);
    geometry.setAttribute("uv", uv);
  }
  function write(i: number, u: number, v: number) {
    uv.setXY(i, (vertical ? v : u) / scale, (vertical ? u : v) / scale);
  }

  const a = new Vector3(),
    b = new Vector3(),
    normal = new Vector3();
  const u = new Vector3(),
    v = new Vector3();
  function distance(i: number, j: number) {
    return a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, j));
  }

  // Three's round primitives have a split seam and indexed rows. Measure the
  // transformed mesh (including elliptical scaling) instead of assuming its
  // constructor radius is still correct. Average across rows to avoid shear.
  function rings(across: number, down: number) {
    across = Math.floor(across);
    down = Math.floor(down);
    const stride = across + 1;
    const arc = new Float32Array(stride);
    for (let x = 1; x <= across; x++) {
      let length = 0;
      for (let i = x; i <= down * stride + x; i += stride)
        length += distance(i - 1, i);
      arc[x] = arc[x - 1] + length / (down + 1);
    }
    let height = 0;
    for (let y = 0; y <= down; y++) {
      const row = y * stride;
      if (y) height += distance(row - stride, row);
      for (let x = 0; x <= across; x++) write(row + x, arc[x], height);
    }
  }

  // Use an orthonormal basis for the entire face. Choosing an axis per
  // vertex makes opposite corners of bevel triangles sample unrelated UVs.
  function basis() {
    const { x, y, z } = normal;
    if (Math.abs(y) >= Math.max(Math.abs(x), Math.abs(z))) {
      u.set(y, -x, 0).normalize();
      v.crossVectors(u, normal);
      if (u.x < 0) u.negate();
    } else {
      u.set(z, 0, -x).normalize();
      v.crossVectors(normal, u);
      if (Math.abs(x) > Math.abs(z) ? u.z < 0 : u.x < 0) u.negate();
    }
  }
  function project(i: number) {
    a.fromBufferAttribute(p, i);
    write(i, a.dot(u), a.dot(v));
  }

  const index = geometry.index;
  if (geometry.type === "RoundedBoxGeometry" && !index) {
    // Each side has an odd number of cells. Its central cell carries the
    // original face normal, even on a box with fully rounded edges.
    const normals = geometry.getAttribute("normal");
    for (const { start, count } of geometry.groups) {
      normal.fromBufferAttribute(normals, start + count / 2).normalize();
      basis();
      for (let i = start; i < start + count; i++) project(i);
    }
  } else if (geometry instanceof SphereGeometry) {
    const { widthSegments, heightSegments } = geometry.parameters;
    rings(Math.max(3, widthSegments), Math.max(2, heightSegments));
  } else if (geometry instanceof TorusGeometry) {
    const { tubularSegments, radialSegments } = geometry.parameters;
    rings(tubularSegments, radialSegments);
  } else {
    let first = 0;
    if (geometry instanceof CylinderGeometry) {
      const { radialSegments, heightSegments } = geometry.parameters;
      rings(radialSegments, heightSegments);
      first = geometry.groups[0].count; // The end caps are flat faces.
    }
    for (let i = first; i < (index?.count ?? p.count); i += 3) {
      const j = index?.getX(i) ?? i;
      const k = index?.getX(i + 1) ?? i + 1;
      const l = index?.getX(i + 2) ?? i + 2;
      a.fromBufferAttribute(p, j);
      b.fromBufferAttribute(p, k).sub(a);
      normal.fromBufferAttribute(p, l).sub(a).cross(b).normalize();
      basis();
      project(j);
      project(k);
      project(l);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}
