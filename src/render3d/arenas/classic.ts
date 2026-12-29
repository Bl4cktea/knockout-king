import * as THREE from 'three';
import { RING_HALF as R, RING_Z as CZ } from '../layout';
import type { Quality } from '../quality';
import { at } from '../../util/math';
import { canvasTexture, disposeTree, part, toon } from '../toon';
import type { Arena } from './index';

/** The title-bout hall: blue mat, red apron, banked crowd and a moving light rig. */
export function buildClassic(q: Quality): Arena {
  const root = new THREE.Group();
  // mat with a painted emblem
  const tex = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = '#3346c4';
    g.fillRect(0, 0, 1024, 1024);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 16;
    g.strokeRect(50, 50, 924, 924);
    g.beginPath();
    g.arc(512, 512, 250, 0, 7);
    g.fillStyle = '#2a3aa8';
    g.fill();
    g.stroke();
    g.fillStyle = '#ffd23f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 250px system-ui,sans-serif';
    g.fillText('KK', 512, 528);
  });
  const S = R * 2 + 1.2;
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(S, S), toon('#ffffff', { map: tex }));
  mat.rotation.x = -Math.PI / 2;
  mat.position.z = CZ;
  mat.receiveShadow = true;
  root.add(mat);
  part(new THREE.BoxGeometry(S, 1.5, S), toon('#b3202f'), root, 0, -0.76, CZ, false);
  part(new THREE.BoxGeometry(S + 0.1, 0.18, S + 0.1), toon('#ffd23f'), root, 0, -0.12, CZ, false);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), toon('#0d1130'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.5;
  root.add(floor);

  // posts and ropes
  const front = new THREE.Group();
  root.add(front);
  const cols = ['#3a86ff', '#f1f3f9', '#e63946'];
  const ropes: THREE.Mesh[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const p = sz > 0 ? front : root;
      const [x, z] = [sx * R, CZ + sz * R];
      part(new THREE.CylinderGeometry(0.17, 0.17, 3.3, 16), toon('#4654a3'), p, x, 1.6, z);
      part(new THREE.SphereGeometry(0.24, 16, 12), toon('#ffd23f'), p, x, 3.3, z);
      cols.forEach((col, i) =>
        part(
          new THREE.CapsuleGeometry(0.22, 0.2, 6, 14),
          toon(col),
          p,
          x - sx * 0.2,
          1.05 + i * 0.75,
          z - sz * 0.2,
        ),
      );
    }
  cols.forEach((col, i) => {
    for (let k = 0; k < 4; k++) {
      const geo = new THREE.CylinderGeometry(0.075, 0.075, R * 2, 10);
      const side = k < 2;
      const s = k % 2 ? 1 : -1;
      const r = part(
        geo,
        toon(col),
        !side && s > 0 ? front : root,
        side ? s * R : 0,
        1.05 + i * 0.75,
        side ? CZ : CZ + s * R,
      );
      if (side) r.rotation.x = Math.PI / 2;
      else r.rotation.z = Math.PI / 2;
      ropes.push(r);
    }
  });

  // crowd: one draw call each for bodies and heads, bounced in the shader
  const uni = { uT: { value: 0 }, uH: { value: 0 } };
  const spots: [number, number, number][] = [];
  for (let tier = 0; tier < q.crowdRows; tier++) {
    const rad = 10 + tier * 1.5;
    const n = Math.floor((Math.PI * 2 * rad) / 1.15);
    for (let i = 0; i < n; i++) {
      const a = ((i + (tier % 2) * 0.5) / n) * Math.PI * 2;
      spots.push([Math.cos(a) * rad, -1.2 + tier * 0.95, CZ + Math.sin(a) * rad]);
    }
    const step = new THREE.Mesh(
      new THREE.CylinderGeometry(rad + 0.8, rad + 0.8, 0.95, 64, 1, true),
      toon('#161b45', { side: THREE.BackSide }),
    );
    step.position.set(0, -1.6 + tier * 0.95, CZ);
    root.add(step);
  }
  const bounce = (m: THREE.Material): THREE.Material => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = 'uniform float uT;uniform float uH;\n' + s.vertexShader;
      s.vertexShader = s.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
         float id = float(gl_InstanceID);
         transformed.y += abs(sin(uT * (2.2 + uH * 5.) + id * 2.4)) * (.06 + uH * .55);`,
      );
    };
    return m;
  };
  const bodies = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.42, 0.7, 3, 8),
    bounce(toon('#ffffff')),
    spots.length,
  );
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.36, 10, 8),
    bounce(toon('#ffffff')),
    spots.length,
  );
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const skins = ['#c79a72', '#a8794c', '#7a4e2c', '#59361c'];
  spots.forEach(([x, y, z], i) => {
    bodies.setMatrixAt(i, m4.makeTranslation(x, y, z));
    heads.setMatrixAt(i, m4.makeTranslation(x, y + 1.05, z));
    bodies.setColorAt(i, col.setHSL((i * 0.381) % 1, 0.45, 0.13));
    heads.setColorAt(i, col.set(at(skins, i * 7)).multiplyScalar(0.32));
  });
  bodies.frustumCulled = heads.frustumCulled = false;
  root.add(bodies, heads);

  // camera flashes in the stands
  const flashes = Array.from({ length: 10 }, () => {
    const p = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 12),
      new THREE.MeshBasicMaterial({ color: '#fffbe6', transparent: true, depthWrite: false }),
    );
    root.add(p);
    return p;
  });

  // lights
  root.add(new THREE.HemisphereLight('#9fb4ff', '#2b1d4a', 1.5));
  const key = new THREE.DirectionalLight('#fff1d0', 2.6);
  key.position.set(3.5, 9, 6.5);
  key.target.position.set(0, 1, 0.5);
  key.castShadow = q.shadow > 0;
  key.shadow.mapSize.set(q.shadow || 1, q.shadow || 1);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -6, far: 25 });
  key.shadow.camera.updateProjectionMatrix();
  root.add(key, key.target);
  const rim = new THREE.DirectionalLight('#5fa8ff', 1.4);
  rim.position.set(-5, 5, -6);
  root.add(rim);

  // light rig with soft visible beams
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 3.4;
    part(new THREE.CylinderGeometry(0.3, 0.45, 0.6, 14), toon('#2a2f55'), root, x, 10, -3);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 10, 28, 1, true).translate(0, -5, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { c: { value: new THREE.Color(i % 2 ? '#ffd98a' : '#8fb4ff') } },
        vertexShader: `varying float h; varying vec3 n; varying vec3 v;
          void main(){ h=(position.y+10.)/10.; n=normalize(normalMatrix*normal);
          vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }`,
        fragmentShader: `uniform vec3 c; varying float h; varying vec3 n; varying vec3 v;
          void main(){ float e=pow(abs(dot(normalize(n),v)),1.6); gl_FragColor=vec4(c,h*h*e*.3); }`,
      }),
    );
    cone.position.set(x, 9.8, -3);
    root.add(cone);
    beams.push(cone);
  }
  part(new THREE.BoxGeometry(14, 0.2, 0.2), toon('#2a2f55'), root, 0, 10.4, -3, false);

  return {
    root,
    frontRopes: front,
    dispose: () => disposeTree(root),
    update(t, hype, shake) {
      uni.uT.value = t;
      uni.uH.value = hype;
      beams.forEach((b, i) => (b.rotation.z = Math.sin(t * 0.7 + i) * 0.16));
      ropes.forEach(
        (r, i) =>
          (r.position.y +=
            (1.05 +
              Math.floor(i / 4) * 0.75 +
              Math.sin(t * 45 + i) * shake * 0.004 -
              r.position.y) *
            0.6),
      );
      flashes.forEach((f, i) => {
        const on = hype > 0.3 && (t * 0.9 + i * 0.37) % 1 < 0.08;
        f.visible = on;
        if (!on) return;
        const s = spots[(Math.floor(t * 0.9 + i * 0.37) * 131 + i * 97) % spots.length] as [
          number,
          number,
          number,
        ];
        f.position.set(s[0], s[1] + 1.2, s[2]);
        f.lookAt(0, 3, CZ);
      });
    },
  };
}
