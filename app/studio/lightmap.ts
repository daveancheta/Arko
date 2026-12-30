import * as T from "three";
import type { bakeLighting, daylight } from "./lighting";

// UV0 and UV1 already carry surface textures and contact shadows. Project the
// light field on UV2 so lighting never rescales the wood or wall finishes.
export function roomLighting(
  house: T.Group,
  width: number,
  depth: number,
  field: ReturnType<typeof bakeLighting>,
) {
  const { cols, rows, scale, left, back, sky, warm, lamps } = field;
  const pixels = new Uint8Array(cols * rows * 4);
  const map = new T.DataTexture(pixels, cols, rows);
  map.channel = 2;
  map.magFilter = map.minFilter = T.LinearFilter;
  const copies = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
  let attached = false;
  for (const mesh of house.children) {
    if (
      !(mesh instanceof T.Mesh) ||
      !(mesh.material instanceof T.MeshStandardMaterial)
    )
      continue;
    const original = mesh.material;
    if (
      original.transparent ||
      original.name === "lit" ||
      original.name === "outdoorLit"
    )
      continue;
    if (!attached) {
      mesh.geometry.addEventListener("dispose", () => map.dispose());
      attached = true;
    }
    // Preserve the AO texture and disposal listener on existing per-mesh
    // materials. Other palette entries must remain shared with the garden.
    if (!mesh.userData.ownMaterial) {
      if (!copies.has(original)) {
        copies.set(original, original.clone());
        mesh.userData.ownMaterial = true;
      }
      mesh.material = copies.get(original)!;
    }
    mesh.material.lightMap = map;
    mesh.material.lightMapIntensity = 3;
    const { position, normal } = mesh.geometry.attributes;
    const uv = new Float32Array(position.count * 2);
    // Sample just in front of each wall, on the side facing the room.
    const offset = mesh.name === "Walls" ? Math.min(0.2, 1.4 / scale) : 0;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) + width / 2 + normal.getX(i) * offset;
      const z = position.getZ(i) + depth / 2 + normal.getZ(i) * offset;
      uv[2 * i] = ((x - left) * scale + 1) / cols;
      uv[2 * i + 1] = ((z - back) * scale + 1) / rows;
    }
    mesh.geometry.setAttribute("uv2", new T.BufferAttribute(uv, 2));
  }
  // Soft saturation prevents large banks of adjacent windows blowing out.
  for (let i = 0; i < sky.length; i++) {
    sky[i] = 1 - Math.exp(-0.62 * sky[i]);
    warm[i] = 1 - Math.exp(-0.84 * warm[i]);
  }
  let previous = "";
  function update({ day, golden, lampPower }: ReturnType<typeof daylight>) {
    const key = [day, golden, lampPower].join();
    if (previous === key) return;
    previous = key;
    const cool = new T.Color(0xcce4ff).lerp(new T.Color(0xffc28c), golden);
    const strength = 0.055 + day * (0.66 - 0.35 * golden);
    for (let i = 0; i < sky.length; i++) {
      const a = sky[i] * strength;
      const b = warm[i] * lampPower * (0.85 - day * 0.54);
      pixels[4 * i] = Math.min(255, 255 * (cool.r * a + b));
      pixels[4 * i + 1] = Math.min(255, 255 * (cool.g * a + 0.6 * b));
      pixels[4 * i + 2] = Math.min(255, 255 * (cool.b * a + 0.3 * b));
      pixels[4 * i + 3] = 255;
    }
    map.needsUpdate = true;
  }
  return { lamps, update };
}
