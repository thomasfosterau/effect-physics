/** Axis-aligned bounding boxes. */
export * as Box3 from "./Box3.ts";

/** Broad-phase collision: overlapping pairs by spatial hash or sweep-and-prune. */
export * as Broadphase from "./Broadphase.ts";

/** Linear-light RGB colours, with sRGB, hex, HSL and CSS conversions. */
export * as Color from "./Color.ts";

/** Half-float conversion, for 16-bit float textures and buffers. */
export * as DataUtils from "./DataUtils.ts";

/** Euler angles and their axis orders. */
export * as Euler from "./Euler.ts";

/** The storage every geometry type is laid out in. */
export * as Floats from "./Floats.ts";

/** View frustums, for culling. */
export * as Frustum from "./Frustum.ts";
export * as Gait from "./Gait.ts";

/** Ground that keeps marks: dents, crumbled crust, scrapes and worn turf from contacts. */
export * as Imprint from "./Imprint.ts";

/** Scalar helpers: clamping, interpolation, angle units. */
export * as MathUtils from "./MathUtils.ts";

/** Column-major 3×3 matrices. */
export * as Matrix3 from "./Matrix3.ts";

/** Column-major 4×4 matrices: transforms and projections. */
export * as Matrix4 from "./Matrix4.ts";

/** Narrow-phase contacts between spheres, capsules, boxes and planes. */
export * as Narrowphase from "./Narrowphase.ts";

/** Seeded value, Perlin and simplex noise in 2D and 3D, with fractal sums. */
export * as Noise from "./Noise.ts";

/** ODE integrators: semi-implicit Euler, RK4 and adaptive Dormand–Prince RK45. */
export * as Ode from "./Ode.ts";

/** Planes. */
export * as Plane from "./Plane.ts";

/** Quaternions for rotations. */
export * as Quaternion from "./Quaternion.ts";

/** A ball meeting the ground: bounce, slide-to-roll, rolling resistance. */
export * as Rolling from "./Rolling.ts";

/** Rays and their intersections with planes, spheres, boxes and triangles. */
export * as Ray from "./Ray.ts";

/** Bounding spheres. */
export * as Sphere from "./Sphere.ts";

/** Two-component vectors. */
export * as Vector2 from "./Vector2.ts";

/** Three-component vectors. */
export * as Vector3 from "./Vector3.ts";

/** Batch `Vector3` operations over structure-of-arrays columns. */
export * as Vector3Columns from "./Vector3Columns.ts";

/** Four-component vectors. */
export * as Vector4 from "./Vector4.ts";

/** Extended position-based dynamics: jointed capsule bodies, contacts and drives. */
export * as Xpbd from "./Xpbd.ts";
