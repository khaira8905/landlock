# Landlock design prompt

The brief this redesign is built from. Change it first, then the code.

```text
Design an offline, in-browser file toolkit called Landlock whose whole identity is a
LIT RELIEF MAP. Every file stays on the user's device; the design should feel like
holding a well-made survey map, not a SaaS dashboard.

CORE MOTIF
- Terrain is a height field (3-octave simplex noise) rendered as hypsometric colour
  bands + hillshading + contour lines, every 5th line heavier (index contour).
- Hero: perspective-tilted terrain (WebGL, no three.js) drifting slowly; scrolling
  flattens the camera to top-down by the tools section. Cursor raises a soft ridge;
  dropping a file plants a pin and sends 3 contour ripples out.
- Light is the theme. Day = sun high, north-west, warm. Night = low moonlight, lines
  glow. Switching themes animates the light direction over 900 ms (shadows sweep),
  while the palette crossfades.

PALETTE
- Day: base #F5F7F6, ink #10201C, tints deep green → sage → sand → rock → snow,
  accent survey orange #FF5A1F (pins, primary buttons, focus rings).
- Night: base #070D14, ink #E6F0EE, contours cyan #45E0CF with soft glow,
  accent amber #FFB547.
- Text contrast ≥ 4.5:1 everywhere; contours never sit behind body text unmasked.

TYPE
- Display: Bricolage Grotesque, tight tracking, large. Body: Geist.
  Mono (Geist Mono) only for coordinates, file sizes, page numbers.

MOTION (Motion library + View Transitions)
- Tool card → tool header shared-element morph on navigation.
- Progress = water level rising through contour bands.
- Completion = contour ripple from the download button + byte counter animating
  old size → new size.
- Lists stagger in at 40 ms; hovers use springs (stiffness 400, damping 30).
- Budgets: 60 fps, terrain ≤ 3 ms/frame on a mid laptop, pause when off-screen or
  tab hidden, 2D canvas fallback without WebGL, prefers-reduced-motion = still map.
- Never hijack scrolling.

CARTOGRAPHIC UI
- Live coordinate readout under the cursor, scale bar, north arrow, elevation
  legend. Tool cards are map tiles, each with its own small terrain that lifts on
  hover. Section numbers read like grid references.

AVOID
- Cream + terracotta, purple gradients, glassmorphism, emoji, stock 3D blobs,
  mono "eyebrow" labels everywhere, inflated claims. Copy stays plain and checkable.

FEATURES
- Keep the 9 tools from the first version (11 in total with crop and organize). Add:
  1. Mobile menu, and a command palette (Ctrl/Cmd+K) to jump to any tool.
  2. Before/after comparison for compress, convert and resize. Offered as a
     "Compare" button once a file is done; never opens on its own.
  3. Crop and rotate images, with presets (passport, 1:1, 4:5, 16:9, free).
  4. Organize a PDF: rotate, delete and reorder pages inside one file.
```
