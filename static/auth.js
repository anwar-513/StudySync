/* =========================================================
   STUDYSYNC — AUTH PAGES LOGIC
   Handles login, registration, Google OAuth kickoff, forgot/reset
   password. Talks to the same Flask API as the main app.
========================================================= */

let CSRF_TOKEN = "";

async function fetchCsrfToken() {
  try {
    const res = await fetch("/api/csrf-token", { credentials: "include" });
    const data = await res.json();
    CSRF_TOKEN = data.csrf_token;
  } catch (e) {
    console.error("Could not fetch CSRF token", e);
  }
}

async function authPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": CSRF_TOKEN,
    },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || "Request failed");
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

function showError(message) {
  const el = document.getElementById("auth-error");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
}

function clearError() {
  const el = document.getElementById("auth-error");
  if (el) { el.classList.remove("show"); el.textContent = ""; }
}

function showSuccess(message) {
  const el = document.getElementById("auth-success");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
}

const ERROR_MESSAGES = {
  invalid_credentials: "That email and password don't match an account.",
  email_in_use: "An account with that email already exists.",
  invalid_email: "Enter a valid email address.",
  weak_password: "Password is too weak.",
  name_required: "Please enter your name.",
  invalid_or_expired_token: "This reset link is invalid or has expired. Request a new one.",
  csrf_invalid: "Your session expired — please refresh the page and try again.",
};

function friendlyError(err) {
  const code = err.data && err.data.error;
  return (err.data && err.data.message) || ERROR_MESSAGES[code] || err.message || "Something went wrong.";
}

/* =========================================================
   LOGIN PAGE
========================================================= */
function setupLoginForm() {
  const form = document.getElementById("login-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    const submitBtn = document.getElementById("login-submit");
    submitBtn.disabled = true;
    try {
      await authPost("/api/auth/login", {
        email: document.getElementById("login-email").value.trim(),
        password: document.getElementById("login-password").value,
        remember: document.getElementById("login-remember").checked,
      });
      window.location.href = "/";
    } catch (err) {
      showError(friendlyError(err));
    } finally {
      submitBtn.disabled = false;
    }
  });

  const googleBtn = document.getElementById("google-login-btn");
  if (googleBtn) {
    googleBtn.addEventListener("click", () => {
      if (!googleBtn.disabled) window.location.href = "/auth/google/login";
    });
  }

  // Forgot password modal
  const forgotLink = document.getElementById("forgot-password-link");
  const forgotModal = document.getElementById("forgot-modal");
  if (forgotLink && forgotModal) {
    forgotLink.addEventListener("click", (e) => {
      e.preventDefault();
      forgotModal.classList.add("open");
    });
    document.getElementById("forgot-cancel").addEventListener("click", () => {
      forgotModal.classList.remove("open");
    });
    document.getElementById("forgot-submit").addEventListener("click", async () => {
      const email = document.getElementById("forgot-email").value.trim();
      if (!email) return;
      try {
        await authPost("/api/auth/forgot-password", { email });
        forgotModal.classList.remove("open");
        showSuccessToast("If that email has an account, a reset link was generated.");
      } catch (err) {
        showSuccessToast("If that email has an account, a reset link was generated.");
        forgotModal.classList.remove("open");
      }
    });
  }
}

function showSuccessToast(message) {
  const container = document.getElementById("toast-container");
  if (!container) { alert(message); return; }
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

/* =========================================================
   REGISTER PAGE
========================================================= */
function setupRegisterForm() {
  const form = document.getElementById("register-form");
  if (!form) return;

  const roleInput = document.getElementById("register-role");
  const studentBtn = document.getElementById("role-student-btn");
  const parentBtn = document.getElementById("role-parent-btn");
  const hint = document.getElementById("role-hint");

  function setRole(role) {
    roleInput.value = role;
    studentBtn.classList.toggle("active", role === "student");
    parentBtn.classList.toggle("active", role === "parent");
    hint.textContent = role === "parent"
      ? "Parent accounts are read-only — you'll link to your student's account with an invite code after signing up."
      : "You'll get a personal invite code to share with a parent, if you want them to follow your progress.";
  }

  if (studentBtn) studentBtn.addEventListener("click", () => setRole("student"));
  if (parentBtn) parentBtn.addEventListener("click", () => setRole("parent"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    const submitBtn = document.getElementById("register-submit");
    submitBtn.disabled = true;
    try {
      await authPost("/api/auth/register", {
        name: document.getElementById("register-name").value.trim(),
        email: document.getElementById("register-email").value.trim(),
        password: document.getElementById("register-password").value,
        role: roleInput.value,
      });
      window.location.href = "/";
    } catch (err) {
      showError(friendlyError(err));
    } finally {
      submitBtn.disabled = false;
    }
  });

  const googleBtn = document.getElementById("google-register-btn");
  if (googleBtn) {
    googleBtn.addEventListener("click", () => {
      if (!googleBtn.disabled) window.location.href = "/auth/google/login";
    });
  }
}

/* =========================================================
   RESET PASSWORD PAGE
========================================================= */
function setupResetForm() {
  const form = document.getElementById("reset-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    const submitBtn = document.getElementById("reset-submit");
    submitBtn.disabled = true;
    try {
      await authPost("/api/auth/reset-password", {
        token: document.getElementById("reset-token").value,
        password: document.getElementById("reset-password").value,
      });
      showSuccess("Password updated. Redirecting to log in…");
      setTimeout(() => { window.location.href = "/login"; }, 1500);
    } catch (err) {
      showError(friendlyError(err));
      submitBtn.disabled = false;
    }
  });
}

/* =========================================================
   INIT
========================================================= */
document.addEventListener("DOMContentLoaded", async () => {
  await fetchCsrfToken();
  setupLoginForm();
  setupRegisterForm();
  setupResetForm();
});
