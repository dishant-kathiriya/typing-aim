import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GameSpecificRenderState, RacerRivalEntity } from '../../engine/core/IGameController';

export interface TypingRacer3DOptions {
  assetsBaseUri: string;
  lowGraphics?: boolean;
  reducedMotion?: boolean;
  onWebGLFailed?: () => void;
}

const ROAD_WIDTH = 13.2;
const ROAD_LENGTH = 260;
const ROAD_TEXTURE_REPEAT_X = 2;
const ROAD_TEXTURE_REPEAT_Y = 26;
const STRIPE_SPACING = 12;
const STRIPE_COUNT = 22;
const LATERAL_WORLD_SCALE = 3.8;

const LAMP_SPACING = 24;
const LAMP_PAIRS_HIGH = 10;

const BUILDING_PAIRS_HIGH = 14;
const BUILDING_SPACING = 17;

const RIVAL_PAINT_PALETTE = [
  0x1d4ed8, // Midnight sapphire
  0x94a3b8, // Gunmetal silver
  0x059669, // Emerald
  0x6d28d9, // Slate violet
];

const LOGO_NAME_PATTERN = /license|logo|khronos|commerce|decal|badge/i;

interface RivalCarRig {
  group: THREE.Group;
  model: THREE.Object3D | null;
  shadowPlane: THREE.Mesh;
  tailBars: THREE.Mesh[];
  tailGlows: THREE.Mesh[];
  tailPointLeft: THREE.PointLight;
  tailPointRight: THREE.PointLight;
  smoothX: number;
  smoothZ: number;
  active: boolean;
  paintColor: number;
}

interface BuildingPoolItem {
  mesh: THREE.Mesh;
  baseZ: number;
  side: -1 | 1;
  index: number;
}

interface LampPoolItem {
  group: THREE.Group;
  poolPlane: THREE.Mesh;
  index: number;
  side: -1 | 1;
}

export class TypingRacer3DRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly assetsBaseUri: string;
  private readonly onWebGLFailed?: () => void;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private carGroup: THREE.Group | null = null;
  private placeholderCar: THREE.Group | null = null;
  private loadedCarModel: THREE.Object3D | null = null;
  private carPrototype: THREE.Object3D | null = null;
  private carPrototypeSize = new THREE.Vector3(1.95, 1.15, 4.3);
  private carPrototypeRearZ = 2.05;
  private carPrototypeFrontZ = -2.05;

  private headlightLeft: THREE.SpotLight | null = null;
  private headlightRight: THREE.SpotLight | null = null;
  private headLenses: THREE.Mesh[] = [];
  private tailLenses: THREE.Mesh[] = [];
  private tailRoadGlows: THREE.Mesh[] = [];
  private tailPointLeft: THREE.PointLight | null = null;
  private tailPointRight: THREE.PointLight | null = null;
  private tailLensMat: THREE.MeshStandardMaterial | null = null;
  private tailRoadGlowMat: THREE.MeshBasicMaterial | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private lowRearFillLight: THREE.DirectionalLight | null = null;
  private roadMat: THREE.MeshStandardMaterial | null = null;
  private dirLight: THREE.DirectionalLight | null = null;

  private nitroGroup: THREE.Group | null = null;
  private nitroPlumes: THREE.Group[] = [];
  private nitroInnerMats: THREE.MeshBasicMaterial[] = [];
  private nitroOuterMats: THREE.MeshBasicMaterial[] = [];
  private nitroCoreMat: THREE.MeshBasicMaterial | null = null;
  private nitroTime = 0;

  private skyTexture: THREE.CanvasTexture | null = null;
  private contactShadowTexture: THREE.CanvasTexture | null = null;
  private tailReflectionTexture: THREE.CanvasTexture | null = null;
  private lampPoolTexture: THREE.CanvasTexture | null = null;
  private nitroInnerTexture: THREE.CanvasTexture | null = null;
  private nitroOuterTexture: THREE.CanvasTexture | null = null;
  private nitroNozzleTexture: THREE.CanvasTexture | null = null;
  private buildingTextures: THREE.CanvasTexture[] = [];
  private roadTextures: THREE.Texture[] = [];
  private laneDashMeshes: THREE.Mesh[] = [];
  private curbMarkerMeshes: THREE.Object3D[] = [];
  private lampPoolItems: LampPoolItem[] = [];
  private buildingPoolItems: BuildingPoolItem[] = [];
  private horizonSkyline: THREE.Mesh | null = null;
  private rivalRigs: RivalCarRig[] = [];
  private envMapTarget: THREE.WebGLRenderTarget | null = null;

  private lowGraphics: boolean;
  private reducedMotion: boolean;
  private visible = true;
  private disposed = false;
  private webglFailed = false;

  private width = 1000;
  private height = 700;
  private scrollMeters = 0;
  private smoothCamX = 0;
  private smoothCarX = 0;

  // Rolling FPS counter
  private fpsFrameCount = 0;
  private fpsWindowStartMs = 0;
  private currentFps = 0;

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    this.failWebGL();
  };

  constructor(canvas: HTMLCanvasElement, options: TypingRacer3DOptions) {
    this.canvas = canvas;
    this.assetsBaseUri = options.assetsBaseUri.replace(/\/+$/, '');
    this.lowGraphics = Boolean(options.lowGraphics);
    this.reducedMotion = Boolean(options.reducedMotion);
    this.onWebGLFailed = options.onWebGLFailed;

    this.init();
  }

  private init(): void {
    try {
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.max(1, Math.floor(rect.width || this.canvas.clientWidth || 1000));
      this.height = Math.max(1, Math.floor(rect.height || this.canvas.clientHeight || 700));

      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: !this.lowGraphics,
        powerPreference: 'high-performance',
        alpha: false,
      });
      const dpr = Math.min(window.devicePixelRatio || 1, this.lowGraphics ? 1 : 1.25);
      renderer.setPixelRatio(dpr);
      renderer.setSize(this.width, this.height, false);
      renderer.shadowMap.enabled = !this.lowGraphics;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.56;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;

      this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);

      const scene = new THREE.Scene();
      const skyTex = this.createNightSkyTexture();
      this.skyTexture = skyTex;
      scene.background = skyTex ?? new THREE.Color(0x040916);
      scene.fog = new THREE.FogExp2(0x050b18, 0.0068);
      this.scene = scene;

      const camera = new THREE.PerspectiveCamera(56, this.width / this.height, 0.5, 380);
      camera.position.set(0, 2.38, 6.25);
      camera.lookAt(0, 0.85, -16);
      this.camera = camera;

      // Create shared procedural textures once (zero external CDN requests)
      this.contactShadowTexture = this.createContactShadowTexture();
      this.tailReflectionTexture = this.createSoftRadialGlowTexture(
        'rgba(255, 16, 48, 0.72)',
        'rgba(255, 10, 36, 0.24)',
        'rgba(255, 0, 24, 0.0)'
      );
      this.lampPoolTexture = this.createSoftRadialGlowTexture(
        'rgba(255, 224, 168, 0.36)',
        'rgba(180, 210, 255, 0.14)',
        'rgba(10, 20, 40, 0.0)'
      );

      this.setupLights(scene);
      this.setupRoad(scene);
      this.setupCitySkyline(scene);
      this.setupStreetLamps(scene);
      this.setupCarRig(scene);
      this.setupRivalPool(scene);
      this.setupPostProcessing(renderer, scene, camera);

      this.applyGraphicsQuality();

      if (this.assetsBaseUri) {
        if (!this.lowGraphics) {
          this.loadEnvironmentHdri(renderer, scene);
        }
        this.loadCarModel();
      }
    } catch {
      this.failWebGL();
    }
  }

  private failWebGL(): void {
    if (this.webglFailed) {
      return;
    }
    this.webglFailed = true;
    this.dispose();
    this.onWebGLFailed?.();
  }

  private createNightSkyTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0.0, '#071329');
    grad.addColorStop(0.30, '#0c1f3f');
    grad.addColorStop(0.54, '#14305a');
    grad.addColorStop(0.74, '#1d4070');
    grad.addColorStop(1.0, '#060c1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private createContactShadowTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.scale(1, 2);
    const grad = ctx.createRadialGradient(0, 0, 14, 0, 0, 62);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.98)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.78)');
    grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  private createSoftRadialGlowTexture(
    innerColor: string,
    midColor: string,
    outerColor: string
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0.0, innerColor);
    grad.addColorStop(0.42, midColor);
    grad.addColorStop(1.0, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  private createNitroFlameTexture(kind: 'inner' | 'outer'): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.clearRect(0, 0, c.width, c.height);

    // Draw a soft teardrop plume pointing downward (v=0 at nozzle tip, v=1 feathered end)
    // Using radial/elliptical alpha masks so there are zero hard edges anywhere.
    const cx = c.width / 2;
    const w = kind === 'inner' ? 30 : 48;
    const h = kind === 'inner' ? 210 : 235;

    for (let y = 0; y < c.height; y++) {
      const t = y / (c.height - 1); // 0 = exhaust nozzle, 1 = feathered tip
      // Soft bulb near nozzle that tapers organically to a feathered point
      const widthEnv =
        t < 0.14
          ? 0.45 + 0.55 * Math.sin((t / 0.14) * (Math.PI / 2))
          : Math.pow(Math.max(0, 1 - (t - 0.14) / 0.86), kind === 'inner' ? 1.55 : 1.3);
      const radius = Math.max(1, w * widthEnv);
      const alphaEnv =
        t < 0.08
          ? t / 0.08
          : Math.pow(Math.max(0, 1 - (t - 0.08) / 0.92), kind === 'inner' ? 1.65 : 1.45);
      if (alphaEnv <= 0.004 || y > h + 16) {
        continue;
      }

      const rowGrad = ctx.createRadialGradient(cx, y, 0, cx, y, radius);
      if (kind === 'inner') {
        if (t < 0.25) {
          rowGrad.addColorStop(0.0, `rgba(224, 242, 254, ${(alphaEnv * 0.95).toFixed(3)})`);
          rowGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(alphaEnv * 0.72).toFixed(3)})`);
          rowGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
        } else {
          rowGrad.addColorStop(0.0, `rgba(56, 189, 248, ${(alphaEnv * 0.85).toFixed(3)})`);
          rowGrad.addColorStop(0.55, `rgba(56, 189, 248, ${(alphaEnv * 0.35).toFixed(3)})`);
          rowGrad.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
        }
      } else {
        rowGrad.addColorStop(0.0, `rgba(251, 146, 60, ${(alphaEnv * 0.62).toFixed(3)})`);
        rowGrad.addColorStop(0.5, `rgba(249, 115, 22, ${(alphaEnv * 0.28).toFixed(3)})`);
        rowGrad.addColorStop(1.0, 'rgba(251, 146, 60, 0.0)');
      }
      ctx.fillStyle = rowGrad;
      ctx.fillRect(cx - radius, y, radius * 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private createBuildingTexture(seed: number): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }

    // Dark architectural base
    const baseShades = ['#060b16', '#080f1d', '#091222', '#070d19'];
    ctx.fillStyle = baseShades[seed % baseShades.length]!;
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle vertical mullions
    ctx.fillStyle = 'rgba(148, 163, 184, 0.03)';
    for (let x = 0; x < c.width; x += 12) {
      ctx.fillRect(x, 0, 1, c.height);
    }

    // Deterministic pseudo-random for fine distant night-office window grids
    let s = (seed + 1) * 9301 + 49297;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    const windowColors = [
      '#e2e8f0', // faint cool-white
      '#cbd5e1', // muted white
      '#fcd34d', // muted warm-amber
      '#f59e0b', // dim amber
      '#93c5fd', // soft distant blue
      '#bae6fd', // faint cyan-white
    ];

    const cols = 22;
    const rows = 58;
    const cellW = c.width / cols;
    const cellH = c.height / rows;
    const winW = Math.max(2, cellW - 5.2);
    const winH = Math.max(2, cellH - 4.2);

    // Sparse floor occupancy with darkened mechanical bands
    const mechBand = 11 + (seed % 5);
    for (let r = 2; r < rows - 2; r++) {
      if (r % mechBand === 0 || (r + 1) % mechBand === 0 && seed % 2 === 1) {
        ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
        ctx.fillRect(0, r * cellH, c.width, cellH);
        continue;
      }

      // Most floors are dark; occasional active office floors have small clusters
      const isDarkFloor = rand() < 0.38;
      if (isDarkFloor) {
        for (let col = 1; col < cols - 1; col++) {
          if (rand() < 0.04) {
            ctx.globalAlpha = 0.16 + rand() * 0.16;
            ctx.fillStyle = windowColors[Math.floor(rand() * windowColors.length)]!;
            ctx.fillRect(col * cellW + 2.6, r * cellH + 2.1, winW, winH);
          } else {
            ctx.globalAlpha = 0.10;
            ctx.fillStyle = '#141f30';
            ctx.fillRect(col * cellW + 2.6, r * cellH + 2.1, winW, winH);
          }
        }
        continue;
      }

      const rowChance = 0.09 + rand() * 0.18;
      const floorTint = windowColors[Math.floor(rand() * windowColors.length)]!;
      for (let col = 1; col < cols - 1; col++) {
        if (rand() < rowChance) {
          const wColor = rand() < 0.65 ? floorTint : windowColors[Math.floor(rand() * windowColors.length)]!;
          ctx.globalAlpha = 0.18 + rand() * 0.30;
          ctx.fillStyle = wColor;
          ctx.fillRect(col * cellW + 2.6, r * cellH + 2.1, winW, winH);
        } else {
          ctx.globalAlpha = 0.10;
          ctx.fillStyle = '#141f30';
          ctx.fillRect(col * cellW + 2.6, r * cellH + 2.1, winW, winH);
        }
      }
    }
    ctx.globalAlpha = 1;

    // Subtle rooftop architectural cap line
    ctx.fillStyle = seed % 2 === 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(251, 191, 36, 0.12)';
    ctx.fillRect(0, 0, c.width, 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private createHorizonSkylineTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.clearRect(0, 0, c.width, c.height);

    let s = 4219;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    let x = 0;
    while (x < c.width) {
      const w = 14 + Math.floor(rand() * 26);
      const h = 28 + Math.floor(rand() * 88);
      const y = c.height - h;
      ctx.fillStyle = '#060c1a';
      ctx.fillRect(x, y, w, h);

      // Tiny lit window dots in silhouette
      for (let wy = y + 6; wy < c.height - 6; wy += 6) {
        for (let wx = x + 3; wx < x + w - 4; wx += 5) {
          if (rand() < 0.26) {
            ctx.fillStyle =
              rand() < 0.55 ? 'rgba(253, 230, 138, 0.65)' : 'rgba(125, 211, 252, 0.62)';
            ctx.fillRect(wx, wy, 2, 2);
          }
        }
      }
      x += w + Math.floor(rand() * 4);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private setupLights(scene: THREE.Scene): void {
    const hemi = new THREE.HemisphereLight(0x3b82f6, 0x050911, 0.14);
    scene.add(hemi);
    this.hemiLight = hemi;

    // Angle directional fill from ahead-and-above so it never casts a rear-bumper glare hotspot
    const dirLight = new THREE.DirectionalLight(0x93c5fd, 0.24);
    dirLight.position.set(6, 22, -10);
    dirLight.castShadow = !this.lowGraphics;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 60;
    dirLight.shadow.camera.left = -12;
    dirLight.shadow.camera.right = 12;
    dirLight.shadow.camera.top = 18;
    dirLight.shadow.camera.bottom = -12;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.02;
    scene.add(dirLight);
    this.dirLight = dirLight;

    // Cheap rear fill light active ONLY in Low graphics (when HDRI envMap is off)
    const lowRearFill = new THREE.DirectionalLight(0xe5e7eb, 0.95);
    lowRearFill.position.set(0, 4.5, 10);
    lowRearFill.castShadow = false;
    lowRearFill.visible = this.lowGraphics;
    scene.add(lowRearFill);
    this.lowRearFillLight = lowRearFill;
  }

  private setupRoad(scene: THREE.Scene): void {
    // Darker, wetter asphalt so street lamps & dual red tail lights reflect crisply
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x181e28,
      roughness: 0.20,
      metalness: 0.28,
      envMapIntensity: 1.25,
    });
    this.roadMat = roadMat;

    if (this.assetsBaseUri) {
      const texLoader = new THREE.TextureLoader();
      const configureTex = (tex: THREE.Texture, isColor: boolean) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(ROAD_TEXTURE_REPEAT_X, ROAD_TEXTURE_REPEAT_Y);
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = this.lowGraphics ? 2 : 8;
        this.roadTextures.push(tex);
      };

      texLoader.load(
        `${this.assetsBaseUri}/textures/asphalt_diff_1k.jpg`,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          configureTex(tex, true);
          roadMat.map = tex;
          // Keep asphalt dark wet slate in High graphics, dark grey in Low graphics
          roadMat.color.setHex(this.lowGraphics ? 0x4b515b : 0x181e28);
          roadMat.needsUpdate = true;
        },
        undefined,
        () => {}
      );

      texLoader.load(
        `${this.assetsBaseUri}/textures/asphalt_nor_1k.jpg`,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          configureTex(tex, false);
          roadMat.normalMap = tex;
          roadMat.normalScale.set(0.65, 0.65);
          roadMat.needsUpdate = true;
        },
        undefined,
        () => {}
      );

      texLoader.load(
        `${this.assetsBaseUri}/textures/asphalt_rough_1k.jpg`,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          // Intentionally keep uniform wet-night roughness (0.20) rather than multiplying
          // by a low-value roughnessMap that turns asphalt into a bright silver mirror.
          tex.dispose();
          roadMat.roughness = 0.20;
          roadMat.needsUpdate = true;
        },
        undefined,
        () => {}
      );
    }

    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_LENGTH);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -ROAD_LENGTH / 2 + 24);
    roadMesh.receiveShadow = true;
    roadMesh.renderOrder = 1;
    scene.add(roadMesh);

    // Shoulder / dark ground apron well below the road plane to prevent z-fighting
    const apronGeo = new THREE.PlaneGeometry(160, ROAD_LENGTH);
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x050912,
      roughness: 0.88,
      metalness: 0.05,
    });
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.rotation.x = -Math.PI / 2;
    apronMesh.position.set(0, -0.06, -ROAD_LENGTH / 2 + 24);
    apronMesh.receiveShadow = true;
    apronMesh.renderOrder = 0;
    scene.add(apronMesh);

    // Continuous outer edge lines (restrained cyan-slate)
    const edgeGeo = new THREE.PlaneGeometry(0.14, ROAD_LENGTH);
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x64b5d6,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(edgeGeo, edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(side * (ROAD_WIDTH / 2 - 0.35), 0.02, -ROAD_LENGTH / 2 + 24);
      edge.renderOrder = 2;
      scene.add(edge);
    }

    // Dashed lane dividers (3 lanes -> 2 divider lines at +/- 2.15m)
    const dashGeo = new THREE.PlaneGeometry(0.12, 4.0);
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x334155,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 0; i < STRIPE_COUNT; i++) {
      for (const laneX of [-2.15, 2.15]) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(laneX, 0.026, 20 - i * STRIPE_SPACING);
        dash.renderOrder = 3;
        scene.add(dash);
        this.laneDashMeshes.push(dash);
      }
    }

    // Thin roadside delineator reflector posts
    const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.88, 6);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.78,
      metalness: 0.35,
    });
    const reflectorGeo = new THREE.BoxGeometry(0.055, 0.16, 0.028);
    const reflectorMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    for (let i = 0; i < STRIPE_COUNT; i++) {
      for (const side of [-1, 1]) {
        const postGroup = new THREE.Group();
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(0, 0.44, 0);
        pole.castShadow = false;
        postGroup.add(pole);

        const reflector = new THREE.Mesh(reflectorGeo, reflectorMat);
        reflector.position.set(0, 0.74, 0.022);
        postGroup.add(reflector);

        postGroup.position.set(side * (ROAD_WIDTH / 2 + 0.45), 0, 20 - i * STRIPE_SPACING);
        scene.add(postGroup);
        this.curbMarkerMeshes.push(postGroup);
      }
    }
  }

  private setupCitySkyline(scene: THREE.Scene): void {
    // Generate 4 reusable procedural lit-window textures (dimmer, finer distant city offices)
    const mats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const tex = this.createBuildingTexture(i);
      if (tex) {
        this.buildingTextures.push(tex);
      }
      mats.push(
        new THREE.MeshStandardMaterial({
          color: tex ? 0x101829 : 0x070d1a,
          map: tex ?? null,
          emissive: 0xffffff,
          emissiveMap: tex ?? null,
          emissiveIntensity: 0.62,
          roughness: 0.72,
          metalness: 0.20,
        })
      );
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Dramatically varied heights & setbacks so dark navy night sky is clearly visible
    // between and above the skyline.
    const heightBands = [9.5, 14.0, 26.5, 11.0, 19.5, 31.0, 12.5, 16.5, 22.0, 8.5, 28.0, 13.5, 18.0, 10.5];
    const setbackBands = [14, 21, 16, 28, 18, 25, 13, 30, 20, 24, 15, 29, 17, 23];

    for (let i = 0; i < BUILDING_PAIRS_HIGH; i++) {
      for (const side of [-1, 1] as const) {
        const seed = i * 31 + (side === -1 ? 7 : 13);
        const hBase = heightBands[(i + (side === 1 ? 5 : 0)) % heightBands.length]!;
        const w = 7.5 + (seed % 5) * 1.4;
        const h = hBase + ((seed % 5) - 2) * 1.4;
        const d = 7.5 + ((seed * 3) % 5) * 1.3;
        const setback = setbackBands[(i + (side === 1 ? 3 : 0)) % setbackBands.length]!;
        const offsetX = ROAD_WIDTH / 2 + setback + (seed % 4) * 1.6;
        const mat = mats[(i + (side === 1 ? 2 : 0)) % mats.length]!;
        const mesh = new THREE.Mesh(boxGeo, mat);
        mesh.scale.set(w, h, d);
        mesh.position.set(side * offsetX, h / 2 - 0.1, 12 - i * BUILDING_SPACING);
        scene.add(mesh);

        this.buildingPoolItems.push({
          mesh,
          baseZ: 12 - i * BUILDING_SPACING,
          side,
          index: i,
        });
      }
    }

    // Distant horizon skyline silhouette
    const horizonTex = this.createHorizonSkylineTexture();
    if (horizonTex) {
      this.buildingTextures.push(horizonTex);
      const horizonGeo = new THREE.PlaneGeometry(240, 56);
      const horizonMat = new THREE.MeshBasicMaterial({
        map: horizonTex,
        transparent: true,
        depthWrite: false,
        fog: true,
      });
      const skyline = new THREE.Mesh(horizonGeo, horizonMat);
      skyline.position.set(0, 22, -210);
      scene.add(skyline);
      this.horizonSkyline = skyline;
    }
  }

  private setupStreetLamps(scene: THREE.Scene): void {
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.55,
      metalness: 0.65,
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xfde68a,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    });
    const poolMat = new THREE.MeshBasicMaterial({
      map: this.lampPoolTexture,
      color: 0xffe4b5,
      transparent: true,
      opacity: this.lampPoolTexture ? 0.48 : 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.085, 6.2, 6);
    const armGeo = new THREE.BoxGeometry(2.3, 0.08, 0.08);
    const bulbGeo = new THREE.BoxGeometry(0.55, 0.08, 0.18);
    const poolGeo = new THREE.PlaneGeometry(5.8, 10.5);

    for (let i = 0; i < LAMP_PAIRS_HIGH; i++) {
      for (const side of [-1, 1] as const) {
        const lampGroup = new THREE.Group();

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(0, 3.1, 0);
        lampGroup.add(pole);

        // Angled overhead arm reaching toward the highway edge
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(-side * 1.12, 6.18, 0);
        arm.rotation.z = side * 0.12;
        lampGroup.add(arm);

        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(-side * 2.1, 6.02, 0);
        lampGroup.add(bulb);

        const zPos = 18 - i * LAMP_SPACING;
        lampGroup.position.set(side * (ROAD_WIDTH / 2 + 0.9), 0, zPos);
        scene.add(lampGroup);

        // Soft warm/cool light-pool reflection on the wet asphalt directly under the lamp head
        const poolPlane = new THREE.Mesh(poolGeo, poolMat);
        poolPlane.rotation.x = -Math.PI / 2;
        poolPlane.position.set(side * (ROAD_WIDTH / 2 - 1.55), 0.032, zPos);
        poolPlane.renderOrder = 4;
        scene.add(poolPlane);

        this.lampPoolItems.push({
          group: lampGroup,
          poolPlane,
          index: i,
          side,
        });
      }
    }
  }

  private createContactShadowMesh(): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTexture,
      color: 0x000000,
      transparent: true,
      opacity: this.contactShadowTexture ? 0.92 : 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 5.4), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.044, 0);
    mesh.renderOrder = 6;
    mesh.visible = Boolean(this.contactShadowTexture);
    return mesh;
  }

  private createTailReflectionMesh(): THREE.Mesh {
    const mat =
      this.tailRoadGlowMat ??
      new THREE.MeshBasicMaterial({
        map: this.tailReflectionTexture,
        color: 0xff1838,
        transparent: true,
        opacity: this.tailReflectionTexture ? 0.78 : 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
    this.tailRoadGlowMat = mat;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 5;
    mesh.visible = Boolean(this.tailReflectionTexture);
    return mesh;
  }

  private setupCarRig(scene: THREE.Scene): void {
    const carGroup = new THREE.Group();
    carGroup.position.set(0, 0, 0);
    scene.add(carGroup);
    this.carGroup = carGroup;

    // Grounded soft contact shadow under the player car
    carGroup.add(this.createContactShadowMesh());

    // Temporary sleek placeholder while GLB decodes
    const placeholder = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.85,
      roughness: 0.22,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 4.2), bodyMat);
    body.position.set(0, 0.52, 0);
    body.castShadow = true;
    placeholder.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 2.0), bodyMat);
    cabin.position.set(0, 1.0, 0.1);
    cabin.castShadow = true;
    placeholder.add(cabin);
    carGroup.add(placeholder);
    this.placeholderCar = placeholder;

    // Emissive headlight lenses (hidden once GLB loads)
    const headLensGeo = new THREE.BoxGeometry(0.18, 0.055, 0.04);
    const headLensMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(headLensGeo, headLensMat);
      lens.position.set(side * 0.62, 0.46, -1.95);
      carGroup.add(lens);
      this.headLenses.push(lens);
    }

    // Restrained headlight beams so wet asphalt stays dark and reflective
    const makeHeadlight = (x: number): THREE.SpotLight => {
      const spot = new THREE.SpotLight(0xc7e2ff, 1.8, 52, Math.PI / 5.6, 0.82, 1.9);
      spot.position.set(x, 0.56, -1.9);
      spot.target.position.set(x * 1.35, 0.0, -30);
      if (!this.lowGraphics) {
        spot.castShadow = true;
        spot.shadow.mapSize.set(512, 512);
        spot.shadow.camera.near = 0.5;
        spot.shadow.camera.far = 55;
        spot.shadow.bias = -0.0005;
        spot.shadow.normalBias = 0.02;
      }
      carGroup.add(spot);
      carGroup.add(spot.target);
      return spot;
    };
    this.headlightLeft = makeHeadlight(-0.62);
    this.headlightRight = makeHeadlight(0.62);

    // TWO distinct crisp red tail-light bars placed at the outer left/right rear corners
    const tailLensGeo = new THREE.BoxGeometry(0.36, 0.042, 0.036);
    const tailLensMat = new THREE.MeshStandardMaterial({
      color: 0xff112e,
      emissive: 0xff0d2c,
      emissiveIntensity: 3.1,
      roughness: 0.1,
    });
    this.tailLensMat = tailLensMat;
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(tailLensGeo, tailLensMat);
      tail.position.set(side * 0.68, 0.58, 2.02);
      carGroup.add(tail);
      this.tailLenses.push(tail);

      const glow = this.createTailReflectionMesh();
      glow.position.set(side * 0.68, 0.038, 3.35);
      carGroup.add(glow);
      this.tailRoadGlows.push(glow);
    }

    // Keep two ultra-soft low red PointLights well back & wide behind the rear tires so the
    // convex rear bumper center never catches a specular hotspot; the dual wet-road reflection
    // sprites handle the crisp left/right red streaks on the asphalt.
    const tailLeft = new THREE.PointLight(0xff0d2c, 0.06, 3.0, 2.2);
    tailLeft.position.set(-0.92, 0.12, 3.55);
    carGroup.add(tailLeft);
    this.tailPointLeft = tailLeft;

    const tailRight = new THREE.PointLight(0xff0d2c, 0.06, 3.0, 2.2);
    tailRight.position.set(0.92, 0.12, 3.55);
    carGroup.add(tailRight);
    this.tailPointRight = tailRight;

    // Short, soft layered additive nitro flame plumes (custom feathered CanvasTexture, NO solid cones)
    this.nitroInnerTexture = this.createNitroFlameTexture('inner');
    this.nitroOuterTexture = this.createNitroFlameTexture('outer');
    this.nitroNozzleTexture = this.createSoftRadialGlowTexture(
      'rgba(224, 242, 254, 0.88)',
      'rgba(56, 189, 248, 0.42)',
      'rgba(251, 146, 60, 0.0)'
    );

    const nitroGroup = new THREE.Group();
    nitroGroup.visible = false;

    // Orient plane from z = 0 (nozzle) to z = +length (trailing behind car)
    const innerGeoH = new THREE.PlaneGeometry(0.24, 0.56);
    innerGeoH.rotateX(-Math.PI / 2);
    innerGeoH.translate(0, 0, 0.28);
    const innerGeoV = new THREE.PlaneGeometry(0.22, 0.54);
    innerGeoV.rotateX(-Math.PI / 2);
    innerGeoV.rotateZ(Math.PI / 2);
    innerGeoV.translate(0, 0, 0.27);

    const outerGeoH = new THREE.PlaneGeometry(0.38, 0.78);
    outerGeoH.rotateX(-Math.PI / 2);
    outerGeoH.translate(0, 0, 0.39);
    const outerGeoV = new THREE.PlaneGeometry(0.34, 0.74);
    outerGeoV.rotateX(-Math.PI / 2);
    outerGeoV.rotateZ(Math.PI / 2);
    outerGeoV.translate(0, 0, 0.37);

    const nozzleGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const coreMat = new THREE.MeshBasicMaterial({
      map: this.nitroNozzleTexture,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.nitroCoreMat = coreMat;

    for (const side of [-1, 1]) {
      const exhaustX = side * 0.42;
      const plume = new THREE.Group();
      plume.position.set(exhaustX, 0.26, 2.12);

      const outerMat = new THREE.MeshBasicMaterial({
        map: this.nitroOuterTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        map: this.nitroInnerTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.nitroOuterMats.push(outerMat);
      this.nitroInnerMats.push(innerMat);

      plume.add(new THREE.Mesh(outerGeoH, outerMat));
      plume.add(new THREE.Mesh(outerGeoV, outerMat));
      plume.add(new THREE.Mesh(innerGeoH, innerMat));
      plume.add(new THREE.Mesh(innerGeoV, innerMat));

      const nozzle = new THREE.Mesh(nozzleGeo, coreMat);
      nozzle.position.set(0, 0, 0.02);
      plume.add(nozzle);

      nitroGroup.add(plume);
      this.nitroPlumes.push(plume);
    }

    carGroup.add(nitroGroup);
    this.nitroGroup = nitroGroup;
  }

  private setupRivalPool(scene: THREE.Scene): void {
    const tailBarGeo = new THREE.BoxGeometry(0.34, 0.04, 0.035);
    const tailBarMat = new THREE.MeshStandardMaterial({
      color: 0xff112e,
      emissive: 0xff0d2c,
      emissiveIntensity: 2.8,
      roughness: 0.12,
    });

    for (let i = 0; i < RIVAL_PAINT_PALETTE.length; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const shadowPlane = this.createContactShadowMesh();
      group.add(shadowPlane);

      const tailBars: THREE.Mesh[] = [];
      const tailGlows: THREE.Mesh[] = [];
      for (const side of [-1, 1]) {
        const bar = new THREE.Mesh(tailBarGeo, tailBarMat);
        bar.position.set(side * 0.68, 0.58, 2.02);
        group.add(bar);
        tailBars.push(bar);

        const glow = this.createTailReflectionMesh();
        glow.position.set(side * 0.68, 0.038, 3.25);
        group.add(glow);
        tailGlows.push(glow);
      }

      const tailPointLeft = new THREE.PointLight(0xff0d2c, 0.5, 3.6, 2.0);
      tailPointLeft.position.set(-0.75, 0.18, 2.55);
      group.add(tailPointLeft);

      const tailPointRight = new THREE.PointLight(0xff0d2c, 0.5, 3.6, 2.0);
      tailPointRight.position.set(0.75, 0.18, 2.55);
      group.add(tailPointRight);

      scene.add(group);
      this.rivalRigs.push({
        group,
        model: null,
        shadowPlane,
        tailBars,
        tailGlows,
        tailPointLeft,
        tailPointRight,
        smoothX: 0,
        smoothZ: -35,
        active: false,
        paintColor: RIVAL_PAINT_PALETTE[i]!,
      });
    }
  }

  private sanitizeCarModel(model: THREE.Object3D): void {
    // Strip all Khronos / 3D Commerce logos, license plate decals, and central rear emissive glows
    const cleanLicenseMat = new THREE.MeshStandardMaterial({
      name: 'CleanDarkLicense',
      color: 0x0f141d,
      roughness: 0.78,
      metalness: 0.18,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    model.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) {
        return;
      }
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !this.lowGraphics;
      mesh.receiveShadow = true;

      const meshNameLower = (mesh.name ?? '').toLowerCase();
      const parentNameLower = (mesh.parent?.name ?? '').toLowerCase();
      const isLogoOrLicenseMesh =
        LOGO_NAME_PATTERN.test(meshNameLower) || LOGO_NAME_PATTERN.test(parentNameLower);

      const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = rawMats.map((mat) => {
        const std = mat as THREE.MeshStandardMaterial;
        const matNameLower = (std.name ?? '').toLowerCase();

        // Replace any license/logo/khronos/commerce/decal/badge material completely
        if (isLogoOrLicenseMesh || LOGO_NAME_PATTERN.test(matNameLower)) {
          return cleanLicenseMat;
        }

        // Disable the central rear taillight/turn-signal GLB emissives so only our
        // crisp dual outer corner tail-light bars glow
        if (
          meshNameLower.includes('taillight') ||
          meshNameLower.includes('turnsignal') ||
          matNameLower.includes('brake') ||
          matNameLower.includes('tail') ||
          matNameLower === 'palettematerial009' ||
          matNameLower === 'palettematerial008'
        ) {
          const cloned = std.clone();
          cloned.emissive.setHex(0x000000);
          cloned.emissiveMap = null;
          cloned.emissiveIntensity = 0;
          cloned.color.setHex(0x1f0a0f);
          cloned.roughness = 0.25;
          cloned.needsUpdate = true;
          return cloned;
        }

        // Completely remove the central rear bumper specular hotspot on BodyRearPanelsColor1
        // (PaletteMaterial007 / 006 / Paint 1) by disabling mirror clearcoat, lowering metalness
        // and envMapIntensity, and detaching the low-roughness GLB metallicRoughnessTexture.
        if (
          meshNameLower.includes('bodyrearpanel') ||
          matNameLower === 'palettematerial007' ||
          matNameLower === 'palettematerial006' ||
          matNameLower.includes('paint 1')
        ) {
          const cloned = std.clone() as THREE.MeshPhysicalMaterial;
          if (typeof cloned.clearcoat === 'number') {
            cloned.clearcoat = 0.0;
          }
          if (typeof cloned.clearcoatRoughness === 'number') {
            cloned.clearcoatRoughness = 0.8;
          }
          if (meshNameLower.includes('bodyrearpanel') || matNameLower === 'palettematerial007') {
            cloned.roughnessMap = null;
            cloned.metalnessMap = null;
            cloned.metalness = 0.25;
            cloned.roughness = 0.68;
            cloned.envMapIntensity = 0.08;
          } else {
            cloned.roughness = Math.max(cloned.roughness ?? 0.25, 0.46);
            cloned.envMapIntensity = 0.25;
          }
          cloned.needsUpdate = true;
          return cloned;
        }

        // Tone down any other bright emissives (e.g. dashboard/mirror/rims)
        if (typeof std.emissiveIntensity === 'number' && std.emissiveIntensity > 0) {
          const cloned = std.clone();
          cloned.emissiveIntensity = Math.min(cloned.emissiveIntensity, 0.55);
          return cloned;
        }

        return std;
      });

      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0]!;
    });
  }

  private createRecoloredRivalClone(prototype: THREE.Object3D, hexColor: number): THREE.Object3D {
    const clone = prototype.clone(true);
    clone.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) {
        return;
      }
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !this.lowGraphics;
      mesh.receiveShadow = true;

      const meshLower = (mesh.name ?? '').toLowerCase();
      const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = rawMats.map((mat) => {
        const std = mat as THREE.MeshStandardMaterial;
        const matLower = (std.name ?? '').toLowerCase();
        const isPrimaryPaint =
          matLower.includes('paint 1') ||
          matLower.includes('paint 2') ||
          matLower === 'palettematerial007' ||
          matLower === 'palettematerial006' ||
          meshLower.includes('bodyrearpanel') ||
          meshLower.includes('bodyroofpanel');

        if (isPrimaryPaint) {
          const paintMat = std.clone();
          paintMat.color.setHex(hexColor);
          paintMat.map = null;
          paintMat.metalness = 0.82;
          paintMat.roughness = 0.22;
          paintMat.needsUpdate = true;
          return paintMat;
        }
        return std;
      });

      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0]!;
    });
    return clone;
  }

  private setupPostProcessing(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ): void {
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.18, // crisp restrained glow
      0.24,
      1.65 // high threshold: excludes wet asphalt & car body
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
  }

  private loadEnvironmentHdri(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();

    const rgbeLoader = new RGBELoader();
    rgbeLoader.load(
      `${this.assetsBaseUri}/modern_buildings_night_1k.hdr`,
      (hdrTexture) => {
        if (this.disposed || this.lowGraphics) {
          hdrTexture.dispose();
          pmremGenerator.dispose();
          return;
        }
        const envRT = pmremGenerator.fromEquirectangular(hdrTexture);
        this.envMapTarget = envRT;
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.16;
        scene.environmentRotation = new THREE.Euler(0, Math.PI * 0.85, 0);
        hdrTexture.dispose();
        pmremGenerator.dispose();
      },
      undefined,
      () => {
        pmremGenerator.dispose();
      }
    );
  }

  private loadCarModel(): void {
    const gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    gltfLoader.load(
      `${this.assetsBaseUri}/CarConcept.glb`,
      (gltf) => {
        if (this.disposed || !this.carGroup) {
          return;
        }
        const model = gltf.scene;

        // Compute exact vertex-space bounds (handles KHR_mesh_quantization & rotated sub-nodes)
        const computeTightBounds = (
          root: THREE.Object3D,
          filter?: (nameLower: string) => boolean
        ): THREE.Box3 => {
          root.updateMatrixWorld(true);
          const b = new THREE.Box3();
          const v = new THREE.Vector3();
          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry) {
              return;
            }
            const nameLower = (mesh.name ?? '').toLowerCase();
            if (filter && !filter(nameLower)) {
              return;
            }
            const pos = mesh.geometry.getAttribute('position');
            if (!pos) {
              return;
            }
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
              b.expandByPoint(v);
            }
          });
          return b;
        };

        // Measure raw bounds and normalize to ~4.3m long, facing -Z, tires flush on y=0
        const box = computeTightBounds(model);
        const size = new THREE.Vector3();
        box.getSize(size);

        if (size.x > size.z * 1.1) {
          model.rotation.y = Math.PI / 2;
        } else {
          model.rotation.y = Math.PI;
        }

        const rotatedBox = computeTightBounds(model);
        const rotatedSize = new THREE.Vector3();
        rotatedBox.getSize(rotatedSize);

        const targetLength = 4.3;
        const maxHoriz = Math.max(rotatedSize.z, rotatedSize.x, 0.001);
        const scaleFactor = targetLength / maxHoriz;
        model.scale.setScalar(scaleFactor);

        const scaledBox = computeTightBounds(model);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);

        model.position.x -= scaledCenter.x;
        model.position.z -= scaledCenter.z;
        model.position.y -= scaledBox.min.y;

        // Remove all logos/license decals and central rear GLB emissives
        this.sanitizeCarModel(model);

        if (this.placeholderCar) {
          this.carGroup.remove(this.placeholderCar);
          this.disposeObject3D(this.placeholderCar);
          this.placeholderCar = null;
        }

        this.carGroup.add(model);
        this.loadedCarModel = model;
        this.carPrototype = model;

        // Align headlight, dual outer tail lights, reflections, and nitro cones to tight vertex bounds
        const finalBox = computeTightBounds(model);
        const finalSize = new THREE.Vector3();
        finalBox.getSize(finalSize);
        const tailBox = computeTightBounds(model, (n) => n.includes('bodytaillight'));
        const rearBodyBox = computeTightBounds(model, (n) => n.includes('bodyrearpanel'));

        this.carPrototypeSize.copy(finalSize);
        this.carPrototypeFrontZ = finalBox.min.z + 0.12;
        this.carPrototypeRearZ = !rearBodyBox.isEmpty() ? rearBodyBox.max.z : finalBox.max.z;

        const tailX = finalSize.x * 0.34;
        const tailY = !tailBox.isEmpty()
          ? (tailBox.min.y + tailBox.max.y) * 0.5
          : finalBox.min.y + finalSize.y * 0.58;
        const tailZ = !tailBox.isEmpty() ? tailBox.max.z + 0.03 : this.carPrototypeRearZ + 0.03;
        const headX = finalSize.x * 0.33;
        const headY = finalBox.min.y + finalSize.y * 0.42;
        const exhaustY = finalBox.min.y + Math.max(0.24, finalSize.y * 0.22);

        if (this.canvas.dataset) {
          this.canvas.dataset.carDebug = JSON.stringify({
            rawSize: [+size.x.toFixed(2), +size.y.toFixed(2), +size.z.toFixed(2)],
            finalSize: [+finalSize.x.toFixed(2), +finalSize.y.toFixed(2), +finalSize.z.toFixed(2)],
            finalMin: [+finalBox.min.x.toFixed(2), +finalBox.min.y.toFixed(2), +finalBox.min.z.toFixed(2)],
            finalMax: [+finalBox.max.x.toFixed(2), +finalBox.max.y.toFixed(2), +finalBox.max.z.toFixed(2)],
            tailX: +tailX.toFixed(2),
            tailY: +tailY.toFixed(2),
            tailZ: +tailZ.toFixed(2),
            rearZ: +this.carPrototypeRearZ.toFixed(2),
            exhaustY: +exhaustY.toFixed(2),
          });
        }

        if (this.headLenses[0]) this.headLenses[0].visible = false;
        if (this.headLenses[1]) this.headLenses[1].visible = false;
        if (this.headlightLeft) {
          this.headlightLeft.position.set(-headX, headY + 0.06, this.carPrototypeFrontZ);
          this.headlightLeft.target.position.set(-headX * 1.15, 0, this.carPrototypeFrontZ - 28);
        }
        if (this.headlightRight) {
          this.headlightRight.position.set(headX, headY + 0.06, this.carPrototypeFrontZ);
          this.headlightRight.target.position.set(headX * 1.15, 0, this.carPrototypeFrontZ - 28);
        }

        // Keep TWO crisp outer red tail-light bars visible & tucked flush on rear corners
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const lens = this.tailLenses[i];
          if (lens) {
            lens.visible = true;
            lens.position.set(side * tailX, tailY, tailZ);
          }
          const glow = this.tailRoadGlows[i];
          if (glow) {
            glow.position.set(side * tailX, 0.038, this.carPrototypeRearZ + 1.45);
          }
        }
        if (this.tailPointLeft) {
          this.tailPointLeft.position.set(-tailX - 0.16, 0.12, this.carPrototypeRearZ + 1.65);
        }
        if (this.tailPointRight) {
          this.tailPointRight.position.set(tailX + 0.16, 0.12, this.carPrototypeRearZ + 1.65);
        }

        // Align soft nitro flame plumes directly against the rear diffuser exhausts
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const plume = this.nitroPlumes[i];
          if (plume) {
            plume.position.set(side * (finalSize.x * 0.20), exhaustY, this.carPrototypeRearZ - 0.04);
          }
        }

        // Populate pooled rival car rigs using recolored clones of the sanitized prototype
        for (const rig of this.rivalRigs) {
          if (rig.model) {
            rig.group.remove(rig.model);
            this.disposeObject3D(rig.model);
          }
          const clone = this.createRecoloredRivalClone(model, rig.paintColor);
          rig.group.add(clone);
          rig.model = clone;

          for (let i = 0; i < 2; i++) {
            const side = i === 0 ? -1 : 1;
            const bar = rig.tailBars[i];
            if (bar) bar.position.set(side * tailX, tailY, tailZ);
            const glow = rig.tailGlows[i];
            if (glow) glow.position.set(side * tailX, 0.038, this.carPrototypeRearZ + 1.4);
          }
          rig.tailPointLeft.position.set(-tailX - 0.05, 0.18, this.carPrototypeRearZ + 0.9);
          rig.tailPointRight.position.set(tailX + 0.05, 0.18, this.carPrototypeRearZ + 0.9);
        }
      },
      undefined,
      () => {
        // Keep placeholder car if GLB fails to load
      }
    );
  }

  private applyGraphicsQuality(): void {
    const low = this.lowGraphics;
    if (this.renderer) {
      const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.25);
      this.renderer.setPixelRatio(dpr);
      this.renderer.shadowMap.enabled = !low;
      this.renderer.toneMappingExposure = low ? 1.05 : 0.56;
      this.renderer.setSize(this.width, this.height, false);
      this.composer?.setPixelRatio(dpr);
      this.composer?.setSize(this.width, this.height);
      this.bloomPass?.setSize(this.width, this.height);
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(low ? 0xd8e2f0 : 0x3b82f6);
      this.hemiLight.groundColor.setHex(low ? 0x40444c : 0x050911);
      this.hemiLight.intensity = low ? 1.15 : 0.14;
    }
    if (this.dirLight) {
      this.dirLight.castShadow = !low;
      this.dirLight.color.setHex(low ? 0xe5e7eb : 0x93c5fd);
      this.dirLight.intensity = low ? 1.05 : 0.24;
    }
    if (this.lowRearFillLight) {
      this.lowRearFillLight.visible = low;
    }
    if (this.roadMat) {
      this.roadMat.color.setHex(low ? 0x4b515b : 0x181e28);
      this.roadMat.roughness = low ? 0.68 : 0.20;
      this.roadMat.metalness = low ? 0.05 : 0.28;
      this.roadMat.needsUpdate = true;
    }
    if (this.headlightLeft) {
      this.headlightLeft.castShadow = !low;
    }
    if (this.headlightRight) {
      this.headlightRight.castShadow = !low;
    }
    if (this.scene) {
      if (low) {
        this.scene.environment = null;
      } else if (this.envMapTarget) {
        this.scene.environment = this.envMapTarget.texture;
      }
    }

    // Halve skyline building count in Low graphics
    for (const b of this.buildingPoolItems) {
      b.mesh.visible = low ? b.index % 2 === 0 : true;
    }

    // Halve street lamp density in Low graphics
    for (const l of this.lampPoolItems) {
      const show = low ? l.index % 2 === 0 : true;
      l.group.visible = show;
      l.poolPlane.visible = show;
    }
  }

  public setLowGraphics(enabled: boolean): void {
    if (this.lowGraphics === enabled) {
      return;
    }
    this.lowGraphics = enabled;
    this.applyGraphicsQuality();
    if (!enabled && !this.envMapTarget && this.renderer && this.scene && this.assetsBaseUri) {
      this.loadEnvironmentHdri(this.renderer, this.scene);
    }
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
  }

  public resize(widthPx: number, heightPx: number): void {
    if (this.disposed || this.webglFailed) {
      return;
    }
    const w = Math.max(1, Math.floor(widthPx));
    const h = Math.max(1, Math.floor(heightPx));
    if (w === this.width && h === this.height) {
      return;
    }
    this.width = w;
    this.height = h;

    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    if (this.renderer) {
      this.renderer.setSize(w, h, false);
    }
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
  }

  private updateRivals(
    rivals: readonly RacerRivalEntity[],
    playerDistanceMeters: number,
    safeDt: number
  ): void {
    const lerp = Math.min(1, safeDt * 9);
    for (let i = 0; i < this.rivalRigs.length; i++) {
      const rig = this.rivalRigs[i]!;
      const rival = rivals[i];
      if (!rival || !rig.model) {
        rig.group.visible = false;
        rig.active = false;
        continue;
      }

      const relDist = rival.distanceMeters - playerDistanceMeters;
      // Show rivals smoothly between 12m behind and 145m ahead
      if (relDist < -12 || relDist > 145) {
        rig.group.visible = false;
        rig.active = false;
        continue;
      }

      const laneOffset =
        typeof rival.lateralOffset === 'number'
          ? rival.lateralOffset
          : rival.lane === 0
            ? -0.78
            : rival.lane === 2
              ? 0.78
              : 0;
      const targetX = laneOffset * LATERAL_WORLD_SCALE;
      const targetZ = -relDist;

      if (!rig.active) {
        rig.smoothX = targetX;
        rig.smoothZ = targetZ;
        rig.active = true;
      } else {
        rig.smoothX += (targetX - rig.smoothX) * lerp;
        rig.smoothZ += (targetZ - rig.smoothZ) * lerp;
      }

      rig.group.visible = true;
      rig.group.position.set(rig.smoothX, 0, rig.smoothZ);
      rig.tailPointLeft.visible = !this.lowGraphics;
      rig.tailPointRight.visible = !this.lowGraphics;
    }
  }

  public renderFrame(renderState: GameSpecificRenderState, dt: number): void {
    if (this.disposed || this.webglFailed || !this.visible) {
      return;
    }
    if (!this.renderer || !this.scene || !this.camera || renderState.gameId !== 'typing-racer') {
      return;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
    const speedKmh = Math.max(0, renderState.speedKmh);
    const speedMps = speedKmh / 3.6;

    if (!this.reducedMotion) {
      this.scrollMeters += speedMps * safeDt;
      this.nitroTime += safeDt;
    }

    // Scroll asphalt PBR texture UVs toward the player
    const repeatYPerMeter = ROAD_TEXTURE_REPEAT_Y / ROAD_LENGTH;
    const texOffsetY = (this.scrollMeters * repeatYPerMeter) % 1;
    for (let i = 0; i < this.roadTextures.length; i++) {
      this.roadTextures[i]!.offset.y = texOffsetY;
    }

    // Scroll dashed lane dividers & roadside delineator posts
    const totalCycle = STRIPE_COUNT * STRIPE_SPACING;
    const wrapMod = this.scrollMeters % totalCycle;
    let idx = 0;
    for (let i = 0; i < STRIPE_COUNT; i++) {
      const rawZ = 20 - i * STRIPE_SPACING + wrapMod;
      const wrappedZ = rawZ > 24 ? rawZ - totalCycle : rawZ;
      for (let l = 0; l < 2; l++) {
        const dash = this.laneDashMeshes[idx++];
        if (dash) {
          dash.position.z = wrappedZ;
        }
      }
    }
    let postIdx = 0;
    for (let i = 0; i < STRIPE_COUNT; i++) {
      const rawZ = 20 - i * STRIPE_SPACING + wrapMod;
      const wrappedZ = rawZ > 24 ? rawZ - totalCycle : rawZ;
      for (let s = 0; s < 2; s++) {
        const post = this.curbMarkerMeshes[postIdx++];
        if (post) {
          post.position.z = wrappedZ;
        }
      }
    }

    // Scroll overhead highway street lamps & wet-road light pools
    const lampCycle = LAMP_PAIRS_HIGH * LAMP_SPACING;
    const lampMod = this.scrollMeters % lampCycle;
    for (const lamp of this.lampPoolItems) {
      const rawZ = 18 - lamp.index * LAMP_SPACING + lampMod;
      const wrappedZ = rawZ > 26 ? rawZ - lampCycle : rawZ;
      lamp.group.position.z = wrappedZ;
      lamp.poolPlane.position.z = wrappedZ;
    }

    // Parallax-scroll night city skyline skyscrapers toward the player
    const buildingCycle = BUILDING_PAIRS_HIGH * BUILDING_SPACING;
    const buildingMod = (this.scrollMeters * 0.78) % buildingCycle;
    for (const b of this.buildingPoolItems) {
      const rawZ = b.baseZ + buildingMod;
      const wrappedZ = rawZ > 28 ? rawZ - buildingCycle : rawZ;
      b.mesh.position.z = wrappedZ;
    }

    // Update car lateral position, steering & dual red tail lights
    const targetLateral = renderState.player?.lateralOffset ?? 0;
    const targetCarX = targetLateral * LATERAL_WORLD_SCALE;
    const lerpFactor = Math.min(1, safeDt * 12);
    this.smoothCarX += (targetCarX - this.smoothCarX) * lerpFactor;

    const steerAngle = renderState.player?.steeringAngleRad ?? 0;
    if (this.carGroup) {
      this.carGroup.position.x = this.smoothCarX;
      this.carGroup.rotation.y = -steerAngle * 0.55;
      this.carGroup.rotation.z = -steerAngle * 0.16;
    }

    const braking = Boolean(renderState.player?.braking);
    if (this.tailLensMat) {
      this.tailLensMat.emissiveIntensity = braking ? 5.2 : 3.1;
    }
    if (this.tailRoadGlowMat) {
      this.tailRoadGlowMat.opacity = braking ? 0.92 : 0.76;
    }
    const tailIntensity = braking ? 0.08 : 0.0;
    if (this.tailPointLeft) {
      this.tailPointLeft.intensity = tailIntensity;
    }
    if (this.tailPointRight) {
      this.tailPointRight.intensity = tailIntensity;
    }

    // Short, soft organic flickering nitro flame plumes (visible when nitroActive === true)
    const nitroActive = Boolean(renderState.nitroActive);
    if (this.canvas.dataset) {
      this.canvas.dataset.nitroActive = nitroActive ? 'true' : 'false';
      this.canvas.dataset.rivalsActive = String(this.getActiveRivalCount());
    }
    if (this.nitroGroup) {
      this.nitroGroup.visible = nitroActive;
      if (nitroActive) {
        const t = this.nitroTime;
        for (let i = 0; i < this.nitroPlumes.length; i++) {
          const plume = this.nitroPlumes[i]!;
          const phase = i * 2.17;
          const waveA = Math.sin(t * 47.0 + phase);
          const waveB = Math.sin(t * 83.0 + phase * 1.4 + 1.1);
          const lenScale = 0.88 + waveA * 0.11 + waveB * 0.07; // keeps total plume ~0.55–0.85m
          const widthScale = 0.94 + waveB * 0.08 + waveA * 0.05;
          plume.scale.set(widthScale, widthScale, lenScale);
          plume.rotation.y = Math.sin(t * 39.0 + phase) * 0.06;
          plume.rotation.x = Math.cos(t * 43.0 + phase) * 0.04;

          const innerMat = this.nitroInnerMats[i];
          const outerMat = this.nitroOuterMats[i];
          if (innerMat) innerMat.opacity = 0.80 + waveA * 0.12 + waveB * 0.06;
          if (outerMat) outerMat.opacity = 0.56 + waveB * 0.12 + waveA * 0.06;
        }
        if (this.nitroCoreMat) {
          this.nitroCoreMat.opacity = 0.72 + Math.sin(t * 64.0) * 0.14;
        }
      }
    }

    // Sync rival cars to renderState.rivals
    const playerDist = renderState.player?.distanceMeters ?? renderState.snapshot.distanceMeters ?? 0;
    this.updateRivals(renderState.rivals, playerDist, safeDt);

    // Chase camera with subtle nitro micro-shake & FOV boost (disabled when lowGraphics || reducedMotion)
    const allowFx = !this.lowGraphics && !this.reducedMotion;
    let shakeX = 0;
    let shakeY = 0;
    if (nitroActive && allowFx) {
      shakeX = Math.sin(this.nitroTime * 61.3) * 0.032;
      shakeY = Math.cos(this.nitroTime * 73.7) * 0.022;
    }

    const camLerp = Math.min(1, safeDt * 7.5);
    this.smoothCamX += (this.smoothCarX * 0.85 - this.smoothCamX) * camLerp;
    this.camera.position.set(this.smoothCamX + shakeX, 2.38 + shakeY, 6.25);
    this.camera.lookAt(this.smoothCarX * 0.72, 0.85, -16);

    const speedFovBoost = allowFx ? Math.min(9, (speedKmh / 280) * 9) : 0;
    const nitroFovBoost = nitroActive && allowFx ? 6 : 0;
    const targetFov = 55 + speedFovBoost + nitroFovBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, safeDt * 5);
      this.camera.updateProjectionMatrix();
    }

    // Render with Bloom (unless lowGraphics is enabled)
    if (!this.lowGraphics && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.recordFpsTick();
  }

  private recordFpsTick(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.fpsWindowStartMs === 0) {
      this.fpsWindowStartMs = now;
    }
    this.fpsFrameCount++;
    const elapsed = now - this.fpsWindowStartMs;
    if (elapsed >= 500) {
      this.currentFps = Math.round((this.fpsFrameCount * 1000) / elapsed);
      this.fpsFrameCount = 0;
      this.fpsWindowStartMs = now;
    }
  }

  public getFps(): number {
    return this.currentFps;
  }

  public isLowGraphics(): boolean {
    return this.lowGraphics;
  }

  public isWebGLFailed(): boolean {
    return this.webglFailed;
  }

  public hasLoadedCarModel(): boolean {
    return this.loadedCarModel !== null;
  }

  public getActiveRivalCount(): number {
    let count = 0;
    for (const r of this.rivalRigs) {
      if (r.active) count++;
    }
    return count;
  }

  public isNitroVisible(): boolean {
    return Boolean(this.nitroGroup?.visible);
  }

  private disposeObject3D(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          for (const mat of mesh.material) {
            mat.dispose();
          }
        } else {
          mesh.material.dispose();
        }
      }
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);

    if (this.skyTexture) {
      this.skyTexture.dispose();
      this.skyTexture = null;
    }
    if (this.contactShadowTexture) {
      this.contactShadowTexture.dispose();
      this.contactShadowTexture = null;
    }
    if (this.tailReflectionTexture) {
      this.tailReflectionTexture.dispose();
      this.tailReflectionTexture = null;
    }
    if (this.lampPoolTexture) {
      this.lampPoolTexture.dispose();
      this.lampPoolTexture = null;
    }
    if (this.nitroInnerTexture) {
      this.nitroInnerTexture.dispose();
      this.nitroInnerTexture = null;
    }
    if (this.nitroOuterTexture) {
      this.nitroOuterTexture.dispose();
      this.nitroOuterTexture = null;
    }
    if (this.nitroNozzleTexture) {
      this.nitroNozzleTexture.dispose();
      this.nitroNozzleTexture = null;
    }
    for (const tex of this.buildingTextures) {
      tex.dispose();
    }
    this.buildingTextures = [];
    for (const tex of this.roadTextures) {
      tex.dispose();
    }
    this.roadTextures = [];

    if (this.envMapTarget) {
      this.envMapTarget.dispose();
      this.envMapTarget = null;
    }

    if (this.scene) {
      this.disposeObject3D(this.scene);
      this.scene.clear();
      this.scene = null;
    }

    if (this.dirLight) {
      this.dirLight.shadow.map?.dispose();
      this.dirLight = null;
    }
    this.hemiLight = null;
    this.lowRearFillLight = null;
    this.roadMat = null;

    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    this.laneDashMeshes = [];
    this.curbMarkerMeshes = [];
    this.lampPoolItems = [];
    this.buildingPoolItems = [];
    this.rivalRigs = [];
    this.headLenses = [];
    this.tailLenses = [];
    this.tailRoadGlows = [];
    this.nitroPlumes = [];
    this.nitroInnerMats = [];
    this.nitroOuterMats = [];
    this.nitroCoreMat = null;
    this.nitroGroup = null;
    this.horizonSkyline = null;
    this.carGroup = null;
    this.placeholderCar = null;
    this.loadedCarModel = null;
    this.carPrototype = null;
    this.camera = null;
  }
}
