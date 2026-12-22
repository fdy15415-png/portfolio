import * as THREE from 'three';

const CENTER_X = -.28;
const CENTER_Z = .22;
const RADIUS_X = 2.38;
const RADIUS_Z = 1.55;
const TRAIL_COUNT = 8;

function edge(angle) {
  return 1 + .048 * Math.sin(angle * 3 + .6) + .031 * Math.sin(angle * 7 + 2.1);
}

function height(x, z) {
  const rootMound = .024 * Math.exp(-8 * ((x + 1.56) ** 2 + (z + .73) ** 2));
  const bank = -.016 * THREE.MathUtils.smoothstep(z, 1.0, 1.83);
  return -.006 + rootMound + bank + .006 * Math.sin(x * 3.9 + z * 2) * Math.sin(z * 3);
}

function greenShade(x, z) {
  const shade = Math.exp(-.9 * ((x + 1.3) ** 2 + (z + .48) ** 2));
  const patches = .5 + .5 * Math.sin(x * 8.3 + z * 6.6) * Math.sin(z * 8.1 - x * 3.8);
  return THREE.MathUtils.clamp(.75 - .39 * shade + .24 * patches, 0, 1);
}

function addDappledLight(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `
    #include <common>
    varying vec2 meadowPosition;
  `).replace('#include <begin_vertex>', `
    #include <begin_vertex>
    meadowPosition = position.xz;
  `);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
    #include <common>
    varying vec2 meadowPosition;
    float sunSpot(vec2 p, vec2 center, vec2 scale) {
      vec2 q = p - center;
      vec2 skew = vec2(q.x + .47 * q.y, q.y - .24 * q.x);
      return 1.0 - smoothstep(.35, 1.0, length(skew / scale));
    }
  `).replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 p = meadowPosition;
    float shade = .62 + .34 * smoothstep(-1.65, 1.78, p.x + .41 * p.y);
    float pools = sunSpot(p, vec2(-1.13, .68), vec2(.42, .18))
      + sunSpot(p, vec2(-.57, 1.03), vec2(.49, .21))
      + sunSpot(p, vec2(.36, .82), vec2(.61, .27))
      + sunSpot(p, vec2(1.32, .42), vec2(.7, .44))
      + .6 * sunSpot(p, vec2(.01, -.74), vec2(.44, .22));
    float flecks = .88 + .12 * sin(p.x * 28.0 + p.y * 12.0) * cos(p.y * 23.0 - p.x * 9.0);
    float sun = clamp(pools * flecks, 0.0, 1.0);
    diffuseColor.rgb *= mix(shade * vec3(.94, 1.0, 1.06), vec3(1.32, 1.26, 1.05), sun);
  `);
}

export function createGrass(scene, camera, canvas, reduceMotion) {
  const time = { value: 0 };
  const gusts = { value: Array.from({ length: TRAIL_COUNT }, () => new THREE.Vector4(0, 0, -10, 0)) };
  const directions = { value: Array.from({ length: TRAIL_COUNT }, () => new THREE.Vector2()) };
  const turf = new THREE.BufferGeometry();
  const terrainPositions = [CENTER_X, height(CENTER_X, CENTER_Z), CENTER_Z];
  const terrainIndices = [];
  const rings = 21, sectors = 100;
  for (let ring = 1; ring <= rings; ring++) {
    for (let i = 0; i < sectors; i++) {
      const angle = i / sectors * 2 * Math.PI;
      const r = edge(angle) * ring / rings;
      const x = CENTER_X + Math.cos(angle) * RADIUS_X * r;
      const z = CENTER_Z + Math.sin(angle) * RADIUS_Z * r;
      terrainPositions.push(x, height(x, z), z);
      const a = 1 + (ring - 1) * sectors + i;
      const b = 1 + (ring - 1) * sectors + (i + 1) % sectors;
      if (ring === 1) terrainIndices.push(0, b, a);
      else terrainIndices.push(a - sectors, b, a, a - sectors, b - sectors, b);
    }
  }
  const low = new THREE.Color('#5a692f');
  const high = new THREE.Color('#a8aa65');
  const color = new THREE.Color();
  const terrainColors = [];
  for (let i = 0; i < terrainPositions.length; i += 3) {
    color.copy(low).lerp(high, greenShade(terrainPositions[i], terrainPositions[i + 2]));
    terrainColors.push(color.r, color.g, color.b);
  }
  turf.setAttribute('position', new THREE.Float32BufferAttribute(terrainPositions, 3));
  turf.setAttribute('color', new THREE.Float32BufferAttribute(terrainColors, 3));
  turf.setIndex(terrainIndices);
  turf.computeVertexNormals();
  const soilMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  soilMaterial.onBeforeCompile = addDappledLight;
  const ground = new THREE.Mesh(turf, soilMaterial);
  ground.name = 'Grass clearing';
  ground.receiveShadow = true;
  scene.add(ground);

  const blades = new THREE.BufferGeometry();
  const positions = [], colors = [], weights = [], indices = [];
  const base = new THREE.Color('#63763b');
  const tip = new THREE.Color('#bdc578');
  let seed = 7295;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 28000; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * edge(angle);
    const x = CENTER_X + Math.cos(angle) * RADIUS_X * radius;
    const z = CENTER_Z + Math.sin(angle) * RADIUS_Z * radius;
    const y = height(x, z) - .001;
    const rotation = random() * Math.PI * 2;
    const dx = Math.cos(rotation), dz = Math.sin(rotation);
    const tuft = .5 + .5 * Math.sin(x * 13 + z * 9) * Math.cos(z * 15 - x * 7);
    const h = .027 + random() ** 1.7 * .088 + tuft * .018 +
      .020 * THREE.MathUtils.smoothstep(z, .63, 1.5);
    const w = .0025 + random() * .0032;
    const bend = .019 + random() * .026;
    const start = positions.length / 3;
    positions.push(x - dx*w, y, z - dz*w, x + dx*w, y, z + dz*w,
      x - dx*w*.82 - dz*bend*.35, y+h*.52, z - dz*w*.82 + dx*bend*.35,
      x + dx*w*.82 - dz*bend*.35, y+h*.52, z + dz*w*.82 + dx*bend*.35,
      x - dz*bend, y+h, z+dx*bend);
    indices.push(start, start+1, start+2, start+1, start+3, start+2, start+2, start+3, start+4);
    weights.push(0, 0, .36, .36, 1);
    const variation = .8 + random() * .35;
    const lighting = greenShade(x, z);
    for (const t of [.03, .03, .36, .42, .84]) {
      color.copy(base).lerp(tip, t).multiplyScalar((.66 + .48 * lighting) * variation);
      colors.push(color.r, color.g, color.b);
    }
  }
  blades.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  blades.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  blades.setAttribute('grassHeight', new THREE.Float32BufferAttribute(weights, 1));
  blades.setIndex(indices);
  blades.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    addDappledLight(shader);
    shader.uniforms.uFieldTime = time;
    shader.uniforms.uGusts = gusts;
    shader.uniforms.uDirections = directions;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute float grassHeight;
      uniform float uFieldTime;
      uniform vec4 uGusts[8];
      uniform vec2 uDirections[8];
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 sway = vec2(sin(position.x * 8.0 + position.z * 5.0 - uFieldTime * 1.8),
        cos(position.z * 7.0 - uFieldTime * 1.3)) * .009;
      vec2 gust = vec2(0.0);
      for (int i = 0; i < 8; i++) {
        float age = uFieldTime - uGusts[i].z;
        float envelope = (1.0 - smoothstep(0.06, 1.25, age)) * uGusts[i].w;
        vec2 origin = uGusts[i].xy + uDirections[i] * age * .31;
        float distanceFromWind = length(position.xz - origin);
        float influence = 1.0 - smoothstep(.045, .47 + age * .24, distanceFromWind);
        gust += uDirections[i] * envelope * influence * .082;
      }
      float gustLength = length(gust);
      gust *= min(1.0, .125 / max(gustLength, .0001));
      transformed.xz += (sway + gust) * grassHeight;
      transformed.y -= min(.032, length(gust) * .36) * grassHeight;
    `);
  };
  const lawn = new THREE.Mesh(blades, material);
  lawn.name = 'Wind-reactive grass blades';
  lawn.receiveShadow = true;
  scene.add(lawn);

  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector2();
  const previous = new THREE.Vector2();
  let lastSample = -1;
  let cursor = 0;
  canvas.addEventListener('pointerleave', () => { lastSample = -1; });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || reduceMotion.matches) return;
    const now = performance.now() / 1000;
    const bounds = canvas.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1,
      -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    ray.setFromCamera(pointer, camera);
    if (!ray.ray.intersectPlane(groundPlane, point)) { lastSample = -1; return; }
    const x = (point.x - CENTER_X) / RADIUS_X;
    const z = (point.z - CENTER_Z) / RADIUS_Z;
    if (Math.hypot(x, z) > edge(Math.atan2(z, x))) { lastSample = -1; return; }
    const elapsed = now - lastSample;
    if (elapsed < .045) return;
    if (lastSample >= 0 && elapsed < .28) {
      const dx = point.x - previous.x, dz = point.z - previous.y;
      const speed = Math.hypot(dx, dz) / elapsed;
      if (speed > .09) {
        directions.value[cursor].set(dx, dz).normalize();
        gusts.value[cursor].set(point.x, point.z, now, Math.min(1, .28 + speed * .24));
        cursor = (cursor + 1) % TRAIL_COUNT;
        canvas.dataset.grassWind = 'active';
      }
    }
    previous.set(point.x, point.z);
    lastSample = now;
  });
  canvas.dataset.grassReady = 'true';
  return (now) => { time.value = now / 1000; };
}



