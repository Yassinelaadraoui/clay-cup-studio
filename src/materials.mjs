// Shared Three.js material factory.
import * as T from "three";
export const material = (color, roughness = 0.48) =>
  new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide });
