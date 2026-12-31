import * as THREE from 'three';
import { previewLevel, tint } from './lighting';

function gradient(stops: [number, number][]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const fill = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [position, opacity] of stops) fill.addColorStop(position, `rgba(255,255,255,${opacity})`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const glow = {
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
};

/** Display-only lamp. No output value or command is ever sent back to the phone. */
export class Emitter {
  private readonly current = { level: previewLevel(24), kelvin: 4300 };
  private readonly target = { ...this.current };
  private readonly center = new THREE.Vector3(0, 0, 1.26);
  private readonly point = new THREE.PointLight('#ffffff', 0, 5, 2);
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly color = new THREE.Color();
  private readonly white = new THREE.Color('#ffffff');
  private readonly normal = new THREE.Vector3();
  private readonly cob = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private readonly core = new THREE.Sprite(new THREE.SpriteMaterial({
    ...glow, depthTest: false, map: gradient([[0, 1], [.16, .86], [.36, .3], [.62, .08], [1, 0]]),
  }));
  private readonly halo = new THREE.Sprite(new THREE.SpriteMaterial({
    ...glow, depthTest: false, map: gradient([[0, .5], [.25, .24], [.55, .07], [1, 0]]),
  }));
  private readonly pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    ...glow, map: gradient([[0, .55], [.3, .26], [.65, .06], [1, 0]]),
  }));

  attach(stage: THREE.Group, table: THREE.Group, floor: number) {
    stage.traverse(object => {
      if (object instanceof THREE.Mesh && object.material.name === 'Warm COB phosphor array') {
        this.materials.push(object.material);
      }
    });
    this.point.position.copy(this.center).z += .5;
    this.core.position.copy(this.center);
    this.halo.position.copy(this.center);
    this.core.renderOrder = 3;
    this.halo.renderOrder = 2;
    this.pool.name = 'Beam pool';
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.scale.set(4.4, 5.6, 1);
    this.pool.position.set(0, floor + .004, 2.7);
    this.pool.renderOrder = -1;
    table.add(this.point, this.core, this.halo, this.pool);
  }

  set(brightness: number, kelvin: number) {
    if (!Number.isFinite(brightness) || !Number.isFinite(kelvin)) return false;
    this.target.level = previewLevel(brightness);
    this.target.kelvin = Math.min(6500, Math.max(2700, kelvin));
    return true;
  }

  get settled() {
    return Math.abs(this.current.level - this.target.level) < .002
      && Math.abs(this.current.kelvin - this.target.kelvin) < 4;
  }

  step(fraction: number) {
    this.current.level += (this.target.level - this.current.level) * fraction;
    this.current.kelvin += (this.target.kelvin - this.current.kelvin) * fraction;
  }

  draw(table: THREE.Group, camera: THREE.Camera, floorOpacity: number) {
    const { level, kelvin } = this.current;
    const [r, g, b] = tint(kelvin);
    const color = this.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    for (const material of this.materials) {
      material.emissive.copy(color);
      material.emissiveIntensity = .03 + 2.7 * level ** 3;
    }
    // Three will update all descendants once in render(). Only the parent is needed here.
    table.updateWorldMatrix(false, false);
    this.cob.copy(this.center).applyMatrix4(table.matrixWorld);
    this.normal.set(0, 0, 1).transformDirection(table.matrixWorld);
    const facing = Math.max(0, this.normal.dot(this.view.copy(camera.position).sub(this.cob).normalize()));
    this.point.color.copy(color);
    this.point.intensity = 12 * level ** 2;
    this.core.material.color.copy(color).lerp(this.white, .55);
    this.core.material.opacity = facing ** 1.4 * level ** 1.6;
    this.core.scale.setScalar(.6 + 2 * level ** 1.4);
    this.halo.material.color.copy(color);
    this.halo.material.opacity = facing ** .8 * level ** 1.5 * .9;
    this.halo.scale.setScalar(1.6 + 4.6 * level ** 1.5);
    this.pool.material.color.copy(color);
    this.pool.material.opacity = level ** 1.4 * .55 * floorOpacity;
    for (const layer of [this.core, this.halo, this.pool]) layer.visible = layer.material.opacity > .004;
  }
}
