/**
 * Regenerates the Android launcher icons and splash screens from assets/branding/.
 *   node scripts/generate-android-assets.cjs
 * Needs only devDependency-free jimp-compact (already in node_modules).
 */
const path = require('node:path');
const fs = require('node:fs');
const Jimp = require('jimp-compact');

const root = path.resolve(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');
const brand = (f) => path.join(root, 'assets/branding', f);
const BG = 0x050b14ff; // splash background, matches the app's dark theme

const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** Anti-aliased alpha mask: keep(x, y) returns coverage 0..1 for the pixel centre. */
function applyMask(img, coverage) {
  const { width, height } = img.bitmap;
  img.scan(0, 0, width, height, function (x, y, idx) {
    this.bitmap.data[idx + 3] = Math.round(this.bitmap.data[idx + 3] * coverage(x + 0.5, y + 0.5, width, height));
  });
  return img;
}
const circle = (x, y, w) => Math.max(0, Math.min(1, w / 2 - Math.hypot(x - w / 2, y - w / 2) + 0.5));
function roundedSquare(radiusRatio) {
  return (x, y, w, h) => {
    const r = w * radiusRatio;
    const dx = Math.max(Math.abs(x - w / 2) - (w / 2 - r), 0);
    const dy = Math.max(Math.abs(y - h / 2) - (h / 2 - r), 0);
    return Math.max(0, Math.min(1, r - Math.hypot(dx, dy) + 0.5));
  };
}

(async () => {
  const icon = await Jimp.read(brand('icon.png'));
  const background = await Jimp.read(brand('adaptive-background.png'));
  const mono = await Jimp.read(brand('adaptive-monochrome.png'));
  const write = async (img, ...p) => {
    const file = path.join(res, ...p);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await img.writeAsync(file);
  };

  for (const [name, d] of Object.entries(DENSITY)) {
    const dir = `mipmap-${name}`;
    const legacy = Math.round(48 * d);
    const layer = Math.round(108 * d);
    await write(applyMask(icon.clone().resize(legacy, legacy), roundedSquare(0.2)), dir, 'ic_launcher.png');
    await write(applyMask(icon.clone().resize(legacy, legacy), circle), dir, 'ic_launcher_round.png');
    await write(background.clone().resize(layer, layer), dir, 'ic_launcher_background.png');
    // Foreground: the icon at 90% so its rings stay inside the launcher's safe zone; the gradient matches the background layer.
    const fg = new Jimp(layer, layer, 0x00000000);
    const inner = Math.round(layer * 0.9);
    fg.composite(icon.clone().resize(inner, inner), Math.round((layer - inner) / 2), Math.round((layer - inner) / 2));
    await write(fg, dir, 'ic_launcher_foreground.png');
    await write(mono.clone().resize(layer, layer), dir, 'ic_launcher_monochrome.png');
  }

  // Splash: a blue disc (the icon, circular) centred on the dark app background. The disc is 192dp, the size the
  // Android 12+ system splash draws its icon at, so the system splash and the plugin splash line up.
  const DISC_DP = 192;
  const PORT = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
  for (const [name, [w, h]] of Object.entries(PORT)) {
    const d = Math.round(DISC_DP * DENSITY[name]);
    const disc = applyMask(icon.clone().resize(d, d), circle);
    for (const [dir, W, H] of [[`drawable-port-${name}`, w, h], [`drawable-land-${name}`, h, w]]) {
      const canvas = new Jimp(W, H, BG);
      canvas.composite(disc, Math.round((W - d) / 2), Math.round((H - d) / 2));
      await write(canvas, dir, 'splash.png');
    }
  }
  const base = new Jimp(320, 480, BG);
  base.composite(applyMask(icon.clone().resize(DISC_DP, DISC_DP), circle), Math.round((320 - DISC_DP) / 2), Math.round((480 - DISC_DP) / 2));
  await write(base, 'drawable', 'splash.png');

  // Android 12+ system splash icon: 288dp canvas (xxxhdpi 1152px), the disc fills the central 2/3 the system shows.
  const canvasPx = 1152;
  const disc = applyMask(icon.clone().resize(768, 768), circle);
  const iconCanvas = new Jimp(canvasPx, canvasPx, 0x00000000);
  iconCanvas.composite(disc, (canvasPx - 768) / 2, (canvasPx - 768) / 2);
  await write(iconCanvas, 'drawable-nodpi', 'splash_icon.png');
  // Web boot logo (index.html #boot): the same disc.
  await applyMask(icon.clone().resize(192, 192), circle).writeAsync(path.join(root, 'public/boot-logo.png'));
  console.log('Android icons and splash screens written to', res);
})();
