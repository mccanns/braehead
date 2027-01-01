const DEFAULT_CONFIG = {
  model: { url: 'braehead_quest.glb', version: '1' },
  graphics: {
    antialias: true,
    framebufferScaleFactor: 1.3,
    foveationLevel: 1,
    maxAnisotropy: 8
  },
  views: {
    defaultMode: 'tabletop',
    humanLabel: 'Human View',
    tabletopLabel: 'Tabletop View',
    desktop: { camPos: { x: 0, y: 1.85, z: 0.15 }, mineScale: 0.0016 },
    tabletop: {
      minePos: { x: 0, y: 0.9, z: -1.2 },
      mineRot: { x: 0, y: 0, z: 0 },
      mineScale: 0.0008,
      minScale: 0.0002,
      maxScale: 0.015
    },
    human: { rigPos: { x: -344.5, y: 26.6, z: -296.0 }, rigRotY: 135 }
  },
  controls: {
    tabletopMoveSpeed: 0.85,
    tabletopSpinDegPerSec: 65,
    tabletopZoomRate: 0.9,
    humanWalkSpeed: 4.5,
    humanLiftSpeed: 14.0,
    humanTurnDegPerSec: 55,
    sprintMultiplier: 4.0,
    stickDeadzone: 0.12,
    humanRightStickDeadzone: 0.15,
    rayPitchDeg: -45,
    rayFar: 5,
    toggleKey: 'l'
  },
  popup: {
    distance: 1.05,
    panelWidth: 0.84,
    bgColor: '#1e293b',
    accentColor: '#38bdf8',
    saveColor: '#16a34a',
    resetColor: '#dc2626',
    showHud: false
  },
  layers: {},
  bookmarks: [],
  sources: []
};

async function loadJsonSafe(path) {
  try {
    const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch (_) {
    return null;
  }
}

async function loadViewerConfig() {
  const userCfg = await loadJsonSafe('./config.json');
  if (!userCfg) return DEFAULT_CONFIG;
  return {
    model: { ...DEFAULT_CONFIG.model, ...(userCfg.model || {}) },
    graphics: { ...DEFAULT_CONFIG.graphics, ...(userCfg.graphics || {}) },
    views: {
      defaultMode: (userCfg.views && userCfg.views.defaultMode) || DEFAULT_CONFIG.views.defaultMode,
      humanLabel: (userCfg.views && userCfg.views.humanLabel) || DEFAULT_CONFIG.views.humanLabel,
      tabletopLabel: (userCfg.views && userCfg.views.tabletopLabel) || DEFAULT_CONFIG.views.tabletopLabel,
      desktop: { ...DEFAULT_CONFIG.views.desktop, ...((userCfg.views && userCfg.views.desktop) || {}) },
      tabletop: { ...DEFAULT_CONFIG.views.tabletop, ...((userCfg.views && userCfg.views.tabletop) || {}) },
      human: { ...DEFAULT_CONFIG.views.human, ...((userCfg.views && userCfg.views.human) || {}) }
    },
    controls: { ...DEFAULT_CONFIG.controls, ...(userCfg.controls || {}) },
    popup: { ...DEFAULT_CONFIG.popup, ...(userCfg.popup || {}) },
    layers: userCfg.layers || {},
    bookmarks: Array.isArray(userCfg.bookmarks) ? userCfg.bookmarks : [],
    sources: Array.isArray(userCfg.sources) ? userCfg.sources : []
  };
}

const DEFAULTS_KEY = 'aikenhead_vr_defaults_v1';
const BOOKMARKS_KEY = 'aikenhead_view_bookmarks_v1';

function readSavedPrefs() {
  try {
    const raw = window.localStorage.getItem(DEFAULTS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function loadBookmarks(configBookmarks) {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return Array.isArray(configBookmarks) ? [...configBookmarks] : [];
}

function saveBookmarks(list) {
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(list));
  } catch (_) {}
}

function buildLayerGroups(rootObj, layersCfg, savedPrefs) {
  const shaftRe = /shaft|pit|borehole|no1|no2|downcast|upcast|column|tube|winding/i;
  const defaultRoadSeams = [
    { key: 'index', label: 'Index Limestone', regex: /index|limestone/i },
    { key: 'igneous', label: 'Intrusive Dolerite', regex: /igneous|dolerite/i },
    { key: 'sclutty', label: 'Sclutty', regex: /sclutty/i },
    { key: 'smithy', label: 'Smithy', regex: /smithy/i },
    { key: 'main', label: 'Main', regex: /main/i },
    { key: 'jewel', label: 'Jewel', regex: /jewel/i },
    { key: 'geordies', label: 'Geordies', regex: /geordies/i }
  ];

  const defs = [
    { key: 'surface', fallback: 'Surface', hasOpacity: true, defaultVisible: true, pat: 'surface|terrain|ground|dem|dtm|dsm|lidar|sat|hillshade|slope|building|roof|wall' },
    { key: 'mine', fallback: 'Mine Workings', hasOpacity: true, defaultVisible: true, pat: 'mine|seam|index|limestone|igneous|dolerite|smithy|sclutty|main|jewel|geordies|upper|ell|humph|splint|stoop|room|working|gallery|colliery|underground' },
    { key: 'roads', fallback: 'Roads', hasOpacity: false, defaultVisible: true, pat: 'road|roadway|street|lane|avenue|drive|highway|track|footpath|path' },
    { key: 'faults', fallback: 'Faults', hasOpacity: true, defaultVisible: false, pat: 'fault|dyke|dike|throw|plane|fracture|slip' },
    { key: 'overburden', fallback: 'Overburden (Drift)', hasOpacity: true, defaultVisible: false, pat: 'overburden|rockhead' }
  ];

    const groups = defs.map((d) => {
    const u = layersCfg[d.key] || {};
    const savedL = savedPrefs && savedPrefs.layers && savedPrefs.layers[d.key];
    const savedSubs = (savedL && savedL.children) || {};
    const savedParts = (savedL && savedL.parts) || {};
    const initVis = u.defaultVisible !== undefined ? Boolean(u.defaultVisible) : d.defaultVisible;

    const partToggles = Array.isArray(u.partToggles)
      ? u.partToggles.map((p) => {
          const defV = p.defaultVisible !== undefined ? Boolean(p.defaultVisible) : true;
          return {
            key: p.key,
            label: p.label,
            regex: new RegExp(p.pattern, 'i'),
            defaultVisible: defV,
            visible: typeof savedParts[p.key] === 'boolean' ? savedParts[p.key] : defV
          };
        })
      : [];

    let subDefs = [];
    if (Array.isArray(u.subLayers)) {
      subDefs = u.subLayers.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color || null,
        regex: s.pattern ? new RegExp(s.pattern, 'i') : null,
        defaultVisible: s.defaultVisible,
        isFallback: Boolean(s.isFallback)
      }));
    } else if (d.key === 'roads') {
      subDefs = [
        ...defaultRoadSeams.map((s) => ({ ...s, isFallback: false })),
        { key: 'other', label: 'Shafts & Other', regex: null, isFallback: true }
      ];
    }

    const isExclusive = Boolean(u.exclusive);
    const children = subDefs.map((s, si) => {
      const childDefVis = s.defaultVisible !== undefined
        ? Boolean(s.defaultVisible)
        : (isExclusive ? si === 0 : true);
      return {
        key: s.key,
        label: s.label,
        color: s.color,
        regex: s.regex,
        isFallback: s.isFallback,
        defaultVisible: childDefVis,
        visible: typeof savedSubs[s.key] === 'boolean' ? savedSubs[s.key] : childDefVis,
        meshes: []
      };
    });

    return {
      key: d.key,
      label: u.label || d.fallback,
      subLabel: u.subLabel || 'Seams',
      exclusive: isExclusive,
      columns: typeof u.columns === 'number' ? u.columns : null,
      hasOpacity: u.hasOpacity !== undefined ? Boolean(u.hasOpacity) : d.hasOpacity,
      defaultVisible: initVis,
      cfgDefaultOpacity: typeof u.defaultOpacity === 'number' ? u.defaultOpacity : null,
      defaultOpacity: typeof u.defaultOpacity === 'number' ? u.defaultOpacity : 1.0,
      visible: savedL && typeof savedL.visible === 'boolean' ? savedL.visible : initVis,
      savedOpacity: savedL && typeof savedL.opacity === 'number' ? savedL.opacity : null,
      opacity: 1.0,
      regex: new RegExp(u.pattern || d.pat, 'i'),
      expanded: isExclusive,
      partToggles,
      children,
      meshes: [],
      materials: []
    };
  });


  const seenMats = groups.map(() => new Set());
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  rootObj.traverse((node) => {
    if (!node.isMesh) return;
    const p1 = (node.parent && node.parent.name) || '';
    const p2 = (node.parent && node.parent.parent && node.parent.parent.name) || '';
    const p3 = (node.parent && node.parent.parent && node.parent.parent.parent && node.parent.parent.parent.name) || '';
    const tag = `${node.name || ''} ${p1} ${p2} ${p3} ${(node.material && node.material.name) || ''}`;
    box.setFromObject(node);
    box.getSize(size);
    const isVerticalShaft = !box.isEmpty() && size.y > 15 && size.y > Math.max(size.x, size.z) * 3.5;

    let idx = 1;
    if (groups[4] && groups[4].regex.test(tag)) {
      idx = 4;
    } else if (groups[3].regex.test(tag)) {
      idx = 3;
    } else if (shaftRe.test(tag) || isVerticalShaft || groups[2].regex.test(tag)) {
      idx = 2;
    } else if (groups[0].regex.test(tag)) {
      idx = 0;
    }

    groups[idx].meshes.push(node);

    if (groups[idx].children.length > 0) {
      const fallbackChild = groups[idx].children.find((c) => c.isFallback);
      let matchedChild = null;
      if (!(idx === 2 && (shaftRe.test(tag) || isVerticalShaft))) {
        matchedChild = groups[idx].children.find((c) => c.regex && c.regex.test(tag));
      }
      const targetChild = matchedChild || fallbackChild;
      if (targetChild) targetChild.meshes.push(node);
    }

    const mats = Array.isArray(node.material) ? node.material : [node.material];
    mats.forEach((m, mi) => {
      if (!m) return;
      if (!m.userData._clonedForLayer) {
        const cloned = m.clone();
        cloned.userData._clonedForLayer = true;
        if (Array.isArray(node.material)) node.material[mi] = cloned;
        else node.material = cloned;
        m = cloned;
      }
      if (!seenMats[idx].has(m)) {
        seenMats[idx].add(m);
        groups[idx].materials.push(m);
      }
    });
  });

  groups.forEach((g) => {
    g.children = g.children.filter((c) => c.meshes.length > 0 || Boolean(c.color));
    const glbOp = g.materials.length > 0 && typeof g.materials[0].opacity === 'number' ? g.materials[0].opacity : 1.0;
    g.defaultOpacity = g.cfgDefaultOpacity !== null ? g.cfgDefaultOpacity : glbOp;
    g.opacity = g.savedOpacity !== null ? g.savedOpacity : g.defaultOpacity;
  });

  return groups.filter((g) => g.meshes.length > 0);
}


AFRAME.registerComponent('dual-mode-navigator', {
  init: async function () {
    const cfg = await loadViewerConfig();
    this.cfg = cfg;
    const c = cfg.controls;
    const g = cfg.graphics;
    const scene = this.el;

    const isHeadsetPresenting = () =>
      Boolean(scene.renderer && scene.renderer.xr && scene.renderer.xr.isPresenting);

    const isTouchDevice = () =>
      Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    const applyXrGraphics = () => {
      scene.setAttribute('webxr', `optionalFeatures: local-floor, bounded-floor, hand-tracking; foveationLevel: ${g.foveationLevel}`);
      if (scene.renderer && scene.renderer.xr) {
        scene.renderer.xr.setFramebufferScaleFactor(g.framebufferScaleFactor);
        if (typeof scene.renderer.xr.setFoveation === 'function') {
          scene.renderer.xr.setFoveation(g.foveationLevel);
        }
      }
    };
    if (scene.hasLoaded) applyXrGraphics();
    else scene.addEventListener('loaded', applyXrGraphics, { once: true });

    const saved = readSavedPrefs();
    const defaultShowHud = Boolean(cfg.popup.showHud);
    let showHud = saved && typeof saved.showHud === 'boolean' ? saved.showHud : defaultShowHud;

    this.mode = cfg.views.defaultMode || 'tabletop';
    this.bookmarks = loadBookmarks(cfg.bookmarks);
    this.layerGroups = [];
    this.grips = { left: false, right: false };
    this.triggers = { left: false, right: false };
    this.leftStick = { x: 0, y: 0 };
    this.rightStick = { x: 0, y: 0 };
    this.keys = {};
    this.touchMove = { x: 0, y: 0 };
    this.touchLift = 0;
    this.prevPos = new THREE.Vector3();
    this.prevQuat = new THREE.Quaternion();
    this.prevDist = 0;

    const amb = document.createElement('a-entity');
    amb.setAttribute('light', 'type: ambient; color: #ffffff; intensity: 0.85');
    scene.appendChild(amb);

    const dir = document.createElement('a-entity');
    dir.setAttribute('light', 'type: directional; color: #ffffff; intensity: 0.85');
    dir.setAttribute('position', '1 3 2');
    scene.appendChild(dir);

    const underDir = document.createElement('a-entity');
    underDir.setAttribute('light', 'type: directional; color: #e2e8f0; intensity: 0.75');
    underDir.setAttribute('position', '-1 -3 -2');
    scene.appendChild(underDir);

    const mineEl = document.createElement('a-entity');
    mineEl.id = 'mineModel';
    const ver = cfg.model.version ? `?v=${encodeURIComponent(cfg.model.version)}` : '';
    mineEl.setAttribute('gltf-model', `url(${cfg.model.url}${ver})`);
    scene.appendChild(mineEl);

    const rigEl = document.createElement('a-entity');
    rigEl.id = 'rig';
    scene.appendChild(rigEl);

    const camEl = document.createElement('a-entity');
    camEl.id = 'camera';
    camEl.setAttribute('camera', 'near: 0.05; far: 5000');
    camEl.setAttribute('look-controls', 'enabled: false; magicWindowTrackingEnabled: false');
    camEl.setAttribute('position', '0 0 0');
    rigEl.appendChild(camEl);

    const hud = document.createElement('a-text');
    hud.setAttribute('position', '0 -0.45 -1.2');
    hud.setAttribute('align', 'center');
    hud.setAttribute('width', '1.35');
    hud.setAttribute('color', '#e2e8f0');
    hud.setAttribute('visible', showHud);
    camEl.appendChild(hud);
    const keepHudOnTop = () => {
      hud.object3D.traverse((obj) => {
        obj.renderOrder = 9998;
        if (obj.material) { obj.material.depthTest = false; obj.material.depthWrite = false; }
      });
    };
    hud.addEventListener('textfontset', keepHudOnTop);

    let rayEl = null;
    let rayDot = null;
    const makeHand = (handSide, color, withRay) => {
      const hand = document.createElement('a-entity');
      hand.setAttribute('oculus-touch-controls', 'hand: ' + handSide);
      if (withRay) {
        rayEl = document.createElement('a-entity');
        rayEl.setAttribute('rotation', `${c.rayPitchDeg} 0 0`);
        rayEl.setAttribute(
          'raycaster',
          `objects: .vr-ui-panel; far: ${c.rayFar}; enabled: false; showLine: true; lineColor: ${cfg.popup.accentColor}; lineOpacity: 0.9`
        );
        rayEl.setAttribute('line', 'visible: false');
        hand.appendChild(rayEl);

        rayDot = document.createElement('a-sphere');
        rayDot.setAttribute('radius', '0.012');
        rayDot.setAttribute('material', 'color: #facc15; shader: flat; transparent: true; opacity: 0.99; depthTest: false; depthWrite: false');
        rayDot.setAttribute('visible', 'false');
        scene.appendChild(rayDot);
        rayDot.addEventListener('loaded', () => {
          const mesh = rayDot.getObject3D('mesh');
          if (mesh) mesh.renderOrder = 10000;
        });
      }
      const dot = document.createElement('a-sphere');
      dot.setAttribute('radius', '0.025');
      dot.setAttribute('color', color);
      hand.appendChild(dot);
      rigEl.appendChild(hand);
      return hand;
    };

    const leftHand = makeHand('left', cfg.popup.accentColor, false);
    const rightHand = makeHand('right', '#f43f5e', true);

    this.mineObj = mineEl.object3D;
    this.rigObj = rigEl.object3D;
    this.camObj = camEl.object3D;
    this.leftObj = leftHand.object3D;
    this.rightObj = rightHand.object3D;
    this.hudEl = hud;

    const uiCanvas = document.getElementById('ui-canvas-2d');
    const uiCtx = uiCanvas.getContext('2d');
    let vrTex = new THREE.CanvasTexture(uiCanvas);
    vrTex.colorSpace = THREE.SRGBColorSpace;
    vrTex.anisotropy = 8;

    const vrPanelEl = document.createElement('a-plane');
    vrPanelEl.classList.add('vr-ui-panel');
    vrPanelEl.setAttribute('visible', 'false');
    vrPanelEl.setAttribute('width', String(cfg.popup.panelWidth));
    vrPanelEl.setAttribute('height', '1');
    vrPanelEl.object3D.scale.set(1, (cfg.popup.panelWidth * uiCanvas.height) / uiCanvas.width, 1);
    vrPanelEl.setAttribute('material', 'shader: flat; side: double; transparent: true');
    scene.appendChild(vrPanelEl);
    vrPanelEl.addEventListener('loaded', () => {
      const mesh = vrPanelEl.getObject3D('mesh');
      if (mesh && mesh.material) {
        mesh.material.map = vrTex;
        mesh.material.depthTest = false;
        mesh.material.needsUpdate = true;
        mesh.renderOrder = 9999;
      }
    });

    const applyLayerState = (layer) => {
      const partAllowed = (mesh) => {
        if (!layer.partToggles || layer.partToggles.length === 0) return true;
        const p1 = (mesh.parent && mesh.parent.name) || '';
        const p2 = (mesh.parent && mesh.parent.parent && mesh.parent.parent.name) || '';
        const p3 = (mesh.parent && mesh.parent.parent && mesh.parent.parent.parent && mesh.parent.parent.parent.name) || '';
        const tag = `${mesh.name || ''} ${p1} ${p2} ${p3}`;
        const matched = layer.partToggles.find((pt) => pt.regex.test(tag));
        return matched ? matched.visible : true;
      };

      if (layer.children && layer.children.length > 0) {
        layer.children.forEach((sub) => {
          const subVis = layer.visible && sub.visible;
          sub.meshes.forEach((m) => { m.visible = subVis && partAllowed(m); });
        });
      } else {
        layer.meshes.forEach((m) => { m.visible = layer.visible && partAllowed(m); });
      }
     const op = layer.hasOpacity ? layer.opacity : 1.0;
     layer.materials.forEach((mat) => {
       mat.opacity = op;
       mat.transparent = op < 0.999;
       mat.depthWrite = op >= 0.999;
       mat.polygonOffset = false;
       mat.needsUpdate = true;
     });
     layer.meshes.forEach((m) => {
       const tag = `${m.name || ''} ${(m.parent && m.parent.name) || ''}`;
       const isOutcrop = layer.key === 'mine' && /outcrop/i.test(tag);
       if (isOutcrop || layer.key === 'faults') {
         const mats = Array.isArray(m.material) ? m.material : [m.material];
         mats.forEach((mat) => {
           if (!mat) return;
           mat.polygonOffset = true;
           mat.polygonOffsetFactor = -2;
           mat.polygonOffsetUnits = -2;
           mat.needsUpdate = true;
         });
       }
     });

    };

    let hitBoxes = [];
    let activeSlider = null;
    let menuOpen = false;
    let hoveredTip = null;
    const PART_TIPS = {
      outcrops: 'Shows where each seam would meet the ground if there were no soil or boulder clay on top. Where drift covers the rock, the true outcrop lies beneath the surface.',
      sheets: 'Shows the projected underground seam layer. Because soil and boulder clay thickness varies between boreholes, each seam may end slightly earlier or later than shown.'
    };

    const roundRect = (x, y, w, h, r) => {
      uiCtx.beginPath();
      uiCtx.roundRect(x, y, w, h, r);
    };

    const drawUi = () => {
      const W = uiCanvas.width;
      const inVr = isHeadsetPresenting();
      const pad = 32;

      // Calculate exact dynamic height so there is no dead space at the bottom
      let calcY = 104;
      this.layerGroups.forEach((layer) => {
        calcY += 68;
        if (layer.expanded && layer.children && layer.children.length > 0) {
          const cols = layer.columns || (layer.exclusive ? 1 : 2);
          const subRows = Math.ceil(layer.children.length / cols);
          const partExtra = (layer.partToggles && layer.partToggles.length > 0) ? 50 : 0;
          calcY += subRows * 46 + 32 + partExtra;
        }
      });
      if (inVr) calcY += 58;
      const bmCount = this.bookmarks.length + 1 + (!inVr && this.bookmarks.length > 0 ? 1 : 0);
      const bmRows = Math.max(1, Math.ceil(bmCount / 3));
      const H = calcY + 28 + bmRows * 54 + 78;

      if (uiCanvas.height !== H) {
        uiCanvas.height = H;
        vrPanelEl.object3D.scale.y = (cfg.popup.panelWidth * H) / W;
        const mesh = vrPanelEl.getObject3D('mesh');
        if (mesh && mesh.material) {
          if (vrTex) vrTex.dispose();
          vrTex = new THREE.CanvasTexture(uiCanvas);
          vrTex.colorSpace = THREE.SRGBColorSpace;
          vrTex.minFilter = THREE.LinearFilter;
          vrTex.magFilter = THREE.LinearFilter;
          mesh.material.map = vrTex;
          mesh.material.needsUpdate = true;
        }
      }

      hitBoxes = [];
      uiCtx.clearRect(0, 0, W, H);

      // Panel background & border
      roundRect(0, 0, W, H, 24);
      uiCtx.fillStyle = cfg.popup.bgColor || '#0f172a';
      uiCtx.fill();
      uiCtx.lineWidth = 2.5;
      uiCtx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      uiCtx.stroke();

      // Header
      uiCtx.fillStyle = '#f8fafc';
      uiCtx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      uiCtx.textAlign = 'left';
      uiCtx.textBaseline = 'middle';
      uiCtx.fillText('Layers & View Bookmarks', pad, 46);

      uiCtx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      uiCtx.lineWidth = 1.5;
      uiCtx.beginPath();
      uiCtx.moveTo(pad, 80);
      uiCtx.lineTo(W - pad, 80);
      uiCtx.stroke();

      let y = 118;
      this.layerGroups.forEach((layer) => {
        const hasChildren = layer.children && layer.children.length > 0;

        // Main checkbox
        roundRect(pad, y - 17, 34, 34, 8);
        uiCtx.fillStyle = layer.visible ? cfg.popup.accentColor : '#334155';
        uiCtx.fill();
        uiCtx.lineWidth = 2;
        uiCtx.strokeStyle = layer.visible ? '#7dd3fc' : '#64748b';
        uiCtx.stroke();
        if (layer.visible) {
          uiCtx.strokeStyle = '#0f172a';
          uiCtx.lineWidth = 3.5;
          uiCtx.beginPath();
          uiCtx.moveTo(pad + 8, y);
          uiCtx.lineTo(pad + 15, y + 7);
          uiCtx.lineTo(pad + 26, y - 8);
          uiCtx.stroke();
        }

        // Layer label
        const labelX = pad + 48;
        uiCtx.fillStyle = '#f8fafc';
        uiCtx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        uiCtx.textAlign = 'left';
        uiCtx.fillText(layer.label, labelX, y);
        const labelW = uiCtx.measureText(layer.label).width;

        hitBoxes.push({
          x: pad - 4, y: y - 22, w: labelW + 56, h: 44,
          onClick: () => {
            layer.visible = !layer.visible;
            if (hasChildren && layer.visible && layer.children.every((c) => !c.visible)) {
              layer.children.forEach((c, ci) => {
                c.visible = layer.exclusive ? (ci === 0) : true;
              });
            }
            applyLayerState(layer);
            drawUi();
          }
        });

        // Sub-layer expand pill
        let afterLabelX = labelX + labelW + 16;
        if (hasChildren) {
          const pillText = `${layer.expanded ? '▾' : '▸'} ${layer.subLabel || 'Filter'}`;
          uiCtx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          const tw = Math.max(106, Math.ceil(uiCtx.measureText(pillText).width) + 26);
          const th = 34;
          const tx = Math.max(255, afterLabelX);
          roundRect(tx, y - 17, tw, th, 8);
          uiCtx.fillStyle = layer.expanded ? '#334155' : 'rgba(51, 65, 85, 0.5)';
          uiCtx.fill();
          uiCtx.lineWidth = 1.5;
          uiCtx.strokeStyle = layer.expanded ? cfg.popup.accentColor : '#64748b';
          uiCtx.stroke();
          uiCtx.fillStyle = '#e2e8f0';
          uiCtx.textAlign = 'center';
          uiCtx.fillText(pillText, tx + tw * 0.5, y);
          hitBoxes.push({
            x: tx, y: y - 22, w: tw, h: 44,
            onClick: () => { layer.expanded = !layer.expanded; drawUi(); }
          });
          afterLabelX = tx + tw + 20;
        }

        // Opacity slider
        if (layer.hasOpacity) {
          const sx = Math.max(412, afterLabelX);
          const pctReserve = 72;
          const sw = W - pad - pctReserve - sx;
          roundRect(sx, y - 6, sw, 12, 6);
          uiCtx.fillStyle = '#334155';
          uiCtx.fill();
          roundRect(sx, y - 6, sw * layer.opacity, 12, 6);
          uiCtx.fillStyle = cfg.popup.accentColor;
          uiCtx.fill();

          uiCtx.beginPath();
          uiCtx.arc(sx + sw * layer.opacity, y, 14, 0, Math.PI * 2);
          uiCtx.fillStyle = '#f8fafc';
          uiCtx.fill();
          uiCtx.lineWidth = 3;
          uiCtx.strokeStyle = cfg.popup.accentColor;
          uiCtx.stroke();

          uiCtx.fillStyle = '#cbd5e1';
          uiCtx.font = '600 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          uiCtx.textAlign = 'right';
          uiCtx.fillText(`${Math.round(layer.opacity * 100)}%`, W - pad, y);

          hitBoxes.push({
            x: sx - 16, y: y - 24, w: sw + 32, h: 48,
            slider: { layer, sx, sw }
          });
        }

        y += 54;

        // Sub-layers card
        if (hasChildren && layer.expanded) {
          const cols = layer.columns || (layer.exclusive ? 1 : 2);
          const total = layer.children.length;
          const subRows = Math.ceil(total / cols);
          const hasParts = layer.partToggles && layer.partToggles.length > 0;
          const partOffset = hasParts ? 50 : 0;
          const cardX = pad + 12;
          const cardW = W - (pad + 12) * 2;
          const cardTop = y - 14;
          const cardH = subRows * 46 + 22 + partOffset;

          roundRect(cardX, cardTop, cardW, cardH, 12);
          uiCtx.fillStyle = 'rgba(15, 23, 42, 0.55)';
          uiCtx.fill();
          uiCtx.lineWidth = 1;
          uiCtx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
          uiCtx.stroke();

          const colW = (cardW - 28 - (cols - 1) * 16) / cols;

          // Optional top row for Outcrop Contours vs Underground Seams toggles
          if (hasParts) {
            const pColW = (cardW - 28 - (layer.partToggles.length - 1) * 16) / layer.partToggles.length;
            layer.partToggles.forEach((pt, pi) => {
              const px = cardX + 14 + pi * (pColW + 16);
              const py = cardTop + 30;
              const pActive = layer.visible && pt.visible;

              roundRect(px, py - 13, 26, 26, 6);
              uiCtx.fillStyle = pActive ? '#0ea5e9' : '#334155';
              uiCtx.fill();
              uiCtx.lineWidth = 1.5;
              uiCtx.strokeStyle = pActive ? '#7dd3fc' : '#64748b';
              uiCtx.stroke();
              if (pActive) {
                uiCtx.strokeStyle = '#0f172a';
                uiCtx.lineWidth = 3;
                uiCtx.beginPath();
                uiCtx.moveTo(px + 5, py);
                uiCtx.lineTo(px + 11, py + 6);
                uiCtx.lineTo(px + 20, py - 6);
                uiCtx.stroke();
              }

              uiCtx.fillStyle = pActive ? '#e0f2fe' : '#94a3b8';
              uiCtx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
              uiCtx.textAlign = 'left';
              uiCtx.fillText(pt.label, px + 36, py);
              const pLabelW = uiCtx.measureText(pt.label).width;

              const tipText = PART_TIPS[pt.key];
              const badgeX = px + 36 + pLabelW + 18;
              const isBadgeHovered = hoveredTip && hoveredTip.key === pt.key;

              hitBoxes.push({
                x: px - 4, y: py - 20, w: tipText ? (badgeX - px - 14) : pColW, h: 40,
                onClick: () => {
                  if (!layer.visible) {
                    layer.visible = true;
                    pt.visible = true;
                  } else {
                    pt.visible = !pt.visible;
                  }
                  applyLayerState(layer);
                  drawUi();
                }
              });

              if (tipText) {
                uiCtx.beginPath();
                uiCtx.arc(badgeX, py, 12, 0, Math.PI * 2);
                uiCtx.fillStyle = isBadgeHovered ? '#38bdf8' : '#334155';
                uiCtx.fill();
                uiCtx.lineWidth = 1.5;
                uiCtx.strokeStyle = isBadgeHovered ? '#e0f2fe' : '#94a3b8';
                uiCtx.stroke();

                uiCtx.fillStyle = isBadgeHovered ? '#0f172a' : '#e2e8f0';
                uiCtx.font = '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                uiCtx.textAlign = 'center';
                uiCtx.fillText('?', badgeX, py + 0.5);

                hitBoxes.push({
                  x: badgeX - 18, y: py - 18, w: 36, h: 36,
                  tip: { key: pt.key, text: tipText, x: badgeX, y: py },
                  onClick: () => {
                    hoveredTip = (hoveredTip && hoveredTip.key === pt.key) ? null : { key: pt.key, text: tipText, x: badgeX, y: py };
                    drawUi();
                  }
                });
              }
            });

            // Subtle divider between part toggles and individual seams
            uiCtx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
            uiCtx.lineWidth = 1;
            uiCtx.beginPath();
            uiCtx.moveTo(cardX + 14, cardTop + 52);
            uiCtx.lineTo(cardX + cardW - 14, cardTop + 52);
            uiCtx.stroke();
          }

          layer.children.forEach((sub, si) => {
            const col = cols === 1 ? 0 : Math.floor(si / subRows);
            const row = cols === 1 ? si : (si % subRows);
            const cx = cardX + 14 + col * (colW + 16);
            const cy = cardTop + 34 + partOffset + row * 46;
            const active = layer.visible && sub.visible;

            if (layer.exclusive) {
              uiCtx.beginPath();
              uiCtx.arc(cx + 14, cy, 13, 0, Math.PI * 2);
              uiCtx.fillStyle = '#334155';
              uiCtx.fill();
              uiCtx.lineWidth = 2;
              uiCtx.strokeStyle = active ? cfg.popup.accentColor : '#64748b';
              uiCtx.stroke();
              if (active) {
                uiCtx.beginPath();
                uiCtx.arc(cx + 14, cy, 6.5, 0, Math.PI * 2);
                uiCtx.fillStyle = cfg.popup.accentColor;
                uiCtx.fill();
              }
            } else {
              roundRect(cx, cy - 14, 28, 28, 6);
              uiCtx.fillStyle = active ? cfg.popup.accentColor : '#334155';
              uiCtx.fill();
              uiCtx.lineWidth = 1.5;
              uiCtx.strokeStyle = active ? '#7dd3fc' : '#64748b';
              uiCtx.stroke();
              if (active) {
                uiCtx.strokeStyle = '#0f172a';
                uiCtx.lineWidth = 3;
                uiCtx.beginPath();
                uiCtx.moveTo(cx + 6, cy);
                uiCtx.lineTo(cx + 12, cy + 6);
                uiCtx.lineTo(cx + 22, cy - 6);
                uiCtx.stroke();
              }
            }

            let subTextX = cx + 38;
            if (sub.color) {
              uiCtx.beginPath();
              uiCtx.arc(cx + 46, cy, 8, 0, Math.PI * 2);
              uiCtx.fillStyle = sub.color;
              uiCtx.fill();
              uiCtx.lineWidth = 1.5;
              uiCtx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
              uiCtx.stroke();
              subTextX = cx + 62;
            }

            uiCtx.fillStyle = active ? '#f1f5f9' : '#94a3b8';
            uiCtx.font = '500 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            uiCtx.textAlign = 'left';
            uiCtx.fillText(sub.label, subTextX, cy);

            hitBoxes.push({
              x: cx - 4, y: cy - 22, w: colW, h: 44,
              onClick: () => {
                if (layer.exclusive) {
                  layer.visible = true;
                  layer.children.forEach((c) => { c.visible = (c === sub); });
                } else if (!layer.visible) {
                  layer.visible = true;
                  layer.children.forEach((c) => { c.visible = (c === sub); });
                } else {
                  sub.visible = !sub.visible;
                  if (layer.children.every((c) => !c.visible)) {
                    layer.visible = false;
                  }
                }
                applyLayerState(layer);
                drawUi();
              }
            });
          });

          y = cardTop + cardH + 24;
        } else {
          y += 14;
        }
      });

      if (inVr) {
        roundRect(pad, y - 14, 34, 34, 8);
        uiCtx.fillStyle = showHud ? cfg.popup.accentColor : '#334155';
        uiCtx.fill();
        uiCtx.strokeStyle = showHud ? '#7dd3fc' : '#64748b';
        uiCtx.stroke();
        if (showHud) {
          uiCtx.strokeStyle = '#0f172a';
          uiCtx.lineWidth = 3.5;
          uiCtx.beginPath();
          uiCtx.moveTo(pad + 8, y + 3);
          uiCtx.lineTo(pad + 15, y + 10);
          uiCtx.lineTo(pad + 26, y - 5);
          uiCtx.stroke();
        }
        uiCtx.fillStyle = '#f1f5f9';
        uiCtx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        uiCtx.textAlign = 'left';
        uiCtx.fillText('VR Controls HUD', pad + 48, y + 3);
        hitBoxes.push({
          x: pad - 4, y: y - 20, w: 300, h: 44,
          onClick: () => { showHud = !showHud; this.hudEl.setAttribute('visible', showHud); drawUi(); }
        });
        y += 52;
      }

      // Divider before Bookmarks
      uiCtx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      uiCtx.lineWidth = 1.5;
      uiCtx.beginPath();
      uiCtx.moveTo(pad, y);
      uiCtx.lineTo(W - pad, y);
      uiCtx.stroke();
      y += 20;

      // Bookmarks pills
      let bx = pad;
      const bw = 222, bh = 42, gap = 14;
      const placePill = (label, bg, border, onClick, onDel) => {
        if (bx + bw > W - pad + 4) { bx = pad; y += bh + 12; }
        const mainW = onDel ? bw - 36 : bw;
        roundRect(bx, y, mainW, bh, 10);
        uiCtx.fillStyle = bg;
        uiCtx.fill();
        uiCtx.lineWidth = 1.5;
        uiCtx.strokeStyle = border;
        uiCtx.stroke();
        uiCtx.fillStyle = '#f8fafc';
        uiCtx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        uiCtx.textAlign = 'center';
        uiCtx.fillText(label, bx + mainW * 0.5, y + bh * 0.5);
        hitBoxes.push({ x: bx, y, w: mainW, h: bh, onClick });
        if (onDel) {
          roundRect(bx + mainW + 4, y, 32, bh, 8);
          uiCtx.fillStyle = '#475569';
          uiCtx.fill();
          uiCtx.fillStyle = '#f8fafc';
          uiCtx.fillText('×', bx + mainW + 20, y + bh * 0.5);
          hitBoxes.push({ x: bx + mainW + 4, y, w: 32, h: bh, onClick: onDel });
        }
        bx += bw + gap;
      };

      this.bookmarks.forEach((bm, idx) => {
        placePill(
          bm.label, '#334155', 'rgba(148, 163, 184, 0.45)',
          () => { applyBookmark(bm); setMenuOpen(false); },
          () => { this.bookmarks.splice(idx, 1); saveBookmarks(this.bookmarks); drawUi(); }
        );
      });

      placePill('+ Bookmark View', '#0284c7', '#7dd3fc', () => {
        const fallback = `${isHeadsetPresenting() ? 'VR' : 'View'} ${this.bookmarks.length + 1}`;
        const name = isHeadsetPresenting() ? fallback : window.prompt('Bookmark name:', fallback);
        if (name && name.trim()) {
          captureCurrentBookmark(name.trim().slice(0, 16));
          drawUi();
        }
      });

      if (!isHeadsetPresenting() && this.bookmarks.length > 0) {
        placePill('Copy JSON', '#334155', 'rgba(148, 163, 184, 0.45)', () => {
          if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(this.bookmarks, null, 2)).catch(() => {});
        });
      }

      // Bottom action buttons
      y += bh + 20;
      const actW = (W - pad * 2 - 14) * 0.5;
      roundRect(pad, y, actW, 46, 10);
      uiCtx.fillStyle = cfg.popup.saveColor || '#16a34a';
      uiCtx.fill();
      uiCtx.fillStyle = '#ffffff';
      uiCtx.font = '700 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      uiCtx.textAlign = 'center';
      uiCtx.fillText('Save Default', pad + actW * 0.5, y + 23);
      hitBoxes.push({
        x: pad, y, w: actW, h: 46,
        onClick: () => {
          const payload = { showHud, layers: {} };
          this.layerGroups.forEach((l) => {
            payload.layers[l.key] = { visible: l.visible, opacity: l.opacity };
            if (l.children && l.children.length > 0) {
              payload.layers[l.key].children = {};
              l.children.forEach((c) => {
                payload.layers[l.key].children[c.key] = c.visible;
              });
            }
            if (l.partToggles && l.partToggles.length > 0) {
              payload.layers[l.key].parts = {};
              l.partToggles.forEach((pt) => {
                payload.layers[l.key].parts[pt.key] = pt.visible;
              });
            }
          });
          try {
            window.localStorage.setItem(DEFAULTS_KEY, JSON.stringify(payload));
          } catch (_) {}
        }
      });

      roundRect(pad + actW + 14, y, actW, 46, 10);
      uiCtx.fillStyle = cfg.popup.resetColor || '#dc2626';
      uiCtx.fill();
      uiCtx.fillStyle = '#ffffff';
      uiCtx.fillText('Reset Defaults', pad + actW + 14 + actW * 0.5, y + 23);
      hitBoxes.push({
        x: pad + actW + 14, y, w: actW, h: 46,
        onClick: () => {
          try {
            window.localStorage.removeItem(DEFAULTS_KEY);
          } catch (_) {}
          showHud = defaultShowHud;
          this.hudEl.setAttribute('visible', showHud);
          this.layerGroups.forEach((l) => {
            l.visible = l.defaultVisible;
            l.opacity = l.defaultOpacity;
            if (l.children) {
              l.children.forEach((c) => {
                c.visible = c.defaultVisible;
              });
            }
            if (l.partToggles) {
              l.partToggles.forEach((pt) => {
                pt.visible = pt.defaultVisible;
              });
            }
            applyLayerState(l);
          });
          drawUi();
        }
      });

      if (hoveredTip) {
        const tipW = Math.min(540, W - pad * 2);
        uiCtx.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const words = hoveredTip.text.split(' ');
        const lines = [];
        let line = '';
        words.forEach((word) => {
          const test = line ? `${line} ${word}` : word;
          if (uiCtx.measureText(test).width > tipW - 32) {
            lines.push(line);
            line = word;
          } else {
            line = test;
          }
        });
        if (line) lines.push(line);

        const tipH = lines.length * 25 + 24;
        const tipX = THREE.MathUtils.clamp(hoveredTip.x - tipW * 0.5, pad, W - pad - tipW);
        const tipY = hoveredTip.y + 22;

        roundRect(tipX, tipY, tipW, tipH, 10);
        uiCtx.fillStyle = 'rgba(15, 23, 42, 0.97)';
        uiCtx.fill();
        uiCtx.lineWidth = 1.5;
        uiCtx.strokeStyle = '#38bdf8';
        uiCtx.stroke();

        uiCtx.fillStyle = '#f1f5f9';
        uiCtx.textAlign = 'left';
        lines.forEach((ln, li) => {
          uiCtx.fillText(ln, tipX + 16, tipY + 22 + li * 25);
        });
      }

      vrTex.needsUpdate = true;
    };


    const handleCanvasPointer = (cx, cy, phase) => {
      if (phase === 'up') {
        activeSlider = null;
        return;
      }
      if (phase === 'move' && activeSlider) {
        const val = THREE.MathUtils.clamp((cx - activeSlider.sx) / activeSlider.sw, 0, 1);
        activeSlider.layer.opacity = val;
        applyLayerState(activeSlider.layer);
        drawUi();
        return;
      }
      if (phase === 'down') {
        const hit = hitBoxes.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
        if (!hit) return;
        if (hit.slider) {
          activeSlider = hit.slider;
          const val = THREE.MathUtils.clamp((cx - hit.slider.sx) / hit.slider.sw, 0, 1);
          hit.slider.layer.opacity = val;
          applyLayerState(hit.slider.layer);
          drawUi();
        } else if (hit.onClick) {
          hit.onClick();
        }
      }
    };

    const setHoverAt = (cx, cy) => {
      const hit = hitBoxes.find((b) => b.tip && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
      const nextTip = hit ? hit.tip : null;
      const prevKey = hoveredTip ? hoveredTip.key : null;
      const nextKey = nextTip ? nextTip.key : null;
      if (prevKey !== nextKey) {
        hoveredTip = nextTip;
        drawUi();
      }
    };

      const setMenuOpen = (open) => {
      menuOpen = open;
      activeSlider = null;
      hoveredTip = null;
      if (open) {
        const srcPanel = document.getElementById('sources-panel');
        const srcBtn = document.getElementById('btn-sources');
        if (srcPanel) srcPanel.style.display = 'none';
        if (srcBtn) srcBtn.classList.remove('active');
      }
      const inVr = isHeadsetPresenting();
      const btn = document.getElementById('btn-layers');
      if (btn) btn.classList.toggle('active', menuOpen && !inVr);
      uiCanvas.style.display = (menuOpen && !inVr) ? 'block' : 'none';
      vrPanelEl.setAttribute('visible', menuOpen && inVr);
      if (rayEl) {
        const showRay = menuOpen && inVr;
        rayEl.setAttribute('raycaster', 'enabled', showRay);
        rayEl.setAttribute('raycaster', 'showLine', showRay);
        rayEl.setAttribute('line', 'visible', showRay);
      }
      if (rayDot && (!menuOpen || !inVr)) {
        rayDot.setAttribute('visible', 'false');
      }
      if (menuOpen) {
        drawUi();
        if (inVr) {
          this.rigObj.updateMatrixWorld(true);
          const camPos = new THREE.Vector3();
          const camQuat = new THREE.Quaternion();
          camEl.object3D.getWorldPosition(camPos);
          camEl.object3D.getWorldQuaternion(camQuat);
          const forward = new THREE.Vector3(0, 0, -cfg.popup.distance).applyQuaternion(camQuat);
          vrPanelEl.object3D.position.copy(camPos).add(forward);
          vrPanelEl.object3D.lookAt(camPos);
          vrPanelEl.object3D.updateMatrixWorld(true);
        }
      }
    };

    const toggleMenu = () => setMenuOpen(!menuOpen);

    uiCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      uiCanvas.setPointerCapture(e.pointerId);
      const r = uiCanvas.getBoundingClientRect();
      handleCanvasPointer(((e.clientX - r.left) / r.width) * uiCanvas.width, ((e.clientY - r.top) / r.height) * uiCanvas.height, 'down');
    });
    uiCanvas.addEventListener('pointermove', (e) => {
      const r = uiCanvas.getBoundingClientRect();
      const cx = ((e.clientX - r.left) / r.width) * uiCanvas.width;
      const cy = ((e.clientY - r.top) / r.height) * uiCanvas.height;
      if (activeSlider) {
        handleCanvasPointer(cx, cy, 'move');
      } else {
        setHoverAt(cx, cy);
      }
    });
    uiCanvas.addEventListener('pointerleave', () => {
      if (hoveredTip) { hoveredTip = null; drawUi(); }
    });
    uiCanvas.addEventListener('pointerup', () => handleCanvasPointer(0, 0, 'up'));
    uiCanvas.addEventListener('pointercancel', () => handleCanvasPointer(0, 0, 'up'));

    const getVrUv = () => {
      if (!rayEl || !rayEl.components.raycaster) return null;
      const hit = rayEl.components.raycaster.getIntersection(vrPanelEl);
      if (!hit || !hit.uv) return null;
      return { cx: hit.uv.x * uiCanvas.width, cy: (1 - hit.uv.y) * uiCanvas.height };
    };
    this.updateVrSliderDrag = () => {
      if (!menuOpen || !activeSlider || !isHeadsetPresenting()) return;
      const pt = getVrUv();
      if (pt) handleCanvasPointer(pt.cx, pt.cy, 'move');
    };

    const sync2dUi = () => {
      const bar = document.getElementById('ui-bar');
      const hint = document.getElementById('ui-hint');
      const modeBtn = document.getElementById('btn-mode');
      const stickEl = document.getElementById('touch-stick');
      const liftEl = document.getElementById('touch-lift');
      const srcPanel = document.getElementById('sources-panel');
      const srcBtn = document.getElementById('btn-sources');
      const inVr = isHeadsetPresenting();
      const showTouchHuman = !inVr && isTouchDevice() && this.mode === 'human';
      if (bar) bar.style.display = inVr ? 'none' : 'flex';
      if (inVr && menuOpen) setMenuOpen(false);
      if (inVr && srcPanel) {
        srcPanel.style.display = 'none';
        if (srcBtn) srcBtn.classList.remove('active');
      }
      if (hint) hint.style.display = inVr ? 'none' : '';
      if (stickEl) stickEl.style.display = showTouchHuman ? 'block' : 'none';
      if (liftEl) liftEl.style.display = showTouchHuman ? 'flex' : 'none';
      if (modeBtn) {
        modeBtn.textContent = this.mode === 'tabletop'
          ? (cfg.views.humanLabel || 'Human View')
          : (cfg.views.tabletopLabel || 'Tabletop View');
      }
      if (hint) {
        hint.textContent = this.mode === 'tabletop'
          ? 'Drag: Orbit · Right-Drag / Shift / WASD: Pan Ground · Q/E: Height · Scroll: Zoom · Double-Click: Focus'
          : 'Drag: Look · WASD / Arrows: Move (Shift: Sprint) · Q/E: Down/Up · Double-Click: Move To Point';
      }
    };

    this.updateHudText = () => {
      if (this.mode === 'tabletop') {
        this.hudEl.setAttribute('value', 'TABLETOP: L-Stick Spin/Depth (+Trigger Zoom) | R-Stick Pan | Grip Grab | Stick Click Menu | A/X Human | B/Y Reset');
      } else {
        this.hudEl.setAttribute('value', 'HUMAN FLY: L-Stick Move | R-Stick Lift/Turn | Trigger Sprint | Stick Click Menu | A/X Tabletop | B/Y Reset');
      }
      keepHudOnTop();
      sync2dUi();
    };

    const applyTextureFiltering = () => {
      const mesh = mineEl.getObject3D('mesh');
      const maxAniso = scene.renderer ? scene.renderer.capabilities.getMaxAnisotropy() : 4;
      if (!mesh) return;
      mesh.traverse((node) => {
        if (!node.isMesh || !node.material) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((m) => {
          if (m.map) {
            m.map.anisotropy = Math.min(g.maxAnisotropy || 8, maxAniso);
            m.map.generateMipmaps = true;
            m.map.minFilter = THREE.LinearMipmapLinearFilter;
            m.map.needsUpdate = true;
          }
        });
      });
    };

    const setMobileGyro = (enable) => {
      if (isHeadsetPresenting()) return;
      if (!enable || !isTouchDevice()) {
        camEl.setAttribute('look-controls', 'enabled: false; magicWindowTrackingEnabled: false');
        this.camObj.rotation.set(0, 0, 0);
        return;
      }
      const activateGyro = () => {
        camEl.setAttribute('look-controls', 'enabled: true; magicWindowTrackingEnabled: true; touchEnabled: false; mouseEnabled: false');
      };
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission()
          .then((state) => {
            if (state === 'granted') {
              if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
                DeviceMotionEvent.requestPermission().catch(() => {});
              }
              activateGyro();
            }
          })
          .catch(() => {});
      } else {
        activateGyro();
      }
    };

    this.orbit = { target: new THREE.Vector3(0, 0.9, -1.2), theta: 0, phi: THREE.MathUtils.degToRad(58), radius: 1.65 };

    const syncOrbitCamera = () => {
      if (isHeadsetPresenting() || this.mode !== 'tabletop') return;
      const { target, theta, phi, radius } = this.orbit;
      const sinPhi = Math.sin(phi);
      this.rigObj.position.set(
        target.x + radius * sinPhi * Math.sin(theta),
        target.y + radius * Math.cos(phi),
        target.z + radius * sinPhi * Math.cos(theta)
      );
      this.rigObj.rotation.order = 'YXZ';
      this.rigObj.rotation.set(phi - Math.PI * 0.5, theta, 0);
    };
    this.syncOrbitCamera = syncOrbitCamera;


    const computeMineCenter = () => {
      const v = cfg.views.tabletop;
      const d = cfg.views.desktop || {};
      if (d.orbit && typeof d.orbit.tx === 'number') {
        this.orbit.target.set(d.orbit.tx, d.orbit.ty, d.orbit.tz);
        this.orbit.theta = d.orbit.theta;
        this.orbit.phi = d.orbit.phi;
        this.orbit.radius = d.orbit.radius;
        return;
      }
      const scale = d.mineScale || v.mineScale;
      const box = new THREE.Box3().setFromObject(this.mineObj);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        this.orbit.target.copy(center);
      } else {
        this.orbit.target.set(v.minePos.x, v.minePos.y, v.minePos.z);
      }

      if (d.camPos && typeof d.camPos.x === 'number' && typeof d.camPos.y === 'number' && typeof d.camPos.z === 'number') {
        const offset = new THREE.Vector3(d.camPos.x, d.camPos.y, d.camPos.z).sub(this.orbit.target);
        const radius = Math.max(0.18, offset.length());
        this.orbit.radius = radius;
        this.orbit.phi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(offset.y / radius, -1, 1)), 0.12, Math.PI - 0.15);
        this.orbit.theta = Math.atan2(offset.x, offset.z);
      } else {
        this.orbit.theta = 0;
        this.orbit.phi = THREE.MathUtils.degToRad(58);
        this.orbit.radius = 1.65 * (0.0016 / (scale || 0.0016));
      }
    };

    const applyBookmark = (bm) => {
      this.mode = bm.mode || 'human';
      setMobileGyro(this.mode === 'human' && !isHeadsetPresenting());
      this.applyDefaultView();
      if (this.mode === 'tabletop' && !isHeadsetPresenting() && bm.orbit) {
        this.orbit.target.set(bm.orbit.tx, bm.orbit.ty, bm.orbit.tz);
        this.orbit.theta = bm.orbit.theta;
        this.orbit.phi = bm.orbit.phi;
        this.orbit.radius = bm.orbit.radius;
        syncOrbitCamera();
      } else if (bm.rigPos) {
        this.rigObj.position.set(bm.rigPos.x, bm.rigPos.y, bm.rigPos.z);
        this.rigObj.rotation.set(THREE.MathUtils.degToRad(bm.rigRotX || 0), THREE.MathUtils.degToRad(bm.rigRotY || 0), 0);
      }
      this.updateHudText();
    };

    const captureCurrentBookmark = (name) => {
      const r = (n) => Math.round(n * 1000) / 1000;
      const bm = { label: name, mode: this.mode };
      if (this.mode === 'tabletop' && !isHeadsetPresenting()) {
        bm.orbit = {
          tx: r(this.orbit.target.x), ty: r(this.orbit.target.y), tz: r(this.orbit.target.z),
          theta: r(this.orbit.theta), phi: r(this.orbit.phi), radius: r(this.orbit.radius)
        };
      } else {
        bm.rigPos = { x: r(this.rigObj.position.x), y: r(this.rigObj.position.y), z: r(this.rigObj.position.z) };
        bm.rigRotX = r(THREE.MathUtils.radToDeg(this.rigObj.rotation.x));
        bm.rigRotY = r(THREE.MathUtils.radToDeg(this.rigObj.rotation.y));
      }
      this.bookmarks.push(bm);
      saveBookmarks(this.bookmarks);
    };
    const initLayers = () => {
      const mesh = mineEl.getObject3D('mesh');
      if (!mesh || this.layerGroups.length > 0) return;
      this.layerGroups = buildLayerGroups(mesh, cfg.layers, saved);
      this.layerGroups.forEach(applyLayerState);
    };

    this.applyDefaultView = () => {
      const inVr = isHeadsetPresenting();
      this.rigObj.rotation.order = 'YXZ';
      if (this.mode === 'tabletop') {
        const v = cfg.views.tabletop;
        const d = cfg.views.desktop || {};
        const scale = (!inVr && d.mineScale) ? d.mineScale : v.mineScale;
        this.mineObj.scale.set(scale, scale, scale);
        this.mineObj.position.set(v.minePos.x, v.minePos.y, v.minePos.z);
        this.mineObj.rotation.order = 'YXZ';
        this.mineObj.rotation.set(THREE.MathUtils.degToRad(v.mineRot.x), THREE.MathUtils.degToRad(v.mineRot.y), THREE.MathUtils.degToRad(v.mineRot.z));
        if (!inVr) {
          setMobileGyro(false);
          this.mineObj.updateMatrixWorld(true);
          computeMineCenter();
          syncOrbitCamera();
        } else {
          this.rigObj.position.set(0, 0, 0);
          this.rigObj.rotation.set(0, 0, 0);
        }
      } else {
        const h = cfg.views.human;
        this.mineObj.scale.set(1, 1, 1);
        this.mineObj.position.set(0, 0, 0);
        this.mineObj.rotation.set(0, 0, 0);
        this.rigObj.position.set(h.rigPos.x, h.rigPos.y, h.rigPos.z);
        this.rigObj.rotation.set(0, THREE.MathUtils.degToRad(h.rigRotY), 0);
        if (!inVr) this.camObj.rotation.set(0, 0, 0);
      }
      this.updateHudText();
    };

    this.applyDefaultView();
    mineEl.addEventListener('model-loaded', () => {
      applyTextureFiltering();
      this.applyDefaultView();
      initLayers();
    });
    if (mineEl.getObject3D('mesh')) {
      applyTextureFiltering();
      initLayers();
    }

    scene.addEventListener('enter-vr', () => {
      if (isHeadsetPresenting()) {
        camEl.setAttribute('look-controls', 'enabled: true; magicWindowTrackingEnabled: false');
        if (scene.renderer && scene.renderer.xr && typeof scene.renderer.xr.setFoveation === 'function') {
          scene.renderer.xr.setFoveation(g.foveationLevel);
        }
      }
      requestAnimationFrame(() => requestAnimationFrame(() => { this.rigObj.updateMatrixWorld(true); this.applyDefaultView(); }));
    });
    scene.addEventListener('exit-vr', () => {
      camEl.setAttribute('look-controls', 'enabled: false; magicWindowTrackingEnabled: false');
      setMenuOpen(false);
      requestAnimationFrame(() => this.applyDefaultView());
    });

    leftHand.addEventListener('thumbstickmoved', (e) => { this.leftStick.x = e.detail.x; this.leftStick.y = e.detail.y; });
    rightHand.addEventListener('thumbstickmoved', (e) => { this.rightStick.x = e.detail.x; this.rightStick.y = e.detail.y; });
    leftHand.addEventListener('triggerdown', () => { this.triggers.left = true; });
    leftHand.addEventListener('triggerup', () => { this.triggers.left = false; });
    rightHand.addEventListener('triggerdown', () => {
      this.triggers.right = true;
      if (menuOpen && isHeadsetPresenting()) {
        const pt = getVrUv();
        if (pt) handleCanvasPointer(pt.cx, pt.cy, 'down');
      }
    });
    rightHand.addEventListener('triggerup', () => {
      this.triggers.right = false;
      if (activeSlider) handleCanvasPointer(0, 0, 'up');
    });

    const updateGrab = () => {
      this.rigObj.updateMatrixWorld(true);
      const lp = new THREE.Vector3(), rp = new THREE.Vector3();
      this.leftObj.getWorldPosition(lp);
      this.rightObj.getWorldPosition(rp);
      if (this.mode === 'tabletop' && this.grips.left && this.grips.right) {
        this.prevDist = lp.distanceTo(rp);
        this.prevPos.addVectors(lp, rp).multiplyScalar(0.5);
      } else if (this.grips.right) {
        this.prevPos.copy(rp);
        this.rightObj.getWorldQuaternion(this.prevQuat);
      } else if (this.grips.left) {
        this.prevPos.copy(lp);
        this.leftObj.getWorldQuaternion(this.prevQuat);
      }
    };

    const bindGrip = (handEl, side) => {
      ['gripdown', 'squeezestart'].forEach((evt) => handEl.addEventListener(evt, () => { this.grips[side] = true; updateGrab(); }));
      ['gripup', 'squeezeend'].forEach((evt) => handEl.addEventListener(evt, () => { this.grips[side] = false; updateGrab(); }));
    };
    bindGrip(leftHand, 'left');
    bindGrip(rightHand, 'right');

    const toggleMode = () => {
      if (this.mode === 'tabletop' && !isHeadsetPresenting()) {
        this.mineObj.updateMatrixWorld(true);
        const worldCam = this.rigObj.position.clone();
        const localCam = this.mineObj.worldToLocal(worldCam);
        const invMineQuat = this.mineObj.quaternion.clone().invert();
        const localQuat = invMineQuat.multiply(this.rigObj.quaternion.clone());
        const eul = new THREE.Euler().setFromQuaternion(localQuat, 'YXZ');

        this.mode = 'human';
        setMobileGyro(true);
        this.mineObj.scale.set(1, 1, 1);
        this.mineObj.position.set(0, 0, 0);
        this.mineObj.rotation.set(0, 0, 0);
        this.rigObj.rotation.order = 'YXZ';
        this.rigObj.position.copy(localCam);
        this.rigObj.rotation.set(eul.x, eul.y, 0);
        this.camObj.rotation.set(0, 0, 0);
        this.updateHudText();
        return;
      }
      this.mode = (this.mode === 'tabletop') ? 'human' : 'tabletop';
      setMobileGyro(this.mode === 'human');
      this.applyDefaultView();
    };

    rightHand.addEventListener('abuttondown', toggleMode);
    leftHand.addEventListener('xbuttondown', toggleMode);
    rightHand.addEventListener('bbuttondown', this.applyDefaultView);
    leftHand.addEventListener('ybuttondown', this.applyDefaultView);
    leftHand.addEventListener('thumbstickdown', toggleMenu);
    rightHand.addEventListener('thumbstickdown', toggleMenu);

    const keyTarget = (c.toggleKey || 'l').toLowerCase();
    window.addEventListener('keydown', (evt) => {
      if (!evt.key || evt.target.tagName === 'INPUT') return;
      const k = evt.key.toLowerCase();
      this.keys[k] = true;
      if (k === keyTarget) toggleMenu();
    });
    window.addEventListener('keyup', (evt) => { if (evt.key) this.keys[evt.key.toLowerCase()] = false; });

    const btnLayers = document.getElementById('btn-layers');
    const btnMode = document.getElementById('btn-mode');
    const btnReset = document.getElementById('btn-reset');
    const btnSources = document.getElementById('btn-sources');
    const btnSourcesClose = document.getElementById('btn-sources-close');
    const sourcesPanel = document.getElementById('sources-panel');
    const sourcesList = document.getElementById('sources-list');

    if (btnLayers) btnLayers.addEventListener('click', toggleMenu);
    if (btnMode) btnMode.addEventListener('click', toggleMode);
    if (btnReset) btnReset.addEventListener('click', this.applyDefaultView);

    if (sourcesList) {
      sourcesList.innerHTML = '';
      if (Array.isArray(cfg.sources) && cfg.sources.length > 0) {
        cfg.sources.forEach((src) => {
          const item = document.createElement('div');
          item.className = 'source-item';

          const link = document.createElement('a');
          link.href = src.url || '#';
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.style.color = cfg.popup.accentColor || '#38bdf8';
          link.textContent = `${src.title || src.url} ↗`;
          item.appendChild(link);

          if (src.description) {
            const desc = document.createElement('div');
            desc.className = 'source-desc';
            desc.textContent = src.description;
            item.appendChild(desc);
          }
          sourcesList.appendChild(item);
        });
      } else {
        sourcesList.textContent = 'No data sources configured.';
      }
    }

    const toggleSources = (forceOpen) => {
      if (!sourcesPanel) return;
      const next = typeof forceOpen === 'boolean' ? forceOpen : sourcesPanel.style.display !== 'block';
      if (next && menuOpen) setMenuOpen(false);
      sourcesPanel.style.display = next ? 'block' : 'none';
      if (btnSources) btnSources.classList.toggle('active', next);
    };

    if (btnSources) btnSources.addEventListener('click', () => toggleSources());
    if (btnSourcesClose) btnSourcesClose.addEventListener('click', () => toggleSources(false));

    const panOrbitTarget = (dx, dy) => {
      const panScale = this.orbit.radius * 0.0016;
      const right = new THREE.Vector3(Math.cos(this.orbit.theta), 0, -Math.sin(this.orbit.theta));
      const forward = new THREE.Vector3(-Math.sin(this.orbit.theta), 0, -Math.cos(this.orbit.theta));
      this.orbit.target.addScaledVector(right, -dx * panScale);
      this.orbit.target.addScaledVector(forward, -dy * panScale);
      syncOrbitCamera();
    };

    const bind2dControls = () => {
      const stickEl = document.getElementById('touch-stick');
      const knobEl = document.getElementById('touch-knob');
      if (stickEl && knobEl) {
        let stickId = null;
        const maxR = 36;
        const updateStick = (clientX, clientY) => {
          const rect = stickEl.getBoundingClientRect();
          const dx = clientX - (rect.left + rect.width * 0.5);
          const dy = clientY - (rect.top + rect.height * 0.5);
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(dist, maxR);
          const ang = Math.atan2(dy, dx);
          const nx = dist > 4 ? (Math.cos(ang) * clamped) / maxR : 0;
          const ny = dist > 4 ? (Math.sin(ang) * clamped) / maxR : 0;
          knobEl.style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
          this.touchMove.x = nx;
          this.touchMove.y = ny;
        };
        const resetStick = () => { stickId = null; knobEl.style.transform = 'translate(0px, 0px)'; this.touchMove.x = 0; this.touchMove.y = 0; };
        stickEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); stickId = e.pointerId; stickEl.setPointerCapture(e.pointerId); updateStick(e.clientX, e.clientY); });
        stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) updateStick(e.clientX, e.clientY); });
        stickEl.addEventListener('pointerup', (e) => { if (e.pointerId === stickId) resetStick(); });
        stickEl.addEventListener('pointercancel', resetStick);
      }

      const bindLiftBtn = (id, dir) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.touchLift = dir; });
        const stop = () => { if (this.touchLift === dir) this.touchLift = 0; };
        el.addEventListener('pointerup', stop);
        el.addEventListener('pointercancel', stop);
        el.addEventListener('pointerleave', stop);
      };
      bindLiftBtn('btn-fly-up', 1);
      bindLiftBtn('btn-fly-down', -1);

      const canvas = scene.canvas || (scene.renderer && scene.renderer.domElement);
      if (!canvas) return;
      let ptrDown = false, ptrBtn = 0, lastX = 0, lastY = 0, pinchDist = 0, pinchMidX = 0, pinchMidY = 0;
      let lastTapTime = 0, lastTapX = 0, lastTapY = 0;
      canvas.style.touchAction = 'none';
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      const focusRay = new THREE.Raycaster();
      const focusNdc = new THREE.Vector2();
      const focusAtClientPoint = (clientX, clientY) => {
        if (isHeadsetPresenting()) return;
        const rect = canvas.getBoundingClientRect();
        focusNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        focusNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        const threeCam = camEl.getObject3D('camera');
        if (!threeCam) return;
        threeCam.updateMatrixWorld(true);
        focusRay.setFromCamera(focusNdc, threeCam);

        const surfaceGroup = this.layerGroups.find((l) => l.key === 'surface');
        const targets = (surfaceGroup && surfaceGroup.visible && surfaceGroup.meshes.length > 0)
          ? surfaceGroup.meshes
          : [this.mineObj];
        const hits = focusRay.intersectObjects(targets, true).filter((h) => h.object.visible);

        if (hits.length > 0) {
          const hitPt = hits[0].point;
          if (this.mode === 'tabletop') {
            this.orbit.target.copy(hitPt);
            this.orbit.radius = THREE.MathUtils.clamp(
              Math.min(this.orbit.radius, hits[0].distance * 0.85),
              0.08,
              6.0
            );
            syncOrbitCamera();
          } else {
            // Move 75% of the horizontal distance toward the clicked point while keeping altitude (Y) constant
            const dx = hitPt.x - this.rigObj.position.x;
            const dz = hitPt.z - this.rigObj.position.z;
            this.rigObj.position.x += dx * 0.75;
            this.rigObj.position.z += dz * 0.75;
          }
        } else {
          this.applyDefaultView();
        }
      };

      canvas.addEventListener('dblclick', (e) => {
        focusAtClientPoint(e.clientX, e.clientY);
      });
      canvas.addEventListener('pointerdown', (e) => { if (!isHeadsetPresenting()) { ptrDown = true; ptrBtn = e.button; lastX = e.clientX; lastY = e.clientY; } });
      window.addEventListener('pointerup', () => { ptrDown = false; });
      window.addEventListener('pointermove', (e) => {
        if (!ptrDown || isHeadsetPresenting()) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        if (this.mode === 'tabletop') {
          if (ptrBtn === 2 || e.shiftKey) panOrbitTarget(dx, dy);
          else {
            this.orbit.theta -= dx * 0.0065;
            this.orbit.phi = THREE.MathUtils.clamp(this.orbit.phi - dy * 0.006, 0.12, Math.PI - 0.15);
            syncOrbitCamera();
          }
        } else {
          this.rigObj.rotation.y -= dx * 0.004;
          if (!isTouchDevice()) this.rigObj.rotation.x = THREE.MathUtils.clamp(this.rigObj.rotation.x - dy * 0.004, -1.3, 1.3);
        }
      });
      canvas.addEventListener('wheel', (e) => {
        if (isHeadsetPresenting()) return;
        e.preventDefault();
        if (this.mode === 'tabletop') {
          this.orbit.radius = THREE.MathUtils.clamp(this.orbit.radius * (e.deltaY > 0 ? 1.1 : 0.9), 0.18, 6.0);
          syncOrbitCamera();
        } else {
          this.rigObj.position.add(new THREE.Vector3(0, 0, e.deltaY > 0 ? 2.5 : -2.5).applyQuaternion(this.rigObj.quaternion));
        }
      }, { passive: false });
      canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1 && !isHeadsetPresenting()) {
          const now = Date.now();
          const tx = e.touches[0].clientX;
          const ty = e.touches[0].clientY;
          if (now - lastTapTime < 320 && Math.hypot(tx - lastTapX, ty - lastTapY) < 28) {
            e.preventDefault();
            ptrDown = false;
            lastTapTime = 0;
            focusAtClientPoint(tx, ty);
            return;
          }
          lastTapTime = now;
          lastTapX = tx;
          lastTapY = ty;
        } else if (e.touches.length === 2) {
          lastTapTime = 0;
          ptrDown = false;
          pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          pinchMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
          pinchMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', (e) => {
        if (isHeadsetPresenting() || e.touches.length !== 2) return;
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        const mx = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
        const my = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
        if (this.mode === 'tabletop') {
          if (pinchDist > 0 && d > 0) this.orbit.radius = THREE.MathUtils.clamp(this.orbit.radius * (pinchDist / d), 0.18, 6.0);
          panOrbitTarget(mx - pinchMidX, my - pinchMidY);
        }
        pinchDist = d; pinchMidX = mx; pinchMidY = my;
      }, { passive: true });
    };
    if (scene.hasLoaded) bind2dControls();
    else scene.addEventListener('loaded', bind2dControls, { once: true });

    this.updateVrRayDot = () => {
      if (!rayDot) return;
      if (menuOpen && isHeadsetPresenting() && rayEl && rayEl.components.raycaster) {
        const hit = rayEl.components.raycaster.getIntersection(vrPanelEl);
        if (hit && hit.point) {
          rayDot.object3D.position.copy(hit.point);
          rayDot.setAttribute('visible', 'true');
          if (hit.uv) {
            setHoverAt(hit.uv.x * uiCanvas.width, (1 - hit.uv.y) * uiCanvas.height);
          }
          return;
        }
      }
      if (menuOpen && isHeadsetPresenting() && hoveredTip) {
        hoveredTip = null;
        drawUi();
      }
      rayDot.setAttribute('visible', 'false');
    };
  },
  tick: function (time, timeDelta) {
    if (!this.mineObj || !this.cfg) return;
    if (this.updateVrSliderDrag) this.updateVrSliderDrag();
    if (this.updateVrRayDot) this.updateVrRayDot();
    const c = this.cfg.controls;
    const t = this.cfg.views.tabletop;
    const dt = timeDelta / 1000.0;
    this.rigObj.updateMatrixWorld(true);
    const lp = new THREE.Vector3(), rp = new THREE.Vector3();
    this.leftObj.getWorldPosition(lp);
    this.rightObj.getWorldPosition(rp);

    if (this.mode === 'tabletop') {
      const inVr = Boolean(this.el.renderer && this.el.renderer.xr && this.el.renderer.xr.isPresenting);
      if (!inVr) {
        const keyX = (this.keys.d || this.keys.arrowright ? 1 : 0) - (this.keys.a || this.keys.arrowleft ? 1 : 0);
        const keyZ = (this.keys.s || this.keys.arrowdown ? 1 : 0) - (this.keys.w || this.keys.arrowup ? 1 : 0);
        const keyY = (this.keys.e ? 1 : 0) - (this.keys.q ? 1 : 0);
        if (keyX !== 0 || keyZ !== 0 || keyY !== 0) {
          const speed = this.orbit.radius * (this.keys.shift ? 2.4 : 1.1) * dt;
          const right = new THREE.Vector3(Math.cos(this.orbit.theta), 0, -Math.sin(this.orbit.theta));
          const forward = new THREE.Vector3(Math.sin(this.orbit.theta), 0, Math.cos(this.orbit.theta));
          this.orbit.target.addScaledVector(right, keyX * speed);
          this.orbit.target.addScaledVector(forward, keyZ * speed);
          this.orbit.target.y += keyY * speed * 0.7;
          if (this.syncOrbitCamera) this.syncOrbitCamera();
        }
      }
      if (Math.abs(this.rightStick.x) > c.stickDeadzone || Math.abs(this.rightStick.y) > c.stickDeadzone) {
        this.mineObj.position.x -= this.rightStick.x * c.tabletopMoveSpeed * dt;
        this.mineObj.position.y += this.rightStick.y * c.tabletopMoveSpeed * dt;
      }
      if (Math.abs(this.leftStick.y) > c.stickDeadzone) {
        if (this.triggers.left || this.triggers.right) {
          const nextScale = THREE.MathUtils.clamp(
            this.mineObj.scale.x * (1.0 + (-this.leftStick.y * c.tabletopZoomRate * dt)),
            t.minScale,
            t.maxScale
          );
          this.mineObj.scale.set(nextScale, nextScale, nextScale);
        } else {
          this.mineObj.position.z -= this.leftStick.y * c.tabletopMoveSpeed * dt;
        }
      }
      if (Math.abs(this.leftStick.x) > c.stickDeadzone) {
        this.mineObj.rotateOnWorldAxis(
          new THREE.Vector3(0, 1, 0),
          this.leftStick.x * THREE.MathUtils.degToRad(c.tabletopSpinDegPerSec) * dt
        );
      }
      if (this.grips.left && this.grips.right) {
        const currDist = lp.distanceTo(rp);
        const currMid = new THREE.Vector3().addVectors(lp, rp).multiplyScalar(0.5);
        if (this.prevDist > 0.02 && currDist > 0.02) {
          const ratio = currDist / this.prevDist;
          this.mineObj.position.sub(currMid).multiplyScalar(ratio).add(currMid);
          this.mineObj.scale.multiplyScalar(ratio);
        }
        this.mineObj.position.add(new THREE.Vector3().subVectors(currMid, this.prevPos));
        this.prevDist = currDist;
        this.prevPos.copy(currMid);
      } else if (this.grips.right || this.grips.left) {
        const handObj = this.grips.right ? this.rightObj : this.leftObj;
        const currPos = this.grips.right ? rp : lp;
        const currQuat = new THREE.Quaternion();
        handObj.getWorldQuaternion(currQuat);
        const deltaPos = new THREE.Vector3().subVectors(currPos, this.prevPos);
        const deltaQuat = currQuat.clone().multiply(this.prevQuat.clone().invert());
        this.mineObj.position.sub(currPos).applyQuaternion(deltaQuat).add(currPos).add(deltaPos);
        this.mineObj.quaternion.premultiply(deltaQuat);
        this.prevPos.copy(currPos);
        this.prevQuat.copy(currQuat);
      }
    } else {
      const sprintMult = (this.triggers.left || this.triggers.right || this.keys.shift) ? c.sprintMultiplier : 1.0;
      const walkSpeed = c.humanWalkSpeed * sprintMult;
      const liftSpeed = c.humanLiftSpeed * sprintMult;
      const keyX = (this.keys.d || this.keys.arrowright ? 1 : 0) - (this.keys.a || this.keys.arrowleft ? 1 : 0);
      const keyY = (this.keys.s || this.keys.arrowdown ? 1 : 0) - (this.keys.w || this.keys.arrowup ? 1 : 0);
      const moveX = Math.abs(this.leftStick.x) > c.stickDeadzone ? this.leftStick.x : (this.touchMove.x !== 0 ? this.touchMove.x : keyX);
      const moveY = Math.abs(this.leftStick.y) > c.stickDeadzone ? this.leftStick.y : (this.touchMove.y !== 0 ? this.touchMove.y : keyY);

      if (moveX !== 0 || moveY !== 0) {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camObj.getWorldQuaternion(new THREE.Quaternion()));
        forward.y = 0;
        forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        this.rigObj.position.x += (forward.x * -moveY + right.x * moveX) * walkSpeed * dt;
        this.rigObj.position.z += (forward.z * -moveY + right.z * moveX) * walkSpeed * dt;
      }
      const keyLift = (this.keys.e || this.keys[' '] ? 1 : 0) - (this.keys.q || this.keys.c ? 1 : 0) || this.touchLift;
      if (Math.abs(this.rightStick.y) > c.humanRightStickDeadzone || keyLift !== 0) {
        const liftVal = Math.abs(this.rightStick.y) > c.humanRightStickDeadzone ? -this.rightStick.y : keyLift;
        this.rigObj.position.y += liftVal * liftSpeed * dt;
      }
      if (Math.abs(this.rightStick.x) > c.humanRightStickDeadzone) {
        this.rigObj.rotation.y -= THREE.MathUtils.degToRad(this.rightStick.x * c.humanTurnDegPerSec * dt);
      }
      if (this.grips.right || this.grips.left) {
        const currPos = this.grips.right ? rp : lp;
        this.rigObj.position.sub(new THREE.Vector3().subVectors(currPos, this.prevPos));
        this.rigObj.updateMatrixWorld(true);
        (this.grips.right ? this.rightObj : this.leftObj).getWorldPosition(this.prevPos);
      }
    }
  }

});
