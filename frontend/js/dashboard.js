/**
 * dashboard.js — Stats, charts, overdue alerts, activity feed
 */

requireAuth();

const currentUser = getCurrentUser();
let dashData = null;

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  initNavUser();
  setWelcomeGreeting();
  loadDashboard();
});

function initNavUser() {
  const name   = currentUser?.full_name || currentUser?.email || "User";
  const initEl = document.getElementById("nav-avatar");
  const nameEl = document.getElementById("nav-name");
  if (initEl) initEl.textContent = getInitials(name);
  if (nameEl) nameEl.textContent = name.split(" ")[0];
}

function setWelcomeGreeting() {
  const hour  = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const name  = currentUser?.full_name?.split(" ")[0] || "there";
  const el    = document.getElementById("welcome-title");
  if (el) el.textContent = `${greet}, ${name} 👋`;
}

async function refreshDashboard() {
  showToast("Refreshing…", "info", 1200);
  await loadDashboard();
}

// ── Load All Dashboard Data ────────────────────────────────────────────────
async function loadDashboard() {
  try {
    const data = await apiGet("/dashboard/stats");
    dashData   = data;

    renderStatCards(data.project_stats, data.task_stats);
    renderOverdueBanner(data.task_stats.overdue);
    renderDonutChart(data.task_stats);
    renderProjectProgress(data.project_breakdown);
    renderMyTasks(data.my_tasks);
    renderRecentActivity(data.recent_activity);
    renderOverdueTable(data.overdue_tasks);

    const sub = document.getElementById("welcome-sub");
    if (sub) {
      sub.textContent =
        `${data.project_stats.total} project${data.project_stats.total !== 1 ? "s" : ""} · ` +
        `${data.task_stats.total} task${data.task_stats.total !== 1 ? "s" : ""} · ` +
        `${data.task_stats.assigned_to_me} assigned to you`;
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ── Stat Cards ──────────────────────────────────────────────────────────────
function renderStatCards(ps, ts) {
  const cards = [
    { icon: "📁", label: "Total Projects",    value: ps.total,          color: "#6366f1" },
    { icon: "📋", label: "Total Tasks",       value: ts.total,          color: "#2563eb" },
    { icon: "🔵", label: "In Progress",       value: ts.in_progress,    color: "#2563eb" },
    { icon: "✅", label: "Completed Tasks",   value: ts.done,           color: "#22c55e" },
    { icon: "👤", label: "Assigned to Me",    value: ts.assigned_to_me, color: "#8b5cf6" },
    { icon: "⚠️", label: "Overdue",           value: ts.overdue,        color: ts.overdue > 0 ? "#ef4444" : "#22c55e" },
  ];

  document.getElementById("stat-grid").innerHTML = cards.map(c => `
    <div class="stat-card" style="border-left:3px solid ${c.color}">
      <div class="stat-icon">${c.icon}</div>
      <div class="stat-value" style="color:${c.color}">${c.value}</div>
      <div class="stat-label">${c.label}</div>
    </div>`).join("");
}

// ── Overdue Banner ──────────────────────────────────────────────────────────
function renderOverdueBanner(count) {
  const banner = document.getElementById("overdue-banner");
  const text   = document.getElementById("overdue-banner-text");
  if (count > 0) {
    banner.style.display  = "flex";
    text.textContent = `${count} task${count !== 1 ? "s are" : " is"} overdue`;
  } else {
    banner.style.display  = "none";
  }
}

// ── Donut Chart (Canvas) ────────────────────────────────────────────────────
function renderDonutChart(ts) {
  const canvas = document.getElementById("donut-canvas");
  if (!canvas) return;

  const segments = [
    { label: "To Do",       value: ts.todo,        color: "#94a3b8" },
    { label: "In Progress", value: ts.in_progress,  color: "#3b82f6" },
    { label: "Review",      value: ts.review,       color: "#f59e0b" },
    { label: "Done",        value: ts.done,         color: "#22c55e" },
  ].filter(s => s.value > 0);

  const total = segments.reduce((a, s) => a + s.value, 0);

  if (total === 0) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 110, 110);
    ctx.beginPath();
    ctx.arc(55, 55, 45, 0, 2 * Math.PI);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth   = 18;
    ctx.stroke();
    document.getElementById("donut-legend").innerHTML =
      `<p class="text-muted" style="font-size:.82rem">No tasks yet</p>`;
    return;
  }

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 110, 110);

  let startAngle = -Math.PI / 2;
  segments.forEach(seg => {
    const slice = (seg.value / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(55, 55);
    ctx.arc(55, 55, 50, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = seg.color;
    ctx.fill();
    startAngle += slice;
  });

  // Donut hole
  ctx.beginPath();
  ctx.arc(55, 55, 32, 0, 2 * Math.PI);
  ctx.fillStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--card").trim() || "#ffffff";
  ctx.fill();

  // Center text
  ctx.fillStyle = "#1e293b";
  ctx.font      = "bold 18px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(total, 55, 55);

  // Legend
  document.getElementById("donut-legend").innerHTML = segments.map(s => `
    <div class="legend-item">
      <div class="legend-dot" style="background:${s.color}"></div>
      <span style="color:var(--text-muted)">${s.label}</span>
      <span style="font-weight:700;margin-left:auto;padding-left:.5rem">${s.value}</span>
    </div>`).join("");
}

// ── Project Progress Bars ───────────────────────────────────────────────────
function renderProjectProgress(projects) {
  const el = document.getElementById("project-progress-list");
  if (!projects || !projects.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:1.5rem 0">
        <div class="empty-icon" style="font-size:2rem">📁</div>
        <h3 style="font-size:.95rem">No projects yet</h3>
        <a href="/projects.html" style="color:var(--primary);font-size:.85rem">
          Create your first project →
        </a>
      </div>`;
    return;
  }

  el.innerHTML = projects.slice(0, 6).map(p => {
    const barColor = p.progress === 100 ? "#22c55e"
                   : p.overdue  > 0     ? "#ef4444"
                   : "#6366f1";
    return `
      <div class="progress-row">
        <a href="/tasks.html?project_id=${p.id}"
           class="progress-label" style="text-decoration:none;color:inherit"
           title="${escHtml(p.name)}">
          ${escHtml(p.name)}
          ${p.overdue > 0
            ? `<span class="badge badge-overdue" style="margin-left:.4rem;font-size:.65rem">
                ${p.overdue} overdue
               </span>`
            : ""}
        </a>
        <div class="progress-bar-wrap">
          <div class="progress-fill"
               style="width:${p.progress}%;background:${barColor}"></div>
        </div>
        <span class="progress-pct">${p.progress}%</span>
      </div>`;
  }).join("");
}

// ── My Assigned Tasks ───────────────────────────────────────────────────────
function renderMyTasks(tasks) {
  const el = document.getElementById("my-tasks-list");

  if (!tasks || !tasks.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:1.5rem 0">
        <div class="empty-icon" style="font-size:2rem">🎉</div>
        <h3 style="font-size:.95rem">All clear!</h3>
        <p style="font-size:.82rem">No tasks assigned to you.</p>
      </div>`;
    return;
  }

  const priorityColors = {
    urgent: "#ef4444", high: "#f59e0b", medium: "#6366f1", low: "#64748b"
  };

  el.innerHTML = tasks.map(t => {
    const overdueBadge = t.is_overdue
      ? `<span class="badge badge-overdue" style="font-size:.65rem">Overdue</span>` : "";

    const dueText = t.due_date
      ? `<span class="text-muted" style="font-size:.75rem">
           ${t.is_overdue ? "⚠️ " : "📅 "}${formatDate(t.due_date)}
         </span>` : "";

    return `
      <div class="activity-item"
           style="cursor:pointer"
           onclick="window.location.href='/tasks.html?project_id=${t.project_id}'">
        <div class="activity-dot"
             style="background:${priorityColors[t.priority] || "#64748b"}"></div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:.4rem;flex-wrap:wrap">
            <span style="font-size:.875rem;font-weight:600;
                         white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              ${escHtml(t.title)}
            </span>
            <span class="badge badge-${t.status}" style="font-size:.65rem">
              ${t.status.replace("_"," ")}
            </span>
            ${overdueBadge}
          </div>
          <div style="display:flex;gap:.75rem;margin-top:.2rem;flex-wrap:wrap">
            <span class="text-muted" style="font-size:.75rem">
              📁 ${escHtml(t.project_name)}
            </span>
            ${dueText}
          </div>
        </div>
      </div>`;
  }).join("");
}

// ── Recent Activity ─────────────────────────────────────────────────────────
function renderRecentActivity(tasks) {
  const el = document.getElementById("recent-activity-list");

  if (!tasks || !tasks.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:1.5rem 0">
        <div class="empty-icon" style="font-size:2rem">📭</div>
        <h3 style="font-size:.95rem">No recent activity</h3>
      </div>`;
    return;
  }

  const statusColors = {
    todo: "#94a3b8", in_progress: "#3b82f6", review: "#f59e0b", done: "#22c55e"
  };

  el.innerHTML = tasks.map(t => {
    const timeAgo = getTimeAgo(t.updated_at);
    return `
      <div class="activity-item">
        <div class="activity-dot"
             style="background:${statusColors[t.status] || "#94a3b8"}"></div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:.4rem;flex-wrap:wrap">
            <span style="font-size:.875rem;font-weight:500;
                         white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1">
              ${escHtml(t.title)}
            </span>
            <span class="badge badge-${t.status}" style="font-size:.65rem;flex-shrink:0">
              ${t.status.replace("_"," ")}
            </span>
          </div>
          <div style="display:flex;gap:.75rem;margin-top:.15rem">
            <span class="text-muted" style="font-size:.75rem">
              📁 ${escHtml(t.project_name)}
            </span>
            <span class="text-muted" style="font-size:.75rem">${timeAgo}</span>
          </div>
        </div>
      </div>`;
  }).join("");
}

// ── Overdue Tasks Table ─────────────────────────────────────────────────────
function renderOverdueTable(tasks) {
  const el = document.getElementById("overdue-list");

  if (!tasks || !tasks.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:2rem 0">
        <div class="empty-icon" style="font-size:2.5rem">🎉</div>
        <h3>No overdue tasks!</h3>
        <p style="font-size:.875rem">Everything is on track.</p>
      </div>`;
    return;
  }

  el.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Task</th>
            <th>Project</th>
            <th>Assignee</th>
            <th>Priority</th>
            <th>Due Date</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${tasks.map(t => `
            <tr>
              <td>
                <span style="font-weight:600;font-size:.875rem">${escHtml(t.title)}</span>
                <br/>
                <span class="badge badge-${t.status}" style="font-size:.65rem;margin-top:.2rem">
                  ${t.status.replace("_"," ")}
                </span>
              </td>
              <td>
                <a href="/tasks.html?project_id=${t.project_id}"
                   style="color:var(--primary);text-decoration:none;font-size:.875rem">
                  ${escHtml(t.project_name)}
                </a>
              </td>
              <td class="text-muted" style="font-size:.875rem">
                ${escHtml(t.assignee_name || "Unassigned")}
              </td>
              <td>
                <span class="badge badge-${t.priority}">${t.priority}</span>
              </td>
              <td class="text-danger" style="font-weight:600;font-size:.875rem">
                ${formatDate(t.due_date)}
              </td>
              <td>
                <a href="/tasks.html?project_id=${t.project_id}"
                   class="btn-secondary"
                   style="font-size:.78rem;padding:.3rem .65rem;text-decoration:none">
                  Open →
                </a>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

// ── Auth ───────────────────────────────────────────────────────────────────
async function handleLogout() {
  try { await apiPost("/auth/logout", {}); } catch { /* ignore */ }
  clearAuth();
}

// ── Time Ago helper ─────────────────────────────────────────────────────────
function getTimeAgo(isoString) {
  if (!isoString) return "";
  try {
    const diff = Date.now() - new Date(isoString).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1)   return "just now";
    if (mins < 60)  return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs  < 24)  return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7)   return `${days}d ago`;
    return formatDate(isoString);
  } catch {
    return "";
  }
}

function escHtml(str = "") {
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}