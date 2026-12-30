import * as T from "three";
import { poolWater } from "./objects.ts";

// Keep the yard and floor slabs intact. Trace the refracted sightline into a
// virtual tiled basin below the surface, including its four vertical walls.
const water = `
  vec2 p = poolPoint;
  float t = rippleTime;
  vec2 q = p + 0.055 * sin(p.yx * 7.0 + vec2(t,-t));
  vec2 slope = 0.028 * sin(q * vec2(11.,15.) + q.yx * 4. + t * vec2(1.7,-1.3))
             + 0.017 * sin(q.yx * 25. - q * 9. + t * 2.1)
             + 0.009 * sin(p * 48. + q.yx * 23. - t * 2.7);
  vec3 wave = normalize(vec3(slope.x,1.,slope.y));
  vec3 eye = normalize((vec4(vViewPosition,0.) * viewMatrix).xyz);
  vec3 ray = refract(-eye, wave, 0.75);
  vec2 run = ray.xz / max(0.1,-ray.y);
  vec2 sides = (poolHalf - sign(run)*p) / max(abs(run),vec2(0.0001));
  float bottom = 1.32;
  float depthHit = min(bottom,min(sides.x,sides.y));
  vec2 hit = p + run * depthHit;
  vec2 tile = hit;
  bool wallHit = depthHit < bottom;
  if(wallHit) tile = vec2(sides.x < sides.y ? hit.y : hit.x, depthHit);
  vec2 grid = tile * 10.;
  vec2 cell = abs(fract(grid)-0.5);
  vec2 aa = clamp(fwidth(grid),0.005,0.45);
  vec2 grout = smoothstep(0.47-aa,0.49+aa,cell);
  float variation = fract(sin(dot(floor(grid),vec2(13.17,79.2)))*4375.3);
  vec3 tint = mix(vec3(.14,.68,.65), vec3(.012,.31,.43), depthHit/bottom);
  tint *= .87 + .22*variation + .32*max(grout.x,grout.y);
  if(wallHit) tint *= .68;
  vec2 edge = poolHalf-abs(p);
  tint *= .58 + .42*smoothstep(0.,.17,min(edge.x,edge.y));

  // Crossing wave fronts focus sunlight in narrow, drifting bands.
  vec2 c = tile*17. + 1.4*sin(tile.yx*11. + t*.86) + .65*sin(tile*23.-t);
  float focus = sin(c.x+t) + sin(c.y-t*.73) + .54*sin(c.x+c.y+t);
  float line = 1.-smoothstep(.0,.24,abs(focus));
  float fade = 1.-smoothstep(.3,1.6,length(fwidth(c)));
  diffuseColor.rgb = tint * (1. + fade * (.65*line + .09*cos(focus*3.)));
  normal = normalize(mat3(viewMatrix)*wave);
`;

export class PoolMaterial extends T.MeshStandardMaterial {
  visibleThisFrame = false;
  override onBeforeRender() {
    this.visibleThisFrame = true;
  }
  readonly time = { value: 0 };
  constructor(width: number, length: number) {
    super({ color: "#39acba", roughness: 0.095 });
    this.name = "Pool water";
    this.onBeforeCompile = (shader) => {
      shader.uniforms.rippleTime = this.time;
      shader.uniforms.poolHalf = {
        value: new T.Vector2(width / 2, length / 2),
      };
      shader.vertexShader =
        "varying vec2 poolPoint; uniform vec2 poolHalf;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\npoolPoint = (uv - 0.5) * vec2(2.,-2.) * poolHalf;",
        );
      shader.fragmentShader =
        "varying vec2 poolPoint; uniform float rippleTime; uniform vec2 poolHalf;\n" +
        shader.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `{
          ${water}
        }`,
        );
    };
  }
}

export function addWater(
  house: T.Group,
  x: number,
  z: number,
  a: number,
  b: number,
  turn: number,
) {
  const w = a * poolWater.width,
    d = b * poolWater.depth;
  const [width, length] = turn % 2 ? [d, w] : [w, d];
  const geometry = new T.PlaneGeometry(width, length).rotateX(-Math.PI / 2);
  const mesh = new T.Mesh(geometry, new PoolMaterial(width, length));
  geometry.translate(x, poolWater.height, z);
  mesh.name = "Pool_surface";
  mesh.receiveShadow = true;
  mesh.userData.ownMaterial = true;
  house.add(mesh);
}
