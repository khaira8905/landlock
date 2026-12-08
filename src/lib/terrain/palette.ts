/** Terrain colours for each theme. Keep in step with the tokens in app.css. */

export type RGB = [number, number, number];

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export interface TerrainPalette {
  paper: RGB;
  /** Hypsometric tints from valley to peak. */
  tints: [RGB, RGB, RGB, RGB, RGB];
  water: RGB;
  line: RGB;
  lineAlpha: number;
  indexAlpha: number;
  /** Extra soft light around lines (night). */
  glow: number;
  accent: RGB;
  /** Light direction (x east, y north, z up). */
  light: [number, number, number];
  /** How much the hillshade darkens and lightens. */
  shade: [number, number];
}

export const DAY: TerrainPalette = {
  paper: hex('#F5F7F6'),
  tints: [hex('#A9CDB5'), hex('#C9DCBA'), hex('#E4E0C0'), hex('#DCD2C4'), hex('#F6F4EE')],
  water: hex('#B5D3E3'),
  line: hex('#1B3A33'),
  lineAlpha: 0.16,
  indexAlpha: 0.38,
  glow: 0,
  accent: hex('#FF5A1F'),
  light: [-0.55, 0.6, 0.6],
  shade: [0.8, 0.3],
};

export const NIGHT: TerrainPalette = {
  paper: hex('#070D14'),
  tints: [hex('#0A1822'), hex('#0E202D'), hex('#122838'), hex('#173143'), hex('#1E3B4F')],
  water: hex('#04080D'),
  line: hex('#45E0CF'),
  lineAlpha: 0.2,
  indexAlpha: 0.62,
  glow: 0.13,
  accent: hex('#FFB547'),
  light: [0.85, -0.2, 0.3],
  shade: [0.55, 0.85],
};
