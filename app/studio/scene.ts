import * as T from "three";
import { PoolMaterial } from "./pool";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { buildHouse, release, type House, type Design } from "./build";
import { Finishes } from "./materials";
import {
  landscape,
  plantYard,
  clearSightLines,
  type Landscape,
} from "./garden";
import type { Position } from "./footprint";
import { faceConnection, floorRoutes, type Route } from "./routes";
import { daylight, defaultLighting, type LightSettings } from "./lighting";
import {
  doorAngle,
  eyeHeight,
  nearbyDoor,
  nearbyRoute,
  safeStart,
  slide,
  stride,
  swingDoor,
  type Door,
  type DoorAction,
  type Move,
  type Space,
} from "./walk";

export type View = "Exterior" | "Interior" | "Walk";
export type Options = LightSettings & { view: View; setting: Landscape };
export type FileKind = "OBJ" | "GLB" | "PNG";
export type Marker = Position & { heading: number };
export type { Move } from "./walk";
export type SceneApi = ReturnType<typeof createScene>;

function dome() {
  const material = new T.ShaderMaterial({
    uniforms: {
      horizon: { value: new T.Color() },
      zenith: { value: new T.Color() },
      sun: { value: new T.Vector3() },
      sunlight: { value: 1 },
      daylight: { value: 1 },
      sunset: { value: 0 },
      forest: { value: new T.Color() },
    },
    vertexShader: `
      varying vec3 v;
      void main(){v=position; gl_Position=(projectionMatrix * modelViewMatrix * vec4(position,1.0)).xyww;}
    `,
    fragmentShader: `
      varying vec3 v;
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sun;
      uniform float sunlight;
      uniform float daylight;
      uniform float sunset;
      uniform vec3 forest;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 f=fract(p),i=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 n=normalize(v);
        float amount=pow(clamp(n.y*1.8,0.,1.),0.57);
        float light=max(0.,dot(n,sun));
        vec3 sunColor=mix(vec3(1.,.88,.68),vec3(1.,.46,.16),sunset);
        vec3 sky=mix(horizon,zenith,amount)+sunlight*sunColor*(.45*pow(light,10.)+1.35*pow(light,470.)+7.*smoothstep(.99992,.99998,light));
        if(n.y>.04){
           vec2 st=n.xz/(n.y+.07)*vec2(.92,1.37);
           float density=noise(st)*.48+noise(st*2.16)*.25+noise(st*4.8)*.14+noise(st*10.7)*.08+noise(st*21.)*.05;
           float cloud=smoothstep(.48,.65,density)*smoothstep(.04,.15,n.y);
           vec3 edge=mix(vec3(1.),sunColor,sunset*.86);
           vec3 vapor=mix(horizon*.56,edge*(1.+.5*pow(light,8.)),smoothstep(.48,.75,density)*daylight);
           sky=mix(sky,vapor,cloud*(.28+.62*daylight));
           if(daylight<.25) {
             vec2 p=n.xz*240./(n.y+.25);
             float star=step(.9975,hash(floor(p)))*(1.-smoothstep(.0,.18,length(fract(p)-.5)));
             sky+=star*(1.-cloud)*(.25-daylight)*smoothstep(.1,.42,n.y);
           }
        }
        // Three distant ridge profiles wrap continuously around the dome.
        // Sample directions, so turning across north never reveals a seam.
        if(n.y>0. && n.y<.15){
          vec2 az=n.xz/length(n.xz);
          float edge=noise(az*130.)*.002+noise(az*407.)*.003;
          for(int i=0;i<3;i++) {
            float k=float(i);
            vec2 p=az*(3.+k*1.6)+k*31.7;
            float ridge=.041-.019*k+.034*noise(p)+.014*noise(p*2.7)+.009*noise(p*6.3)+.005*noise(p*19.)+edge;
            float mist=(.58-.23*k)+.11*smoothstep(0.,.032,ridge-n.y);
            vec3 color=mix(forest*(.68+noise(p*10.+n.y*120.)*.19),horizon,mist);
            sky=mix(sky,color,1.-smoothstep(ridge-.002,ridge+.002,n.y));
          }
        }
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        // Three applies ground fog after tone mapping. Meet the same
        // linear colour at the horizon at every exposure.
        gl_FragColor.rgb=mix(forest,gl_FragColor.rgb,smoothstep(0.,.027,n.y));
        #include <colorspace_fragment>
      }
    `,
    side: T.BackSide,
    depthWrite: false,
  });
  const sky = new T.Mesh(new T.SphereGeometry(850, 24, 16), material);
  // Let the opaque scene fill the depth buffer before shading the sky.
  sky.renderOrder = 100;
  return sky;
}

export function createScene(
  host: HTMLDivElement,
  onMarker: (m: Marker | null) => void,
  onDoor: (action: DoorAction) => void,
  onRoute: (route: Route | undefined) => void,
) {
  const scene = new T.Scene(),
    sky = dome();
  const camera = new T.PerspectiveCamera(40, 1, 0.025, 1200);
  let renderer: T.WebGLRenderer | SVGRenderer;
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
    });
    if (!context) throw new Error("WebGL 2 unavailable");
    renderer = new T.WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    scene.add(sky);
  } catch {
    renderer = new SVGRenderer();
  }
  const webgl = renderer instanceof T.WebGLRenderer;
  const palette = new Finishes(() => atmosphere(false), webgl);
  let reflections: T.WebGLRenderTarget | undefined;
  if (renderer instanceof T.WebGLRenderer) {
    renderer.toneMapping = T.NeutralToneMapping;
    const environment = new RoomEnvironment();
    const generator = new T.PMREMGenerator(renderer);
    reflections = generator.fromScene(environment, 0.03);
    scene.environment = reflections.texture;
    generator.dispose();
    environment.dispose();
  }
  const el = renderer.domElement;
  el.setAttribute("aria-label", "3D model. Drag to rotate the view.");
  el.setAttribute("tabindex", "0");
  host.append(el);
  const controls = new OrbitControls(camera, el);
  controls.maxPolarAngle = Math.PI * 0.493;
  controls.enablePan = true;
  controls.minDistance = 0.6;
  controls.maxDistance = 185;
  controls.zoomSpeed = 1.05;
  const sun = new T.DirectionalLight(0xfff3db, 2.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.015;
  sun.shadow.bias = -0.00022;
  sun.shadow.radius = 3.5;
  const fill = new T.HemisphereLight();
  const sconces = [
    new T.PointLight(0xffbf72, 0, 2.65),
    new T.PointLight(0xffbf72, 0, 2.65),
  ];
  const floorLights = [
    new T.PointLight(0xffd595, 0, 2.4),
    new T.PointLight(0xffd595, 0, 2.4),
  ];
  // A fixed light budget keeps larger furnished plans interactive.
  const pendants = Array.from({ length: 4 }, () => {
    const light = new T.SpotLight(0xffdfa9, 0, 4, 1.05, 0.72);
    scene.add(light, light.target);
    return light;
  });
  pendants[0].castShadow = true;
  pendants[0].shadow.mapSize.set(1024, 1024);
  pendants[0].shadow.camera.near = 0.08;
  pendants[0].shadow.normalBias = 0.006;
  pendants[0].shadow.radius = 3;
  scene.add(sun, sun.target, fill, ...sconces, ...floorLights);
  let model: House | undefined, design: Design | undefined;
  let view: View = "Exterior",
    setting: Landscape = "Neighborhood",
    lighting = defaultLighting;
  let garden: ReturnType<typeof landscape> | undefined,
    landKey = "";
  let yardLights: T.MeshBasicMaterial | undefined;
  let glassProbe: T.WebGLCubeRenderTarget | undefined;
  let reflectionKey = "";
  let probeTimer: number | undefined;
  let heading = 0,
    pitch = -0.13;
  let frame = 0,
    disposed = false,
    top = false;
  let look: { id: number; x: number; y: number; dragged: boolean } | null =
    null;
  const held = new Set<Move>();
  const taps = new Set<Move>();
  const velocity = { x: 0, z: 0 };
  let space: Space | undefined;
  let leaves: Door[] = [];
  let prompt: DoorAction = null;
  let routes: Route[] = [];
  let activeRoute: Route | undefined;
  let lastShadow = 0;
  let lastTick = 0;
  const surfaces: PoolMaterial[] = [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion.addEventListener("change", schedule);
  let rippleTimer = 0;
  function draw() {
    if (disposed) return;
    if (garden && model)
      clearSightLines(
        garden,
        model.plot ?? model.site,
        camera.position,
        view === "Walk",
      );
    sky.position.copy(camera.position);
    if (scene.fog instanceof T.Fog && model) {
      const site = model.plot ?? model.site;
      const span = Math.max(site.right - site.left, site.front - site.back);
      // Fog starts behind the model, regardless of aspect ratio and dolly distance.
      scene.fog.near =
        (view === "Walk" ? 4 : camera.position.distanceTo(controls.target)) +
        0.28 * span;
      scene.fog.far = scene.fog.near + 45;
    }
    const animate = surfaces.length && !reducedMotion.matches;
    if (animate) {
      const seconds = performance.now() / 1000;
      for (const surface of surfaces) surface.time.value = seconds;
    }
    renderer.render(scene, camera);
    // The regular interaction loop stays on demand. Only visible water
    // requests another frame when the camera is stationary.
    window.clearTimeout(rippleTimer);
    if (animate && surfaces.some((surface) => surface.visibleThisFrame)) {
      rippleTimer = window.setTimeout(schedule, 30);
    }
    for (const surface of surfaces) surface.visibleThisFrame = false;
  }
  function tick(time: number) {
    frame = 0;
    if (view === "Walk" && model && space) {
      // A slow frame can finish a hinge swing (it samples the whole arc).
      // Cap walking separately to avoid jumping forward after a long stall.
      const elapsed = Math.max(0, (time - lastTick) / 1000);
      const dt = Math.min(0.12, elapsed);
      lastTick = time;
      let moving = false;
      let changed = false;
      for (const { door, pivot } of model.hinges) {
        if (door.progress === Number(door.open)) continue;
        if (swingDoor(door, camera.position, elapsed)) {
          pivot.rotation.y = doorAngle(door);
          changed = true;
        }
        if (!door.paused && door.progress !== Number(door.open)) moving = true;
      }
      if (changed && (!moving || time - lastShadow > 80)) {
        lastShadow = time;
        if (renderer instanceof T.WebGLRenderer)
          renderer.shadowMap.needsUpdate = true;
      }
      // The browser's frame timestamp can precede a keydown. Keep the tap
      // queued until we have time to integrate at least one movement step.
      if (dt > 0 && (held.size || taps.size || velocity.x || velocity.z)) {
        for (const key of held) taps.delete(key);
        const input = taps.size ? new Set([...held, ...taps]) : held;
        const delta = stride(
          velocity,
          input,
          heading,
          taps.size ? Math.max(0.075, dt) : dt,
        );
        taps.clear();
        const { x, z } = camera.position;
        slide(space, leaves, camera.position, delta.x, delta.z);
        if (x !== camera.position.x || z !== camera.position.z) placeMarker();
      }
      if (moving || held.size || taps.size || velocity.x || velocity.z)
        schedule();
    }
    updatePrompt();
    draw();
  }
  function schedule() {
    if (!frame && !disposed) frame = requestAnimationFrame(tick);
  }
  function shadow() {
    if (renderer instanceof T.WebGLRenderer)
      renderer.shadowMap.needsUpdate = true;
    schedule();
  }
  controls.addEventListener("change", schedule);
  function placeMarker() {
    if (!model) return;
    camera.rotation.set(pitch, heading, 0, "YXZ");
    onMarker({
      x: (camera.position.x + model.width / 2) / model.unit,
      y: (camera.position.z + model.depth / 2) / model.unit,
      heading,
    });
  }
  function walkTo(near?: Position, facing?: number) {
    if (!model || !design || view !== "Walk" || !space) return;
    stop();
    if (facing !== undefined) heading = facing;
    const preferred = near ?? model.start();
    const half = near ? 0 : 0.5;
    const position = safeStart(space, leaves, {
      x: (preferred.x + half) * model.unit - model.width / 2,
      z: (preferred.y + half) * model.unit - model.depth / 2,
    });
    if (!position) {
      model.warnings.add("No clear walking space on this floor.");
      const [x, z, w, d] = space.bounds;
      camera.position.set(x + w / 2, eyeHeight(design.height), z + d / 2);
      space = undefined;
    } else
      camera.position.set(position.x, eyeHeight(design.height), position.z);
    placeMarker();
    schedule();
  }
  function move(key: Move, down: boolean) {
    if (view !== "Walk" || !space) return;
    if (down) {
      if (held.has(key)) return;
      if (!frame) lastTick = performance.now();
      held.add(key);
      taps.add(key);
    } else held.delete(key);
    schedule();
  }
  function activeDoor() {
    if (view === "Walk" && space)
      return nearbyDoor(space, leaves, camera.position, heading);
  }
  function updatePrompt() {
    const door = activeDoor();
    const route =
      space && !door
        ? nearbyRoute(space, leaves, routes, camera.position, heading)
        : undefined;
    if (activeRoute !== route) {
      activeRoute = route;
      onRoute(route);
    }
    const action = !door
      ? null
      : door.paused
        ? "Step back"
        : door.open
          ? "Close door"
          : "Open door";
    if (prompt !== action) {
      prompt = action;
      onDoor(action);
    }
  }
  function toggleDoor(door = activeDoor()) {
    if (!door) return;
    door.open = !door.open;
    door.paused = false;
    if (!frame) lastTick = performance.now();
    schedule();
  }
  function tapDoor(e: PointerEvent) {
    if (!model || !space) return;
    const rect = el.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      camera,
    );
    const [hit] = ray.intersectObject(model.doors, true);
    const door = model.hinges.find(
      ({ pivot }) => pivot === hit?.object.parent,
    )?.door;
    if (door && nearbyDoor(space, [door], camera.position, heading))
      toggleDoor(door);
  }
  const directions: Record<string, Move> = {
    ArrowUp: "forward",
    ArrowDown: "back",
    ArrowLeft: "left",
    ArrowRight: "right",
    w: "forward",
    s: "back",
    a: "left",
    d: "right",
  };
  function key(e: KeyboardEvent) {
    const input = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const dir = directions[input];
    if (e.type === "keyup") {
      if (dir) move(dir, false);
      return;
    }
    if (
      view !== "Walk" ||
      (!dir && input !== "e") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (
      (e.target instanceof HTMLElement &&
        e.target.closest("input,select,textarea,dialog")) ||
      document.querySelector("dialog[open]")
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (input === "e") toggleDoor();
    else move(dir, true);
  }
  function stop() {
    held.clear();
    taps.clear();
    velocity.x = velocity.z = 0;
    look = null;
  }
  function down(e: PointerEvent) {
    if (view !== "Walk" || look || e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false };
  }
  function turn(e: PointerEvent) {
    if (look?.id !== e.pointerId || view !== "Walk") return;
    if (!look.dragged && Math.hypot(e.clientX - look.x, e.clientY - look.y) < 4)
      return;
    look.dragged = true;
    heading -= (e.clientX - look.x) * 0.005;
    pitch = T.MathUtils.clamp(
      pitch - (e.clientY - look.y) * 0.004,
      -1.25,
      1.22,
    );
    look.x = e.clientX;
    look.y = e.clientY;
    placeMarker();
    schedule();
  }
  function endLook(e: PointerEvent) {
    if (look?.id !== e.pointerId) return;
    if (!look.dragged && e.type === "pointerup") tapDoor(e);
    look = null;
  }
  host.addEventListener("pointerdown", down);
  host.addEventListener("pointermove", turn);
  host.addEventListener("pointerup", endLook);
  host.addEventListener("lostpointercapture", endLook);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", stop);

  function reset(overhead = false) {
    if (!model || !design) return;
    top = overhead;
    const site =
      view === "Interior" && model.hasWalls
        ? model.site
        : (model.plot ?? model.site);
    const width = site.right - site.left,
      depth = site.front - site.back;
    const mx = (site.left + site.right) / 2,
      mz = (site.back + site.front) / 2;
    const inside = view === "Interior" || overhead;
    controls.enabled = view !== "Walk";
    // Use a wider vertical lens on portrait devices instead of backing through a neighboring house.
    const tanV = Math.max(
      inside ? 0.32 : 0.37,
      (inside ? 0.335 : 0.41) / camera.aspect,
    );
    camera.fov =
      view === "Walk" ? 73 : T.MathUtils.radToDeg(2 * Math.atan(tanV));
    camera.updateProjectionMatrix();
    stop();
    if (view === "Walk") {
      heading = 0;
      pitch = -0.14;
      walkTo();
      return;
    }
    onMarker(null);
    const rise = inside
      ? 0
      : model.pitched
        ? Math.min(2.1, depth * 0.19) + 0.22
        : 0.5;
    const total = model.elevation + rise;
    controls.target.set(mx, total * 0.48, mz);
    const direction = overhead
      ? new T.Vector3(0, 1, 0.0001)
      : inside
        ? new T.Vector3(0.64, 2.25, 1).normalize()
        : model.plot
          ? new T.Vector3(0.38, 1.18, 1).normalize()
          : new T.Vector3(0.38, 0.238, 1).normalize();
    const rightAxis = new T.Vector3()
      .crossVectors(camera.up, direction)
      .normalize();
    const up = new T.Vector3().crossVectors(direction, rightAxis).normalize();
    const horizontal = tanV * camera.aspect * (inside ? 0.86 : 0.84);
    const vertical = tanV * (inside ? 0.78 : 0.72);
    let distance = 1;
    for (const x of [-1, 1])
      for (const y of [0, 1])
        for (const z of [-1, 1]) {
          const v = new T.Vector3(
            x * (width * 0.5 + (inside ? 0 : 0.45)),
            y * total - total * 0.48,
            z * (depth * 0.5 + (inside ? 0 : 0.45)),
          );
          const d = v.dot(direction);
          distance = Math.max(
            distance,
            d + Math.abs(v.dot(rightAxis)) / horizontal,
            d + Math.abs(v.dot(up)) / vertical,
          );
        }
    controls.maxDistance = Math.max(120, distance * 2.2);
    camera.far = Math.max(1200, controls.maxDistance + width + depth);
    camera.updateProjectionMatrix();
    camera.position.copy(controls.target).addScaledVector(direction, distance);
    controls.update();
    schedule();
  }
  function atmosphere(refreshShadows: boolean) {
    if (!model || !design) return;
    const seeSky = setting !== "Studio" && webgl;
    const site = model.plot ?? model.site,
      hasWalls = model.hasWalls || !!model.plot;
    const mx = (site.left + site.right) / 2,
      mz = (site.front + site.back) / 2;
    const span = Math.max(site.right - site.left, site.front - site.back, 10);
    const inside = view === "Interior";
    const light = daylight(lighting);
    const { day, direct, golden, direction, automatic, lampPower } = light;
    const skyColors = sky.material.uniforms;
    const haze = skyColors.horizon.value
      .set(0x44577c)
      .lerp(new T.Color(0xd7e9f3), day)
      .lerp(new T.Color(0xffbc8a), golden);
    skyColors.zenith.value
      .set(0x132345)
      .lerp(new T.Color(0x418acf), day)
      .lerp(new T.Color(0x616298), golden);
    skyColors.sun.value.set(...direction);
    skyColors.sunlight.value = direct;
    skyColors.daylight.value = day;
    skyColors.sunset.value = golden;
    const forest = skyColors.forest.value
      .set(0x162336)
      .lerp(new T.Color(0x668675), day)
      .lerp(new T.Color(0x685d5a), golden * 0.8);
    sky.visible = seeSky;
    scene.background = seeSky ? haze : new T.Color(0xefefe9);
    scene.fog = seeSky
      ? new T.Fog(forest, span * 0.65 + 10, span * 1.5 + 52)
      : null;
    // Place the sun relative to the building. At night a faint cool key
    // replaces the sun, using the same directional shadow map.
    const night = 1 - Math.min(1, day * 2);
    sun.color
      .set(0xfff1da)
      .lerp(new T.Color(0xffaa62), golden)
      .lerp(new T.Color(0x92baff), night);
    sun.intensity = direct * (2.85 - 0.35 * golden) + 0.26 * night;
    const targetY = model.elevation / 2;
    sun.target.position.set(mx, targetY, mz);
    sun.position
      .set(direction[0], Math.abs(direction[1]), direction[2])
      .multiplyScalar(span + model.elevation + 5)
      .add(sun.target.position);
    fill.color.set(0x91b8f9).lerp(new T.Color(0xe3efff), day);
    fill.groundColor.set(0x7b87b1).lerp(new T.Color(0xf1dbc4), day);
    fill.intensity = 0.23 + 0.5 * day - 0.15 * golden;
    scene.environmentIntensity = 0.06 + 0.15 * day;
    if (renderer instanceof T.WebGLRenderer) {
      // Compensate for the roof and for the eye adapting to lower ambient light.
      const base = view === "Walk" ? 1.24 : inside ? 1.04 - 0.2 * day : 1;
      renderer.toneMappingExposure =
        light.exposure * base * (1 + (1 - day) * 0.29);
    }
    for (const field of model.lighting) field.update(light);
    for (const lamp of [...pendants, ...floorLights]) lamp.intensity = 0;
    let spots = 0,
      points = 0;
    for (const source of model.lighting[0].lamps) {
      const x = source.x - model.width / 2,
        z = source.z - model.depth / 2;
      if (source.pendant && spots < pendants.length) {
        const lamp = pendants[spots++];
        lamp.position.set(x, source.y, z);
        lamp.target.position.set(x, 0, z);
        lamp.intensity = 2.1 * lampPower;
      } else if (source.kind === "Floor lamp" && points < floorLights.length) {
        const lamp = floorLights[points++];
        lamp.position.set(x, source.y, z);
        lamp.intensity = 0.85 * lampPower;
      }
    }
    for (let i = 0; i < 2; i++) {
      sconces[i].intensity = model.site.entry !== null ? automatic * 1.65 : 0;
      sconces[i].position.set(
        (model.site.entry ?? 0) + (i === 0 ? -0.92 : 0.92),
        1.5,
        model.site.front + 0.43,
      );
    }
    const pane = palette.get("#9cc2c8", "glass");
    const range =
      Math.hypot(span * 0.74, model.elevation / 2) +
      (view === "Exterior" ? 5 : 1.5);
    Object.assign(sun.shadow.camera, {
      left: -range,
      right: range,
      top: range,
      bottom: -range,
      far: (span + model.elevation + 5) * 2,
    });
    sun.shadow.camera.updateProjectionMatrix();
    model.covers.visible = !inside;
    const backdrop = hasWalls ? setting : "Studio";
    const nextKey = JSON.stringify([site, backdrop]);
    if (nextKey !== landKey) {
      if (garden) {
        scene.remove(garden);
        release(garden);
      }
      if (webgl) {
        garden = landscape(site, backdrop, palette);
        scene.add(garden);
      }
      landKey = nextKey;
    }
    // The active floor is viewed at local y=0. Keep the ground at grade.
    if (garden) garden.position.y = -model.floorElevation;
    if (garden?.pools) garden.pools.opacity = automatic * 0.66;
    if (yardLights) yardLights.opacity = automatic * 0.66;
    palette.setLights(lampPower, automatic);
    // Capture the actual sky and planting only when the surroundings change.
    // Keep the building out of its own window reflections.
    window.clearTimeout(probeTimer);
    if (
      renderer instanceof T.WebGLRenderer &&
      garden &&
      seeSky &&
      hasWalls &&
      !palette.loading
    ) {
      const key = [
        nextKey,
        lighting.time,
        lighting.rotation,
        model.floorElevation,
      ].join();
      if (key !== reflectionKey) {
        const capture = () => {
          if (
            disposed ||
            !garden ||
            !model ||
            !(renderer instanceof T.WebGLRenderer)
          )
            return;
          glassProbe ??= new T.WebGLCubeRenderTarget(128, {
            type: T.HalfFloatType,
          });
          const probe = new T.CubeCamera(0.1, 1200, glassProbe);
          probe.position.set(mx, 1.65, mz);
          sky.position.copy(probe.position);
          const hidden = [
            model.house,
            model.doors,
            model.covers,
            model.porch,
            model.context,
          ];
          const visibility = hidden.map((part) => part.visible);
          const obstacles = garden.children.map((part) => part.visible);
          try {
            hidden.forEach((part) => (part.visible = false));
            garden.children.forEach((part) => (part.visible = true));
            probe.update(renderer, scene);
            reflectionKey = key;
          } finally {
            hidden.forEach((part, i) => (part.visible = visibility[i]));
            garden.children.forEach((part, i) => (part.visible = obstacles[i]));
          }
          schedule();
        };
        // Rendering six faces on every slider event stalls integrated GPUs.
        if (glassProbe) probeTimer = window.setTimeout(capture, 180);
        else capture();
      }
    }
    const env = seeSky && hasWalls ? (glassProbe?.texture ?? null) : null;
    if (pane.envMap !== env) {
      pane.envMap = env;
      pane.needsUpdate = true;
    }
    pane.envMapIntensity = 1.65;
    for (const surface of surfaces) {
      if (surface.envMap !== env) {
        surface.envMap = env;
        surface.needsUpdate = true;
      }
      surface.envMapIntensity = 1.35;
    }
    if (refreshShadows) shadow();
    else schedule();
  }
  function update(next: Design, options: Options) {
    const fresh =
      !design ||
      next.plan.w !== design.plan.w ||
      next.plan.h !== design.plan.h ||
      next.plan.source !== design.plan.source;
    const adjust =
      fresh ||
      next.active !== design?.active ||
      next.others?.length !== design?.others?.length ||
      next.width !== design?.width ||
      !!next.plan.yard !== !!design?.plan.yard ||
      options.view !== view;
    const rebuild = design !== next || adjust;
    const refreshShadows =
      rebuild ||
      options.setting !== setting ||
      options.time !== lighting.time ||
      options.rotation !== lighting.rotation;
    view = options.view;
    setting = options.setting;
    lighting = options;
    if (rebuild) {
      if (model) {
        for (const root of [
          model.house,
          model.doors,
          model.covers,
          model.porch,
          model.context,
        ]) {
          scene.remove(root);
          release(root);
        }
      }
      model = buildHouse(next, palette, view === "Exterior");
      surfaces.length = 0;
      if (webgl)
        model.house.traverse((part) => {
          if (part instanceof T.Mesh && part.material instanceof PoolMaterial)
            surfaces.push(part.material);
        });
      yardLights = plantYard(model, palette);
      space = view === "Walk" ? model.navigation() : undefined;
      routes = space ? floorRoutes(next, model.blocked) : [];
      leaves = model.hinges.map(({ door }) => door);
      scene.add(
        model.house,
        model.doors,
        model.covers,
        model.porch,
        model.context,
      );
      design = next;
    }
    atmosphere(refreshShadows);
    if (adjust) reset();
    else if (rebuild && view === "Walk" && model)
      walkTo({
        x: (camera.position.x + model.width * 0.5) / model.unit,
        y: (camera.position.z + model.depth * 0.5) / model.unit,
      });
    return {
      hasWalls: model?.hasWalls,
      warning: model && [...model.warnings].join(" "),
      closed: model?.closed,
      pitched: model?.pitched,
      webgl,
    };
  }
  const resize = new ResizeObserver(() => {
    if (!host.clientHeight || !host.clientWidth) return;
    const previous = camera.aspect;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    if (view !== "Walk" && Math.abs(previous - camera.aspect) > 0.015)
      reset(top);
    schedule();
  });
  camera.aspect = host.clientWidth / host.clientHeight || 1;
  renderer.setSize(host.clientWidth, host.clientHeight);
  resize.observe(host);

  async function save(kind: FileKind) {
    if (kind !== "OBJ") await palette.ready();
    if (!model || disposed) throw Error("No model");
    let blob: Blob;
    if (kind === "PNG") {
      if (!(renderer instanceof T.WebGLRenderer))
        throw Error("Image export needs WebGL.");
      draw();
      blob = await new Promise<Blob>((resolve, reject) =>
        (el as HTMLCanvasElement).toBlob((b) =>
          b ? resolve(b) : reject(Error("Image export failed.")),
        ),
      );
    } else {
      const asset = new T.Group();
      for (const part of [
        model.house,
        model.doors,
        model.porch,
        ...(view === "Interior" ? [] : [model.covers]),
      ]) {
        const copy = part.clone();
        copy.visible = true;
        asset.add(copy);
      }
      asset.updateMatrixWorld(true);
      if (kind === "GLB") {
        const { GLTFExporter } =
          await import("three/addons/exporters/GLTFExporter.js");
        const buffer = await new GLTFExporter().parseAsync(asset, {
          binary: true,
        });
        blob = new Blob([buffer as ArrayBuffer], { type: "model/gltf-binary" });
      } else {
        const { OBJExporter } =
          await import("three/addons/exporters/OBJExporter.js");
        blob = new Blob([new OBJExporter().parse(asset)], {
          type: "text/plain",
        });
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Arko-" + view + "." + kind.toLowerCase();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return {
    update,
    webgl,
    reset,
    walkTo,
    relocate(point: Position) {
      const entry = faceConnection(routes, point);
      walkTo(entry ?? point, entry?.heading);
    },
    move,
    toggleDoor: () => toggleDoor(),
    save,
    zoom(factor: number) {
      camera.position
        .sub(controls.target)
        .multiplyScalar(factor)
        .add(controls.target);
      controls.update();
    },
    dispose() {
      disposed = true;
      window.clearTimeout(probeTimer);
      window.clearTimeout(rippleTimer);
      reducedMotion.removeEventListener("change", schedule);
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", stop);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", turn);
      host.removeEventListener("pointerup", endLook);
      host.removeEventListener("lostpointercapture", endLook);
      controls.dispose();
      release(scene);
      palette.dispose();
      sky.material.dispose();
      sky.geometry.dispose();
      sun.shadow.dispose();
      pendants[0].shadow.dispose();
      glassProbe?.dispose();
      reflections?.dispose();
      if (renderer instanceof T.WebGLRenderer) renderer.dispose();
      el.remove();
    },
  };
}
