// Core dependencies used by the lightweight JSON-backed API server.
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");

const PORT = process.env.PORT || 5000;
const DATA_PATH = path.join(__dirname, "data", "db.json");
const SPOONACULAR_API_KEY =
  process.env.SPOONACULAR_API_KEY || "your_spoonacular_api_key";
const SPOONACULAR_API_BASE = "https://api.spoonacular.com";

// Express configuration with a couple of comfort middlewares for CORS, JSON, and logging.
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

// Small helper so we can throw typed errors inside handlers.
function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Reads and parses the JSON data file, seeding it when it does not exist yet.
async function readData() {
  try {
    const raw = await fs.readFile(DATA_PATH, "utf-8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      const seed = { recipes: [], mealPlans: [] };
      await fs.mkdir(path.dirname(DATA_PATH), { recursive: true });
      await writeData(seed);
      return seed;
    }
    throw error;
  }
}

// Persists the entire in-memory payload back to disk.
async function writeData(payload) {
  await fs.writeFile(DATA_PATH, JSON.stringify(payload, null, 2), "utf-8");
}

// Applies optional query filters so the frontend can search recipes easily.
function filterRecipes(recipes, { search, tag, maxCalories }) {
  let filtered = [...recipes];

  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(
      (recipe) =>
        recipe.title.toLowerCase().includes(q) ||
        (recipe.ingredients || []).some((ingredient) =>
          ingredient.toLowerCase().includes(q),
        ),
    );
  }

  if (tag) {
    filtered = filtered.filter((recipe) =>
      (recipe.tags || []).some((recipeTag) =>
        recipeTag.toLowerCase().includes(tag.toLowerCase()),
      ),
    );
  }

  if (maxCalories) {
    const max = Number(maxCalories);
    if (!Number.isNaN(max)) {
      filtered = filtered.filter(
        (recipe) =>
          typeof recipe.calories === "number" && recipe.calories <= max,
      );
    }
  }

  return filtered;
}

async function fetchFromSpoonacular(pathname, params = {}) {
  if (!SPOONACULAR_API_KEY) {
    throw createHttpError(
      "Missing Spoonacular API key. Set SPOONACULAR_API_KEY to continue.",
      500,
    );
  }

  const url = new URL(`${SPOONACULAR_API_BASE}${pathname}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  });
  url.searchParams.set("apiKey", SPOONACULAR_API_KEY);

  const response = await fetch(url);
  if (!response.ok) {
    const body = await response.text();
    console.error(
      `Spoonacular request failed (${response.status}):`,
      body.slice(0, 200),
    );
    throw createHttpError(
      "Unable to load recipes from Spoonacular at the moment.",
      response.status,
    );
  }
  return response.json();
}

async function fetchRecipesFromSpoonacular(query) {
  const params = {
    addRecipeNutrition: "true",
    addRecipeInformation: "true",
    instructionsRequired: "true",
    number: "12",
    sort: "popularity",
  };

  if (query?.search) {
    params.query = query.search;
  }

  if (query?.tag) {
    params.diet = query.tag;
  }

  const payload = await fetchFromSpoonacular("/recipes/complexSearch", params);
  const normalized =
    payload.results?.map((recipe) =>
      buildRecipePayload(recipe, { compact: true }),
    ) ?? [];

  return filterRecipes(normalized, query);
}

async function fetchRecipeById(id) {
  const payload = await fetchFromSpoonacular(`/recipes/${id}/information`, {
    includeNutrition: "true",
  });
  return buildRecipePayload(payload, { compact: false });
}

function buildRecipePayload(recipe, { compact }) {
  const nutrients = recipe?.nutrition?.nutrients || [];
  const calories = getNutrientValue(nutrients, "Calories");
  const protein = getNutrientValue(nutrients, "Protein");
  const carbs = getNutrientValue(nutrients, "Carbohydrates");
  const fat = getNutrientValue(nutrients, "Fat");

  const ingredients =
    recipe?.extendedIngredients?.map((ingredient) => {
      const quantity = ingredient.amount
        ? `${Math.round(ingredient.amount * 10) / 10} ${ingredient.unit || ""}`
        : "";
      const name = ingredient.original || ingredient.name || "";
      return [quantity.trim(), name.trim()].filter(Boolean).join(" ").trim();
    }) || [];

  const analyzedSteps =
    recipe?.analyzedInstructions
      ?.flatMap((instruction) => instruction.steps || [])
      ?.map((step, index) => `${index + 1}. ${step.step}`) || [];

  const textInstructions =
    analyzedSteps.join(" ") ||
    recipe?.instructions ||
    recipe?.summary ||
    "Open the detailed view to read the steps.";

  const instructionText = stripHtml(textInstructions);

  const finalInstructions =
    compact && instructionText.length > 220
      ? `${instructionText.slice(0, 217)}...`
      : instructionText;

  const tags = Array.from(
    new Set([
      ...(recipe?.diets || []),
      ...(recipe?.dishTypes || []),
      ...(recipe?.cuisines || []),
    ]),
  ).slice(0, 6);

  return {
    id: String(recipe.id),
    title: recipe.title,
    image: recipe.image,
    readyInMinutes:
      recipe.readyInMinutes ??
      recipe.preparationMinutes ??
      recipe.cookingMinutes ??
      null,
    servings: recipe.servings ?? null,
    calories,
    macros: {
      protein,
      carbs,
      fat,
    },
    tags,
    ingredients: compact ? ingredients.slice(0, 6) : ingredients,
    instructions: finalInstructions,
  };
}

function getNutrientValue(nutrients, label) {
  const match = nutrients.find((nutrient) => nutrient.name === label);
  if (!match) return null;
  const rounded = Math.round(match.amount);
  return Number.isFinite(rounded) ? rounded : null;
}

function stripHtml(value = "") {
  return value.replace(/<\/?[^>]+(>|$)/g, "").replace(/\s+/g, " ").trim();
}

// Normalizes incoming meal plan payloads and keeps validation in one place.
function sanitizeMealPlan(body) {
  const { day, meals = {}, calories = null, notes = "" } = body;
  if (!day || typeof day !== "string") {
    throw createHttpError("Please provide the day for the plan.");
  }

  const cleanedMeals = {
    breakfast: typeof meals.breakfast === "string" ? meals.breakfast.trim() : "",
    lunch: typeof meals.lunch === "string" ? meals.lunch.trim() : "",
    dinner: typeof meals.dinner === "string" ? meals.dinner.trim() : "",
  };

  if (!cleanedMeals.breakfast && !cleanedMeals.lunch && !cleanedMeals.dinner) {
    throw createHttpError(
      "Add at least one meal (breakfast, lunch, or dinner) to the plan.",
    );
  }

  let numericCalories = null;
  if (
    typeof calories === "number" &&
    Number.isFinite(calories)
  ) {
    numericCalories = calories;
  } else if (
    typeof calories === "string" &&
    calories.trim().length > 0 &&
    !Number.isNaN(Number(calories))
  ) {
    numericCalories = Number(calories);
  }

  return {
    id: body.id || randomUUID(),
    day: day.trim(),
    calories:
      typeof numericCalories === "number" && Number.isFinite(numericCalories)
        ? numericCalories
        : null,
    notes: typeof notes === "string" ? notes.trim() : "",
    meals: cleanedMeals,
    updatedAt: new Date().toISOString(),
  };
}

// Health endpoint doubles as a warm-up for the data file.
app.get("/api/health", async (_req, res) => {
  const data = await readData();
  return res.json({
    status: "ok",
    recipeProvider: "spoonacular",
    mealPlans: data.mealPlans.length,
    spoonacularKey: Boolean(SPOONACULAR_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

// Public recipe catalogue now backed by Spoonacular.
app.get("/api/recipes", async (req, res, next) => {
  try {
    const items = await fetchRecipesFromSpoonacular(req.query);
    res.json({
      total: items.length,
      items,
    });
  } catch (error) {
    next(error);
  }
});

// Fetches a single recipe card by id via Spoonacular for richer instructions.
app.get("/api/recipes/:id", async (req, res, next) => {
  try {
    const recipe = await fetchRecipeById(req.params.id);
    res.json(recipe);
  } catch (error) {
    if (error.statusCode === 404) {
      return res.status(404).json({ message: "Recipe not found" });
    }
    next(error);
  }
});

// Lists all meal plans, optionally scoped to a certain day of the week.
app.get("/api/meal-plans", async (req, res) => {
  const data = await readData();
  const { day } = req.query;
  const plans = day
    ? data.mealPlans.filter(
        (plan) => plan.day.toLowerCase() === day.toLowerCase(),
      )
    : data.mealPlans;
  res.json({ total: plans.length, items: plans });
});

// Retrieves a single meal plan so edits can be hydrated on the client.
app.get("/api/meal-plans/:id", async (req, res) => {
  const data = await readData();
  const plan = data.mealPlans.find((item) => item.id === req.params.id);
  if (!plan) {
    return res.status(404).json({ message: "Meal plan not found" });
  }
  res.json(plan);
});

// Creates a brand-new meal plan and writes it to the JSON store.
app.post("/api/meal-plans", async (req, res, next) => {
  try {
    const newPlan = sanitizeMealPlan(req.body);
    const data = await readData();
    data.mealPlans.push(newPlan);
    await writeData(data);
    res.status(201).json(newPlan);
  } catch (error) {
    next(error);
  }
});

// Allows overwriting an existing plan, keeping ids stable for the UI.
app.put("/api/meal-plans/:id", async (req, res, next) => {
  try {
    const data = await readData();
    const idx = data.mealPlans.findIndex((plan) => plan.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ message: "Meal plan not found" });
    }

    const updated = sanitizeMealPlan({ ...req.body, id: req.params.id });
    data.mealPlans[idx] = updated;
    await writeData(data);
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// Removes a plan entirely—used when the user clears their schedule.
app.delete("/api/meal-plans/:id", async (req, res) => {
  const data = await readData();
  const initialLength = data.mealPlans.length;
  data.mealPlans = data.mealPlans.filter((plan) => plan.id !== req.params.id);

  if (data.mealPlans.length === initialLength) {
    return res.status(404).json({ message: "Meal plan not found" });
  }

  await writeData(data);
  res.status(204).send();
});

// Aggregated stats so the hero section can show helpful highlights.
app.get("/api/dashboard", async (_req, res) => {
  const data = await readData();
  const totalRecipes = data.recipes.length;
  const avgCalories = totalRecipes
    ? Math.round(
        data.recipes.reduce((sum, recipe) => sum + recipe.calories, 0) /
          totalRecipes,
      )
    : 0;

  const tagFrequency = data.recipes.reduce((acc, recipe) => {
    recipe.tags.forEach((tag) => {
      const key = tag.toLowerCase();
      acc[key] = (acc[key] || 0) + 1;
    });
    return acc;
  }, {});

  const topTags = Object.entries(tagFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag, count]) => ({ tag, count }));

  res.json({
    totals: {
      recipes: totalRecipes,
      mealPlans: data.mealPlans.length,
    },
    averages: {
      calories: avgCalories,
    },
    topTags,
    upcomingMeals: data.mealPlans.map((plan) => ({
      id: plan.id,
      day: plan.day,
      calories: plan.calories,
      meals: plan.meals,
    })),
  });
});

// Centralized error handler keeps responses consistent and readable.
app.use((err, _req, res, _next) => {
  console.error(err);
  const statusCode =
    typeof err.statusCode === "number" ? err.statusCode : 500;
  res.status(statusCode).json({
    message: err.message || "Unexpected server error",
  });
});

if (require.main === module) {
  // When the file is executed directly (not required), boot the HTTP server.
  app.listen(PORT, () => {
    console.log(`API server ready on http://localhost:${PORT}`);
  });
}

module.exports = { app };
