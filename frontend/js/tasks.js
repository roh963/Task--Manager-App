/**
 * tasks.js — Task CRUD, Kanban board, filters, assignment
 */

requireAuth();

// ── State ──────────────────────────────────────────────────────────────────
let allTasks         = [];
let projectMembers   = [];
let editingTaskId    = null;
let viewingTaskId    = null;
const currentUser    = getCurrentUser();

// Read project_id from URL query string (from projects page links)
const urlParams  = new URLSearchParams(window.location.search);
const projectId  = urlParams.get("project_id");   // null if "My Tasks" view

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  initNavUser();
  await loadTasks();

  // Hide "New Task" button if viewing "My Tasks" (no project context)
  if (!projectId) {
    document.getElementById("new-task-btn").style.display = "none";
  } else {
    await loadProjectMembers();
  }
});

function initNavUser() {
  const name   = currentUser?.full_name || currentUser?.email || "User";
  const initEl = document.getElementById("nav-avatar");
  const nameEl = document.getElementById("nav-name");
  if (initEl) initEl.textContent = getInitials(name);
  if (nameEl) nameEl.textContent = name.split(" ")[0];
}

// ── Load Tasks ──────────────────────────────────────────────────────────────
async function loadTasks() {
  try {
    let data;
    if (projectId) {
      data = await apiGet(`/tasks/project/${projectId}`);
      // Update page title with project name
      try {
        const proj = await apiGet(`/projects/${projectId}`);
        document.getElementById("page-title").textContent =
          proj.project?.name || "Project Tasks";
        document.title = `${proj.project?.name || "Tasks"} — TaskFlow`;
      } catch { /* ignore */ }
    } else {
      // "My Tasks" view — assigned to me across all projects
      data = await apiGet("/tasks/my/assigned");
      document.getElementById("page-title").textContent = "My Assigned Tasks";
    }

    allTasks = data.tasks || [];
    const sub = document.getElementById("page-subtitle");
    if (sub) sub.textContent = `${allTasks.length} task${allTasks.length !== 1 ? "s" : ""}`;

    renderKanban(allTasks);
  } catch (err) {
    showToast(err.message, "error");
    document.getElementById("kanban-board").innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">⚠️</div>
        <h3>Failed to load tasks</h3>
        <p>${err.message}</p>
      </div>`;
  }
}

async function loadProjectMembers() {
  if (!projectId) return;
  try {
    const data = await apiGet(`/projects/${projectId}/members`);
    projectMembers = data.members || [];
    populateAssigneeDropdown();
  } catch { /* non-critical */ }
}

function populateAssigneeDropdown() {
  const sel = document.getElementById("tm-assignee");
  sel.innerHTML = `<option value="">Unassigned</option>`;
  projectMembers.forEach(m => {
    const opt = document.createElement("option");
    opt.value       = m.user_id;
    opt.textContent = m.full_name + (m.user_id === currentUser?.id ? " (me)" : "");
    sel.appendChild(opt);
  });
}

// ── Kanban Board ─────────────────────────────────────────────────────────────
const COLUMNS = [
  { key: "todo",        label: "📋 To Do",      color: "#64748b" },
  { key: "in_progress", label: "🔵 In Progress", color: "#2563eb" },
  { key: "review",      label: "🟡 Review",      color: "#92400e" },
  { key: "done",        label: "✅ Done",         color: "#166534" },
];

function renderKanban(tasks) {
  const board = document.getElementById("kanban-board");

  if (!tasks.length) {
    board.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">📋</div>
        <h3>No tasks yet</h3>
        <p>${projectId ? "Create the first task for this project." : "No tasks assigned to you."}</p>
      </div>`;
    return;
  }

  board.innerHTML = COLUMNS.map(col => {
    const colTasks = tasks.filter(t => t.status === col.key);
    return `
      <div style="background:var(--bg);border-radius:10px;padding:1rem;min-height:200px">
        <div style="display:flex;justify-content:space-between;align-items:center;
                    margin-bottom:.85rem">
          <span style="font-weight:700;font-size:.9rem;color:${col.color}">${col.label}</span>
          <span style="background:${col.color}20;color:${col.color};
                       border-radius:99px;padding:.1rem .55rem;font-size:.75rem;font-weight:700">
            ${colTasks.length}
          </span>
        </div>
        <div style="display:flex;flex-direction:column;gap:.75rem">
          ${colTasks.length
            ? colTasks.map(t => renderTaskCard(t)).join("")
            : `<p style="color:var(--text-muted);font-size:.8rem;text-align:center;
                          padding:1rem 0">No tasks</p>`
          }
        </div>
      </div>`;
  }).join("");
}

function renderTaskCard(task) {
  const overdue = isOverdue(task.due_date) && task.status !== "done";
  const priorityColors = {
    urgent: "#ef4444", high: "#f59e0b", medium: "#2563eb", low: "#64748b"
  };
  const pColor = priorityColors[task.priority] || "#64748b";

  const dueLine = task.due_date
    ? `<span class="${overdue ? "text-danger" : "text-muted"}" style="font-size:.75rem">
         ${overdue ? "⚠️ " : "📅 "}${formatDate(task.due_date)}
       </span>`
    : "";

  const assigneeLine = task.assignee
    ? `<span style="font-size:.75rem;color:var(--text-muted)">
         👤 ${escHtml(task.assignee.full_name)}
       </span>`
    : `<span style="font-size:.75rem;color:var(--text-muted)">👤 Unassigned</span>`;

  const projectLine = task.project_name
    ? `<span style="font-size:.72rem;color:var(--text-muted)">📁 ${escHtml(task.project_name)}</span>`
    : "";

  return `
    <div class="card" style="padding:1rem;cursor:pointer;border-left:3px solid ${pColor}"
         onclick="openDetailModal('${task.id}')">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;
                  gap:.5rem;margin-bottom:.5rem">
        <span style="font-size:.88rem;font-weight:600;line-height:1.35">
          ${escHtml(task.title)}
        </span>
        <span class="badge badge-${task.priority}" style="white-space:nowrap;flex-shrink:0">
          ${task.priority}
        </span>
      </div>
      <div style="display:flex;flex-direction:column;gap:.3rem">
        ${assigneeLine}
        ${dueLine}
        ${projectLine}
      </div>
    </div>`;
}

// ── Filters ──────────────────────────────────────────────────────────────────
function applyFilters() {
  const statusVal   = document.getElementById("filter-status").value;
  const priorityVal = document.getElementById("filter-priority").value;

  let filtered = allTasks;
  if (statusVal)   filtered = filtered.filter(t => t.status   === statusVal);
  if (priorityVal) filtered = filtered.filter(t => t.priority === priorityVal);

  renderKanban(filtered);

  const sub = document.getElementById("page-subtitle");
  if (sub) sub.textContent = `${filtered.length} of ${allTasks.length} tasks`;
}

function clearFilters() {
  document.getElementById("filter-status").value   = "";
  document.getElementById("filter-priority").value = "";
  renderKanban(allTasks);
  const sub = document.getElementById("page-subtitle");
  if (sub) sub.textContent = `${allTasks.length} task${allTasks.length !== 1 ? "s" : ""}`;
}

// ── Create / Edit Task Modal ──────────────────────────────────────────────────
function openCreateTaskModal() {
  editingTaskId = null;
  document.getElementById("task-modal-title").textContent = "New Task";
  document.getElementById("tm-submit-btn").querySelector(".btn-text").textContent = "Create Task";
  document.getElementById("tm-title").value    = "";
  document.getElementById("tm-desc").value     = "";
  document.getElementById("tm-status").value   = "todo";
  document.getElementById("tm-priority").value = "medium";
  document.getElementById("tm-assignee").value = "";
  document.getElementById("tm-due").value      = "";
  hideFormError("tm-error");
  document.getElementById("task-modal").classList.add("open");
  setTimeout(() => document.getElementById("tm-title").focus(), 100);
}

function openEditTaskModal(task) {
  editingTaskId = task.id;
  document.getElementById("task-modal-title").textContent = "Edit Task";
  document.getElementById("tm-submit-btn").querySelector(".btn-text").textContent = "Save Changes";
  document.getElementById("tm-title").value    = task.title;
  document.getElementById("tm-desc").value     = task.description || "";
  document.getElementById("tm-status").value   = task.status;
  document.getElementById("tm-priority").value = task.priority;
  document.getElementById("tm-assignee").value = task.assignee_id || "";
  document.getElementById("tm-due").value      =
    task.due_date ? task.due_date.split("T")[0] : "";
  hideFormError("tm-error");

  // Close detail modal first
  closeDetailModal();
  document.getElementById("task-modal").classList.add("open");
  setTimeout(() => document.getElementById("tm-title").focus(), 100);
}

function closeTaskModal() {
  document.getElementById("task-modal").classList.remove("open");
  editingTaskId = null;
}

async function submitTaskForm() {
  hideFormError("tm-error");
  const title = document.getElementById("tm-title").value.trim();
  const titleErr = document.getElementById("tm-title-err");
  titleErr.textContent = "";

  if (!title) {
    titleErr.textContent = "Task title is required.";
    return;
  }

  const dueVal = document.getElementById("tm-due").value;
  const payload = {
    title,
    description:  document.getElementById("tm-desc").value.trim() || null,
    status:       document.getElementById("tm-status").value,
    priority:     document.getElementById("tm-priority").value,
    assignee_id:  document.getElementById("tm-assignee").value || null,
    due_date:     dueVal ? new Date(dueVal).toISOString() : null,
  };

  const btn = document.getElementById("tm-submit-btn");
  setButtonLoading(btn, true);

  try {
    if (editingTaskId) {
      const data = await apiPatch(`/tasks/${editingTaskId}`, payload);
      showToast(data.message || "Task updated!", "success");
    } else {
      if (!projectId) {
        showFormError("tm-error", "Cannot create task without a project context.");
        return;
      }
      const data = await apiPost(`/tasks/project/${projectId}`, payload);
      showToast(data.message || "Task created!", "success");
    }

    closeTaskModal();
    await loadTasks();
  } catch (err) {
    showFormError("tm-error", err.message);
  } finally {
    setButtonLoading(btn, false);
  }
}

// ── Task Detail Modal ──────────────────────────────────────────────────────────
async function openDetailModal(taskId) {
  viewingTaskId = taskId;
  document.getElementById("task-detail-modal").classList.add("open");
  document.getElementById("td-body").innerHTML =
    `<div style="text-align:center;padding:2rem;color:var(--text-muted)">Loading…</div>`;
  document.getElementById("td-footer").innerHTML = "";

  try {
    const data = await apiGet(`/tasks/${taskId}`);
    const task = data.task;
    renderTaskDetail(task);
  } catch (err) {
    document.getElementById("td-body").innerHTML =
      `<p class="text-danger">${err.message}</p>`;
  }
}

function renderTaskDetail(task) {
  const overdue  = isOverdue(task.due_date) && task.status !== "done";
  const isMyTask = task.assignee_id === currentUser?.id ||
                   task.created_by  === currentUser?.id;

  document.getElementById("td-title").textContent = task.title;

  document.getElementById("td-body").innerHTML = `
    <div style="display:flex;flex-direction:column;gap:.9rem">
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <span class="badge badge-${task.status}">${task.status.replace("_"," ")}</span>
        <span class="badge badge-${task.priority}">${task.priority}</span>
        ${overdue ? `<span class="badge badge-overdue">Overdue</span>` : ""}
      </div>

      ${task.description ? `
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.3rem">Description</p>
          <p style="font-size:.9rem;white-space:pre-wrap">${escHtml(task.description)}</p>
        </div>` : ""}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;font-size:.875rem">
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.2rem">Assignee</p>
          <p>${task.assignee ? escHtml(task.assignee.full_name) : "Unassigned"}</p>
        </div>
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.2rem">Due Date</p>
          <p class="${overdue ? "text-danger" : ""}">
            ${task.due_date ? formatDate(task.due_date) : "None"}
          </p>
        </div>
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.2rem">Created By</p>
          <p>${task.creator ? escHtml(task.creator.full_name) : "Unknown"}</p>
        </div>
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.2rem">Created</p>
          <p>${formatDate(task.created_at)}</p>
        </div>
      </div>

      <!-- Quick status update -->
      ${isMyTask || projectId ? `
        <div>
          <p style="font-size:.78rem;font-weight:600;color:var(--text-muted);
                    text-transform:uppercase;margin-bottom:.4rem">Quick Status Update</p>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">
            ${["todo","in_progress","review","done"].map(s => `
              <button class="${s === task.status ? "btn-primary" : "btn-secondary"}"
                      style="font-size:.8rem;padding:.35rem .75rem;
                             ${s === task.status ? "opacity:.8;cursor:default" : ""}"
                      onclick="quickUpdateStatus('${task.id}','${s}')"
                      ${s === task.status ? "disabled" : ""}>
                ${s.replace("_"," ")}
              </button>`).join("")}
          </div>
        </div>` : ""}
    </div>`;

  const footer = document.getElementById("td-footer");
  const canEdit = task.created_by === currentUser?.id || isMyTask;

  footer.innerHTML = `
    <button class="btn-secondary" onclick="closeDetailModal()">Close</button>
    ${canEdit && projectId ? `
      <button class="btn-primary" style="width:auto;padding:.6rem 1.2rem"
              onclick="openEditTaskModal(${JSON.stringify(task).replace(/"/g,'&quot;')})">
        ✏️ Edit
      </button>` : ""}`;
}

async function quickUpdateStatus(taskId, newStatus) {
  try {
    await apiPatch(`/tasks/${taskId}`, { status: newStatus });
    showToast(`Status updated to "${newStatus.replace("_"," ")}"`, "success");
    await loadTasks();
    // Refresh detail modal with updated task
    await openDetailModal(taskId);
  } catch (err) {
    showToast(err.message, "error");
  }
}

function closeDetailModal() {
  document.getElementById("task-detail-modal").classList.remove("open");
  viewingTaskId = null;
}

// ── Auth ───────────────────────────────────────────────────────────────────
async function handleLogout() {
  try { await apiPost("/auth/logout", {}); } catch { /* ignore */ }
  clearAuth();
}

// ── Keyboard / overlay close ──────────────────────────────────────────────
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { closeTaskModal(); closeDetailModal(); }
});

["task-modal","task-detail-modal"].forEach(id => {
  document.getElementById(id)?.addEventListener("click", e => {
    if (e.target.id === id) { closeTaskModal(); closeDetailModal(); }
  });
});

// ── Utils ──────────────────────────────────────────────────────────────────
function escHtml(str = "") {
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}