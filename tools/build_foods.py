"""Build data/foods.json from USDA FoodData Central "survey foods" (FNDDS), which is public domain.

Download the CSV zip from https://fdc.nal.usda.gov/download-datasets (Survey Foods / FNDDS)
and unzip it under raw/fndds/. Each food is stored per 100 g with its common portions:
  [name, category index, kcal, protein, carbs, fat, fiber, sugar, sodium mg, [[portion, grams], ...]]
"""
import csv, glob, json, os, re
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = glob.glob(os.path.join(ROOT, "raw", "fndds", "*"))[0]
rd = lambda n: csv.DictReader(open(os.path.join(SRC, n), encoding="utf-8"))

NUTR = {"208": 2, "203": 3, "205": 4, "204": 5, "291": 6, "269": 7, "307": 8}  # nutrient number -> slot
cats = {r["wweia_food_category"]: r["wweia_food_category_description"] for r in rd("wweia_food_category.csv")}
foods = {}
for r in rd("food.csv"):
    foods[r["fdc_id"]] = [r["description"], r["food_category_id"], 0, 0, 0, 0, 0, 0, 0, []]
for r in rd("food_nutrient.csv"):
    f = foods.get(r["fdc_id"])
    slot = NUTR.get(r["nutrient_id"])
    if f and slot:
        f[slot] = round(float(r["amount"] or 0), 1)
for r in rd("food_portion.csv"):
    f = foods.get(r["fdc_id"])
    g = float(r["gram_weight"] or 0)
    d = r["portion_description"].strip()
    if not f or g <= 0 or d.lower().startswith("quantity not specified"):
        continue
    f[9].append([d, round(g, 1)])

# Skip baby foods, formulas and human milk: not useful for an adult food log.
SKIP = re.compile(r"\b(baby food|infant formula|milk, human|toddler)\b", re.I)
cat_names, cat_idx, out = [], {}, []
for f in foods.values():
    if SKIP.search(f[0]) or not f[2] and not f[3] and not f[4] and not f[5] and "water" not in f[0].lower():
        if not ("water" in f[0].lower() or "coffee" in f[0].lower() or "tea" in f[0].lower()):
            continue
    c = cats.get(f[1], "Other")
    if c not in cat_idx:
        cat_idx[c] = len(cat_names); cat_names.append(c)
    f[1] = cat_idx[c]
    f[2] = round(f[2])
    f[8] = round(f[8])
    seen, ports = set(), []
    for d, g in f[9]:
        if d.lower() not in seen:
            seen.add(d.lower()); ports.append([d, g])
    words = set(re.findall(r"[a-z]+", f[0].lower()))
    def rank(p):
        d = p[0].lower()
        if re.search(r"inch|surface|pot\b|extra|package|crumbs|\bdry\b|yields|uncooked|guideline", d): return 9
        if re.search(r"school|individual|\bjr\b|junior|\bkid|mini|pitcher|\((?:16|20|24|32|40|64) fl oz|medium drink|large drink|diameter\)", d): return 8
        if re.search(r"12 fl oz\)|^1 cup \(8 fl oz\)|piece, medium pizza|piece, large pizza", d): return -2
        pw = set(re.findall(r"[a-z]+", d))
        named = any(w in words or w.rstrip("s") in words for w in pw - {"medium", "small", "large", "cup", "cooked", "regular"})
        if d.startswith("1 medium") and named: return -1
        if re.match(r"1 [a-z]+", d) and named and "slice" not in d: return 0
        if d.startswith("1 medium") or d.startswith("1 regular"): return 1
        if re.search(r"\b(fillet|steak|breast|thigh|drumstick|patty|link|bar|cookie|muffin|bagel|tortilla|sandwich|burrito|taco|can|bottle|container)\b", d): return 1.5
        if d.startswith("1 cup"): return 2
        if re.match(r"1 (slice|serving|bowl|order|tablespoon)", d): return 3
        if d.startswith("1 "): return 4
        return 6
    ports.sort(key=rank)
    f[9] = ports[:8]
    out.append(f)
# Everyday versions of common foods: these rank first in search. Each pattern marks its shortest match.
COMMON = [r"^Egg, whole, fried no added fat", r"^Egg, whole, boiled or poached", r"^Egg omelet or scrambled egg, no added fat", r"^Egg white omelet, scrambled, or fried, no added fat",
  r"^Rice, white, cooked, no added fat", r"^Rice, brown, cooked, no added fat", r"^Chicken breast, grilled without sauce, skin not eaten",
  r"^Chicken breast, baked, broiled, or roasted, skin not eaten, from raw", r"^Chicken thigh, baked, broiled, or roasted, skin not eaten",
  r"^Pizza, cheese, from restaurant or fast food, medium crust", r"^Pizza with pepperoni, from restaurant or fast food, medium crust",
  r"^Soft drink, cola$", r"^Soft drink, cola, diet", r"^Bread, white$", r"^Bread, whole wheat$", r"^Bread, white, toasted",
  r"^Pasta, cooked$", r"^Spaghetti with tomato sauce|^Pasta with tomato sauce", r"^Oatmeal, NFS",
  r"^Coffee, brewed$", r"^Milk, whole$", r"^Milk, reduced fat \(2%\)$", r"^Milk, low fat \(1%\)$", r"^Milk, fat free",
  r"^Beef, ground$", r"^Fish, salmon, baked or broiled", r"^Fish, tuna, canned$",
  r"^Potato, baked, peel eaten$", r"^Potato, french fries, NFS", r"^Hamburger, NFS", r"^Cheeseburger, NFS", r"^Pork bacon|^Bacon, NFS|^Pork, bacon",
  r"^Turkey, prepackaged or deli, luncheon meat", r"^Beef, steak, NFS", r"^Tortilla, flour", r"^Tortilla, corn",
  r"^Cheese, Cheddar$", r"^Cheese, Mozzarella, NFS", r"^Butter, stick", r"^Butter, NFS", r"^Orange, raw$", r"^Strawberries, raw$",
  r"^Blueberries, raw$", r"^Grapes, raw$", r"^Broccoli, raw$", r"^Broccoli, cooked", r"^Lettuce, raw$",
  r"^Tomatoes, raw$", r"^Carrots, raw$", r"^Almonds, unroasted", r"^Almonds, NFS", r"^Water, tap$", r"^Water, NFS",
  r"^Orange juice, 100%, NFS", r"^Apple juice, 100%", r"^Yogurt, Greek, nonfat milk, plain", r"^Yogurt, Greek, whole milk, plain",
  r"^Bagel$", r"^Pancakes, plain", r"^Waffle, plain", r"^Cereal, granola",
  r"^Hot dog, NFS", r"^Turkey, NFS", r"^Sandwich, NFS", r"^Burrito, NFS", r"^Taco, NFS", r"^Salad, NFS",
  r"^Avocado, raw$", r"^Peanut butter$", r"^Jam or jelly, NFS", r"^Honey$",
  r"^Sugar, white", r"^Olive oil$", r"^Mayonnaise, regular", r"^Ketchup$", r"^Beer$", r"^Beer, light$", r"^Wine, red",
  r"^Wine, white", r"^Tea, hot, leaf, black$", r"^Tea, iced, brewed, black, unsweetened", r"^Orange juice", r"^Shrimp, NFS",
  r"^Tofu", r"^Black beans, from canned, no added fat", r"^Pinto beans, from canned, no added fat", r"^Hummus, plain",
  r"^Ice cream, vanilla", r"^Cookie, chocolate chip", r"^Popcorn, NFS", r"^Potato chips, plain",
  r"^Nutritional powder mix, whey based, NFS", r"^Nutritional drink or shake, high protein, ready-to-drink, NFS", r"^Banana, raw$", r"^Apple, raw$"]
common = set()
for pat in COMMON:
    hits = [f for f in out if re.search(pat, f[0])]
    if hits:
        best = min(hits, key=lambda f: len(f[0]))
        common.add(id(best))
    else:
        print("no match:", pat)
for f in out:
    if id(f) in common:
        f.append(1)
out.sort(key=lambda f: f[0].lower())
json.dump({"source": "USDA FoodData Central, FNDDS 2021-2023 (public domain)", "categories": cat_names, "foods": out},
          open(os.path.join(ROOT, "data", "foods.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print(len(out), "foods,", len(cat_names), "categories,", os.path.getsize(os.path.join(ROOT, "data", "foods.json")) // 1024, "KB")
for name in ["Banana, raw", "Egg, whole, fried", "Pizza, cheese", "Apple, raw", "Coffee, brewed"]:
    hit = [f for f in out if f[0].startswith(name)][:1]
    print(hit)
