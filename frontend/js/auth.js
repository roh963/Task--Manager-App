/**
 * auth.js — Login / Signup page logic
 */

// Redirect if already authenticated
redirectIfLoggedIn();

// ── Tab switching ────────────────────────────────────────────────────────

function switchTab(tab) {
  const isLogin = tab === "login";

  document.getElementById("login-form").classList.toggle("hidden", !isLogin);
  document.getElementById("signup-form").classList.toggle("hidden", isLogin);

  document.getElementById("tab-login").classList.toggle("active", isLogin);
  document.getElementById("tab-signup").classList.toggle("active", !isLogin);

  // Clear all errors when switching
  ["login-error", "signup-error", "signup-success"].forEach(hideFormError);
  ["login-email-err", "login-pw-err", "signup-name-err",
   "signup-email-err", "signup-pw-err"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  });
}

// ── Password visibility toggle ───────────────────────────────────────────

function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  const isText = input.type === "text";
  input.type = isText ? "password" : "text";
  btn.textContent = isText ? "👁" : "🙈";
}

// ── Password strength meter ──────────────────────────────────────────────

function checkPasswordStrength(password) {
  const bar  = document.getElementById("pw-bar");
  const hint = document.getElementById("pw-hint");
  if (!bar || !hint) return;

  let score = 0;
  const checks = {
    length:    password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number:    /[0-9]/.test(password),
    special:   /[^A-Za-z0-9]/.test(password),
    long:      password.length >= 12,
  };

  score = Object.values(checks).filter(Boolean).length;

  const levels = [
    { label: "",          color: "transparent", width: "0%" },
    { label: "Very weak", color: "#ef4444",     width: "20%" },
    { label: "Weak",      color: "#f59e0b",     width: "40%" },
    { label: "Fair",      color: "#eab308",     width: "60%" },
    { label: "Strong",    color: "#22c55e",     width: "80%" },
    { label: "Very strong",color: "#16a34a",    width: "100%" },
  ];

  const level = levels[Math.min(score, 5)];
  bar.style.width      = level.width;
  bar.style.background = level.color;
  hint.textContent     = level.label;
  hint.style.color     = level.color;
}

// ── Client-side validation helpers ──────────────────────────────────────

function validateLoginForm() {
  let valid = true;

  const email = document.getElementById("login-email").value.trim();
  const pw    = document.getElementById("login-password").value;
  const emailErr = document.getElementById("login-email-err");
  const pwErr    = document.getElementById("login-pw-err");

  emailErr.textContent = "";
  pwErr.textContent    = "";

  if (!email) {
    emailErr.textContent = "Email is required.";
    valid = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailErr.textContent = "Enter a valid email address.";
    valid = false;
  }

  if (!pw) {
    pwErr.textContent = "Password is required.";
    valid = false;
  }

  return valid;
}

function validateSignupForm() {
  let valid = true;

  const name     = document.getElementById("signup-name").value.trim();
  const email    = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;

  const nameErr  = document.getElementById("signup-name-err");
  const emailErr = document.getElementById("signup-email-err");
  const pwErr    = document.getElementById("signup-pw-err");

  nameErr.textContent  = "";
  emailErr.textContent = "";
  pwErr.textContent    = "";

  if (!name || name.length < 2) {
    nameErr.textContent = "Full name must be at least 2 characters.";
    valid = false;
  }

  if (!email) {
    emailErr.textContent = "Email is required.";
    valid = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailErr.textContent = "Enter a valid email address.";
    valid = false;
  }

  if (password.length < 8) {
    pwErr.textContent = "Password must be at least 8 characters.";
    valid = false;
  } else if (!/[A-Z]/.test(password)) {
    pwErr.textContent = "Must contain at least one uppercase letter.";
    valid = false;
  } else if (!/[0-9]/.test(password)) {
    pwErr.textContent = "Must contain at least one number.";
    valid = false;
  }

  return valid;
}

// ── Login handler ────────────────────────────────────────────────────────

async function handleLogin(event) {
  event.preventDefault();
  hideFormError("login-error");

  if (!validateLoginForm()) return;

  const btn = document.getElementById("login-btn");
  setButtonLoading(btn, true);

  try {
    const payload = {
      email:    document.getElementById("login-email").value.trim().toLowerCase(),
      password: document.getElementById("login-password").value,
    };

    const data = await apiPost("/auth/login", payload, false);

    // Persist auth
    saveAuth(data.access_token, data.user);
    showToast("Welcome back! 👋", "success");

    // Short delay so toast is visible
    setTimeout(() => {
      window.location.href = "/dashboard.html";
    }, 500);

  } catch (err) {
    showFormError("login-error", err.message || "Login failed. Please try again.");
  } finally {
    setButtonLoading(btn, false);
  }
}

// ── Signup handler ───────────────────────────────────────────────────────

async function handleSignup(event) {
  event.preventDefault();
  hideFormError("signup-error");
  hideFormError("signup-success");

  if (!validateSignupForm()) return;

  const btn = document.getElementById("signup-btn");
  setButtonLoading(btn, true);

  try {
    const payload = {
      full_name: document.getElementById("signup-name").value.trim(),
      email:     document.getElementById("signup-email").value.trim().toLowerCase(),
      password:  document.getElementById("signup-password").value,
      role:      document.getElementById("signup-role").value,
    };

    const data = await apiPost("/auth/signup", payload, false);

    if (data.access_token) {
      // Email not required — logged in immediately
      saveAuth(data.access_token, data.user);
      showToast("Account created! 🎉", "success");
      setTimeout(() => { window.location.href = "/dashboard.html"; }, 500);
    } else {
      // Email confirmation required
      const successEl = document.getElementById("signup-success");
      successEl.textContent =
        "✅ Account created! Check your email to confirm before logging in.";
      successEl.classList.add("show");
      document.getElementById("signup-form").reset();
      checkPasswordStrength(""); // reset meter
      setTimeout(() => switchTab("login"), 4000);
    }

  } catch (err) {
    showFormError("signup-error", err.message || "Signup failed. Please try again.");
  } finally {
    setButtonLoading(btn, false);
  }
}