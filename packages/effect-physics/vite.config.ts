import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    // One ESM module and declaration file per public module, so each is
    // importable by its PascalCase subpath and tree-shakes on its own.
    entry: {
      index: "src/index.ts",
      Box3: "src/Box3.ts",
      Broadphase: "src/Broadphase.ts",
      Color: "src/Color.ts",
      DataUtils: "src/DataUtils.ts",
      Euler: "src/Euler.ts",
      Floats: "src/Floats.ts",
      Frustum: "src/Frustum.ts",
      Gait: "src/Gait.ts",
      MathUtils: "src/MathUtils.ts",
      Matrix3: "src/Matrix3.ts",
      Matrix4: "src/Matrix4.ts",
      Narrowphase: "src/Narrowphase.ts",
      Noise: "src/Noise.ts",
      Ode: "src/Ode.ts",
      Plane: "src/Plane.ts",
      Quaternion: "src/Quaternion.ts",
      Ray: "src/Ray.ts",
      Imprint: "src/Imprint.ts",
      Rolling: "src/Rolling.ts",
      Sphere: "src/Sphere.ts",
      Vector2: "src/Vector2.ts",
      Vector3: "src/Vector3.ts",
      Vector3Columns: "src/Vector3Columns.ts",
      Vector4: "src/Vector4.ts",
      Xpbd: "src/Xpbd.ts",
    },
    platform: "neutral",
    unbundle: true,
    dts: { generator: "tsgo" },
    sourcemap: true,
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
