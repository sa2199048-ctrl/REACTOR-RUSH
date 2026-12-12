import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getCarSpec } from '../game/catalog';
import { buildCarRig, CarRig } from '../game/carMesh';

interface CarPreview3DProps {
  carId: string;
  color: string;
  className?: string;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function CarPreview3D({ carId, color, className = '' }: CarPreview3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<CarRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const dragAngleRef = useRef(0.65);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const w = container.clientWidth || 420;
    const h = container.clientHeight || 240;
    renderer.setSize(w, h);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
    camera.position.set(0, 2.05, 5.8);
    camera.lookAt(0, 0.55, 0);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 1.1);
    const key = new THREE.DirectionalLight(0xfffbeb, 2.2);
    key.position.set(5, 7, 6);
    const rim = new THREE.DirectionalLight(0x06b6d4, 1.4);
    rim.position.set(-6, 3, -5);
    scene.add(hemi, key, rim);

    // Sleek turntable plinth
    const discGeo = new THREE.CylinderGeometry(2.75, 2.9, 0.16, 40);
    const discMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.7,
      roughness: 0.3,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.08;
    scene.add(disc);

    const ringGeo = new THREE.RingGeometry(2.65, 2.75, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.01;
    scene.add(ring);

    const spec = getCarSpec(carId);
    const rig = buildCarRig(spec.archetype, color);
    rig.group.rotation.y = dragAngleRef.current;
    scene.add(rig.group);
    rigRef.current = rig;

    let animId = 0;
    let disposed = false;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        animId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) return;
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          animId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          animId = window.setTimeout(cb, 80);
        }
      };
      animId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      if (!draggingRef.current) {
        dragAngleRef.current += dt * 0.55;
      }
      if (rigRef.current) {
        rigRef.current.group.rotation.y = dragAngleRef.current;
      }
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else animId = requestAnimationFrame(tick);
    };

    tick();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const nw = container.clientWidth || 420;
      const nh = container.clientHeight || 240;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      clearTimeout(animId);
      ro.disconnect();
      rigRef.current?.dispose();
      discGeo.dispose();
      discMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [carId]);

  useEffect(() => {
    rigRef.current?.setColor(color);
  }, [color]);

  return (
    <div
      ref={mountRef}
      data-testid="car-preview-3d"
      onPointerDown={(e) => {
        draggingRef.current = true;
        lastXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        const dx = e.clientX - lastXRef.current;
        lastXRef.current = e.clientX;
        dragAngleRef.current += dx * 0.01;
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
      className={`cursor-grab active:cursor-grabbing ${className}`}
      aria-label="Interactive 3D Car Preview"
    />
  );
}
