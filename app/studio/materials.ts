import { projectUV } from "./mapping.ts";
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

export type Surface =
  | "concrete"
  | "quartz"
  | "tile"
  | "steel"
  | "metal"
  | "ceramic"
  | "water"
  | "automotive"
  | "paint"
  | "foliage"
  | "walnut"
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

// Side length of a full texture repeat, in metres. Roughness factors
// multiply the linear roughness map when the finish has one.
type Finish = {
  metres: number;
  roughness: number;
  scan?: string;
  normal?: number;
  metalness?: number;
};
const finishes: Record<Surface, Finish> = {
  wood: { metres: 2.4, scan: "oak", normal: 0.85, roughness: 0.95 },
  walnut: { metres: 4, scan: "walnut", normal: 1, roughness: 0.96 },
  grain: { metres: 0.5, scan: "veneer", normal: 0.67, roughness: 0.88 },
  tile: { metres: 3, scan: "tile", normal: 1, roughness: 0.86 },
  concrete: { metres: 2.5, scan: "concrete", normal: 0.62, roughness: 1 },
  stone: { metres: 2.5, scan: "concrete", normal: 0.44, roughness: 0.89 },
  wall: { metres: 1, scan: "plaster", normal: 0.26, roughness: 1 },
  automotive: { metres: 1, roughness: 0.22, metalness: 0.34 },
  paint: { metres: 1, scan: "plaster", normal: 0.055, roughness: 0.35 },
  quartz: { metres: 2.4, scan: "marble", roughness: 1 },
  steel: {
    metres: 0.32,
    scan: "steel",
    normal: 0.52,
    roughness: 0.49,
    metalness: 0.88,
  },
  metal: {
    metres: 0.32,
    scan: "steel",
    normal: 0.24,
    roughness: 0.41,
    metalness: 0.78,
  },
  glass: { metres: 1, scan: "plaster", roughness: 0.065 },
  ceramic: { metres: 1, roughness: 0.2 },
  water: { metres: 1, roughness: 0.12 },
  cloth: { metres: 0.48, roughness: 0.94 },
  grass: { metres: 3.8, roughness: 0.82 },
  foliage: { metres: 3.8, roughness: 0.82 },
  plain: { metres: 1, roughness: 0.82 },
  outdoorLit: { metres: 1, roughness: 0.82 },
  lit: { metres: 1, roughness: 0.82 },
};

export function surfaceUV(
  geometry: T.BufferGeometry,
  surface: Surface,
  vertical = false,
) {
  // The veneer and dark plank scans run up the image. The oak runs across.
  const upright = surface === "grain" || surface === "walnut";
  return projectUV(geometry, finishes[surface].metres, upright !== vertical);
}

type Channel = "color" | "normal" | "roughness";
export class Finishes {
  private maps = new Map<string, T.Texture>();
  private materials = new Map<string, T.MeshStandardMaterial>();
  private pending = new Set<Promise<void>>();
  private disposed = false;

  private readonly onReady?: () => void;
  readonly textured: boolean;

  constructor(onReady?: () => void, textured = true) {
    this.onReady = onReady;
    this.textured = textured;
  }

  // Hold a valid neutral pixel while the local files decode. Mutate the
  // shared texture in place so the per-storey AO materials update too.
  private texture(scan: string, channel: Channel) {
    const key = scan + "-" + channel;
    const saved = this.maps.get(key);
    if (saved) return saved;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = channel === "normal" ? "#8080ff" : "#ffffff";
    ctx.fillRect(0, 0, 1, 1);
    const map: T.Texture = new T.Texture(canvas);
    map.name = key;
    // Keep colour images compact in GLB. Preserve linear maps losslessly
    // on export to avoid introducing additional normal-map artifacts.
    if (channel === "color") map.userData.mimeType = "image/jpeg";
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    map.colorSpace = channel === "color" ? T.SRGBColorSpace : T.NoColorSpace;
    map.needsUpdate = true;
    this.maps.set(key, map);
    const image = new Image();
    image.src = "/materials/" + key + ".jpg";
    const task = image
      .decode()
      .then(() => {
        if (!this.disposed) {
          // WebGL allocates immutable storage on first use. Retire the pixel
          // before uploading a larger image, keeping material references valid.
          map.dispose();
          map.source = new T.TextureSource(image);
          map.needsUpdate = true;
        }
      })
      .catch(() => {
        console.warn("Using a neutral texture for", key);
      })
      .finally(() => {
        this.pending.delete(task);
        if (!this.disposed && !this.pending.size) this.onReady?.();
      });
    this.pending.add(task);
    return map;
  }
  get loading() {
    return this.pending.size > 0;
  }
  async ready() {
    while (this.pending.size) await Promise.all(this.pending);
  }
  get(color: string, surface: Surface = "plain") {
    const key = surface + color;
    const saved = this.materials.get(key);
    if (saved) return saved;
    const spec = finishes[surface];
    const scan = this.textured ? spec.scan : undefined;
    const glass = surface === "glass";
    let map: T.Texture | null = null;
    if (scan && !glass && surface !== "paint" && scan !== "steel")
      map = this.texture(scan, "color");
    else if (
      this.textured &&
      (surface === "cloth" || surface === "grass" || surface === "foliage")
    ) {
      const label = surface === "cloth" ? "cloth" : "grass";
      map =
        this.maps.get(label) ?? pattern(512, label === "cloth" ? weave : grass);
      this.maps.set(label, map);
    }
    const normalMap = scan && spec.normal ? this.texture(scan, "normal") : null;
    const roughnessMap = scan ? this.texture(scan, "roughness") : null;
    const parameters: T.MeshStandardMaterialParameters = {
      color: glass ? "#c2dade" : color,
      roughness: spec.roughness,
      metalness: spec.metalness ?? 0,
      map,
      normalMap,
      normalScale: new T.Vector2().setScalar(spec.normal ?? 1),
      roughnessMap,
      // G = roughness. Brushed metal stores white in B. All other finishes
      // have zero metalness. Sharing the sampler also keeps GLB maps shared.
      metalnessMap: roughnessMap,
      transparent: glass,
      opacity: glass ? 0.22 : 1,
      depthWrite: !glass,
      emissive: surface === "lit" || surface === "outdoorLit" ? color : 0,
      emissiveIntensity: 1.2,
    };
    const m = glass
      ? new T.MeshPhysicalMaterial({ ...parameters, ior: 1.52 })
      : new T.MeshStandardMaterial(parameters);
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
    this.disposed = true;
    for (const m of this.materials.values()) m.dispose();
    for (const t of this.maps.values()) t.dispose();
  }
}
