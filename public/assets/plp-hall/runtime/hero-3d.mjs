import * as THREE from "../three/build/three.module.js";
import { GLTFLoader } from "../three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "../three/examples/jsm/environments/RoomEnvironment.js";
import { DRACOLoader } from "../three/examples/jsm/loaders/DRACOLoader.js";
import { mix, heroState } from "./scene-state.mjs";
import { contain } from "./team-schedule.mjs";
import { TeamDisplayController } from "./team-display.mjs";
import { createHeroAssets } from "./hero-assets.mjs?v=motion-17-r2";
import { heroReveal } from "./hero-reveal.mjs";

export async function createClubhouse(
  host,
  invalidate,
  currentState = () => ({ progress: 0, reduced: false }),
  teams,
  signal,
  assets = createHeroAssets(signal),
) {
  const timings = { assetsStart: assets.startedAt, rendererStart: performance.now(), models: {} };
  host.__plpHall = { timings };
  host.dataset.scenePhase = "renderer";
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 761 ? 1 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.setClearColor(0xf5f4f0, 0);
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.append(renderer.domElement);
  timings.webglReady = performance.now();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 160);
  let environment;
  function prepareEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const next = pmrem.fromScene(room, 0.04);
    environment?.dispose();
    environment = next;
    scene.environment = environment.texture;
    room.dispose();
    pmrem.dispose();
  }
  host.dataset.scenePhase = "environment";
  prepareEnvironment();
  scene.environmentIntensity = 0.7;
  timings.environmentReady = performance.now();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb6ac92, 1.7));
  const light = new THREE.DirectionalLight(0xffffff, 2.8);
  light.position.set(-6, 12, 12);
  scene.add(light);
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath("/assets/plp-hall/draco/");
  draco.setWorkerLimit(2);
  draco.preload();
  loader.setDRACOLoader(draco);
  const textureLoader = new THREE.TextureLoader();
  const { variant, modelFiles, modelRequests } = assets;
  host.dataset.scenePhase = "models";
  const modelResultsPromise = Promise.allSettled(modelRequests.map(async (request, i) => {
    const response = await request;
    const headers = performance.now();
    if (!response.ok) throw new Error(`Model unavailable: ${modelFiles[i]}`);
    const buffer = await response.arrayBuffer();
    const start = performance.now();
    timings.models[modelFiles[i]] = { headers, bytes: buffer.byteLength, parseStart: start };
    const gltf = await loader.parseAsync(buffer, "/assets/plp-hall/models/");
    timings.models[modelFiles[i]].ready = performance.now();
    loadedRoots.push(gltf.scene);
    return gltf;
  }));
  let controller, observer, visibility, contextLost, contextRestored, pagehide, disposed = false, prepared = false, preparation = 0;
  const loadedRoots = [], slots = [];
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    controller?.dispose();
    document.removeEventListener("visibilitychange", visibility);
    removeEventListener("pagehide", pagehide);
    renderer.domElement.removeEventListener("webglcontextlost", contextLost);
    renderer.domElement.removeEventListener("webglcontextrestored", contextRestored);
    const geometries = new Set(), materials = new Set(), textures = new Set();
    for (const root of [scene, ...loadedRoots]) root.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      for (const material of [].concat(object.material || [])) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    geometries.forEach(value => value.dispose());
    materials.forEach(value => value.dispose());
    textures.forEach(value => value.dispose());
    const images = new Set([...textures].map(texture => texture.image));
    images.forEach(value => value?.close?.());
    draco.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    signal?.removeEventListener("abort", dispose);
  }
  signal?.addEventListener("abort", dispose, { once: true });
  try {
  function filterTexture(map) {
    map.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy());
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
  }
  if (!Array.isArray(teams) || teams.length < 2 || teams.some((team) =>
    !team.valid || !team.path?.startsWith("/team-logos/") || !team.id || !team.name
  )) throw new Error("Invalid PLP team assets");
  controller = new TeamDisplayController(teams, {
    load: async team => {
      const map = await textureLoader.loadAsync(team.path);
      map.colorSpace = THREE.SRGBColorSpace;
      filterTexture(map);
      if (!disposed) renderer.initTexture(map);
      return map;
    },
    display: (side, team, map) => {
      const emblem = slots[side];
      const [width, height] = contain(map.image.width, map.image.height, emblem.userData.safeWidth, emblem.userData.safeHeight);
      emblem.scale.set(width, height, 1);
      emblem.material.map = map;
      Object.assign(emblem.userData, { team: team.id, sourceAspect: map.image.width / map.image.height, displaySize: [width, height] });
    },
    opacity: (side, value) => { slots[side].material.opacity = value; },
    invalidate,
  });
  for (const team of controller.current) controller.texture(team).catch(() => {});
  const modelResults = await modelResultsPromise;
  signal?.throwIfAborted();
  draco.dispose();
  const failures = modelResults.flatMap((r, i) => r.status === "rejected" ? [["hall", "trophy", "flag"][i]] : []);
  if (failures.length) throw new Error(modelResults.flatMap((result, i) => result.status === "rejected" ? [`${modelFiles[i]}: ${result.reason?.message ?? result.reason}`] : []).join("; "));
  timings.modelsReady = performance.now();
  host.dataset.webgl = "preparing";
  const modelTextures = new Set();
  for (const result of modelResults) if (result.status === "fulfilled") {
    result.value.scene.traverse(object => {
      for (const material of [].concat(object.material || [])) {
        if (material.transparent) material.forceSinglePass = true;
        for (const value of Object.values(material)) if (value?.isTexture) modelTextures.add(value);
      }
    });
  }
  modelTextures.forEach(filterTexture);
  function grounded(gltf, size, dimension) {
    const wrapper = new THREE.Group();
    const object = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = size / bounds.getSize(new THREE.Vector3())[dimension];
    object.scale.setScalar(scale);
    object.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    wrapper.add(object);
    return wrapper;
  }
  const hall = grounded(modelResults[0].value, 12, "x");
  const introHeightCorrection = Math.max(0, new THREE.Box3().setFromObject(hall).getSize(new THREE.Vector3()).y - 5.246759946957026);
  const composition = new THREE.Group();
  composition.name = "Hall-V3-Composition";
  composition.add(hall);
  scene.add(composition);
  const assetRoot = modelResults[0].value.scene;
  const part = name => {
    const object = hall.getObjectByName(`${name}-${variant}`);
    if (!object) throw new Error(`Hall V3 surface unavailable: ${name}`);
    return object;
  };
  const trophy = new THREE.Group();
  trophy.name = "Podium-Trophy-Anchor";
  hall.updateMatrixWorld(true);
  const podium = new THREE.Box3().setFromObject(part("PODIUM-Upper-Stage"));
  podium.getCenter(trophy.position);
  trophy.position.y = podium.max.y;
  composition.add(trophy);
  if (modelResults[1].status === "fulfilled") {
    trophy.add(grounded(modelResults[1].value, 2.45, "y"));
  }
  trophy.traverse(object => {
    const material = object.material;
    if (material?.name === "MAT-Trophy-v2-Medallion-Satin") {
      material.color.setRGB(0.055, 0.035, 0.018);
      material.metalness = 0.7;
      material.roughness = 0.52;
    }
    if (material?.name === "MAT-Trophy-PLP-Emboss") material.roughness = 0.32;
  });
  const flags = [];
  const wall = part("WALL-Clean-Curved-Backing");
  const wallBounds = new THREE.Box3().setFromObject(wall);
  const wallCenter = wallBounds.getCenter(new THREE.Vector3());
  const wallHit = new THREE.Raycaster(new THREE.Vector3(trophy.position.x, wallCenter.y, trophy.position.z), new THREE.Vector3(0, 0, -1)).intersectObject(wall, true)[0];
  if (!wallHit) throw new Error("Hall V3 interior wall intersection unavailable");
  if (modelResults[2].status === "fulfilled") {
    const height = wallBounds.getSize(new THREE.Vector3()).y * 0.68;
    const flag = grounded(modelResults[2].value, height, "y");
    const flagBounds = new THREE.Box3().setFromObject(flag);
    flag.name = "Single-PLP-Flag";
    const mount = new THREE.Group();
    mount.name = "Interior-Rear-Wall-Flag-Anchor";
    const wallDepths = [-1, -0.5, 0, 0.5, 1].map(fraction => {
      const x = trophy.position.x + fraction * flagBounds.getSize(new THREE.Vector3()).x / 2;
      return new THREE.Raycaster(new THREE.Vector3(x, wallCenter.y, trophy.position.z), new THREE.Vector3(0, 0, -1)).intersectObject(wall, true)[0]?.point.z ?? wallHit.point.z;
    });
    mount.position.set(trophy.position.x, wallBounds.max.y - height - 0.25, Math.max(...wallDepths) + 0.035 - flagBounds.min.z);
    mount.add(flag);
    composition.add(mount);
    flags.push(mount);
  }
  const ringLight = new THREE.SpotLight(0xffd4a3, 0, 9, 0.68, 0.85, 2);
  const lightAnchors = [];
  hall.traverse(object => { if (object.name.startsWith("ANCHOR-Runtime-Trophy-Light")) lightAnchors.push(object); });
  if (lightAnchors.length !== 1) throw new Error("Hall V3 ring light anchor unavailable");
  const lightAnchor = lightAnchors[0];
  lightAnchor.getWorldPosition(ringLight.position);
  ringLight.name = "Ring-Warm-Trophy-Fill";
  ringLight.target.position.copy(trophy.position).y += 1.2;
  composition.add(ringLight, ringLight.target);
  const ringEmission = part("RING-Light-Emission").material;
  ringEmission.emissiveIntensity = 0;
  const beamHeight = ringLight.position.y - podium.max.y - 0.12;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.48, 2.05, beamHeight, 32, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `varying vec2 beamUV; varying vec3 beamNormal; varying vec3 beamView;
        void main() {
          beamUV = uv;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          beamNormal = normalMatrix * normal;
          beamView = -viewPosition.xyz;
          gl_Position = projectionMatrix * viewPosition;
        }`,
      fragmentShader: `uniform float strength; varying vec2 beamUV; varying vec3 beamNormal; varying vec3 beamView;
        void main() {
          float edge = pow(abs(dot(normalize(beamNormal), normalize(beamView))), 1.6);
          float falloff = smoothstep(0.0, 0.3, beamUV.y) * (1.0 - smoothstep(0.88, 1.0, beamUV.y));
          gl_FragColor = vec4(1.0, 0.81, 0.55, strength * edge * falloff);
          #include <colorspace_fragment>
        }`,
    }),
  );
  beam.name = "Ring-Soft-Light-Shaft";
  beam.position.copy(ringLight.position).y -= beamHeight / 2;
  composition.add(beam);
  for (const side of ["Left", "Right"]) {
    const panel = part(`DISPLAY-${side}-Continuous`);
    const data = panel.userData;
    if (!data.overlay_center_gltf || !data.overlay_normal_gltf || !data.safe_width || !data.safe_height) throw new Error("Hall V3 panel metadata unavailable");
    const normal = new THREE.Vector3(...data.overlay_normal_gltf).transformDirection(assetRoot.matrixWorld);
    const center = assetRoot.localToWorld(new THREE.Vector3(...data.overlay_center_gltf));
    const scale = assetRoot.getWorldScale(new THREE.Vector3()).x;
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    const emblem = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    emblem.name = `${side}-Single-Team-Emblem`;
    emblem.position.copy(center).addScaledVector(normal, 0.008);
    emblem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    emblem.userData = { surface: center.toArray(), normal: normal.toArray(), safeWidth: data.safe_width * scale * 0.9, safeHeight: data.safe_height * scale * 0.9 };
    composition.add(emblem);
    slots.push(emblem);
  }
  await controller.initialize();
  signal?.throwIfAborted();
  timings.initialLogosReady = performance.now();
  let previous = -1, renderedWidth = 0, renderedHeight = 0;
  const diagnostics = {
    models: ["hall", "trophy", "flag"].filter((_, i) => modelResults[i].status === "fulfilled"),
    failures,
    paths: modelFiles.map(name => `/assets/plp-hall/models/${name}`),
    variant,
    teamCount: teams.length,
    flagCount: flags.length,
    podium: trophy.position.toArray(),
    slots: slots.map((slot) => slot.userData.surface),
    wall: { bounds: [wallBounds.min.toArray(), wallBounds.max.toArray()], mountSurface: wallHit.point.toArray(), normal: wallHit.face.normal.toArray() },
    ringLight: { position: ringLight.position.toArray(), target: ringLight.target.position.toArray(), intensity: ringLight.intensity, shadows: ringLight.castShadow },
    bounds: new THREE.Box3().setFromObject(hall).getSize(new THREE.Vector3()).toArray(),
    renders: 0,
  };
  host.__plpHall.diagnostics = diagnostics;
  function update(progress, reduced = false, force = false, draw = true) {
    const width = host.clientWidth;
    const height = host.clientHeight;
    motionReduced = reduced;
    controller.setEnabled(prepared && visible && !document.hidden && !reduced && !renderer.getContext().isContextLost());
    const wasTransitioning = !!controller.transition;
    const transitioning = controller.update();
    if (transitioning) invalidate();
    if (disposed || ((!visible || document.hidden) && !force) || renderer.getContext().isContextLost() || (!force && !wasTransitioning && !transitioning && previous === progress && renderedWidth === width && renderedHeight === height)) return;
    previous = progress;
    const mobile = host.clientWidth <= 760;
    const { expand: enter, focus } = heroState(reduced ? 0.75 : progress, height, width, mobile);
    // Match V06.3-A's intro silhouette height while the taller V3 Hall enters the existing stage.
    composition.position.y = -introHeightCorrection * (1 - enter);
    if (renderedWidth !== width || renderedHeight !== height) {
      renderer.setSize(width, height, false);
      renderedWidth = width;
      renderedHeight = height;
    }
    camera.aspect = width / height;
    camera.fov = mobile ? 34 : 32;
    const distance = Math.max(19, (mobile ? 11.8 : 18.0) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
    const z = distance + mix(4.5, 0, enter) - focus * 0.55;
    const target = mix(mobile ? 9.5 : 8.7, 2.5, enter);
    camera.position.set(0, target + z * mix(0.12, 0.27, enter), z);
    camera.lookAt(0, target, 0);
    camera.updateProjectionMatrix();
    const reveal = heroReveal(progress, reduced);
    trophy.scale.setScalar(reveal.scale);
    trophy.rotation.y = reveal.rotation;
    ringLight.intensity = 36 * reveal.ring;
    ringLight.visible = beam.visible = reveal.ring > 0;
    ringEmission.emissiveIntensity = 1.8 * reveal.ring;
    beam.material.uniforms.strength.value = (mobile ? 0.065 : 0.09) * reveal.ring;
    diagnostics.ringLight.intensity = ringLight.intensity;
    diagnostics.ringLight.emission = ringEmission.emissiveIntensity;
    diagnostics.ringLight.beamOpacity = beam.material.uniforms.strength.value;
    if (!draw) return;
    renderer.render(scene, camera);
    diagnostics.renders++;
    diagnostics.progress = progress;
    diagnostics.triangles = renderer.info.render.triangles;
    diagnostics.camera = camera.position.toArray();
    diagnostics.trophy = { scale: trophy.scale.x, rotation: trophy.rotation.y, position: trophy.position.toArray() };
    diagnostics.drawCalls = renderer.info.render.calls;
    diagnostics.pixelRatio = renderer.getPixelRatio();
    diagnostics.textureCount = renderer.info.memory.textures;
    diagnostics.teams = slots.map(s => s.userData.team);
    diagnostics.teamDisplay = controller.diagnostics;
    if (prepared) {
      timings.firstVisibleFrame ??= performance.now();
      host.dataset.webgl = "ready";
    }
  }
  contextLost = (event) => {
    event.preventDefault();
    prepared = false;
    preparation++;
    host.dataset.webgl = "recovering";
    diagnostics.contextLost = true;
    controller.setEnabled(false);
    host.dispatchEvent(new Event("plp-scenechange"));
  };
  contextRestored = async () => {
    diagnostics.contextLost = false;
    const generation = preparation;
    try {
      prepareEnvironment();
      if (!await prepareScene()) return;
      const state = currentState();
      update(state.progress, state.reduced, true);
      invalidate();
    } catch (error) {
      if (disposed || generation + 1 !== preparation || renderer.getContext().isContextLost()) return;
      host.dataset.webgl = "fallback";
      host.dataset.fallbackReason = error.message;
      host.closest("#home").classList.add("hero-static");
      host.dispatchEvent(new Event("plp-scenechange"));
    }
  };
  renderer.domElement.addEventListener("webglcontextlost", contextLost);
  renderer.domElement.addEventListener("webglcontextrestored", contextRestored);
  let visible = true, motionReduced = false;
  visibility = () => {
    controller.setEnabled(prepared && visible && !document.hidden && !motionReduced && !renderer.getContext().isContextLost());
    if (visible && !document.hidden) invalidate();
  };
  observer = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    visibility();
  });
  observer.observe(host.closest("#home"));
  document.addEventListener("visibilitychange", visibility);
  pagehide = event => { if (!event.persisted) dispose(); };
  addEventListener("pagehide", pagehide);
  async function prepareScene() {
  const generation = ++preparation;
  const gl = renderer.getContext();
  const valid = () => !disposed && generation === preparation && !gl.isContextLost();
  if (!valid()) return false;
  const initial = currentState();
  update(initial.progress, initial.reduced, true, false);
  // Compile once while the static poster is still shown. The old double compile,
  // duplicate full-scene render and 10s GPU fence delayed first useful content
  // on slower GPUs and could fail even after a successful WebGL render.
  timings.shaderStart = performance.now();
  host.dataset.scenePhase = "shaders";
  ringLight.visible = beam.visible = true;
  await renderer.compileAsync(scene, camera);
  if (!valid()) return false;
  timings.shadersReady = performance.now();
  host.dataset.scenePhase = "textures";
  let uploaded = 0;
  for (const map of modelTextures) {
    renderer.initTexture(map);
    if (++uploaded % 3 === 0) await (globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0)));
    if (!valid()) return false;
  }
  timings.texturesUploaded = performance.now();
  host.dataset.scenePhase = "first-render";
  // Warm the expanded composition once behind the poster, then render the
  // current scroll state before revealing the canvas.
  update(0.75, false, true, false);
  renderer.render(scene, camera);
  if (!valid()) return false;
  timings.firstUseReady = performance.now();
  const warmState = currentState();
  update(warmState.progress, warmState.reduced, true);
  if (!valid()) return false;
  timings.gpuReady = performance.now();
  prepared = true;
  host.dataset.scenePhase = "ready";
  update(warmState.progress, warmState.reduced, true);
  return true;
  }
  await prepareScene();
  return { update, diagnostics, timings, scene, camera, renderer, hall, trophy, flags, slots, controller, teams, ringLight, beam, dispose };
  } catch (error) {
    await modelResultsPromise;
    dispose();
    throw error;
  }
}
