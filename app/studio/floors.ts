// Existing designs store the swatch colour on each level.
export const floors = {
  "Natural oak": "#e0b988",
  Concrete: "#c4c0b6",
  Walnut: "#9b6949",
  "Marble tile": "#ece3d4",
  "White marble": "#f6f4ef",
  "Woven carpet": "#a9a291",
};

export const walls = {
  Chalk: "#fffdf6",
  Sand: "#e5d4bb",
  Sage: "#a7b9aa",
  Slate: "#69767b",
  "Brushed concrete": "#b9b7af",
  "Oak veneer": "#cca276",
  "Marble cladding": "#eeeae4",
};

export function wallSurface(color: string) {
  if (color === walls["Brushed concrete"]) return "concrete";
  if (color === walls["Oak veneer"]) return "grain";
  if (color === walls["Marble cladding"]) return "quartz";
  return "wall";
}

export function floorSurface(color: string) {
  if (color === floors.Concrete) return "concrete";
  if (color === floors.Walnut) return "walnut";
  if (color === floors["Marble tile"]) return "tile";
  if (color === floors["White marble"]) return "quartz";
  if (color === floors["Woven carpet"]) return "cloth";
  return "wood";
}
