import RAPIER from '@dimforge/rapier3d-compat';

export interface KinematicEntry {
  body: RAPIER.RigidBody;
  update: (time: number) => { x: number; y: number; z: number; qx?: number; qy?: number; qz?: number; qw?: number };
}

export interface DynamicPinEntry {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  initialY: number;
  knocked: boolean;
}

let rapierInitialized = false;

export async function ensureRapierInit(): Promise<void> {
  if (!rapierInitialized) {
    await RAPIER.init();
    rapierInitialized = true;
  }
}

export class PhysicsWorld {
  public world: RAPIER.World;
  public kinematics: KinematicEntry[] = [];
  public pins: DynamicPinEntry[] = [];
  public readonly gravityY: number;
  private readonly tmpDownRay: RAPIER.Ray;
  private readonly tmpSegRay: RAPIER.Ray;

  constructor(gravityY = -24) {
    this.gravityY = gravityY;
    this.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    this.world.integrationParameters.dt = 1 / 60;
    this.tmpDownRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.tmpSegRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  }

  public addStaticBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    rotationQuat?: { x: number; y: number; z: number; w: number },
    friction = 0.65,
    restitution = 0.1
  ): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    if (rotationQuat) {
      bodyDesc.setRotation(rotationQuat);
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(restitution);
    return this.world.createCollider(colDesc, body);
  }

  public addStaticCylinder(
    cx: number,
    cy: number,
    cz: number,
    halfHeight: number,
    radius: number,
    friction = 0.4,
    restitution = 0.9
  ): RAPIER.Collider {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const colDesc = RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setFriction(friction)
      .setRestitution(restitution);
    return this.world.createCollider(colDesc, body);
  }

  public addKinematicBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    friction = 0.9,
    restitution = 0.05,
    rotationQuat?: { x: number; y: number; z: number; w: number },
    update?: KinematicEntry['update']
  ): RAPIER.RigidBody {
    const desc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(cx, cy, cz);
    if (rotationQuat) desc.setRotation(rotationQuat);
    const body = this.world.createRigidBody(desc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(restitution);
    this.world.createCollider(colDesc, body);
    if (update) {
      this.kinematics.push({ body, update });
    }
    return body;
  }

  public addKinematicSphere(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    friction = 0.25,
    restitution = 0.55,
    update?: KinematicEntry['update']
  ): RAPIER.RigidBody {
    const desc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(desc);
    const colDesc = RAPIER.ColliderDesc.ball(radius)
      .setFriction(friction)
      .setRestitution(restitution);
    this.world.createCollider(colDesc, body);
    if (update) {
      this.kinematics.push({ body, update });
    }
    return body;
  }

  public addDynamicPin(
    cx: number,
    cy: number,
    cz: number,
    halfHeight = 0.65,
    radius = 0.24
  ): DynamicPinEntry {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(cx, cy, cz)
        .setLinearDamping(0.25)
        .setAngularDamping(0.25)
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(halfHeight, radius)
        .setDensity(0.55)
        .setFriction(0.45)
        .setRestitution(0.35),
      body
    );
    const entry: DynamicPinEntry = { body, collider, initialY: cy, knocked: false };
    this.pins.push(entry);
    return entry;
  }

  public addDynamicBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    density = 0.48
  ): DynamicPinEntry {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(cx, cy, cz)
        .setLinearDamping(0.32)
        .setAngularDamping(0.45)
        .setSleeping(true)
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setDensity(density)
        .setFriction(0.6)
        .setRestitution(0.22),
      body
    );
    const entry: DynamicPinEntry = { body, collider, initialY: cy, knocked: false };
    this.pins.push(entry);
    return entry;
  }

  public addDynamicSphere(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    density = 0.45
  ): DynamicPinEntry {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(cx, cy, cz)
        .setLinearDamping(0.38)
        .setAngularDamping(0.85)
        .setSleeping(true)
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(radius)
        .setDensity(density)
        .setFriction(0.65)
        .setRestitution(0.2),
      body
    );
    const entry: DynamicPinEntry = { body, collider, initialY: cy, knocked: false };
    this.pins.push(entry);
    return entry;
  }

  public createBallBody(
    x: number,
    y: number,
    z: number,
    radius: number,
    friction = 0.7
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setCcdEnabled(true)
        .setLinearDamping(0.18)
        .setAngularDamping(0.35)
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(radius)
        .setFriction(friction)
        .setRestitution(0.2)
        .setDensity(1.5),
      body
    );
    return { body, collider };
  }

  public step(time: number, fixedDt: number): void {
    for (const k of this.kinematics) {
      const next = k.update(time);
      k.body.setNextKinematicTranslation({ x: next.x, y: next.y, z: next.z });
      if (next.qx !== undefined && next.qy !== undefined && next.qz !== undefined && next.qw !== undefined) {
        k.body.setNextKinematicRotation({ x: next.qx, y: next.qy, z: next.qz, w: next.qw });
      }
    }
    this.world.timestep = fixedDt;
    this.world.step();
  }

  public raycastDown(
    x: number,
    y: number,
    z: number,
    maxDist: number,
    excludeCollider?: RAPIER.Collider
  ): { distance: number; hitY: number; collider: RAPIER.Collider } | null {
    this.tmpDownRay.origin.x = x;
    this.tmpDownRay.origin.y = y;
    this.tmpDownRay.origin.z = z;
    const hit = this.world.castRay(
      this.tmpDownRay,
      maxDist,
      true,
      undefined,
      undefined,
      excludeCollider
    );
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      hitY: y - hit.timeOfImpact,
      collider: hit.collider,
    };
  }

  public raycastDownWithNormal(
    x: number,
    y: number,
    z: number,
    maxDist: number,
    excludeCollider?: RAPIER.Collider
  ): {
    distance: number;
    hitY: number;
    normal: { x: number; y: number; z: number };
    collider: RAPIER.Collider;
  } | null {
    this.tmpDownRay.origin.x = x;
    this.tmpDownRay.origin.y = y;
    this.tmpDownRay.origin.z = z;
    const hit = this.world.castRayAndGetNormal(
      this.tmpDownRay,
      maxDist,
      true,
      undefined,
      undefined,
      excludeCollider
    );
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      hitY: y - hit.timeOfImpact,
      normal: hit.normal,
      collider: hit.collider,
    };
  }

  public raycastSegment(
    ox: number,
    oy: number,
    oz: number,
    tx: number,
    ty: number,
    tz: number,
    excludeCollider?: RAPIER.Collider
  ): boolean {
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.2) return false;
    this.tmpSegRay.origin.x = ox;
    this.tmpSegRay.origin.y = oy;
    this.tmpSegRay.origin.z = oz;
    this.tmpSegRay.dir.x = dx / len;
    this.tmpSegRay.dir.y = dy / len;
    this.tmpSegRay.dir.z = dz / len;
    const hit = this.world.castRay(this.tmpSegRay, len, true, undefined, undefined, excludeCollider);
    return hit !== null && hit.timeOfImpact < len - 0.3;
  }

  public dispose(): void {
    this.kinematics.length = 0;
    this.pins.length = 0;
    this.world.free();
  }
}
