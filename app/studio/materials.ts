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

function plaster(ctx: CanvasRenderingContext2D, rand: () => number) {
  noise(ctx, rand);
  ctx.fillStyle = "#ffffffa0";
  ctx.fillRect(0, 0, 512, 512);
}

function weave(ctx: CanvasRenderingContext2D, rand: () => number) {
  noise(ctx, rand);
  for (let y = 0; y < 512; y += 4) {
    for (let x = 0; x < 512; x += 4) {
      const cross = (x + y) % 8 === 0;
      ctx.fillStyle = "#57493735";
      ctx.fillRect(x, y, cross ? 1 : 4, cross ? 4 : 1);
      ctx.fillStyle = "#ffffff90";
      ctx.fillRect(x + 1, y + 1, cross ? 2 : 3, cross ? 3 : 2);
    }
  }
}

function veneer(ctx: CanvasRenderingContext2D, rand: () => number) {
  noise(ctx, rand);
  for (let i = 0; i < 850; i++) {
    const y = rand() * 512;
    ctx.strokeStyle = rand() < 0.6 ? "#54281121" : "#ffffff85";
    ctx.lineWidth = 0.25 + rand() * 1.2;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 4) {
      const bend = Math.sin((x * Math.PI) / 256);
      ctx.lineTo(x, y + bend * (3 + 2 * Math.sin(y / 14)) + rand() * 0.6);
    }
    ctx.stroke();
  }
}

export type Surface =
  | "metal"
  | "ceramic"
  | "water"
  | "paint"
  | "foliage"
  | "wood"
  | "stone"
  | "grain"
  | "grass"
  | "wall"
  | "glass"
  | "cloth"
  | "plain"
  | "outdoorLit"
  | "lit";
export class Finishes {
  private maps = new Map<string, T.Texture>();
  private materials = new Map<string, T.MeshStandardMaterial>();
  private texture(key: Surface) {
    const saved = this.maps.get(key);
    if (saved) return saved;
    const map =
      key === "wood"
        ? pattern(1024, floorboards)
        : pattern(
            512,
            (
              {
                grass,
                foliage: grass,
                stone: concrete,
                grain: veneer,
                cloth: weave,
                wall: plaster,
              } as Partial<Record<Surface, typeof noise>>
            )[key] ?? noise,
          );
    this.maps.set(key, map);
    return map;
  }
  get(color: string, surface: Surface = "plain") {
    const key = surface + color;
    const saved = this.materials.get(key);
    if (saved) return saved;
    const mapped = [
      "wood",
      "grain",
      "stone",
      "cloth",
      "wall",
      "grass",
      "foliage",
    ].includes(surface);
    const map = mapped ? this.texture(surface) : null;
    const roughness: Partial<Record<Surface, number>> = {
      glass: 0.08,
      wood: 0.47,
      grain: 0.51,
      stone: 0.68,
      metal: 0.28,
      ceramic: 0.22,
      water: 0.12,
      paint: 0.24,
      cloth: 0.94,
    };
    const m = new T.MeshStandardMaterial({
      color,
      roughness: roughness[surface] ?? 0.82,
      metalness: surface === "metal" ? 0.78 : surface === "paint" ? 0.28 : 0,
      map,
      bumpMap: map,
      bumpScale:
        surface === "wall" ? 0.001 : surface === "cloth" ? 0.002 : 0.004,
      transparent: surface === "glass",
      opacity: surface === "glass" ? 0.38 : 1,
      depthWrite: surface !== "glass",
      emissive: surface === "lit" || surface === "outdoorLit" ? color : 0,
      emissiveIntensity: 1.2,
    });
    m.name = surface;
    this.materials.set(key, m);
    return m;
  }
  setLights(interior: number, exterior: number) {
    for (const m of this.materials.values()) {
      if (m.name === "lit") m.emissiveIntensity = 1.5 * interior;
      if (m.name === "outdoorLit") m.emissiveIntensity = 1.5 * exterior;
    }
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
