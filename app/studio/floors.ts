// Existing designs store the swatch colour on each level.
export const floors = {
  "Natural oak": "#e0b988",
  Concrete: "#c4c0b6",
  Walnut: "#9b6949",
  "Marble tile": "#ece3d4",
};

export function floorSurface(color: string) {
  if (color === floors.Concrete) return "concrete";
  if (color === floors.Walnut) return "walnut";
  if (color === floors["Marble tile"]) return "tile";
  return "wood";
}
