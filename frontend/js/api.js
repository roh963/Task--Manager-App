/**
 * api.js — Central API client
 * All fetch calls go through here so auth headers + error handling
 * are handled in one place.
 */

const API_BASE = "/api";   // same origin via FastAPI StaticFiles mount

/**
 * Retrieve the stored token (or null if not logged in).
 */
function getToken() {
  return localStorage.getItem("access_token");
}

/**
 * Save auth data after login/signup.
 * @param {string} token
 * @param {object} user
 */
function saveAuth(token, user) {
  localStorage.setItem("access_token", token);
  localStorage.setItem("current_user", JSON.stringify(user));
}

/**
 * Remove all auth data and redirect to login.
 */
function clearAuth() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("current_user");
  window.location.href = "/index.html";
}

/**
 * Return the parsed current user object, or null.
 */
function getCurrentUser() {
  try {
    const raw = localStorage.getItem("current_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Redirect logged-in users away from auth page.
 * Call at top of index.html script.
 */
function redirectIfLoggedIn() {
  if (getToken()) window.location.href = "/dashboard.html";
}

/**
 * Redirect anonymous users to login.
 * Call at top of every protected page script.
 */
function requireAuth() {
  if (!getToken()) window.location.href = "/index.html";
}

/**
 * Core fetch wrapper.
 * @param {string} path   — e.g. "/auth/login"
 * @param {object} opts   — standard fetch options
 * @param {boolean} auth  — attach Bearer token?
 * @returns {Promise<any>} parsed JSON response
 * @throws {Error} with .message = server detail string
 */
async function apiFetch(path, opts = {}, auth = true) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };

  if (auth) {
    const token = getToken();
    if (!token) {
      clearAuth();
      throw new Error("Session expired. Please log in again.");
    }
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  } catch (networkErr) {
    throw new Error("Network error — please check your connection.");
  }

  // 401 → force logout
  if (response.status === 401) {
    clearAuth();
    throw new Error("Session expired. Please log in again.");
  }

  // Try to parse JSON regardless of status
  let data;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw new Error(`Server error (${response.status})`);
    return {};
  }

  if (!response.ok) {
    // FastAPI returns { detail: "..." } or { detail: [{msg:"..."},...] }
    let message = "Something went wrong.";
    if (data?.detail) {
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail)) {
        // Pydantic validation errors
        message = data.detail.map(e => e.msg || JSON.stringify(e)).join(" | ");
      }
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  return data;
}

// ── Convenience shortcuts ──────────────────────────────────────────────

function apiGet(path, auth = true) {
  return apiFetch(path, { method: "GET" }, auth);
}

function apiPost(path, body, auth = true) {
  return apiFetch(path, { method: "POST", body: JSON.stringify(body) }, auth);
}

function apiPatch(path, body, auth = true) {
  return apiFetch(path, { method: "PATCH", body: JSON.stringify(body) }, auth);
}

function apiDelete(path, auth = true) {
  return apiFetch(path, { method: "DELETE" }, auth);
}

// ── Toast notifications ─────────────────────────────────────────────────

function showToast(message, type = "info", duration = 3500) {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(100%)";
    toast.style.transition = ".3s ease";
    setTimeout(() => toast.remove(), 350);
  }, duration);
}

// ── Shared UI helpers ───────────────────────────────────────────────────

/**
 * Set a button to loading state (disables it, swaps text for spinner).
 * Returns a restore() function.
 */
function setButtonLoading(btn, loading = true) {
  const textEl    = btn.querySelector(".btn-text");
  const spinnerEl = btn.querySelector(".btn-spinner");
  if (loading) {
    btn.disabled = true;
    textEl?.classList.add("hidden");
    spinnerEl?.classList.remove("hidden");
  } else {
    btn.disabled = false;
    textEl?.classList.remove("hidden");
    spinnerEl?.classList.add("hidden");
  }
}

/** Show an error box below a form. */
function showFormError(elId, message) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
}

/** Hide an error box. */
function hideFormError(elId) {
  const el = document.getElementById(elId);
  if (el) el.classList.remove("show");
}

/** Render initials avatar text from full_name. */
function getInitials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join("");
}

/** Format ISO date string for display. */
function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Returns true if a date string is in the past. */
function isOverdue(iso) {
  if (!iso) return false;
  return new Date(iso) < new Date();
}