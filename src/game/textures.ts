import * as THREE from 'three';

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  startLineMap: THREE.CanvasTexture;
  arrowDecalMap: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  oilMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. 4-Lane Asphalt Texture (U = across road 0..1, V = along road repeating)
  const [asphaltCanvas, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#252932';
  actx.fillRect(0, 0, 512, 512);

  // Fine asphalt grain
  for (let i = 0; i < 14000; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137 + Math.floor(i / 512) * 31) % 512;
    const shade = 28 + ((i * 19) % 24);
    actx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    actx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear lanes for 4 racing lanes
  const laneCenters = [0.16, 0.38, 0.62, 0.84];
  for (const c of laneCenters) {
    const grad = actx.createLinearGradient((c - 0.06) * 512, 0, (c + 0.06) * 512, 0);
    grad.addColorStop(0, 'rgba(10,12,16,0)');
    grad.addColorStop(0.5, 'rgba(10,12,16,0.22)');
    grad.addColorStop(1, 'rgba(10,12,16,0)');
    actx.fillStyle = grad;
    actx.fillRect((c - 0.06) * 512, 0, 0.12 * 512, 512);
  }

  // Road shoulders / Yellow edge lines
  actx.fillStyle = '#eab308';
  actx.fillRect(16, 0, 8, 512);
  actx.fillRect(512 - 24, 0, 8, 512);

  // Double yellow center line
  actx.fillStyle = '#facc15';
  actx.fillRect(250, 0, 4, 512);
  actx.fillRect(258, 0, 4, 512);

  // White dashed lane dividers (separating 4 lanes)
  actx.fillStyle = '#f8fafc';
  for (let y = 24; y < 512; y += 128) {
    actx.fillRect(134, y, 6, 72);
    actx.fillRect(372, y, 6, 72);
  }

  const asphaltMap = new THREE.CanvasTexture(asphaltCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.ClampToEdgeWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = maxAnisotropy;

  // 2. Asphalt Bump Map
  const [bumpCanvas, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const v = 95 + ((i * 29) % 70);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
  }
  const asphaltBump = new THREE.CanvasTexture(bumpCanvas);
  asphaltBump.wrapS = THREE.RepeatWrapping;
  asphaltBump.wrapT = THREE.RepeatWrapping;
  asphaltBump.anisotropy = maxAnisotropy;

  // 3. Red/White racing curb texture
  const [curbCanvas, cctx] = makeCanvas(128, 256);
  cctx.fillStyle = '#dc2626';
  cctx.fillRect(0, 0, 128, 128);
  cctx.fillStyle = '#f8fafc';
  cctx.fillRect(0, 128, 128, 128);
  const curbMap = new THREE.CanvasTexture(curbCanvas);
  curbMap.colorSpace = THREE.SRGBColorSpace;
  curbMap.wrapS = THREE.RepeatWrapping;
  curbMap.wrapT = THREE.RepeatWrapping;
  curbMap.anisotropy = maxAnisotropy;

  // 4. Start / Finish checkered strip
  const [startCanvas, sctx] = makeCanvas(512, 128);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      sctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const startLineMap = new THREE.CanvasTexture(startCanvas);
  startLineMap.colorSpace = THREE.SRGBColorSpace;
  startLineMap.anisotropy = maxAnisotropy;

  // 5. Road direction arrow decal
  const [arrowCanvas, arctx] = makeCanvas(256, 256);
  arctx.clearRect(0, 0, 256, 256);
  arctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  arctx.beginPath();
  arctx.moveTo(128, 24);
  arctx.lineTo(220, 130);
  arctx.lineTo(165, 130);
  arctx.lineTo(165, 226);
  arctx.lineTo(91, 226);
  arctx.lineTo(91, 130);
  arctx.lineTo(36, 130);
  arctx.closePath();
  arctx.fill();
  const arrowDecalMap = new THREE.CanvasTexture(arrowCanvas);
  arrowDecalMap.colorSpace = THREE.SRGBColorSpace;
  arrowDecalMap.anisotropy = maxAnisotropy;

  // 6. Hazard construction stripe
  const [hazCanvas, hctx] = makeCanvas(256, 128);
  hctx.fillStyle = '#f59e0b';
  hctx.fillRect(0, 0, 256, 128);
  hctx.fillStyle = '#111827';
  for (let x = -128; x < 384; x += 64) {
    hctx.beginPath();
    hctx.moveTo(x, 0);
    hctx.lineTo(x + 32, 0);
    hctx.lineTo(x - 32, 128);
    hctx.lineTo(x - 64, 128);
    hctx.closePath();
    hctx.fill();
  }
  const hazardMap = new THREE.CanvasTexture(hazCanvas);
  hazardMap.colorSpace = THREE.SRGBColorSpace;
  hazardMap.wrapS = THREE.RepeatWrapping;
  hazardMap.wrapT = THREE.RepeatWrapping;

  // 7. Iridescent Oil Patch
  const [oilCanvas, octx] = makeCanvas(256, 256);
  octx.clearRect(0, 0, 256, 256);
  const oGrad = octx.createRadialGradient(128, 128, 18, 128, 128, 118);
  oGrad.addColorStop(0, 'rgba(12, 10, 20, 0.96)');
  oGrad.addColorStop(0.45, 'rgba(56, 28, 82, 0.9)');
  oGrad.addColorStop(0.7, 'rgba(18, 84, 92, 0.85)');
  oGrad.addColorStop(0.88, 'rgba(20, 20, 28, 0.65)');
  oGrad.addColorStop(1, 'rgba(20, 20, 28, 0)');
  octx.fillStyle = oGrad;
  octx.beginPath();
  octx.ellipse(128, 128, 116, 98, 0.3, 0, Math.PI * 2);
  octx.fill();
  const oilMap = new THREE.CanvasTexture(oilCanvas);
  oilMap.colorSpace = THREE.SRGBColorSpace;

  // 8. Water Puddle
  const [watCanvas, wctx] = makeCanvas(256, 256);
  wctx.clearRect(0, 0, 256, 256);
  const wGrad = wctx.createRadialGradient(128, 128, 14, 128, 128, 116);
  wGrad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
  wGrad.addColorStop(0.65, 'rgba(14, 116, 144, 0.6)');
  wGrad.addColorStop(0.9, 'rgba(125, 211, 252, 0.38)');
  wGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  wctx.fillStyle = wGrad;
  wctx.beginPath();
  wctx.ellipse(128, 128, 114, 102, -0.25, 0, Math.PI * 2);
  wctx.fill();
  const waterMap = new THREE.CanvasTexture(watCanvas);
  waterMap.colorSpace = THREE.SRGBColorSpace;

  // 9. Contact Shadow Disc
  const [shadCanvas, shctx] = makeCanvas(128, 128);
  const shGrad = shctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  shGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shctx.fillStyle = shGrad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shadCanvas);

  return {
    asphaltMap,
    asphaltBump,
    curbMap,
    startLineMap,
    arrowDecalMap,
    hazardMap,
    oilMap,
    waterMap,
    contactShadowMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      curbMap.dispose();
      startLineMap.dispose();
      arrowDecalMap.dispose();
      hazardMap.dispose();
      oilMap.dispose();
      waterMap.dispose();
      contactShadowMap.dispose();
    },
  };
}
