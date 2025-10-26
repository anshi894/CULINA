import { useEffect, useMemo, useState } from "react";
import { api } from "./lib/api";
import { signOut } from "firebase/auth";
import { auth } from "./firebaseConfig";
import { useNavigate } from "react-router-dom";

// Hard-coded week list keeps the select predictable and avoids locale quirks.
const dayOptions = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

// Filters drive the recipe query string.
const defaultFilters = {
  search: "",
  tag: "",
  maxCalories: "",
};

// Base shape for the meal planner form.
const initialFormState = {
  day: "Monday",
  breakfast: "",
  lunch: "",
  dinner: "",
  calories: "",
  notes: "",
};

function App() {
  // Client-side state buckets: data caches, loading flags, UI messages, and form state.
  const [recipes, setRecipes] = useState([]);
  const [mealPlans, setMealPlans] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [filters, setFilters] = useState(defaultFilters);
  const [formState, setFormState] = useState(initialFormState);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState({
    recipes: false,
    mealPlans: false,
    dashboard: false,
    action: false,
  });
  const [toast, setToast] = useState(null);
  const [error, setError] = useState("");
  const [instructionState, setInstructionState] = useState({});

  const [user, setUser] = useState(null);
  const navigate = useNavigate();

   const handleLogout = async () => {
    try {
      await signOut(auth);      // logs out from Firebase
      setUser(null);            // clear user from state
      navigate("/signin");      // redirect to SignIn page
    } catch (err) {
      console.error("Logout failed:", err.message);
    }
  };

  const debouncedFilters = useDebouncedValue(filters, 400);


  // Initial load of saved meal plans + dashboard stats.
  useEffect(() => {
    let ignore = false;

    async function loadEssentials() {
      setLoading((prev) => ({ ...prev, mealPlans: true, dashboard: true }));
      try {
        const [plansResponse, dashboardResponse] = await Promise.all([
          api.getMealPlans(),
          api.getDashboard(),
        ]);

        if (ignore) return;
        setMealPlans(plansResponse.items || []);
        setDashboard(dashboardResponse);
        setError("");
      } catch (err) {
        if (!ignore) {
          setError(err.message);
        }
      } finally {
        if (!ignore) {
          setLoading((prev) => ({
            ...prev,
            mealPlans: false,
            dashboard: false,
          }));
        }
      }
    }

    loadEssentials();
    return () => {
      ignore = true;
    };
  }, []);

  // Re-run recipe searches whenever the filters change (with a debounce).
  useEffect(() => {
    let cancel = false;
    async function fetchRecipes(currentFilters) {
      setLoading((prev) => ({ ...prev, recipes: true }));
      try {
        const data = await api.getRecipes(currentFilters);
        if (cancel) return;
        setRecipes(data.items || []);
        setError("");
      } catch (err) {
        if (!cancel) {
          setError(err.message);
        }
      } finally {
        if (!cancel) {
          setLoading((prev) => ({ ...prev, recipes: false }));
        }
      }
    }

    fetchRecipes(debouncedFilters);
    return () => {
      cancel = true;
    };
  }, [debouncedFilters]);

  // Auto-dismiss toast notifications after a short pause.
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timeout);
  }, [toast]);

  // Derived stats for the hero cards.
  const heroStats = useMemo(
    () => ({
      recipes: dashboard?.totals?.recipes ?? recipes.length,
      mealPlans: dashboard?.totals?.mealPlans ?? mealPlans.length,
      avgCalories: dashboard?.averages?.calories ?? 0,
    }),
    [dashboard, recipes.length, mealPlans.length],
  );

  // Fallback tag list if the backend has no aggregates ready.
  const topTags = useMemo(() => {
    if (dashboard?.topTags?.length) {
      return dashboard.topTags;
    }
    const tagCounter = recipes.reduce((acc, recipe) => {
      recipe.tags?.forEach((tag) => {
        const key = tag.toLowerCase();
        acc[key] = (acc[key] || 0) + 1;
      });
      return acc;
    }, {});

    return Object.entries(tagCounter)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tag, count]) => ({ tag, count }));
  }, [dashboard, recipes]);

  const handleFilterChange = (field) => (event) => {
    const value = event.target.value;
    setFilters((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const resetFilters = () => {
    setFilters({ ...defaultFilters });
  };

  // Separate helper so we can reset the form from multiple call-sites.
  const resetForm = () => {
    setFormState({ ...initialFormState });
  };

  const handleFormChange = (field) => (event) => {
    const value = event.target.value;
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Shapes the POST/PUT payload exactly how the API expects it.
  const payloadFromForm = () => {
    const calories =
      formState.calories === "" || formState.calories === null
        ? null
        : Number(formState.calories);

    return {
      day: formState.day,
      calories: Number.isNaN(calories) ? null : calories,
      notes: formState.notes,
      meals: {
        breakfast: formState.breakfast,
        lunch: formState.lunch,
        dinner: formState.dinner,
      },
    };
  };

  const refreshMealPlans = async () => {
    setLoading((prev) => ({ ...prev, mealPlans: true }));
    try {
      const response = await api.getMealPlans();
      setMealPlans(response.items || []);
    } catch (err) {
      setToast({ type: "error", message: err.message });
    } finally {
      setLoading((prev) => ({ ...prev, mealPlans: false }));
    }
  };

  const refreshDashboard = async () => {
    setLoading((prev) => ({ ...prev, dashboard: true }));
    try {
      const response = await api.getDashboard();
      setDashboard(response);
    } catch (err) {
      setToast({ type: "error", message: err.message });
    } finally {
      setLoading((prev) => ({ ...prev, dashboard: false }));
    }
  };

  // Handles both create and update flows because the API shares the same payload.
  const handlePlanSubmit = async (event) => {
    event.preventDefault();
    setLoading((prev) => ({ ...prev, action: true }));
    try {
      const payload = payloadFromForm();
      if (editingId) {
        await api.updateMealPlan(editingId, payload);
        setToast({ type: "success", message: "Meal plan updated." });
      } else {
        await api.createMealPlan(payload);
        setToast({ type: "success", message: "Meal plan created." });
      }
      resetForm();
      setEditingId(null);
      await Promise.all([refreshMealPlans(), refreshDashboard()]);
    } catch (err) {
      setToast({ type: "error", message: err.message });
    } finally {
      setLoading((prev) => ({ ...prev, action: false }));
    }
  };

  const handleDeletePlan = async (id) => {
    setLoading((prev) => ({ ...prev, action: true }));
    try {
      await api.deleteMealPlan(id);
      setToast({ type: "info", message: "Meal plan removed." });
      await Promise.all([refreshMealPlans(), refreshDashboard()]);
      if (editingId === id) {
        resetForm();
        setEditingId(null);
      }
    } catch (err) {
      setToast({ type: "error", message: err.message });
    } finally {
      setLoading((prev) => ({ ...prev, action: false }));
    }
  };

  // Loads an existing plan back into the form for edits.
  const handleEditPlan = (plan) => {
    setEditingId(plan.id);
    setFormState({
      day: plan.day,
      breakfast: plan.meals.breakfast,
      lunch: plan.meals.lunch,
      dinner: plan.meals.dinner,
      calories: plan.calories ?? "",
      notes: plan.notes ?? "",
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    resetForm();
  };

  // Clicking a recipe card pre-fills the next open meal slot.
  const handlePrefillFromRecipe = (recipe) => {
    let slotUsed = "breakfast";
    setFormState((prev) => {
      slotUsed = !prev.breakfast
        ? "breakfast"
        : !prev.lunch
          ? "lunch"
          : "dinner";
      return {
        ...prev,
        [slotUsed]: recipe.title,
      };
    });
    setToast({
      type: "info",
      message: `Added ${recipe.title} to ${slotUsed}.`,
    });
  };

  const recipeIsLoading = loading.recipes && !recipes.length;
  const planIsLoading = loading.mealPlans && !mealPlans.length;

  const handleTagSearch = (tagValue) => {
    if (!tagValue) return;
    setFilters((prev) => ({
      ...prev,
      tag: tagValue,
    }));
  };

  const buildSpoonacularUrl = (recipe) => {
    if (!recipe?.id || !recipe?.title) return null;
    const slug = recipe.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-");
    return `https://spoonacular.com/recipes/${slug}-${recipe.id}`;
  };

  const openRecipeInNewTab = (recipe) => {
    const url = buildSpoonacularUrl(recipe);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const handleToggleInstructions = async (recipe) => {
    const id = recipe.id;
    const current = instructionState[id];

    if (current?.expanded) {
      setInstructionState((prev) => ({
        ...prev,
        [id]: { ...prev[id], expanded: false },
      }));
      return;
    }

    if (current?.text && !current?.loading) {
      setInstructionState((prev) => ({
        ...prev,
        [id]: { ...prev[id], expanded: true },
      }));
      return;
    }

    setInstructionState((prev) => ({
      ...prev,
      [id]: { ...prev[id], loading: true },
    }));

    try {
      const detail = await api.getRecipe(id);
      setInstructionState((prev) => ({
        ...prev,
        [id]: {
          text: detail.instructions || recipe.instructions || "",
          expanded: true,
          loading: false,
        },
      }));
    } catch (err) {
      setInstructionState((prev) => ({
        ...prev,
        [id]: { ...prev[id], loading: false },
      }));
      openRecipeInNewTab(recipe);
      setToast({ type: "error", message: err.message });
    }
  };

  // UI is split into a hero with filters, recipe gallery, and a planner sidebar.
  return (
    <div className="min-h-screen bg-slate-950 pb-24">
      <div className="mx-auto max-w-6xl px-4 py-10 md:px-8">
        <header className="mb-10 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900/90 to-slate-900/60 p-8 ring-1 ring-white/10">
          <p className="text-5xl text-center font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
            CULINA
          </p>
          <h1 className="mt-4 text-4xl text-center font-semibold text-white md:text-5xl">
            Recipe Finder & Meal Planner
          </h1>
          <div className="flex items-center gap-4">

    {/* Logout button */}
   
  </div>
        <p className="mt-4 max-w-2xl text-base text-slate-300">
        <p className="font-bold">🍳 CULINA - Recipe Finder & Meal Planner</p>
        <p>Discover a smarter way to cook with CULINA - your ultimate kitchen companion! ✨</p>
        <p>Search thousands of mouthwatering recipes by ingredients, cuisine, mood 🌮.</p>
        <p> Plan your weekly meals effortlessly and add notes for your meals 📅.</p>
        <p>Every meal from CULINA is a masterpiece 💫.</p>
        <p>From quick bites to gourment delights - CULINA makes cooking simple, fun, and delicious!</p>
        </p>
          <div className="mt-8 grid gap-4 text-center sm:grid-cols-3">
            <StatCard label="Recipes" value={heroStats.recipes} />
            <StatCard label="Meal Plans" value={heroStats.mealPlans} />
            <StatCard
              label="Avg Calories"
              value={heroStats.avgCalories || "—"}
              subtext="per recipe"
            />
          </div>
           <button
      onClick={handleLogout}
      className="rounded-xl w-full mt-5 bg-red-500 px-10 py-2 text-white font-semibold hover:bg-red-600"
    >
      Logout
    </button>
        </header>

        <section className="mb-12 rounded-3xl border border-white/10 bg-slate-900/50 p-6 shadow-2xl shadow-[0_35px_120px_rgba(16,185,129,0.15)]">
          <div className="flex flex-col gap-4 md:flex-row md:items-end">
            <div className="flex-1">
              <label className="text-sm text-slate-300">Search</label>
              <input
                value={filters.search}
                onChange={handleFilterChange("search")}
                placeholder="e.g. tofu, chicken, pasta"
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
            </div>
            <div>
              <label className="text-sm text-slate-300">Tag</label>
              <input
                value={filters.tag}
                onChange={handleFilterChange("tag")}
                placeholder="vegan, high-protein..."
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
            </div>
            <div>
              <label className="text-sm text-slate-300">Max calories</label>
              <input
                type="number"
                value={filters.maxCalories}
                onChange={handleFilterChange("maxCalories")}
                placeholder="e.g. 600"
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-2xl border border-white/15 px-4 py-3 text-sm font-medium text-slate-200 transition hover:border-emerald-400 hover:text-white"
            >
              Reset
            </button>
          </div>
          {topTags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2 text-xs">
              {topTags.map((tag) => (
                <button
                  key={tag.tag}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, tag: tag.tag }))
                  }
                  className="rounded-full border border-emerald-400/40 px-3 py-1 text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-400/10"
                >
                  #{tag.tag} · {tag.count}
                </button>
              ))}
            </div>
          )}
          {error && (
            <p className="mt-4 text-sm text-rose-300">
              Something went wrong: {error}
            </p>
          )}
        </section>

        <div className="grid gap-8 lg:grid-cols-[2fr,1fr]">
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold text-white">Recipes</h2>
              {recipeIsLoading && (
                <span className="text-xs text-slate-400">Loading...</span>
              )}
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              {recipes.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  onSelect={() => handlePrefillFromRecipe(recipe)}
                  instructionState={instructionState[recipe.id]}
                  onToggleInstructions={() => handleToggleInstructions(recipe)}
                  onTagClick={handleTagSearch}
                  onOpenExternal={() => openRecipeInNewTab(recipe)}
                />
              ))}
            </div>
            {!recipes.length && !recipeIsLoading && (
              <p className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                No recipes match these filters yet. Try clearing the search box
                or picking another tag.
              </p>
            )}
          </section>

          <aside className="space-y-6">
            <div className="rounded-3xl border border-white/10 bg-slate-900/60 p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">
                  {editingId ? "Edit Plan" : "Create Plan"}
                </h2>
                {planIsLoading && (
                  <span className="text-xs text-slate-400">Loading...</span>
                )}
              </div>
              <form className="mt-4 space-y-4" onSubmit={handlePlanSubmit}>
                <div>
                  <label className="text-xs text-slate-400">Day</label>
                  <select
                    value={formState.day}
                    onChange={handleFormChange("day")}
                    className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                  >
                    {dayOptions.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
                {["breakfast", "lunch", "dinner"].map((meal) => (
                  <div key={meal}>
                    <label className="text-xs uppercase tracking-wide text-slate-400">
                      {meal}
                    </label>
                    <input
                      value={formState[meal]}
                      onChange={handleFormChange(meal)}
                      placeholder={`Add ${meal} idea`}
                      className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    />
                  </div>
                ))}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs text-slate-400">Calories</label>
                    <input
                      type="number"
                      value={formState.calories}
                      onChange={handleFormChange("calories")}
                      placeholder="optional"
                      className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Notes</label>
                    <input
                      value={formState.notes}
                      onChange={handleFormChange("notes")}
                      placeholder="shopping, prep..."
                      className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    />
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    type="submit"
                    disabled={loading.action}
                    className="flex-1 rounded-2xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {editingId ? "Save changes" : "Add to planner"}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="rounded-2xl border border-white/15 px-4 py-3 text-sm text-white"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="space-y-4">
              {mealPlans.map((plan) => (
                <MealPlanCard
                  key={plan.id}
                  plan={plan}
                  onEdit={() => handleEditPlan(plan)}
                  onDelete={() => handleDeletePlan(plan.id)}
                />
              ))}
              {!mealPlans.length && !planIsLoading && (
                <p className="rounded-3xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                  No saved plans yet. Use the form above to start your week.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 rounded-2xl border border-white/10 bg-slate-900/90 px-4 py-3 text-sm text-white shadow-xl">
          <span
            className={
              toast.type === "error"
                ? "text-rose-300"
                : toast.type === "success"
                  ? "text-emerald-300"
                  : "text-sky-300"
            }
          >
            {toast.message}
          </span>
        </div>
      )}
    </div>
  );
}

// Small stat tile used in the hero section.
function StatCard({ label, value, subtext }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5">
      <p className="text-xs uppercase tracking-[0.25em] text-slate-400">
        {label}
      </p>
      <p className="mt-2 text-3xl font-semibold text-white">{value}</p>
      {subtext && (
        <p className="text-xs text-slate-400">
          {subtext}
        </p>
      )}
    </div>
  );
}

// Visual card for each recipe result plus an "Add to planner" action.
function RecipeCard({
  recipe,
  onSelect,
  instructionState,
  onToggleInstructions,
  onTagClick,
  onOpenExternal,
}) {
  const fullInstructions = instructionState?.text || recipe.instructions || "";
  const isExpanded = Boolean(instructionState?.expanded);
  const isLoading = Boolean(instructionState?.loading);
  const displayInstructions =
    isExpanded || fullInstructions.length <= 220
      ? fullInstructions
      : `${fullInstructions.slice(0, 217)}...`;

  return (
    <article className="group relative overflow-hidden rounded-3xl border border-white/10 bg-slate-900/70 shadow-lg shadow-[0_25px_65px_rgba(2,6,23,0.65)]">
      <div className="h-44 w-full overflow-hidden">
        <img
          src={recipe.image}
          alt={recipe.title}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      </div>
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-white">{recipe.title}</h3>
          <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-300">
            {recipe.readyInMinutes} min
          </span>
        </div>
        <p className="text-sm text-slate-400 whitespace-pre-line">
          {displayInstructions || "Open the full card to read instructions."}
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <button
            type="button"
            onClick={onToggleInstructions}
            disabled={isLoading}
            className="font-medium text-emerald-300 underline-offset-4 hover:underline disabled:opacity-50"
          >
            {isLoading
              ? "Loading instructions..."
              : isExpanded
                ? "Show less"
                : "Read full steps"}
          </button>
          <button
            type="button"
            onClick={onOpenExternal}
            className="font-medium text-sky-300 underline-offset-4 hover:underline"
          >
            Open on Spoonacular
          </button>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <Macro label="kcal" value={recipe.calories} />
          <Macro label="P" value={recipe.macros?.protein} />
          <Macro label="C" value={recipe.macros?.carbs} />
          <Macro label="F" value={recipe.macros?.fat} />
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {recipe.tags?.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onTagClick(tag)}
              className="rounded-full border border-emerald-500/30 px-3 py-1 text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-400/10"
            >
              #{tag}
            </button>
          ))}
        </div>
        <button
          onClick={onSelect}
          className="w-full rounded-2xl border border-white/15 px-3 py-2 text-sm font-medium text-white transition hover:border-emerald-400 hover:text-emerald-200"
        >
          Add to planner
        </button>
      </div>
    </article>
  );
}

// Sidebar widget that shows a single day's meals with quick actions.
function MealPlanCard({ plan, onEdit, onDelete }) {
  return (
    <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 shadow-inner ring-1 ring-white/5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-slate-400">
            {plan.day}
          </p>
          <p className="text-lg font-semibold text-white">
            {plan.calories ? `${plan.calories} kcal` : "Flexible calories"}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onEdit}
            className="rounded-full border border-white/15 px-3 py-1 text-xs text-white hover:border-emerald-400 hover:text-emerald-200"
          >
            Edit
          </button>
          <button
            onClick={onDelete}
            className="rounded-full border border-white/15 px-3 py-1 text-xs text-rose-200 hover:border-rose-400/60 hover:text-rose-300"
          >
            Delete
          </button>
        </div>
      </div>
      <dl className="mt-4 space-y-3 text-sm text-slate-200">
        <div className="flex justify-between gap-4">
          <dt className="text-slate-400">Breakfast</dt>
          <dd className="text-right">{plan.meals.breakfast || "—"}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-400">Lunch</dt>
          <dd className="text-right">{plan.meals.lunch || "—"}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-400">Dinner</dt>
          <dd className="text-right">{plan.meals.dinner || "—"}</dd>
        </div>
        {plan.notes && (
          <p className="rounded-2xl bg-white/5 px-3 py-2 text-xs text-slate-300">
            {plan.notes}
          </p>
        )}
      </dl>
    </article>
  );
}

// Tiny chip to display macro numbers without cluttering the card.
function Macro({ label, value }) {
  return (
    <span className="rounded-lg bg-white/5 px-2 py-1">
      {value ?? "—"} {label}
    </span>
  );
}

// Reusable debounce hook so slow setters (like filters) remain responsive.
function useDebouncedValue(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);

  return debounced;
}

export default App;
