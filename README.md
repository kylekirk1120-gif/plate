# Plate

A personal food log for iPhone (or any browser), in the spirit of Cal AI and MyFitnessPal, without accounts or ads. Everything you log is stored only on your phone.

- **Log food** by searching about 5,300 everyday foods from the USDA, with real serving sizes ("1 banana", "1 cup, cooked", "1 slice").
- **Scan barcodes** of packaged foods. Products come from Open Food Facts; anything missing can be typed in from the label once and is remembered.
- **Photo estimates** (optional): snap a plate and Claude estimates each food's portion and calories. Needs your own Anthropic API key.
- **Quick add** calories and macros, **create your own foods**, **save meals** to add in one tap, and **copy** a meal from yesterday.
- **Goals**: calories, protein, carbs, fat and water, set by hand or worked out from your height, weight, age, activity and goal.
- **Progress**: calories by week or month against your goal, averages, streak, and a weight chart.
- **Backup** to a file and restore it.

## Files

- `index.html`, `styles.css`, `app.js`: the app (no build step).
- `sw.js`, `manifest.webmanifest`, `icons/`: offline use and the home screen icon. Bump `VERSION` in `sw.js` after changing app files.
- `data/foods.json`: built by `tools/build_foods.py` from the USDA FoodData Central "Survey foods (FNDDS)" CSV download, unzipped into `raw/fndds/`. The `COMMON` list in that script picks the everyday versions that rank first in search.
- `vendor/`: [barcode-detector](https://github.com/Sec-ant/barcode-detector) with its zxing-wasm reader (scanning on iPhone, which has no built-in barcode reader for web apps), and the Anthropic TypeScript SDK bundled with esbuild for the photo feature. Both load only when used.

## Run locally

```powershell
python -m http.server 5182
```

Then open http://localhost:5182. The camera needs HTTPS (or localhost), so to use it on a phone, host the folder on GitHub Pages.

## Data sources

USDA FoodData Central (public domain) and Open Food Facts (ODbL). Nutrition numbers are estimates; photo estimates especially.
