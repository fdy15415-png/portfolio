import * as THREE from 'three';
import { bindTouch } from './touch.js';
import { createGrass } from './grass.js?v=dappled-light';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';

const byId = (id) => document.getElementById(id);
const studio = byId('studio');
const viewport = byId('viewport');
const work = byId('work');
const back = byId('back');
const status = byId('status');
const intro = studio.querySelector('.intro');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const touchLayout = matchMedia('(any-pointer: coarse)');
let scene, camera, renderer, model, lamp, screen, tickGrass, deskLight, lampDiffuser;
let screenPosition, screenNormal, lastFocus;
let phase = 'idle';
const widePosition = new THREE.Vector3(-2.0, 2.40, 6.55);
const wideTarget = new THREE.Vector3(-.24, 1.03, .04);
const aim = new THREE.Vector3();
const orbit = new THREE.Spherical();
const wideOffset = widePosition.clone().sub(wideTarget);
const raycaster = new THREE.Raycaster();
const pointerTarget = new THREE.Vector2();
const pointerOffset = new THREE.Vector2();
let followFrame = 0;
let lastFollowTime = 0;
let viewProgress = 0;
let viewTarget = 0;
let screenReveal = 0;
let nearDistance, screenWidth;
let flight = null;
let orbiting = false;
let pinching = false;

function updateHint() {
  const close = viewTarget > .55;
  const hint = touchLayout.matches
    ? (close ? '双指捏合，拉远镜头' : '单指转动，双指放大')
    : (close ? '向上滚动，返回全景' : '向下滚动，正对屏幕');
  if (status.textContent !== hint) status.textContent = hint;
}

function zoomTo(target, animate = false) {
  viewTarget = THREE.MathUtils.clamp(target, 0, 1);
  flight = animate && !reducedMotion.matches
    ? { start: performance.now(), from: viewProgress, duration: 360 + 660 * Math.abs(viewTarget - viewProgress) }
    : null;
  updateHint();
  requestFollow();
}

function followPointer(now) {
  followFrame = 0;
  if (phase !== 'idle') { lastFollowTime = 0; return; }
  const delta = lastFollowTime ? Math.min(now - lastFollowTime, 48) : 16;
  lastFollowTime = now;
  pointerOffset.lerp(pointerTarget, 1 - Math.exp(-delta / (orbiting ? 52 : 115)));
  if (flight) {
    const t = THREE.MathUtils.smoothstep(now - flight.start, 0, flight.duration);
    viewProgress = THREE.MathUtils.lerp(flight.from, viewTarget, t);
  } else {
    viewProgress = reducedMotion.matches ? viewTarget :
      THREE.MathUtils.lerp(viewProgress, viewTarget, 1 - Math.exp(-delta / (pinching ? 40 : 125)));
  }
  const pointerSettled = pointerOffset.distanceToSquared(pointerTarget) < 0.000001;
  const viewSettled = Math.abs(viewProgress - viewTarget) < .001;
  if (pointerSettled) pointerOffset.copy(pointerTarget);
  if (viewSettled) {
    viewProgress = viewTarget;
    flight = null;
  }
  const settled = pointerSettled && viewSettled;
  updateView();
  render();
  if (!settled) followFrame = requestAnimationFrame(followPointer);
  else lastFollowTime = 0;
}

function requestFollow() {
  if (!followFrame) followFrame = requestAnimationFrame(followPointer);
}

const folderWindow = byId('project-window');
const desktopEyes = [...work.querySelectorAll('.wall-eye')];
function lookAtPointer(event) {
  if (work.hidden || work.inert || folderWindow.open) return false;
  for (const eye of desktopEyes) {
    const pupil = eye.querySelector('.wall-pupil');
    const rect = eye.getBoundingClientRect();
    const x = (event.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width * .7);
    const y = (event.clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height * .7);
    const distance = Math.max(1, Math.hypot(x, y));
    pupil.style.setProperty('--look-x', `${(x / distance) * 34}%`);
    pupil.style.setProperty('--look-y', `${(y / distance) * (eye === desktopEyes[0] ? 44 : 24)}%`);
  }
  return true;
}
work.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'touch' && !reducedMotion.matches) lookAtPointer(event);
});
work.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'touch') resetEyes();
});
reducedMotion.addEventListener('change', resetEyes);

function resetEyes() {
  for (const eye of desktopEyes) {
    const pupil = eye.querySelector('.wall-pupil');
    pupil.style.removeProperty('--look-x');
    pupil.style.removeProperty('--look-y');
  }
}

bindTouch(document.querySelector('main'), {
  enabled: () => !folderWindow.open,
  look: lookAtPointer,
  resetLook: resetEyes,
  drag(dx, dy) {
    if (!model || phase !== 'idle' || flight) return;
    orbiting = true;
    const span = Math.min(viewport.clientWidth, viewport.clientHeight);
    pointerTarget.x = THREE.MathUtils.clamp(pointerTarget.x + dx * 2.6 / span, -1, 1);
    pointerTarget.y = THREE.MathUtils.clamp(pointerTarget.y + dy * 2.6 / span, -1, 1);
    requestFollow();
  },
  pinch(delta) {
    if (!model || phase !== 'idle') return;
    if (flight) viewTarget = viewProgress;
    pinching = true;
    const span = Math.min(viewport.clientWidth, viewport.clientHeight);
    zoomTo(viewTarget + delta / Math.min(245, span * .5));
  },
  endPinch() {
    if (!pinching) return;
    pinching = false;
    if (viewTarget >= .9) zoomTo(1);
    else if (viewTarget < .06) zoomTo(0);
  }
});

const folderTitle = byId('work-heading');
const folderButtons = [...document.querySelectorAll('.folder')];
const content = fetch(new URL('./works.json', import.meta.url), { cache: 'no-cache' })
  .then(response => {
    if (!response.ok) throw new Error('作品数据加载失败');
    return response.json();
  })
  .catch(error => {
    console.warn(error);
    return null;
  });

const actions = { motion: '观看互动剧', digital: '开始试玩', brand: '访问网站' };

function projectLink(url, label) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label + ' ↗';
  return link;
}

function projectRow(entry, category) {
  const row = document.createElement('article');
  const { name, description, cover, url, award, prize, certificate } = entry;
  const info = document.createElement('div');
  const title = document.createElement('h3');
  const copy = document.createElement('p');
  title.textContent = name;
  copy.textContent = description;
  info.append(title, copy);
  if (cover && /^(?:data:image\/(?:jpeg|png|webp);base64,|\.\/(?:projects|media)\/)/i.test(cover)) {
    const image = document.createElement('img');
    image.className = 'project-cover';
    image.src = cover;
    image.alt = name + '封面';
    row.append(image);
  }
  if (url && /^(?:https?:\/\/|\.\/projects\/)/i.test(url)) {
    info.append(projectLink(url, actions[category] || '查看作品'));
  }
  row.append(info);
  if (prize || award) {
    const honor = document.createElement('aside');
    const awardText = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = prize || '获奖作品';
    awardText.append(heading, document.createTextNode(award || ''));
    honor.append(awardText);
    if (certificate?.startsWith('./media/')) {
      const photo = projectLink(certificate, '查看奖牌');
      const thumb = document.createElement('img');
      thumb.src = certificate;
      thumb.alt = '';
      photo.prepend(thumb);
      honor.append(photo);
    }
    row.append(honor);
  }
  return row;
}

let activeFolder;
function closeFolder(restoreFocus = true) {
  folderWindow.close();
  work.classList.remove('browsing');
  if (activeFolder) {
    activeFolder.setAttribute('aria-expanded', 'false');
    if (restoreFocus) activeFolder.focus();
    activeFolder = undefined;
  }
}

for (const button of folderButtons) {
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', folderWindow.id);
  button.addEventListener('click', async () => {
    closeFolder(false);
    activeFolder = button;
    button.setAttribute('aria-expanded', 'true');
    folderTitle.textContent = button.textContent;
    const list = byId('project-list');
    list.textContent = '正在加载作品…';
    resetEyes();
    work.classList.add('browsing');
    if (work.clientWidth < 620 || work.clientHeight < 330) folderWindow.showModal();
    else folderWindow.show();
    folderTitle.focus();
    const projects = await content;
    if (activeFolder !== button) return;
    const category = button.dataset.folder;
    const rows = projects?.[category] || [];
    list.replaceChildren(...rows.map(entry => projectRow(entry, category)));
    if (!rows.length) list.textContent = projects ? '暂时没有内容。' : '作品加载失败，请刷新后重试。';
    list.scrollTop = 0;
  });
}
byId('close-folder').addEventListener('click', () => closeFolder());
folderWindow.addEventListener('cancel', event => {
  event.preventDefault();
  closeFolder();
});

function updateDesktop() {
  if (!model || studio.hidden) return;

  const visible = screenReveal > .02;
  const interactive = viewProgress >= .9 && viewTarget >= .9;
  studio.classList.toggle('screen-focused', interactive);
  back.hidden = !interactive || !touchLayout.matches;

  if (!visible) {
    if (!work.hidden) closeFolder(false);
    work.hidden = true;
    return;
  }

  const bounds = renderer.domElement.getBoundingClientRect();
  const box = screen.geometry.boundingBox;
  const project = (x, y) => {
    const point = screen.localToWorld(new THREE.Vector3(x, y, box.max.z)).project(camera);
    return { x: bounds.left + (point.x + 1) * bounds.width / 2,
      y: bounds.top + (1 - point.y) * bounds.height / 2 };
  };
  const a = project(box.min.x, box.max.y);
  const b = project(box.max.x, box.max.y);
  const c = project(box.max.x, box.min.y);
  const d = project(box.min.x, box.min.y);
  // Lay out folders at the final size and project that same desktop throughout the zoom.
  const width = screenWidth;
  const height = width * (box.max.y - box.min.y) / (box.max.x - box.min.x);
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (width < 1 || height < 1 || Math.abs(determinant) < .001) return;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  const transform = [
    (b.x - a.x + g * b.x) / width, (b.y - a.y + g * b.y) / width, 0, g / width,
    (d.x - a.x + h * d.x) / height, (d.y - a.y + h * d.y) / height, 0, h / height,
    0, 0, 1, 0, a.x, a.y, 0, 1
  ];

  work.classList.add('embedded');
  work.inert = !interactive;
  Object.assign(work.style, {
    left: '0', top: '0', width: `${width}px`, height: `${height}px`,
    transform: `matrix3d(${transform.join(',')})`, opacity: screenReveal
  });
  work.style.setProperty('--glare-position', `${40 + 34 * (1 - viewProgress) + 12 * pointerOffset.x}%`);
  work.hidden = false;
}

function render() {
  renderer.render(scene, camera);
  updateDesktop();
}

function resize() {
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;
  camera.aspect = width / height;
  renderer.setSize(width, height, false);
  // Fit the 50 cm laptop lid in portrait, keeping both edges of the desktop visible.
  const focalLength = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const minDistance = touchLayout.matches && height < 520 ? .74 : 1.04;
  nearDistance = Math.max(minDistance, .52 * focalLength / width);
  const box = screen.geometry.boundingBox;
  screenWidth = (box.max.x - box.min.x) * focalLength / (nearDistance - box.max.z);
  if (phase === 'idle') updateView();
  render();
}

function updateView() {
  if (!model) return;
  const framing = Math.max(1, 1.2 / camera.aspect);
  const narrow = camera.aspect < 1;
  const far = wideOffset.length() * framing;
  // A change in finger spacing should give the same relative zoom anywhere on the path.
  const distance = far * Math.pow(nearDistance / far, viewProgress);
  const focus = 1 - Math.pow(1 - viewProgress, 2);
  screenReveal = THREE.MathUtils.smoothstep(viewProgress, .48, .84);
  screen.material.emissiveIntensity = screenReveal * .13;
  if (touchLayout.matches) intro.style.opacity = 1 - THREE.MathUtils.smoothstep(viewProgress, .12, .32);
  orbit.setFromVector3(wideOffset);
  if (orbiting) {
    orbit.theta += pointerOffset.x * .36;
    orbit.phi += pointerOffset.y * .125;
  }
  camera.position.setFromSpherical(orbit).normalize().lerp(screenNormal, focus).setLength(distance);
  aim.copy(wideTarget).lerp(screenPosition, focus);
  if (!orbiting) {
    camera.position.x += pointerOffset.x * .61 * (1 - focus);
    camera.position.y -= pointerOffset.y * .355 * (1 - focus);
    aim.x += pointerOffset.x * .11 * (1 - focus);
    aim.y -= pointerOffset.y * .085 * (1 - focus);
  }
  camera.position.add(aim);
  camera.lookAt(aim);
  // Leave room for the keyboard below a front-facing display on a tall phone.
  camera.setViewOffset(viewport.clientWidth, viewport.clientHeight, 0,
    narrow ? viewport.clientHeight * .055 * viewProgress : 0, viewport.clientWidth, viewport.clientHeight);
}

function showWork() {
  phase = 'work';
  studio.hidden = true;
  work.classList.remove('embedded');
  work.inert = false;
  studio.classList.remove('screen-focused');
  work.removeAttribute('style');
  work.hidden = false;
  back.hidden = false;
  folderButtons[0].focus();
}

function enter(direct = false) {
  if (phase !== 'idle') return;
  lastFocus = document.activeElement;
  if (!model || direct) {
    showWork();
    return;
  }
  zoomTo(1, true);
}

function goBack() {
  resetEyes();
  if (phase === 'idle') {
    if (!model || !viewTarget) return;
    closeFolder(false);
    work.inert = true;
    zoomTo(0, true);
    return;
  }
  closeFolder(false);
  viewTarget = viewProgress = 0;
  studio.classList.remove('screen-focused');
  work.hidden = true;
  back.hidden = true;
  flight = null;
  studio.hidden = false;
  phase = 'idle';
  pointerTarget.set(0, 0);
  pointerOffset.set(0, 0);
  lastFollowTime = 0;
  if (model) updateHint();
  else status.textContent = '可直接查看作品';
  if (model) resize();
  (lastFocus instanceof HTMLElement && lastFocus !== document.body ? lastFocus : byId('skip')).focus();
}

function shadeCanopy(mesh) {
  const position = mesh.geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const topLight = THREE.MathUtils.smoothstep(point.y, 1.54, 2.48);
    const frontLight = THREE.MathUtils.smoothstep(point.z, -.92, .31);
    const clusters = .5 + .5 * Math.sin(point.x * 9.1 + point.y * 6.4) *
      Math.cos(point.z * 8.2 - point.y * 2.5);
    const light = THREE.MathUtils.clamp(.56 * topLight + .24 * frontLight + .28 * clusters, 0, 1);
    colors[i * 3] = THREE.MathUtils.lerp(.79, 1.04, light);
    colors[i * 3 + 1] = THREE.MathUtils.lerp(.48, .99, light);
    colors[i * 3 + 2] = THREE.MathUtils.lerp(.55, 1, light);
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  mesh.material.vertexColors = true;
  mesh.material.emissiveIntensity *= .22;
}

function installCherryTree(tree) {
  tree.updateMatrixWorld(true);
  tree.traverse((part) => {
    if (!part.isMesh) return;
    const canopy = part.name === 'Cherry_canopy';
    part.receiveShadow = !canopy;
    part.castShadow = !canopy;
    if (canopy) {
      shadeCanopy(part);
      part.material.alphaTest = .34;
      part.material.transparent = false;
      part.material.depthWrite = true;
      part.material.needsUpdate = true;
    }
  });
  scene.add(tree);

  const outline = new THREE.Shape();
  outline.moveTo(0, -.02);
  outline.bezierCurveTo(-.022, -.006, -.019, .028, 0, .016);
  outline.bezierCurveTo(.019, .028, .022, -.006, 0, -.02);
  const geometry = new THREE.ShapeGeometry(outline, 8);
  const colors = ['#e8a4ae', '#f7cad2'].map(color =>
    new THREE.MeshStandardMaterial({ color, roughness: .72, side: THREE.DoubleSide })
  );
  const random = (index, offset) => {
    const value = Math.sin(index * 91.221 + offset * 57.391) * 43758.5453;
    return value - Math.floor(value);
  };
  const petals = new THREE.Group();
  petals.name = 'Falling cherry petals';
  scene.add(petals);
  for (let index = 0; index < 22; index++) {
    petals.add(new THREE.Mesh(geometry, colors[index % 2]));
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const moving = !reducedMotion.matches && !document.hidden &&
      phase === 'idle' && viewProgress < .68;
    if (petals.visible !== moving) {
      petals.visible = moving;
      if (!moving && !studio.hidden) render();
    }
    if (!moving || now - lastFrame < 33) return;
    lastFrame = now;
    tickGrass(now);
    petals.children.forEach((petal, index) => {
      const t = (now / 6000 + index / 22) % 1;
      const left = index % 5 !== 0;
      const x = (left ? -1.69 : .91) + random(index, 1) * (left ? .91 : .49);
      const y = 1.48 + random(index, 2) * .55;
      const z = .20 - random(index, 3) * 1.24;
      const fade = Math.min(THREE.MathUtils.smoothstep(t, 0, .09),
        1 - THREE.MathUtils.smoothstep(t, .89, 1));
      petal.position.set(x + (left ? .30 : .10) * t + .065 * Math.sin(t * 12.57 + index),
        y - (y - .07) * t, z + .08 * Math.sin(t * 15.7 + index));
      petal.rotation.set(.7 * Math.sin(t * 25 + index), t * 18.85, .5 * Math.cos(t * 15.7 + index) + index);
      petal.scale.setScalar(fade * (.65 + .45 * random(index, 4)));
    });
    if (!followFrame) render();
  }

  let lastFrame = 0;
  viewport.dataset.cherryReady = 'true';
  if (!studio.hidden) render();
  requestAnimationFrame(animate);
}

function hotspot(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  ), camera);
  const hit = raycaster.intersectObject(model, true)[0]?.object;
  if (!hit) return null;
  if (hit === screen || (touchLayout.matches && (hit.name.startsWith('Laptop') || hit.name === 'Keyboard'))) return 'screen';
  for (let item = hit; item; item = item.parent) {
    if (item === lamp || item.name === 'Lamp_base') return 'lamp';
  }
  return false;
}

byId('skip').addEventListener('click', (event) => { event.preventDefault(); enter(true); });
back.addEventListener('click', goBack);
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (folderWindow.open) closeFolder();
  else goBack();
});

try {
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(28, 1, .02, 100);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  const fill = new THREE.HemisphereLight('#fff8f9', '#ddadbf', 1.85);
  const key = new THREE.DirectionalLight('#fff2f5', 2.05);
  key.position.set(-3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .018;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({color:'#865767', opacity:.22}));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.008;
  floor.receiveShadow = true;
  scene.add(fill, key, floor);
  const file = await new GLTFLoader().loadAsync('../workstation-laptop.glb?v=reference-lace');
  model = file.scene;
  scene.add(model);
  lamp = model.getObjectByName('Lamp_Lower_Pivot');
  lampDiffuser = model.getObjectByName('Lamp_diffuser');
  if (lampDiffuser) {
    lampDiffuser.material = lampDiffuser.material.clone();
    lampDiffuser.material.emissiveIntensity = 0;
  }
  model.updateMatrixWorld(true);
  deskLight = new THREE.SpotLight('#ffe0ae', 0, .95, .57, .75, 2);
  const lightOrigin = lampDiffuser || model.getObjectByName('Lamp_Head_Pivot');
  lightOrigin.getWorldPosition(deskLight.position);
  deskLight.position.y -= .018;
  deskLight.target.position.copy(deskLight.position).add(new THREE.Vector3(-.28, -.50, .11));
  scene.add(deskLight, deskLight.target);
  screen = model.getObjectByName('Screen_Surface');
  screen.material = screen.material.clone();
  screen.material.emissive.set('#ffd59d');
  screen.geometry.computeBoundingBox();
  model.updateMatrixWorld(true);
  screenPosition = screen.getWorldPosition(new THREE.Vector3());
  screenNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion()));
  model.traverse((part) => {
    if (!part.isMesh) return;
    part.receiveShadow = true;
    part.castShadow = part.name !== 'Full_embroidered_sheer_lace';
  });
  viewport.append(renderer.domElement);
  tickGrass = createGrass(scene, camera, renderer.domElement, reducedMotion);
  if (phase === 'idle') resize();
  studio.addEventListener('pointermove', (event) => {
    if (phase !== 'idle' || reducedMotion.matches || event.pointerType !== 'mouse') return;
    orbiting = false;
    const rect = studio.getBoundingClientRect();
    pointerTarget.set(
      THREE.MathUtils.clamp((event.clientX - rect.left) / rect.width * 2 - 1, -1, 1),
      THREE.MathUtils.clamp((event.clientY - rect.top) / rect.height * 2 - 1, -1, 1)
    );
    requestFollow();
  });
  const scrollView = (event) => {
    if (event.ctrlKey || !event.deltaY) return;
    if (phase !== 'idle' || folderWindow.open) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? 300 : 1;
    zoomTo((flight ? viewProgress : viewTarget) + event.deltaY * units / 440);
  };
  studio.addEventListener('wheel', scrollView, { passive: false });
  work.addEventListener('wheel', scrollView, { passive: false });
  studio.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    pointerTarget.set(0, 0);
    if (phase === 'idle' && !reducedMotion.matches) requestFollow();
  });
  reducedMotion.addEventListener('change', () => {
    pointerTarget.set(0, 0);
    pointerOffset.set(0, 0);
    if (phase === 'idle') {
      flight = null;
      viewProgress = viewTarget;
      updateView();
      render();
    }
  });
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    renderer.domElement.style.cursor = phase === 'idle' && hotspot(event) ? 'pointer' : '';
  });
  renderer.domElement.addEventListener('click', (event) => {
    if (phase !== 'idle') return;
    const target = hotspot(event);
    if (target === 'lamp') {
      const on = deskLight.intensity === 0;
      deskLight.intensity = on ? 3.6 : 0;
      if (lampDiffuser) lampDiffuser.material.emissiveIntensity = on ? 2.5 : 0;
      viewport.dataset.lampOn = String(on);
      render();
    }
    if (target === 'screen') enter();
  });
  window.addEventListener('resize', () => { if (!studio.hidden) resize(); });
  updateHint();
  new GLTFLoader().loadAsync('../cherry-tree.glb?v=canopy-layered-rim').then(({ scene: tree }) => {
    installCherryTree(tree);
  }).catch((error) => console.warn('Cherry tree unavailable', error));
  new GLTFLoader().loadAsync('../cherry-foreground.glb?v=top-volume').then(({ scene: foreground }) => {
    foreground.updateMatrixWorld(true);
    const blossoms = foreground.getObjectByName('Foreground_canopy');
    shadeCanopy(blossoms);
    blossoms.material.alphaTest = .34;
    blossoms.material.transparent = false;
    blossoms.material.depthWrite = true;
    blossoms.material.needsUpdate = true;
    scene.add(foreground);
    viewport.dataset.foregroundReady = 'true';
    if (!studio.hidden) render();
  }).catch((error) => console.warn('Cherry foreground unavailable', error));
} catch (error) {
  viewport.classList.add('is-fallback');
  console.warn('3D workstation unavailable', error);
  status.textContent = '可直接查看作品';
}










































