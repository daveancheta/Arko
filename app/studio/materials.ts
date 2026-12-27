import * as T from "three";

export const randomSequence = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

function pattern(
  size: number,
  paint: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
) {
  const surface = document.createElement("canvas");
  surface.width = surface.height = size;
  const ctx = surface.getContext("2d")!;
  paint(ctx, randomSequence(1729));
  const map = new T.CanvasTexture(surface);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function floorboards(ctx: CanvasRenderingContext2D, rand: () => number) {
  // Offset joints, narrow bevels, long grain and occasional pin knots.
  for (let row = 0; row < 16; row++) {
    const y = row * 64;
    const offset = Math.floor(rand() * 512);
    for (let j = -1; j < 2; j++) {
      const x = offset + j * 512;
      const tone = 212 + Math.floor(37 * rand());
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, 512, 64);
      ctx.clip();
      ctx.fillStyle =
        "rgb(" + tone + "," + (tone - 4) + "," + (tone - 10) + ")";
      ctx.fillRect(x, y, 512, 64);
      for (let k = 0; k < 90; k++) {
        const z = y + rand() * 68 - 2;
        ctx.strokeStyle = rand() < 0.65 ? "#45260912" : "#ffffff42";
        ctx.lineWidth = 0.25 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(x, z);
        ctx.bezierCurveTo(
          x + 170,
          z + rand() * 7 - 3,
          x + 370,
          z + rand() * 7 - 3,
          x + 512,
          z + rand() * 4 - 2,
        );
        ctx.stroke();
      }
      if (rand() < 0.48) {
        ctx.beginPath();
        ctx.ellipse(
          x + rand() * 512,
          y + rand() * 64,
          5 + 5 * rand(),
          2,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = "#6a441c45";
        ctx.fill();
      }
      ctx.strokeStyle = "#3f290c99";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, y, 512, 64);
      ctx.restore();
    }
  }
}
function noise(ctx: CanvasRenderingContext2D, rand: () => number) {
  const n = ctx.canvas.width;
  const data = ctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = 226 + rand() * 29;
    data.data.set([v, v, v, 255], 4 * i);
  }
  ctx.putImageData(data, 0, 0);
}
function grass(ctx: CanvasRenderingContext2D, rand: () => number) {
  noise(ctx, rand);
  for (let i = 0; i < 64000; i++) {
    const x = rand() * 512,
      y = rand() * 512;
    ctx.strokeStyle = rand() < 0.52 ? "#344d2155" : "#ffffb772";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rand() * 5 - 2, y + rand() * 5);
    ctx.stroke();
  }
}
function concrete(ctx: CanvasRenderingContext2D, rand: () => number) {
  noise(ctx, rand);
  ctx.strokeStyle = "#43413b60";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) ctx.strokeRect(128 * i, 128 * j, 128, 128);
}

export type Surface =
  | "wood"
  | "stone"
  | "grain"
  | "grass"
  | "wall"
  | "glass"
  | "cloth"
  | "plain"
  | "lit";
export class Finishes {
  private maps = new Map<string, T.Texture>();
  private materials = new Map<string, T.MeshStandardMaterial>();
  private texture(key: Surface) {
    const saved = this.maps.get(key);
    if (saved) return saved;
    const map =
      key === "wood" || key === "grain"
        ? pattern(1024, floorboards)
        : pattern(
            512,
            key === "grass" ? grass : key === "stone" ? concrete : noise,
          );
    this.maps.set(key, map);
    return map;
  }
  get(color: string, surface: Surface = "plain") {
    const key = surface + color;
    const saved = this.materials.get(key);
    if (saved) return saved;
    const mapped = !["glass", "plain", "lit"].includes(surface);
    const m = new T.MeshStandardMaterial({
      color,
      roughness: surface === "glass" ? 0.13 : surface === "wood" ? 0.68 : 0.87,
      map: mapped ? this.texture(surface) : null,
      transparent: surface === "glass",
      opacity: surface === "glass" ? 0.38 : 1,
      depthWrite: surface !== "glass",
      emissive: surface === "lit" ? color : 0,
      emissiveIntensity: 1.2,
    });
    this.materials.set(key, m);
    return m;
  }
  dispose() {
    for (const m of this.materials.values()) m.dispose();
    for (const t of this.maps.values()) t.dispose();
  }
}

// Map all pieces of a slab in world space to keep grain aligned through doorways.
export function projectUV(
  geometry: T.BufferGeometry,
  scale: number,
  vertical = false,
) {
  const p = geometry.getAttribute("position"),
    n = geometry.getAttribute("normal"),
    uv = geometry.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > 0.5;
    const a = side ? p.getZ(i) : p.getX(i),
      b = Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, (vertical ? b : a) / scale, (vertical ? a : b) / scale);
  }
  return geometry;
}
