/* =========================================================
   STUDYSYNC — FRONTEND APPLICATION LOGIC
   Vanilla JS. No frameworks. Talks to the Flask API via fetch.
   Organized by section: NAVIGATION, API HELPERS, DASHBOARD,
   TIMETABLE, TASKS, PLANNER, ANALYTICS, SETTINGS, SEARCH,
   NOTIFICATIONS, MODALS, INIT.
========================================================= */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
let STATE = {
  subjects: [],
  tasks: [],
  schedule: [],
  offDays: [],
  editingTaskId: null,
  editingClassId: null,
};
let CSRF_TOKEN = "";
let CURRENT_USER = null;
let PARENT_STUDENTS = [];
let ACTIVE_STUDENT_ID = null;

function isParentViewing() {
  return CURRENT_USER && CURRENT_USER.role === "parent";
}

/* Append ?student_id=<id> (or &student_id=<id>) to a GET url when the
   logged-in user is a parent viewing a linked student. Write requests are
   never scoped this way — the backend rejects parent writes outright. */
function withStudentParam(url) {
  if (!isParentViewing() || !ACTIVE_STUDENT_ID) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}student_id=${ACTIVE_STUDENT_ID}`;
}

/* =========================================================
   API HELPERS
========================================================= */
async function refreshCsrfToken() {
  try {
    const res = await fetch("/api/csrf-token", { credentials: "include" });
    const data = await res.json();
    CSRF_TOKEN = data.csrf_token;
  } catch (e) {
    console.error("Could not fetch CSRF token", e);
  }
}

async function apiGet(url) {
  const res = await fetch(withStudentParam(url), { credentials: "include" });
  if (res.status === 401) { window.location.href = "/login"; throw new Error("Not authenticated"); }
  if (!res.ok) throw new Error(`GET ${url} failed`);
  return res.json();
}
async function apiSend(url, method, body) {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-CSRFToken": CSRF_TOKEN },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { window.location.href = "/login"; throw new Error("Not authenticated"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `${method} ${url} failed`);
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(message, isError = false) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

/* =========================================================
   NAVIGATION
========================================================= */
function setupNavigation() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.section;
      document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
      document.getElementById(`page-${target}`).classList.add("active");

      if (target === "timetable") loadTimetable();
      if (target === "assignments") loadTasks();
      if (target === "analytics") loadAnalytics();
      if (target === "settings") loadSettings();
      if (target === "dashboard") loadDashboard();
      if (target === "goals") loadGoals();
      if (target === "grades") loadGradesPage();
      if (target === "community") loadCommunity();
    });
  });

  document.getElementById("sidebar-toggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("collapsed");
    document.getElementById("sidebar").classList.toggle("mobile-open");
  });
}

/* =========================================================
   PARENT MODE — student switcher + read-only banner
========================================================= */
async function setupParentMode() {
  if (!isParentViewing()) return;

  document.body.classList.add("parent-readonly");

  try {
    PARENT_STUDENTS = await apiGet("/api/parent/students");
  } catch (e) {
    console.error(e);
    PARENT_STUDENTS = [];
  }

  const banner = document.getElementById("parent-banner");
  const switcher = document.getElementById("parent-student-switcher");
  const nameEl = document.getElementById("parent-banner-student");

  if (PARENT_STUDENTS.length === 0) {
    document.body.classList.add("parent-no-student");
    banner.hidden = false;
    nameEl.textContent = " — no student linked yet. Go to Settings to enter a student's invite code.";
    switcher.style.display = "none";
    return;
  }

  const saved = Number(localStorage_safe_get("studysync_active_student"));
  const savedIsValid = PARENT_STUDENTS.some(s => s.id === saved);
  ACTIVE_STUDENT_ID = savedIsValid ? saved : PARENT_STUDENTS[0].id;

  switcher.innerHTML = PARENT_STUDENTS.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  switcher.value = String(ACTIVE_STUDENT_ID);
  updateParentBannerLabel();
  banner.hidden = false;

  switcher.addEventListener("change", () => {
    ACTIVE_STUDENT_ID = Number(switcher.value);
    localStorage_safe_set("studysync_active_student", String(ACTIVE_STUDENT_ID));
    updateParentBannerLabel();
    reloadActivePage();
  });
}

function updateParentBannerLabel() {
  const student = PARENT_STUDENTS.find(s => s.id === ACTIVE_STUDENT_ID);
  document.getElementById("parent-banner-student").textContent = student ? ` — viewing ${student.name}` : "";
}

function reloadActivePage() {
  const active = document.querySelector(".nav-item.active");
  const target = active ? active.dataset.section : "dashboard";
  if (target === "timetable") loadTimetable();
  else if (target === "assignments") loadTasks();
  else if (target === "analytics") loadAnalytics();
  else if (target === "settings") loadSettings();
  else if (target === "goals") loadGoals();
  else if (target === "grades") loadGradesPage();
  else if (target === "community") loadCommunity();
  else loadDashboard();
}

/* =========================================================
   HEADER: CLOCK + GREETING
========================================================= */
function tickClock() {
  const now = new Date();
  document.getElementById("header-date").textContent = now.toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric",
  });
  document.getElementById("header-time").textContent = now.toLocaleTimeString([], {
    hour: "2-digit", minute: "2-digit",
  });
}

function setGreeting(name) {
  const hour = new Date().getHours();
  let greet = "Good evening";
  if (hour < 12) greet = "Good morning";
  else if (hour < 18) greet = "Good afternoon";
  document.getElementById("greeting-text").textContent = `${greet}, ${name || "Student"}`;
  document.getElementById("avatar-initial").textContent = (name || "S").charAt(0).toUpperCase();
}

/* =========================================================
   DASHBOARD
========================================================= */
async function loadDashboard() {
  try {
    const data = await apiGet("/api/dashboard");
    setGreeting(data.day ? undefined : undefined);
    document.getElementById("greeting-sub").textContent =
      `${data.date} · ${data.is_off_day ? "Off day — alarms and reminders are paused" : "Here's what's on today"}`;
    document.getElementById("motivational-message").textContent = data.motivational_message;

    renderQuickStats(data);
    renderDashList("dash-classes", data.todays_classes, renderClassRow, "No classes today.");
    renderDashList("dash-tasks", data.todays_tasks, renderTaskRowMini, "Nothing due today.");
    renderDashList("dash-quizzes", data.upcoming_quizzes, renderTaskRowMini, "No upcoming quizzes or exams.");
    renderDashList("dash-attendance-warnings", data.attendance_warnings, renderAttendanceWarningRow, "All attendance looks healthy.");

    document.getElementById("next-class-chip").textContent = data.next_class
      ? `Next: ${data.next_class.title} @ ${data.next_class.start_time}` : "No more classes";
    document.getElementById("next-task-chip").textContent = data.next_task
      ? `Next: ${data.next_task.title}` : "All clear";

    renderNotifications(data.notifications);
  } catch (e) {
    console.error(e);
    toast("Could not load dashboard.", true);
  }
}

function renderQuickStats(data) {
  const stats = [
    { label: "Classes Today", value: data.todays_classes.length },
    { label: "Tasks Due Today", value: data.todays_tasks.length },
    { label: "Study Minutes Today", value: data.study_minutes_today },
    { label: "Tasks Completed Today", value: data.tasks_completed_today },
  ];
  const el = document.getElementById("quick-stats");
  el.innerHTML = stats.map(s => `
    <div class="stat-card">
      <span class="stat-value">${s.value}</span>
      <span class="stat-label">${s.label}</span>
    </div>`).join("");
}

function renderDashList(containerId, items, renderer, emptyText) {
  const el = document.getElementById(containerId);
  if (!items || items.length === 0) {
    el.innerHTML = `<div class="empty-state">${emptyText}</div>`;
    return;
  }
  el.innerHTML = items.map(renderer).join("");
}

function renderClassRow(c) {
  const color = c.subject_color || "#7C6FF0";
  return `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-dot" style="background:${color}"></span>
        <div class="list-row-text">
          <h4>${escapeHtml(c.title)}</h4>
          <p>${c.instructor || ""} ${c.room ? "· " + c.room : ""}</p>
        </div>
      </div>
      <div class="list-row-meta">${c.start_time} – ${c.end_time}</div>
    </div>`;
}

function renderTaskRowMini(t) {
  return `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-dot badge-${t.priority}" style="background:var(--accent-1)"></span>
        <div class="list-row-text">
          <h4>${escapeHtml(t.title)}</h4>
          <p>${t.subject || ""} · ${t.type}</p>
        </div>
      </div>
      <div class="list-row-meta">${t.due_date || ""} ${t.due_time || ""}</div>
    </div>`;
}

function renderAttendanceWarningRow(s) {
  return `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-dot" style="background:var(--danger)"></span>
        <div class="list-row-text">
          <h4>${escapeHtml(s.subject_name)}</h4>
          <p>Attendance below 80%</p>
        </div>
      </div>
      <div class="list-row-meta">${s.attendance_percentage}%</div>
    </div>`;
}

/* =========================================================
   NOTIFICATIONS
========================================================= */
function renderNotifications(list) {
  const panel = document.getElementById("notif-panel");
  const dot = document.getElementById("notif-dot");
  if (!list || list.length === 0) {
    panel.innerHTML = `<div class="empty-state">No notifications yet.</div>`;
    dot.hidden = true;
    return;
  }
  const unread = list.some(n => !n.is_read);
  dot.hidden = !unread;
  panel.innerHTML = list.map(n => `
    <div class="notif-item">
      <h4>${escapeHtml(n.title)}</h4>
      <p>${escapeHtml(n.body || "")}</p>
    </div>`).join("");
}

function setupNotifications() {
  document.getElementById("notif-bell").addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("notif-panel").classList.toggle("open");
  });
  document.addEventListener("click", () => {
    document.getElementById("notif-panel").classList.remove("open");
    document.getElementById("search-results").classList.remove("open");
  });
}

/* =========================================================
   TIMETABLE
========================================================= */
async function loadTimetable() {
  try {
    const data = await apiGet("/api/timetable");
    STATE.schedule = data.schedule;
    STATE.offDays = data.off_days;
    renderOffDayPills();
    renderTimetableGrid();
  } catch (e) {
    console.error(e);
    toast("Could not load timetable.", true);
  }
}

function renderOffDayPills() {
  const el = document.getElementById("offday-pills");
  el.innerHTML = DAYS.map(d => `
    <button class="offday-pill ${STATE.offDays.includes(d) ? "active" : ""}" data-day="${d}">${d}</button>
  `).join("");
  el.querySelectorAll(".offday-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await apiSend("/api/offdays", "POST", { day: btn.dataset.day });
      loadTimetable();
    });
  });
}

function timeToRow(t, startHour) {
  const [h, m] = t.split(":").map(Number);
  return (h - startHour) + m / 60;
}

function renderTimetableGrid() {
  const startHour = 7, endHour = 22;
  const totalHours = endHour - startHour;
  const el = document.getElementById("timetable-grid");

  let html = `<div class="tt-header"></div>`;
  DAYS.forEach(d => { html += `<div class="tt-header">${d.slice(0, 3)}</div>`; });

  // hour label column + cells, one row per hour
  for (let h = startHour; h < endHour; h++) {
    html += `<div class="tt-hour-label">${h}:00</div>`;
    DAYS.forEach(() => { html += `<div class="tt-cell"></div>`; });
  }

  el.innerHTML = html;
  el.style.gridTemplateRows = `28px repeat(${totalHours}, 46px)`;

  // position events absolutely over the day columns using computed offsets
  const gridRect = el.getBoundingClientRect();
  const colWidth = (gridRect.width - 60) / 7;
  const rowHeight = 46;
  const headerHeight = 28;

  STATE.schedule.forEach(ev => {
    const dayIndex = DAYS.indexOf(ev.day);
    if (dayIndex === -1) return;
    const startRow = timeToRow(ev.start_time, startHour);
    const endRow = timeToRow(ev.end_time, startHour);
    if (startRow < 0 || startRow > totalHours) return;

    const wrapper = document.createElement("div");
    wrapper.className = "tt-event";
    wrapper.style.position = "absolute";
    wrapper.style.left = `${60 + dayIndex * (colWidth + 6) + 3}px`;
    wrapper.style.top = `${headerHeight + startRow * (rowHeight + 6)}px`;
    wrapper.style.width = `${colWidth - 6}px`;
    wrapper.style.height = `${Math.max((endRow - startRow) * (rowHeight + 6) - 6, 30)}px`;
    wrapper.style.background = ev.subject_color || typeColor(ev.type);
    wrapper.innerHTML = `${escapeHtml(ev.title)}<p>${ev.start_time}-${ev.end_time}</p>`;
    wrapper.addEventListener("click", () => openClassModal(ev));
    el.appendChild(wrapper);
  });

  el.style.position = "relative";
}

function typeColor(type) {
  return {
    "Class": "#7C6FF0", "Study Session": "#4ECDC4", "Break": "#8B90AA", "Event": "#F0A868",
  }[type] || "#7C6FF0";
}

/* =========================================================
   TASKS / ASSIGNMENTS
========================================================= */
async function loadTasks() {
  try {
    STATE.tasks = await apiGet("/api/tasks");
    renderTasks();
  } catch (e) {
    console.error(e);
    toast("Could not load tasks.", true);
  }
}

function renderTasks() {
  const filter = document.getElementById("task-filter").value;
  const list = STATE.tasks.filter(t => filter === "all" || t.type === filter);
  const el = document.getElementById("tasks-list");

  if (list.length === 0) {
    el.innerHTML = `<div class="empty-state">No tasks here yet — add one to get started.</div>`;
    return;
  }

  el.innerHTML = list.map(t => `
    <div class="task-card ${t.completed ? "completed" : ""}" data-id="${t.id}">
      <div class="task-top">
        <div class="task-title-block">
          <h4>${escapeHtml(t.title)}</h4>
          <p>${t.subject || "General"} · Due ${t.due_date || "—"} ${t.due_time || ""}</p>
        </div>
        <div class="task-badges">
          <span class="badge badge-type">${t.type}</span>
          <span class="badge badge-${t.priority}">${t.priority}</span>
        </div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${t.progress}%"></div></div>
      ${isParentViewing() ? "" : `
      <div class="task-actions">
        <button data-action="complete">${t.completed ? "Mark Incomplete" : "Mark Complete"}</button>
        <button data-action="progress">+25% Progress</button>
        <button data-action="steps">✨ Break into Steps</button>
        <button data-action="reschedule">Move to Tomorrow</button>
        <button data-action="edit">Edit</button>
        <button data-action="delete">Delete</button>
      </div>`}
    </div>`).join("");

  el.querySelectorAll(".task-card").forEach(card => {
    const id = Number(card.dataset.id);
    const task = STATE.tasks.find(t => t.id === id);
    card.querySelectorAll("button").forEach(btn => {
      btn.addEventListener("click", () => handleTaskAction(btn.dataset.action, task));
    });
  });
}

async function handleTaskAction(action, task) {
  try {
    if (action === "complete") {
      await apiSend(`/api/tasks/${task.id}`, "PUT", {
        completed: task.completed ? 0 : 1,
        status: task.completed ? "In Progress" : "Completed",
        progress: task.completed ? task.progress : 100,
      });
      toast(task.completed ? "Task marked incomplete." : "Nice work — task completed!");
    } else if (action === "progress") {
      const newProgress = Math.min(100, task.progress + 25);
      await apiSend(`/api/tasks/${task.id}`, "PUT", { progress: newProgress });
    } else if (action === "steps") {
      const res = await apiGet(`/api/tasks/${task.id}/steps`);
      document.getElementById("steps-output").innerHTML = res.steps.map((s, i) => `
        <div class="list-row"><div class="list-row-text"><h4>${i + 1}. ${escapeHtml(s)}</h4></div></div>
      `).join("");
      openModal("modal-steps");
    } else if (action === "reschedule") {
      const res = await apiSend(`/api/tasks/${task.id}/reschedule`, "POST");
      toast(`Moved to ${res.new_due_date}.`);
    } else if (action === "edit") {
      openTaskModal(task);
      return;
    } else if (action === "delete") {
      await apiSend(`/api/tasks/${task.id}`, "DELETE");
      toast("Task deleted.");
    }
    loadTasks();
  } catch (e) {
    console.error(e);
    toast("Something went wrong with that action.", true);
  }
}

/* =========================================================
   PLANNER (AI)
========================================================= */
function setupPlanner() {
  document.getElementById("gen-daily-plan").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = "Thinking…";
    try {
      const res = await apiSend("/api/planner", "POST", { scope: "daily" });
      const el = document.getElementById("daily-plan-output");
      if (!res.plan || res.plan.length === 0) {
        el.innerHTML = `<div class="empty-state">No free time or pending tasks found for today.</div>`;
      } else {
        el.innerHTML = res.plan.map(p => `
          <div class="plan-item">
            <span class="plan-time">${p.time}</span>
            <div><div class="plan-activity">${escapeHtml(p.activity)}</div><div class="plan-reason">${escapeHtml(p.reason || "")}</div></div>
          </div>`).join("");
      }
    } catch (err) {
      toast("Could not generate a plan right now.", true);
    } finally {
      btn.disabled = false; btn.textContent = "✨ Generate Today's Plan";
    }
  });

  document.getElementById("gen-weekly-plan").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = "Thinking…";
    try {
      const res = await apiSend("/api/planner", "POST", { scope: "weekly" });
      const el = document.getElementById("weekly-plan-output");
      el.innerHTML = Object.entries(res.plan).map(([day, items]) => `
        <div class="plan-day-block">
          <div class="plan-day-title">${day}</div>
          ${items.length === 0
            ? `<div class="empty-state" style="padding:4px 0;">Nothing scheduled.</div>`
            : items.map(p => `
              <div class="plan-item">
                <span class="plan-time">${p.time}</span>
                <div class="plan-activity">${escapeHtml(p.activity)}</div>
              </div>`).join("")}
        </div>`).join("");
    } catch (err) {
      toast("Could not generate a weekly plan right now.", true);
    } finally {
      btn.disabled = false; btn.textContent = "✨ Generate Weekly Plan";
    }
  });

  document.getElementById("gen-tomorrow-preview").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = "Thinking…";
    try {
      const res = await apiSend("/api/ai", "POST", { action: "tomorrow_preview" });
      document.getElementById("tomorrow-preview-text").textContent = res.preview;
    } catch (err) {
      toast("Could not build tomorrow's preview.", true);
    } finally {
      btn.disabled = false; btn.textContent = "🌙 Preview Tomorrow";
    }
  });
}

/* =========================================================
   ANALYTICS
========================================================= */
async function loadAnalytics() {
  try {
    const data = await apiGet("/api/analytics");
    const stats = [
      { label: "Study Streak", value: `${data.study_streak_days}d` },
      { label: "Avg. Attendance", value: `${data.average_attendance}%` },
      { label: "Tasks Completed", value: `${data.task_completion.completed}/${data.task_completion.total}` },
      { label: "Tracked Subjects", value: data.subjects_attendance.length },
    ];
    document.getElementById("analytics-stats").innerHTML = stats.map(s => `
      <div class="stat-card"><span class="stat-value">${s.value}</span><span class="stat-label">${s.label}</span></div>
    `).join("");

    drawBarChart("chart-study", data.study_hours_last_14_days.map(d => ({
      label: d.date.slice(5), value: d.minutes,
    })), "min");

    drawBarChart("chart-attendance", data.subjects_attendance.map(s => ({
      label: s.subject_name, value: s.attendance_percentage,
    })), "%");

    drawHorizontalProgress("chart-tasks", data.task_completion.completed, data.task_completion.total);
  } catch (e) {
    console.error(e);
    toast("Could not load analytics.", true);
  }
}

function drawBarChart(svgId, points, unit) {
  const svg = document.getElementById(svgId);
  if (!points || points.length === 0) {
    svg.innerHTML = `<text x="250" y="110" fill="#5D6280" font-size="13" text-anchor="middle">No data yet</text>`;
    return;
  }
  const W = 500, H = 220, padding = 30;
  const max = Math.max(...points.map(p => p.value), 1);
  const barW = (W - padding * 2) / points.length;

  let bars = "";
  points.forEach((p, i) => {
    const h = (p.value / max) * (H - 60);
    const x = padding + i * barW + barW * 0.15;
    const y = H - 30 - h;
    bars += `<rect x="${x}" y="${y}" width="${barW * 0.7}" height="${h}" rx="4" fill="url(#grad-${svgId})"></rect>`;
    bars += `<text x="${x + barW * 0.35}" y="${H - 12}" font-size="9" fill="#8B90AA" text-anchor="middle">${escapeHtml(String(p.label))}</text>`;
    bars += `<text x="${x + barW * 0.35}" y="${y - 6}" font-size="9" fill="#EDEFF7" text-anchor="middle">${Math.round(p.value)}${unit === "%" ? "%" : ""}</text>`;
  });

  svg.innerHTML = `
    <defs>
      <linearGradient id="grad-${svgId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#7C6FF0"/>
        <stop offset="100%" stop-color="#4ECDC4"/>
      </linearGradient>
    </defs>
    ${bars}`;
}

function drawHorizontalProgress(svgId, completed, total) {
  const svg = document.getElementById(svgId);
  const pct = total > 0 ? completed / total : 0;
  const W = 500, H = 60;
  svg.innerHTML = `
    <defs>
      <linearGradient id="grad-${svgId}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#7C6FF0"/>
        <stop offset="100%" stop-color="#4ECDC4"/>
      </linearGradient>
    </defs>
    <rect x="0" y="20" width="${W}" height="18" rx="9" fill="rgba(255,255,255,0.06)"></rect>
    <rect x="0" y="20" width="${W * pct}" height="18" rx="9" fill="url(#grad-${svgId})"></rect>
    <text x="0" y="12" font-size="12" fill="#8B90AA">${completed} of ${total} tasks completed (${Math.round(pct * 100)}%)</text>
  `;
}

/* =========================================================
   SETTINGS
========================================================= */
async function loadSettings() {
  try {
    const s = await apiGet("/api/settings");
    document.getElementById("settings-name").value = s.name || "";
    document.getElementById("settings-wakeup").value = s.wakeup_offset;
    document.getElementById("settings-leave").value = s.leave_offset;
    document.getElementById("settings-daily-goal").value = s.daily_goal_hours;
    document.getElementById("settings-weekly-goal").value = s.weekly_goal_hours;
    document.getElementById("settings-attendance-goal").value = s.attendance_goal;

    STATE.subjects = await apiGet("/api/subjects");
    renderSubjectsSettings();
    await loadAccountCard();
  } catch (e) {
    console.error(e);
    toast("Could not load settings.", true);
  }
}

async function loadAccountCard() {
  if (!CURRENT_USER) return;
  document.getElementById("account-role-line").textContent =
    CURRENT_USER.role === "parent"
      ? `Signed in as ${CURRENT_USER.name} · Parent account (read-only)`
      : `Signed in as ${CURRENT_USER.name} · Student account`;

  const inviteBlock = document.getElementById("invite-code-block");
  const parentBlock = document.getElementById("parent-link-block");

  if (CURRENT_USER.role === "student") {
    inviteBlock.style.display = "block";
    parentBlock.style.display = "none";
    try {
      const data = await apiGet("/api/student/invite-code");
      document.getElementById("invite-code-value").value = data.invite_code;
    } catch (e) { console.error(e); }
  } else {
    inviteBlock.style.display = "none";
    parentBlock.style.display = "block";
    await renderLinkedStudents();
  }
}

async function renderLinkedStudents() {
  const el = document.getElementById("linked-students-list");
  try {
    const students = await apiGet("/api/parent/students");
    if (students.length === 0) {
      el.innerHTML = `<div class="empty-state">No linked students yet.</div>`;
      return;
    }
    el.innerHTML = students.map(s => `
      <div class="list-row">
        <div class="list-row-text"><h4>${escapeHtml(s.name)}</h4><p>${escapeHtml(s.email || "")}</p></div>
      </div>`).join("");
  } catch (e) {
    el.innerHTML = `<div class="empty-state">Could not load linked students.</div>`;
  }
}

function setupAccountControls() {
  document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
      await apiSend("/api/auth/logout", "POST");
    } finally {
      window.location.href = "/login";
    }
  });

  const regenBtn = document.getElementById("regenerate-invite-code");
  if (regenBtn) {
    regenBtn.addEventListener("click", async () => {
      const data = await apiSend("/api/student/invite-code/regenerate", "POST");
      document.getElementById("invite-code-value").value = data.invite_code;
      toast("New invite code generated.");
    });
  }

  const linkBtn = document.getElementById("parent-link-btn");
  if (linkBtn) {
    linkBtn.addEventListener("click", async () => {
      const code = document.getElementById("parent-invite-input").value.trim();
      if (!code) return;
      try {
        await apiSend("/api/parent/link", "POST", { invite_code: code });
        document.getElementById("parent-invite-input").value = "";
        toast("Linked successfully.");
        await renderLinkedStudents();
      } catch (e) {
        toast(e.data && e.data.error === "invalid_code" ? "That invite code isn't valid." : "Could not link student.", true);
      }
    });
  }
}

function renderSubjectsSettings() {
  const el = document.getElementById("subjects-list");
  if (STATE.subjects.length === 0) {
    el.innerHTML = `<div class="empty-state">No subjects yet.</div>`;
    return;
  }
  el.innerHTML = STATE.subjects.map(s => `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-dot" style="background:${s.color}"></span>
        <div class="list-row-text"><h4>${escapeHtml(s.subject_name)}</h4><p>${s.instructor || ""} ${s.room ? "· " + s.room : ""}</p></div>
      </div>
      ${isParentViewing() ? "" : `<button data-id="${s.id}" class="delete-subject-btn" style="background:transparent;border:none;color:var(--danger);font-size:12px;">Remove</button>`}
    </div>`).join("");

  el.querySelectorAll(".delete-subject-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      await apiSend(`/api/subjects/${btn.dataset.id}`, "DELETE");
      loadSettings();
    });
  });
}

function setupSettingsForms() {
  document.getElementById("save-profile").addEventListener("click", async () => {
    await apiSend("/api/settings", "POST", { name: document.getElementById("settings-name").value });
    toast("Profile saved.");
    loadDashboard();
  });
  document.getElementById("save-alarms").addEventListener("click", async () => {
    await apiSend("/api/settings", "POST", {
      wakeup_offset: Number(document.getElementById("settings-wakeup").value),
      leave_offset: Number(document.getElementById("settings-leave").value),
    });
    toast("Alarm settings saved.");
  });
  document.getElementById("save-goals").addEventListener("click", async () => {
    await apiSend("/api/settings", "POST", {
      daily_goal_hours: Number(document.getElementById("settings-daily-goal").value),
      weekly_goal_hours: Number(document.getElementById("settings-weekly-goal").value),
      attendance_goal: Number(document.getElementById("settings-attendance-goal").value),
    });
    toast("Goals saved.");
  });
}

/* =========================================================
   DARK MODE
========================================================= */
function setupDarkMode() {
  const toggle = document.getElementById("dark-mode-toggle");
  const saved = localStorage_safe_get("studysync_theme");
  if (saved === "light") {
    document.body.classList.add("light-mode");
    toggle.checked = false;
  }
  toggle.addEventListener("change", () => {
    document.body.classList.toggle("light-mode", !toggle.checked);
    localStorage_safe_set("studysync_theme", toggle.checked ? "dark" : "light");
  });
}
// Note: this app runs standalone (not inside the Artifacts sandbox),
// so regular localStorage is fine here.
function localStorage_safe_get(key) { try { return localStorage.getItem(key); } catch { return null; } }
function localStorage_safe_set(key, val) { try { localStorage.setItem(key, val); } catch {} }

/* =========================================================
   SEARCH
========================================================= */
function setupSearch() {
  const input = document.getElementById("global-search");
  const results = document.getElementById("search-results");
  let debounceTimer;

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const q = input.value.trim();
    if (q.length < 2) { results.classList.remove("open"); return; }
    debounceTimer = setTimeout(async () => {
      try {
        const data = await apiGet(`/api/search?q=${encodeURIComponent(q)}`);
        if (data.length === 0) {
          results.innerHTML = `<div class="search-result-item">No matches found</div>`;
        } else {
          results.innerHTML = data.map(r => `
            <div class="search-result-item"><span>${escapeHtml(r.label)}</span><span class="kind">${r.kind}</span></div>
          `).join("");
        }
        results.classList.add("open");
      } catch (e) { console.error(e); }
    }, 250);
  });
  input.addEventListener("click", (e) => e.stopPropagation());
}

/* =========================================================
   GOOGLE SYNC (stub-aware)
========================================================= */
function setupGoogleSync() {
  document.getElementById("google-sync-btn").addEventListener("click", async () => {
    try {
      const res = await apiSend("/api/google-sync", "POST");
      toast(res.message || "Synced.");
    } catch (e) {
      toast(e.data?.message || "Google Sync isn't configured yet.", true);
    }
  });
}

/* =========================================================
   GOALS
========================================================= */
const GOAL_UNIT_HINTS = {
  daily: "Hours per day", weekly: "Hours per week", monthly: "Hours per month",
  semester: "Hours for the semester", attendance: "Target attendance percentage",
  gpa: "Target GPA (4.0 scale)",
};

async function loadGoals() {
  try {
    const goals = await apiGet("/api/goals");
    renderGoals(goals);
  } catch (e) {
    console.error(e);
    toast("Could not load goals.", true);
  }
}

function renderGoals(goals) {
  const el = document.getElementById("goals-list");
  if (!goals || goals.length === 0) {
    el.innerHTML = `<div class="empty-state">No goals yet — set one to start tracking progress.</div>`;
    return;
  }
  el.innerHTML = goals.map(goal => `
    <div class="card goal-card" data-id="${goal.id}">
      <div class="goal-card-head">
        <div>
          <h4>${escapeHtml(goal.title)}</h4>
          <p>${goal.goal_type} goal</p>
        </div>
        <span class="goal-status-pill goal-status-${goal.status}">${goal.status}</span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${goal.percent}%"></div></div>
      <div class="goal-progress-label">
        <span>${goal.current_value} / ${goal.target_value} ${goal.unit}</span>
        <span>${goal.percent}%</span>
      </div>
      ${isParentViewing() ? "" : `<button class="goal-delete-btn" data-action="delete-goal">Delete</button>`}
    </div>`).join("");

  if (!isParentViewing()) {
    el.querySelectorAll("[data-action='delete-goal']").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const id = e.target.closest(".goal-card").dataset.id;
        await apiSend(`/api/goals/${id}`, "DELETE");
        toast("Goal deleted.");
        loadGoals();
      });
    });
  }
}

function setupGoals() {
  const typeSelect = document.getElementById("goal-type");
  const hint = document.getElementById("goal-unit-hint");
  typeSelect.addEventListener("change", () => {
    hint.textContent = GOAL_UNIT_HINTS[typeSelect.value] || "";
  });
  hint.textContent = GOAL_UNIT_HINTS[typeSelect.value];

  document.getElementById("open-add-goal").addEventListener("click", () => {
    document.getElementById("goal-title").value = "";
    document.getElementById("goal-target").value = "";
    typeSelect.value = "daily";
    hint.textContent = GOAL_UNIT_HINTS.daily;
    openModal("modal-goal");
  });

  document.getElementById("save-goal-btn").addEventListener("click", async () => {
    const goalType = typeSelect.value;
    const target = Number(document.getElementById("goal-target").value);
    const title = document.getElementById("goal-title").value.trim() || `${goalType} goal`;
    if (!target || target <= 0) { toast("Enter a target value greater than 0.", true); return; }
    try {
      await apiSend("/api/goals", "POST", { goal_type: goalType, target_value: target, title });
      toast("Goal created.");
      closeModals();
      loadGoals();
    } catch (e) {
      toast("Could not create goal.", true);
    }
  });
}

/* =========================================================
   GRADES / GPA
========================================================= */
function populateSubjectSelects() {
  const options = STATE.subjects.map(s => `<option value="${s.id}">${escapeHtml(s.subject_name)}</option>`).join("");
  const empty = `<option value="">No subjects yet — add one in Settings</option>`;
  document.getElementById("grade-subject").innerHTML = STATE.subjects.length ? options : empty;
  document.getElementById("calc-subject").innerHTML = STATE.subjects.length ? options : empty;
}

async function loadGradesPage() {
  try {
    STATE.subjects = await apiGet("/api/subjects");
    populateSubjectSelects();

    const gpaData = await apiGet("/api/gpa");
    document.getElementById("gpa-stats").innerHTML = `
      <div class="stat-card"><span class="stat-value">${gpaData.overall_gpa}</span><span class="stat-label">Overall GPA</span></div>
      <div class="stat-card"><span class="stat-value">${gpaData.subjects.length}</span><span class="stat-label">Subjects Tracked</span></div>
      <div class="stat-card"><span class="stat-value">${gpaData.subjects.filter(s => s.grade_percent !== null).length}</span><span class="stat-label">With Grades Logged</span></div>
      <div class="stat-card"><span class="stat-value">${gpaData.subjects.filter(s => s.grade_percent !== null && s.grade_percent >= s.target_grade_percent).length}</span><span class="stat-label">Hitting Target</span></div>
    `;

    const subjEl = document.getElementById("gpa-subjects-list");
    if (gpaData.subjects.length === 0) {
      subjEl.innerHTML = `<div class="empty-state">Add subjects in Settings to start tracking grades.</div>`;
    } else {
      subjEl.innerHTML = gpaData.subjects.map(s => `
        <div class="list-row gpa-subject-row">
          <div class="list-row-main">
            <span class="letter-badge">${s.letter_grade || "—"}</span>
            <div class="list-row-text">
              <h4>${escapeHtml(s.subject_name)}</h4>
              <p>${s.credit_hours} credit hrs · target ${s.target_grade_percent}%</p>
            </div>
          </div>
          <div class="list-row-meta">${s.grade_percent !== null ? s.grade_percent + "%" : "No grades yet"}</div>
        </div>`).join("");
    }

    await loadGradeHistory();
  } catch (e) {
    console.error(e);
    toast("Could not load grades.", true);
  }
}

async function loadGradeHistory() {
  const el = document.getElementById("grades-history-list");
  try {
    const grades = await apiGet("/api/grades");
    if (grades.length === 0) {
      el.innerHTML = `<div class="empty-state">No grades logged yet.</div>`;
      return;
    }
    el.innerHTML = grades.map(gr => `
      <div class="list-row" data-id="${gr.id}">
        <div class="list-row-text">
          <h4>${escapeHtml(gr.title)} — ${escapeHtml(gr.subject_name || "")}</h4>
          <p>${gr.marks_obtained}/${gr.marks_total} · weight ${gr.weight}</p>
        </div>
        <div class="list-row-meta">${Math.round((gr.marks_obtained / gr.marks_total) * 1000) / 10}%</div>
        ${isParentViewing() ? "" : `<button data-action="delete-grade" style="background:transparent;border:none;color:var(--danger);font-size:12px;margin-left:10px;">Delete</button>`}
      </div>`).join("");

    if (!isParentViewing()) {
      el.querySelectorAll("[data-action='delete-grade']").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          const id = e.target.closest(".list-row").dataset.id;
          await apiSend(`/api/grades/${id}`, "DELETE");
          toast("Grade deleted.");
          loadGradesPage();
        });
      });
    }
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty-state">Could not load grade history.</div>`;
  }
}

function setupGradesPage() {
  document.getElementById("save-grade-btn").addEventListener("click", async () => {
    const subjectId = document.getElementById("grade-subject").value;
    const title = document.getElementById("grade-title").value.trim() || "Assessment";
    const obtained = Number(document.getElementById("grade-obtained").value);
    const total = Number(document.getElementById("grade-total").value);
    const weight = Number(document.getElementById("grade-weight").value) || 1;
    if (!subjectId) { toast("Add a subject first (Settings tab).", true); return; }
    if (!total || total <= 0) { toast("Marks total must be greater than 0.", true); return; }
    try {
      await apiSend("/api/grades", "POST", {
        subject_id: Number(subjectId), title, marks_obtained: obtained, marks_total: total, weight,
      });
      toast("Grade saved.");
      document.getElementById("grade-title").value = "";
      document.getElementById("grade-obtained").value = "";
      document.getElementById("grade-total").value = "";
      loadGradesPage();
    } catch (e) {
      toast("Could not save grade.", true);
    }
  });

  document.getElementById("run-gpa-calc").addEventListener("click", async () => {
    const subjectId = document.getElementById("calc-subject").value;
    const target = Number(document.getElementById("calc-target").value) || 90;
    const remainingWeight = Number(document.getElementById("calc-remaining-weight").value) || 1;
    const out = document.getElementById("gpa-calc-output");
    if (!subjectId) { toast("Add a subject first (Settings tab).", true); return; }
    try {
      const res = await apiSend("/api/gpa/calculator", "POST", {
        subject_id: Number(subjectId), target_grade_percent: target, remaining_weight: remainingWeight,
      });
      const current = res.current_grade_percent !== null ? `${res.current_grade_percent}%` : "no grades yet";
      let line = `Current average: ${current}. `;
      if (res.required_average_percent === null) {
        line += "Add remaining weight to calculate.";
      } else if (res.required_average_percent <= 0) {
        line += `Target already secured — ${res.message || ""}`;
      } else if (res.required_average_percent > 100) {
        line += `You'd need ${res.required_average_percent}% on what's left — ${res.message || "not reachable."}`;
      } else {
        line += `You need to average ${res.required_average_percent}% on the remaining work to hit ${target}%.`;
      }
      out.textContent = line;
    } catch (e) {
      toast("Could not run the calculator.", true);
    }
  });
}

/* =========================================================
   COMMUNITY / LEADERBOARD
========================================================= */
async function loadCommunity() {
  try {
    const status = await apiGet("/api/community/status");
    const toggle = document.getElementById("community-optin-toggle");
    const label = document.getElementById("community-optin-label");
    const nameBlock = document.getElementById("community-display-name-block");
    toggle.checked = status.opted_in;
    label.textContent = status.opted_in ? "You're on the leaderboard" : "You are not on the leaderboard";
    document.getElementById("community-display-name").value = status.display_name || "";
    nameBlock.style.display = status.opted_in ? "block" : "none";

    if (CURRENT_USER.role !== "student") {
      document.getElementById("community-optin-card").style.display = "none";
    }

    await loadLeaderboard();
  } catch (e) {
    console.error(e);
    toast("Could not load community data.", true);
  }
}

async function loadLeaderboard() {
  const el = document.getElementById("leaderboard-list");
  const metric = document.getElementById("leaderboard-metric").value;
  try {
    const res = await apiGet(`/api/community/leaderboard?metric=${metric}`);
    if (res.leaderboard.length === 0) {
      el.innerHTML = `<div class="empty-state">Nobody has joined the leaderboard yet — be the first!</div>`;
      return;
    }
    const metricLabel = { weekly_minutes: "min this week", study_streak_days: "day streak", tasks_completed: "tasks done" }[metric];
    const metricKey = metric;
    el.innerHTML = res.leaderboard.map(row => `
      <div class="list-row leaderboard-row ${row.is_you ? "is-you" : ""}">
        <span class="leaderboard-rank">#${row.rank}</span>
        <div class="list-row-text" style="flex:1;">
          <h4>${escapeHtml(row.display_name)}${row.is_you ? " (you)" : ""}</h4>
        </div>
        <div class="list-row-meta">${row[metricKey]} ${metricLabel}</div>
      </div>`).join("");
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty-state">Could not load the leaderboard.</div>`;
  }
}

function setupCommunity() {
  document.getElementById("community-optin-toggle").addEventListener("change", async (e) => {
    const opted = e.target.checked;
    const displayName = document.getElementById("community-display-name").value.trim() || CURRENT_USER.name;
    try {
      await apiSend("/api/community/opt-in", "POST", { opted_in: opted, display_name: displayName });
      document.getElementById("community-display-name-block").style.display = opted ? "block" : "none";
      document.getElementById("community-optin-label").textContent = opted ? "You're on the leaderboard" : "You are not on the leaderboard";
      toast(opted ? "You've joined the leaderboard." : "You've left the leaderboard.");
      loadLeaderboard();
    } catch (err) {
      e.target.checked = !opted;
      toast(err.data?.message || "Could not update leaderboard participation.", true);
    }
  });

  document.getElementById("community-save-name").addEventListener("click", async () => {
    const displayName = document.getElementById("community-display-name").value.trim() || CURRENT_USER.name;
    try {
      await apiSend("/api/community/opt-in", "POST", { opted_in: true, display_name: displayName });
      toast("Display name updated.");
      loadLeaderboard();
    } catch (e) {
      toast("Could not update display name.", true);
    }
  });

  document.getElementById("leaderboard-metric").addEventListener("change", loadLeaderboard);
}

/* =========================================================
   MODALS
========================================================= */
function openModal(id) {
  document.getElementById("modal-overlay").classList.add("open");
  document.querySelectorAll(".modal").forEach(m => m.classList.remove("open"));
  document.getElementById(id).classList.add("open");
}
function closeModals() {
  document.getElementById("modal-overlay").classList.remove("open");
}

function openTaskModal(task) {
  STATE.editingTaskId = task ? task.id : null;
  document.getElementById("modal-task").querySelector(".modal-title").textContent = task ? "Edit Task" : "New Task";
  document.getElementById("task-title").value = task ? task.title : "";
  document.getElementById("task-subject").value = task ? (task.subject || "") : "";
  document.getElementById("task-type").value = task ? task.type : "Assignment";
  document.getElementById("task-due-date").value = task ? (task.due_date || "") : "";
  document.getElementById("task-due-time").value = task ? (task.due_time || "") : "";
  document.getElementById("task-priority").value = task ? task.priority : "Medium";
  document.getElementById("task-hours").value = task ? task.estimated_hours : 1;
  document.getElementById("task-notes").value = task ? (task.notes || "") : "";
  openModal("modal-task");
}

function openClassModal(entry) {
  STATE.editingClassId = entry ? entry.id : null;
  document.getElementById("modal-class").querySelector(".modal-title").textContent = entry ? "Edit Entry" : "New Timetable Entry";
  document.getElementById("class-title").value = entry ? entry.title : "";
  document.getElementById("class-type").value = entry ? entry.type : "Class";
  document.getElementById("class-day").value = entry ? entry.day : "Monday";
  document.getElementById("class-start").value = entry ? entry.start_time : "";
  document.getElementById("class-end").value = entry ? entry.end_time : "";
  document.getElementById("class-instructor").value = entry ? (entry.instructor || "") : "";
  document.getElementById("class-room").value = entry ? (entry.room || "") : "";
  document.getElementById("class-conflict-warning").style.display = "none";
  openModal("modal-class");
}

function setupModals() {
  document.querySelectorAll("[data-close-modal]").forEach(btn => btn.addEventListener("click", closeModals));
  document.getElementById("modal-overlay").addEventListener("click", (e) => {
    if (e.target.id === "modal-overlay") closeModals();
  });

  document.getElementById("open-add-task").addEventListener("click", () => openTaskModal(null));
  document.getElementById("open-add-class").addEventListener("click", () => openClassModal(null));
  document.getElementById("open-add-subject").addEventListener("click", () => openModal("modal-subject"));

  document.getElementById("save-task-btn").addEventListener("click", async () => {
    const payload = {
      title: document.getElementById("task-title").value.trim(),
      subject: document.getElementById("task-subject").value.trim(),
      type: document.getElementById("task-type").value,
      due_date: document.getElementById("task-due-date").value,
      due_time: document.getElementById("task-due-time").value,
      priority: document.getElementById("task-priority").value,
      estimated_hours: Number(document.getElementById("task-hours").value) || 1,
      notes: document.getElementById("task-notes").value.trim(),
    };
    if (!payload.title) { toast("Give the task a title.", true); return; }
    try {
      if (STATE.editingTaskId) {
        await apiSend(`/api/tasks/${STATE.editingTaskId}`, "PUT", payload);
        toast("Task updated.");
      } else {
        await apiSend("/api/tasks", "POST", payload);
        toast("Task added.");
      }
      closeModals();
      loadTasks();
      loadDashboard();
    } catch (e) { toast("Could not save task.", true); }
  });

  document.getElementById("save-class-btn").addEventListener("click", async () => {
    const payload = {
      title: document.getElementById("class-title").value.trim(),
      type: document.getElementById("class-type").value,
      day: document.getElementById("class-day").value,
      start_time: document.getElementById("class-start").value,
      end_time: document.getElementById("class-end").value,
    };
    if (!payload.title || !payload.start_time || !payload.end_time) {
      toast("Fill in title, start, and end time.", true); return;
    }
    try {
      if (STATE.editingClassId) {
        await apiSend(`/api/timetable/${STATE.editingClassId}`, "PUT", payload);
      } else {
        await apiSend("/api/timetable", "POST", payload);
      }
      toast("Timetable updated.");
      closeModals();
      loadTimetable();
      loadDashboard();
    } catch (e) {
      if (e.status === 409) {
        const warn = document.getElementById("class-conflict-warning");
        warn.textContent = `Conflicts with: ${e.data.conflicts.map(c => c.title).join(", ")}. Click Save again to add anyway.`;
        warn.style.display = "block";
        payload.force = true;
        document.getElementById("save-class-btn").onclick = async () => {
          if (STATE.editingClassId) await apiSend(`/api/timetable/${STATE.editingClassId}`, "PUT", payload);
          else await apiSend("/api/timetable", "POST", payload);
          closeModals(); loadTimetable(); loadDashboard();
        };
      } else {
        toast("Could not save timetable entry.", true);
      }
    }
  });

  document.getElementById("save-subject-btn").addEventListener("click", async () => {
    const payload = {
      subject_name: document.getElementById("subject-name").value.trim(),
      instructor: document.getElementById("subject-instructor").value.trim(),
      room: document.getElementById("subject-room").value.trim(),
      color: document.getElementById("subject-color").value,
      credit_hours: Number(document.getElementById("subject-credits").value) || 3,
      target_grade_percent: Number(document.getElementById("subject-target-grade").value) || 90,
    };
    if (!payload.subject_name) { toast("Give the subject a name.", true); return; }
    await apiSend("/api/subjects", "POST", payload);
    toast("Subject added.");
    closeModals();
    loadSettings();
  });
}

/* =========================================================
   QUICK ACTIONS (Dashboard)
========================================================= */
function setupQuickActions() {
  document.querySelectorAll("[data-quick]").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.quick;
      if (action === "add-task") openTaskModal(null);
      if (action === "add-class") openClassModal(null);
      if (action === "daily-plan") {
        document.querySelector('.nav-item[data-section="planner"]').click();
        setTimeout(() => document.getElementById("gen-daily-plan").click(), 300);
      }
      if (action === "tomorrow-preview") {
        document.querySelector('.nav-item[data-section="planner"]').click();
        setTimeout(() => document.getElementById("gen-tomorrow-preview").click(), 300);
      }
    });
  });

  document.getElementById("task-filter").addEventListener("change", renderTasks);
}

/* =========================================================
   UTILS
========================================================= */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

/* =========================================================
   INIT
========================================================= */
document.addEventListener("DOMContentLoaded", async () => {
  await refreshCsrfToken();
  try {
    const me = await fetch("/api/auth/me", { credentials: "include" }).then(r => r.json());
    if (!me.user) { window.location.href = "/login"; return; }
    CURRENT_USER = me.user;
    document.getElementById("avatar-initial").textContent = (CURRENT_USER.name || "S").charAt(0).toUpperCase();
    document.getElementById("avatar-initial").title = `${CURRENT_USER.name} (${CURRENT_USER.role})`;
  } catch (e) {
    window.location.href = "/login";
    return;
  }

  setupNavigation();
  setupNotifications();
  setupSearch();
  setupModals();
  setupPlanner();
  setupSettingsForms();
  setupAccountControls();
  setupDarkMode();
  setupQuickActions();
  setupGoogleSync();
  setupGoals();
  setupGradesPage();
  setupCommunity();
  await setupParentMode();

  tickClock();
  setInterval(tickClock, 30000);

  loadDashboard();
  window.addEventListener("resize", () => {
    if (document.getElementById("page-timetable").classList.contains("active")) renderTimetableGrid();
  });
});
