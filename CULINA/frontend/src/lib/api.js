// Base URL for the Node API; defaults to local dev when env is missing.
const API_BASE =
  import.meta.env.VITE_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:5000/api";

// Minimal fetch wrapper that adds JSON headers + readable errors.
async function request(path, options = {}) {
  const target = `${API_BASE}${path}`;
  const headers = options.body
    ? { "Content-Type": "application/json", ...(options.headers || {}) }
    : options.headers || {};

  const response = await fetch(target, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.message) {
        message = data.message;
      }
    } catch {
      // Ignore parsing issues for error payloads
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

// Converts an object map into a clean query string (skipping empty values).
function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    const clean =
      typeof value === "string" ? value.trim() : value;
    if (clean !== "" && clean !== null) {
      search.append(key, clean);
    }
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

// Small collection of strongly-typed API helpers used across the app.
export const api = {
  async getRecipes(params) {
    return request(`/recipes${toQuery(params)}`);
  },
  async getRecipe(id) {
    return request(`/recipes/${id}`);
  },
  async getMealPlans(params) {
    return request(`/meal-plans${toQuery(params)}`);
  },
  async createMealPlan(payload) {
    return request("/meal-plans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async updateMealPlan(id, payload) {
    return request(`/meal-plans/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  async deleteMealPlan(id) {
    return request(`/meal-plans/${id}`, {
      method: "DELETE",
    });
  },
  async getDashboard() {
    return request("/dashboard");
  },
  async getHealth() {
    return request("/health");
  },
};
