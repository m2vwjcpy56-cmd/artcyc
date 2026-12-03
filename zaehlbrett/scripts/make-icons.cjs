// Erzeugt App-Icon (1024 px) und Startbildschirme (hell/dunkel) für das iOS-Projekt.
// Aufruf: npm run icons
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const svg = fs.readFileSync(path.join(root, "assets", "icon.svg"));
const xc = path.join(root, "ios", "App", "App", "Assets.xcassets");

(async () => {
  // App-Icon: ohne Transparenz (App Store lehnt Alpha-Kanal ab)
  await sharp(svg).resize(1024, 1024).flatten({ background: "#0E6A55" }).removeAlpha()
    .png().toFile(path.join(xc, "AppIcon.appiconset", "AppIcon-512@2x.png"));
  console.log("✓ AppIcon 1024");

  // Startbildschirm: Icon als abgerundete Kachel mittig auf Hintergrundfarbe
  const tile = await sharp(svg).resize(400, 400)
    .composite([{ input: Buffer.from('<svg width="400" height="400"><rect width="400" height="400" rx="90" fill="#fff"/></svg>'), blend: "dest-in" }])
    .png().toBuffer();
  const splashDir = path.join(xc, "Splash.imageset");
  for (const f of fs.readdirSync(splashDir)) if (f.endsWith(".png")) fs.unlinkSync(path.join(splashDir, f));
  const variants = [["splash-light.png", "#EDF0EC"], ["splash-dark.png", "#0F1412"]];
  for (const [name, bg] of variants) {
    await sharp({ create: { width: 2732, height: 2732, channels: 3, background: bg } })
      .composite([{ input: tile, gravity: "center" }]).png().toFile(path.join(splashDir, name));
    console.log("✓", name);
  }
  fs.writeFileSync(path.join(splashDir, "Contents.json"), JSON.stringify({
    images: [
      { idiom: "universal", filename: "splash-light.png", scale: "1x" },
      { idiom: "universal", filename: "splash-dark.png", scale: "1x", appearances: [{ appearance: "luminosity", value: "dark" }] },
      { idiom: "universal", scale: "2x" },
      { idiom: "universal", scale: "3x" },
    ],
    info: { version: 1, author: "xcode" },
  }, null, 2));
  console.log("✓ Splash Contents.json");
})();
