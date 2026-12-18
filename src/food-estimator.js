const item = (calories, protein, carbs, fat, fibre) => ({ calories, protein, carbs, fat, fibre });

// Per usual Indian home-serving. These are deliberately estimates, not medical-grade values.
export const foods = [
  { names: ["chicken biryani", "veg biryani", "vegetable biryani", "egg biryani", "mutton biryani", "biryani"], value: item(520, 20, 69, 18, 4), unit: "plate(s)", baseAmount: 1 },
  { names: ["paneer butter masala", "butter chicken", "chicken curry", "paneer curry", "mutton curry", "curry"], value: item(330, 19, 12, 23, 3), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["masala dosa", "plain dosa", "ghee roast dosa", "dosa"], value: item(270, 6, 42, 9, 3) },
  { names: ["idli", "idly"], value: item(58, 2, 12, 0.4, 0.7) },
  { names: ["medu vada", "vada", "wada"], value: item(140, 4, 15, 7, 2) },
  { names: ["sambar", "sambhar"], value: item(120, 5, 18, 3, 5), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["coconut chutney", "chutney"], value: item(80, 1, 3, 7, 1.5) },
  { names: ["upma"], value: item(230, 6, 38, 6, 4) },
  { names: ["poha", "aval"], value: item(250, 5, 45, 6, 3) },
  { names: ["chapati", "roti", "phulka", "fulka"], value: item(110, 3.5, 22, 1.5, 3) },
  { names: ["paratha", "parantha", "aloo paratha", "paneer paratha"], value: item(220, 5, 31, 9, 4) },
  { names: ["dal", "dhal", "dal fry", "dal tadka", "yellow dal"], value: item(180, 10, 27, 4, 7), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["rajma"], value: item(250, 13, 40, 5, 11), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["chole", "chana masala", "chickpea curry"], value: item(280, 14, 42, 7, 12), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["white rice", "steamed rice", "boiled rice", "rice", "jeera rice"], value: item(205, 4, 45, 0.4, 0.6) },
  { names: ["curd rice", "yogurt rice", "thayir sadam"], value: item(280, 8, 45, 7, 1), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["lemon rice", "pulihora", "tamarind rice"], value: item(300, 5, 50, 9, 3) },
  { names: ["vegetable pulao", "veg pulao", "pulao", "pulav"], value: item(320, 7, 55, 8, 4) },
  { names: ["paneer tikka"], value: item(290, 20, 10, 19, 2) },
  { names: ["paneer"], value: item(265, 18, 6, 20, 0) },
  { names: ["chicken breast", "grilled chicken", "boiled chicken"], value: item(165, 31, 0, 3.6, 0) },
  { names: ["chicken"], value: item(230, 27, 0, 13, 0) },
  { names: ["egg bhurji", "scrambled egg", "omelette", "omelet"], value: item(190, 13, 3, 14, 1) },
  { names: ["boiled egg", "egg"], value: item(78, 6, 0.6, 5, 0) },
  { names: ["egg white"], value: item(17, 3.6, 0.2, 0.1, 0) },
  { names: ["fish curry"], value: item(220, 26, 8, 10, 1), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["fish fry", "grilled fish", "fish"], value: item(210, 26, 3, 10, 0) },
  { names: ["buttermilk", "chaas", "mattha"], value: item(70, 4, 8, 2, 0), unit: "glass(es)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["milk", "cow milk", "full cream milk", "toned milk"], value: item(150, 8, 12, 8, 0), unit: "ml", baseAmount: 250, isLiquidOrSemi: true },
  { names: ["curd", "yogurt", "dahi"], value: item(100, 6, 8, 5, 0), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["banana"], value: item(105, 1.3, 27, 0.4, 3) },
  { names: ["apple"], value: item(95, 0.5, 25, 0.3, 4.4) },
  { names: ["mango"], value: item(135, 1.1, 35, 0.6, 3.7) },
  { names: ["papaya"], value: item(60, 0.7, 15, 0.4, 2.5) },
  { names: ["protein shake", "whey protein", "whey scoop", "whey"], value: item(130, 24, 4, 2, 1), unit: "scoop(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["peanut butter"], value: item(190, 8, 7, 16, 2) },
  { names: ["peanuts", "groundnuts"], value: item(170, 7, 6, 14, 3) },
  { names: ["almonds", "badam"], value: item(160, 6, 6, 14, 3.5) },
  { names: ["samosa"], value: item(260, 5, 31, 14, 3) },
  { names: ["pakora", "pakoda", "bhajji"], value: item(190, 5, 20, 10, 3) },
  { names: ["gulab jamun"], value: item(150, 3, 25, 5, 0.5) },
  { names: ["rasgulla"], value: item(125, 3, 27, 1, 0.2) },
  { names: ["chai", "tea", "milk tea"], value: item(90, 3, 12, 3, 0), unit: "cup(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["black tea", "green tea"], value: item(5, 0, 1, 0, 0), unit: "cup(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["coffee", "filter coffee"], value: item(80, 3, 10, 3, 0), unit: "cup(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["black coffee"], value: item(5, 0.3, 0, 0, 0), unit: "cup(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["rasam", "soup", "tomato soup", "chicken soup"], value: item(65, 2, 10, 1.5, 1), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["kheer", "payasam"], value: item(240, 6, 36, 8, 1), unit: "bowl(s)", baseAmount: 1, isLiquidOrSemi: true },
  { names: ["oats", "oatmeal"], value: item(150, 5, 27, 3, 4) },
  { names: ["bread slice", "slice of bread", "bread"], value: item(75, 2.5, 14, 1, 1) },
  { names: ["sweet potato"], value: item(115, 2, 27, 0.2, 4) }
];

export const rounded = (value) => Math.round(value * 10) / 10;
export const add = (total, value, multiplier) => Object.fromEntries(
  Object.entries(total).map(([key, amount]) => [key, rounded(amount + (Number(value?.[key]) || 0) * multiplier)])
);

const normalizeCommaDecimals = (str) => String(str).replace(/(\d),(\d)/g, "$1.$2");

// Recognizes portions like: 2 rotis, 1.5 cups dal, 1,5 rotis, 2 bowls rice, 300 ml milk
export function parseQuantity(text, phrase) {
  const normalizedText = normalizeCommaDecimals(text);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Check for unit or direct multiplier preceding the phrase
  // e.g. "2 x roti", "2 rotis", "1.5 cups of rice", "2 bowls dal", "250 ml milk"
  const regex = new RegExp(`(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(?:x|×|cups?|bowls?|plates?|servings?|pieces?|pcs?|slices?|glasses?|scoops?)?\\s*(?:of\\s+)?${escaped}s?\\b`, "i");
  const match = normalizedText.match(regex);
  if (match) {
    const val = Number(match[1]);
    return Number.isFinite(val) && val > 0 ? Math.min(20, val) : 1;
  }
  return 1;
}

/**
 * Computes portion multiplier for both custom and built-in foods.
 * Supports `ml` quantities (e.g. "250 ml milk", "500 ml protein shake") without
 * the 20-unit piece cap, while preserving count-based portion parsing.
 */
function computeFoodMultiplier(normalizedText, phrase, meta = {}) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (meta.unit === "ml" || normalizedText.includes("ml")) {
    const mlRegex = new RegExp(`(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*ml\\s*(?:of\\s+)?${escaped}s?\\b`, "i");
    const mlMatch = normalizedText.match(mlRegex);
    if (mlMatch) {
      const ml = Number(mlMatch[1]);
      if (Number.isFinite(ml) && ml > 0 && ml <= 10000) {
        return ml / (Number(meta.baseAmount) > 0 ? Number(meta.baseAmount) : 250);
      }
      return 1;
    }
  }
  if (meta.unit === "g" || /\d\s*(?:g|grams?)\b/i.test(normalizedText)) {
    const gRegex = new RegExp(`(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(?:g|grams?)\\s*(?:of\\s+)?${escaped}s?\\b`, "i");
    const gMatch = normalizedText.match(gRegex);
    if (gMatch) {
      const g = Number(gMatch[1]);
      if (Number.isFinite(g) && g > 0 && g <= 10000) {
        return g / (Number(meta.baseAmount) > 0 ? Number(meta.baseAmount) : 100);
      }
      return 1;
    }
  }
  return parseQuantity(normalizedText, phrase);
}

export function estimateFood(text, customFoods = []) {
  if (!text || typeof text !== "string") return null;
  // Preserve decimal points and convert comma decimals (e.g. "1,5 rotis" -> "1.5 rotis")
  const normalized = normalizeCommaDecimals(text.toLowerCase())
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return null;

  let total = item(0, 0, 0, 0, 0);
  const matched = [];
  const claimed = [];
  const matchedDetails = [];

  // Check custom foods first
  for (const cf of customFoods) {
    const cfName = String(cf?.name || "").toLowerCase().trim();
    if (!cfName) continue;
    if (normalized.includes(cfName) && !claimed.some((used) => used.includes(cfName) || cfName.includes(used))) {
      const baseAmt = Number(cf.baseAmount) > 0 ? Number(cf.baseAmount) : (cf.unit === "ml" ? 250 : 1);
      const multiplier = computeFoodMultiplier(normalized, cfName, { unit: cf.unit, baseAmount: baseAmt });
      total = add(total, cf, multiplier);
      matched.push(`${multiplier !== 1 ? `${rounded(multiplier)} × ` : ""}${cf.name} (Custom)`);
      claimed.push(cfName);
      matchedDetails.push({
        name: cf.name,
        value: { calories: cf.calories, protein: cf.protein, carbs: cf.carbs, fat: cf.fat, fibre: cf.fibre },
        multiplier,
        unit: cf.unit || null,
        baseAmount: baseAmt,
        isLiquidOrSemi: Boolean(cf.unit)
      });
    }
  }

  // Check built-in catalog
  for (const food of foods) {
    const match = food.names.find((name) =>
      normalized.includes(name) && !claimed.some((used) => used.includes(name) || name.includes(used))
    );
    if (!match) continue;
    const baseAmt = food.baseAmount || (food.unit === "ml" ? 250 : 1);
    const multiplier = computeFoodMultiplier(normalized, match, { unit: food.unit, baseAmount: baseAmt });
    total = add(total, food.value, multiplier);
    matched.push(`${multiplier !== 1 ? `${rounded(multiplier)} × ` : ""}${match}`);
    claimed.push(match);
    matchedDetails.push({
      name: match,
      value: food.value,
      multiplier,
      unit: food.unit || null,
      baseAmount: baseAmt,
      isLiquidOrSemi: Boolean(food.isLiquidOrSemi || food.unit)
    });
  }

  if (!matched.length) return null;

  // Identify any semi-liquid or liquid item that has a defined portion unit
  const scalableItem = matchedDetails.find((d) => d.isLiquidOrSemi) || matchedDetails.find((d) => d.unit);

  let quantityUnit = undefined;
  let baseAmount = undefined;
  let defaultAmount = undefined;
  let unitItemName = undefined;

  if (scalableItem) {
    quantityUnit = scalableItem.unit;
    baseAmount = scalableItem.baseAmount;
    unitItemName = scalableItem.name;
    defaultAmount = scalableItem.unit === "ml"
      ? Math.round(scalableItem.multiplier * scalableItem.baseAmount)
      : scalableItem.multiplier;
  }

  return {
    ...total,
    matched,
    confidence: "approximate",
    items: matchedDetails,
    ...(quantityUnit ? { quantityUnit, baseAmount, defaultAmount, unitItemName } : {})
  };
}

/**
 * Calculates scaled nutrition based on user-entered quantity for liquid and semi-liquid items.
 * @param {Object} estimate - Result from estimateFood
 * @param {number|string} amount - Quantity entered by the user
 * @returns {{ calories: number, protein: number, carbs: number, fat: number, fibre: number }}
 */
export function calculateScaledNutrition(estimate, amount) {
  if (!estimate) {
    return { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  }
  if (!estimate.quantityUnit) {
    return {
      calories: Math.round(estimate.calories),
      protein: Math.round(estimate.protein),
      carbs: Math.round(estimate.carbs),
      fat: Math.round(estimate.fat),
      fibre: Math.round(estimate.fibre)
    };
  }

  const parsedAmt = typeof amount === "string" ? Number(normalizeCommaDecimals(amount.trim())) : Number(amount);
  const validAmt = Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : estimate.baseAmount;

  if (Array.isArray(estimate.items) && estimate.items.length > 0) {
    let totCal = 0, totProt = 0, totCarb = 0, totFat = 0, totFib = 0;
    for (const it of estimate.items) {
      if (it.isLiquidOrSemi || it.unit === estimate.quantityUnit) {
        const itemFactor = validAmt / it.baseAmount;
        totCal += it.value.calories * itemFactor;
        totProt += it.value.protein * itemFactor;
        totCarb += it.value.carbs * itemFactor;
        totFat += it.value.fat * itemFactor;
        totFib += it.value.fibre * itemFactor;
      } else {
        totCal += it.value.calories * it.multiplier;
        totProt += it.value.protein * it.multiplier;
        totCarb += it.value.carbs * it.multiplier;
        totFat += it.value.fat * it.multiplier;
        totFib += it.value.fibre * it.multiplier;
      }
    }
    return {
      calories: Math.round(totCal),
      protein: Math.round(totProt * 10) / 10,
      carbs: Math.round(totCarb * 10) / 10,
      fat: Math.round(totFat * 10) / 10,
      fibre: Math.round(totFib * 10) / 10
    };
  }

  const factor = validAmt / estimate.baseAmount;
  return {
    calories: Math.round(estimate.calories * factor),
    protein: Math.round(estimate.protein * factor * 10) / 10,
    carbs: Math.round(estimate.carbs * factor * 10) / 10,
    fat: Math.round(estimate.fat * factor * 10) / 10,
    fibre: Math.round(estimate.fibre * factor * 10) / 10
  };
}

/**
 * Validates and normalizes custom food form input, preventing duplicate names.
 */
export function validateAndNormalizeCustomFoodInput(values, existingCustomFoods = [], editingId = null) {
  const src = values && typeof values === "object" ? values : {};
  const name = String(src.name ?? "").trim();
  if (!name) return { valid: false, error: "Food name is required." };

  const dup = (Array.isArray(existingCustomFoods) ? existingCustomFoods : []).find(
    (cf) => cf && cf.id !== editingId && String(cf.name || "").trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) {
    return { valid: false, error: `A custom food named "${dup.name}" already exists.` };
  }

  const parseMacro = (raw, max, label, required = false) => {
    const str = raw === undefined || raw === null ? "" : String(raw).trim();
    if (str === "") return required ? { ok: false, error: `${label} is required.` } : { ok: true, value: 0 };
    const n = Number(str);
    if (!Number.isFinite(n) || n < 0 || n > max) {
      return { ok: false, error: `${label} must be between 0 and ${max}.` };
    }
    return { ok: true, value: Math.round(n * 10) / 10 };
  };

  const cal = parseMacro(src.calories, 10000, "Calories", true);
  if (!cal.ok) return { valid: false, error: cal.error };
  const protein = parseMacro(src.protein, 1000, "Protein");
  if (!protein.ok) return { valid: false, error: protein.error };
  const carbs = parseMacro(src.carbs, 2000, "Carbs");
  if (!carbs.ok) return { valid: false, error: carbs.error };
  const fat = parseMacro(src.fat, 1000, "Fat");
  if (!fat.ok) return { valid: false, error: fat.error };
  const fibre = parseMacro(src.fibre, 500, "Fibre");
  if (!fibre.ok) return { valid: false, error: fibre.error };

  const unit = String(src.unit ?? "").trim();
  let baseAmount;
  if (unit) {
    const rawBase = src.baseAmount === undefined || src.baseAmount === null ? "" : String(src.baseAmount).trim();
    if (rawBase !== "") {
      const b = Number(rawBase);
      if (!Number.isFinite(b) || b <= 0 || b > 10000) {
        return { valid: false, error: "Base serving amount must be a positive number." };
      }
      baseAmount = Math.round(b * 10) / 10;
    } else {
      baseAmount = unit === "ml" ? 250 : unit === "g" ? 100 : 1;
    }
  }

  return {
    valid: true,
    customFood: {
      name,
      calories: Math.round(cal.value),
      protein: protein.value,
      carbs: carbs.value,
      fat: fat.value,
      fibre: fibre.value,
      ...(unit ? { unit, baseAmount } : {})
    }
  };
}

/**
 * Extracts deduplicated recent and frequent foods from historical entries.
 * Skips incomplete entries missing name or valid calories without fabricating values.
 */
export function getRecentAndFrequentFoods(entries = [], { limit = 6 } = {}) {
  const byKey = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || typeof e !== "object") continue;
    const name = String(e.name || "").trim();
    const cal = Number(e.calories);
    if (!name || !Number.isFinite(cal) || cal < 0) continue;

    const key = name.toLowerCase();
    const date = String(e.date || "");
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { key, count: 1, latestDate: date, sample: e });
    } else {
      existing.count += 1;
      if (date >= existing.latestDate) {
        existing.latestDate = date;
        existing.sample = e;
      }
    }
  }

  const all = Array.from(byKey.values());
  const recent = [...all]
    .sort((a, b) => b.latestDate.localeCompare(a.latestDate) || b.count - a.count)
    .slice(0, limit);
  const frequent = [...all]
    .sort((a, b) => b.count - a.count || b.latestDate.localeCompare(a.latestDate))
    .slice(0, limit);

  return { recent, frequent };
}

/**
 * Builds a new independent food entry from a historical entry for quick-logging.
 */
export function buildQuickLogEntry(sourceEntry, targetDate, newId) {
  if (!sourceEntry || typeof sourceEntry !== "object") return null;
  const entry = {
    id: newId,
    date: targetDate,
    name: String(sourceEntry.name || "").trim(),
    calories: Number(sourceEntry.calories),
    source: sourceEntry.source || "manual",
    meal: sourceEntry.meal || "Food log"
  };
  for (const mf of ["protein", "carbs", "fat", "fibre"]) {
    if (typeof sourceEntry[mf] === "number" && Number.isFinite(sourceEntry[mf]) && sourceEntry[mf] >= 0) {
      entry[mf] = sourceEntry[mf];
    }
  }
  if (sourceEntry.amount !== undefined) entry.amount = sourceEntry.amount;
  if (sourceEntry.amountMl !== undefined) entry.amountMl = sourceEntry.amountMl;
  if (sourceEntry.quantityUnit) entry.quantityUnit = sourceEntry.quantityUnit;
  if (sourceEntry.baseAmount !== undefined) entry.baseAmount = sourceEntry.baseAmount;
  return entry;
}

