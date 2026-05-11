/**
 * projects.js — Full project & team management
 */

requireAuth();

// ── State ──────────────────────────────────────────────────────────────────
let allProjects      = [];
let editingProjectId = null;
let activeMemberProjectId = null;
let deletingProjectId     = null;
const currentUser = getCurrentUser();

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  initNavUser();
  loadProjects();
});

function initNavUser() {
  const name   = currentUser?.full_name || currentUser?.email || "User";
  const initEl = document.getElementById("nav-avatar");
  const nameEl = document.getElementById("nav-name");
  if (initEl) initEl.textContent = getInitials(name);
  if (nameEl) nameEl.textContent = name.split(" ")[0];
}

// ── Load Projects ──────────────────────────────────────────────────────────
async function loadProjects() {
  try {
    const data = await apiGet("/projects");
    allProjects = data.projects || [];
    renderProjects(allProjects);

    const sub = document.getElementById("projects-subtitle");
    if (sub) sub.textContent = `${allProjects.length} project${allProjects.length !== 1 ? "s" : ""}`;
  } catch (err) {
    showToast(err.message, "error");
    document.getElementById("projects-grid").innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <h3>Failed to load projects</h3>
        <p>${err.message}</p>
      </div>`;
  }
}

// ── Render ─────────────────────────────────────────────────────────────────
function renderProjects(projects) {
  const grid = document.getElementById("projects-grid");
  if (!projects.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">📁</div>
        <h3>No projects yet</h3>
        <p>Create your first project to get started.</p>
      </div>`;
    return;
  }

  grid.innerHTML = projects.map(p => {
    const progress = p.task_count > 0
      ? Math.round((p.done_count / p.task_count) * 100)
      : 0;

    const statusBadge = `<span class="badge badge-${p.status}">${p.status}</span>`;
    const roleBadge   = p.is_owner
      ? `<span class="badge badge-admin">Owner</span>`
      : `<span class="badge badge-member">Member</span>`;

    const ownerActions = p.is_owner ? `
      <button class="btn-secondary" style="font-size:.8rem;padding:.3rem .7rem"
              onclick="openEditModal('${p.id}')">✏️ Edit</button>
      <button class="btn-danger" style="font-size:.8rem;padding:.3rem .7rem"
              onclick="openDeleteModal('${p.id}', '${escHtml(p.name)}')">🗑 Delete</button>
    ` : "";

    return `
      <div class="card" style="display:flex;flex-direction:column;gap:.85rem">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem">
          <div style="flex:1">
            <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:.25rem">${escHtml(p.name)}</h3>
            <p class="text-muted" style="font-size:.82rem;line-clamp:2;overflow:hidden;
               display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">
              ${escHtml(p.description || "No description")}
            </p>
          </div>
          <div style="display:flex;gap:.35rem;flex-wrap:wrap;justify-content:flex-end">
            ${statusBadge} ${roleBadge}
          </div>
        </div>

        <!-- Progress bar -->
        <div>
          <div style="display:flex;justify-content:space-between;font-size:.78rem;
                      color:var(--text-muted);margin-bottom:.35rem">
            <span>${p.done_count}/${p.task_count} tasks done</span>
            <span>${progress}%</span>
          </div>
          <div style="background:var(--border);border-radius:99px;height:6px;overflow:hidden">
            <div style="background:var(--primary);height:100%;width:${progress}%;
                        border-radius:99px;transition:width .4s ease"></div>
          </div>
        </div>

        <!-- Stats row -->
        <div style="display:flex;gap:1rem;font-size:.8rem;color:var(--text-muted)">
          <span>👥 ${p.member_count} member${p.member_count !== 1 ? "s" : ""}</span>
          <span>📋 ${p.task_count} task${p.task_count !== 1 ? "s" : ""}</span>
        </div>

        <!-- Actions -->
        <div style="display:flex;gap:.5rem;flex-wrap:wrap;padding-top:.5rem;
                    border-top:1px solid var(--border)">
          <a href="/tasks.html?project_id=${p.id}" class="btn-secondary"
             style="font-size:.8rem;padding:.3rem .7rem;text-decoration:none">
            📋 Tasks
          </a>
          <button class="btn-secondary" style="font-size:.8rem;padding:.3rem .7rem"
                  onclick="openMembersModal('${p.id}', '${escHtml(p.name)}')">
            👥 Members
          </button>
          ${ownerActions}
        </div>
      </div>`;
  }).join("");
}

// ── Create / Edit Modal ────────────────────────────────────────────────────
function openCreateModal() {
  editingProjectId = null;
  document.getElementById("project-modal-title").textContent = "New Project";
  document.getElementById("pm-submit-btn").querySelector(".btn-text").textContent = "Create";
  document.getElementById("pm-name").value  = "";
  document.getElementById("pm-desc").value  = "";
  document.getElementById("pm-status-group").style.display = "none";
  hideFormError("pm-error");
  document.getElementById("project-modal").classList.add("open");
  setTimeout(() => document.getElementById("pm-name").focus(), 100);
}

function openEditModal(projectId) {
  const project = allProjects.find(p => p.id === projectId);
  if (!project) return;

  editingProjectId = projectId;
  document.getElementById("project-modal-title").textContent = "Edit Project";
  document.getElementById("pm-submit-btn").querySelector(".btn-text").textContent = "Save Changes";
  document.getElementById("pm-name").value   = project.name;
  document.getElementById("pm-desc").value   = project.description || "";
  document.getElementById("pm-status").value = project.status;
  document.getElementById("pm-status-group").style.display = "block";
  hideFormError("pm-error");
  document.getElementById("project-modal").classList.add("open");
  setTimeout(() => document.getElementById("pm-name").focus(), 100);
}

function closeProjectModal() {
  document.getElementById("project-modal").classList.remove("open");
  editingProjectId = null;
}

async function submitProjectForm() {
  hideFormError("pm-error");
  const name = document.getElementById("pm-name").value.trim();
  const desc = document.getElementById("pm-desc").value.trim();

  const nameErr = document.getElementById("pm-name-err");
  nameErr.textContent = "";

  if (!name) {
    nameErr.textContent = "Project name is required.";
    return;
  }

  const btn = document.getElementById("pm-submit-btn");
  setButtonLoading(btn, true);

  try {
    if (editingProjectId) {
      // Update
      const payload = { name, description: desc || null };
      const status  = document.getElementById("pm-status").value;
      if (status) payload.status = status;

      const data = await apiPatch(`/projects/${editingProjectId}`, payload);
      showToast(data.message || "Project updated!", "success");
    } else {
      // Create
      const data = await apiPost("/projects", { name, description: desc || null });
      showToast(data.message || "Project created!", "success");
    }

    closeProjectModal();
    await loadProjects();
  } catch (err) {
    showFormError("pm-error", err.message);
  } finally {
    setButtonLoading(btn, false);
  }
}

// ── Delete Modal ───────────────────────────────────────────────────────────
function openDeleteModal(projectId, projectName) {
  deletingProjectId = projectId;
  document.getElementById("delete-project-name").textContent = projectName;
  document.getElementById("delete-modal").classList.add("open");
}

function closeDeleteModal() {
  document.getElementById("delete-modal").classList.remove("open");
  deletingProjectId = null;
}

async function confirmDeleteProject() {
  if (!deletingProjectId) return;
  const btn = document.getElementById("confirm-delete-btn");
  btn.disabled = true;
  btn.textContent = "Deleting…";

  try {
    const data = await apiDelete(`/projects/${deletingProjectId}`);
    showToast(data.message || "Project deleted", "success");
    closeDeleteModal();
    await loadProjects();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Delete Project";
  }
}

// ── Members Modal ──────────────────────────────────────────────────────────
async function openMembersModal(projectId, projectName) {
  activeMemberProjectId = projectId;
  document.getElementById("members-modal-title").textContent = `👥 ${projectName}`;
  document.getElementById("add-member-email").value = "";
  hideFormError("add-member-error");
  document.getElementById("members-modal").classList.add("open");
  await loadMembers();
}

function closeMembersModal() {
  document.getElementById("members-modal").classList.remove("open");
  activeMemberProjectId = null;
}

async function loadMembers() {
  const tbody = document.getElementById("members-tbody");
  tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:1.5rem;color:var(--text-muted)">Loading…</td></tr>`;

  try {
    const data    = await apiGet(`/projects/${activeMemberProjectId}/members`);
    const members = data.members || [];

    // Determine if current user is project admin
    const activeProject = allProjects.find(p => p.id === activeMemberProjectId);
    const isMgr = activeProject?.is_owner || false;
    // Also check member role
    const myMembership = members.find(m => m.user_id === currentUser?.id);
    const canManage = isMgr || myMembership?.role === "admin";

    if (!members.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:1.5rem;color:var(--text-muted)">No members found</td></tr>`;
      return;
    }

    tbody.innerHTML = members.map(m => {
      const isMe    = m.user_id === currentUser?.id;
      const meLabel = isMe ? " <span style='font-size:.7rem;color:var(--text-muted)'>(you)</span>" : "";

      let actions = "";
      if (canManage && !isMe) {
        const newRole = m.role === "admin" ? "member" : "admin";
        actions = `
          <div style="display:flex;gap:.4rem">
            <button class="btn-secondary" style="font-size:.75rem;padding:.25rem .6rem"
                    onclick="toggleMemberRole('${m.id}', '${newRole}')">
              → ${newRole}
            </button>
            <button class="btn-danger" style="font-size:.75rem;padding:.25rem .6rem"
                    onclick="removeMember('${m.id}', '${escHtml(m.full_name)}')">
              Remove
            </button>
          </div>`;
      } else if (isMe) {
        actions = `<button class="btn-secondary" style="font-size:.75rem;padding:.25rem .6rem"
                           onclick="leaveProject('${m.id}')">Leave</button>`;
      }

      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:.6rem">
              <div class="nav-avatar" style="width:28px;height:28px;font-size:.7rem">
                ${getInitials(m.full_name)}
              </div>
              ${escHtml(m.full_name)}${meLabel}
            </div>
          </td>
          <td class="text-muted" style="font-size:.82rem">${escHtml(m.email)}</td>
          <td><span class="badge badge-${m.role}">${m.role}</span></td>
          <td>${actions}</td>
        </tr>`;
    }).join("");

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--danger);padding:1rem">${err.message}</td></tr>`;
  }
}

async function addMember() {
  const email = document.getElementById("add-member-email").value.trim().toLowerCase();
  const role  = document.getElementById("add-member-role").value;
  hideFormError("add-member-error");

  if (!email) {
    showFormError("add-member-error", "Please enter an email address.");
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showFormError("add-member-error", "Please enter a valid email address.");
    return;
  }

  const btn = document.getElementById("add-member-btn");
  setButtonLoading(btn, true);

  try {
    const data = await apiPost(`/projects/${activeMemberProjectId}/members`, { email, role });
    showToast(data.message || "Member added!", "success");
    document.getElementById("add-member-email").value = "";
    await loadMembers();
  } catch (err) {
    showFormError("add-member-error", err.message);
  } finally {
    setButtonLoading(btn, false);
  }
}

async function toggleMemberRole(memberId, newRole) {
  try {
    const data = await apiPatch(
      `/projects/${activeMemberProjectId}/members/${memberId}`,
      { role: newRole }
    );
    showToast(data.message || "Role updated", "success");
    await loadMembers();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function removeMember(memberId, name) {
  if (!confirm(`Remove ${name} from this project?`)) return;
  try {
    const data = await apiDelete(`/projects/${activeMemberProjectId}/members/${memberId}`);
    showToast(data.message || "Member removed", "success");
    await loadMembers();
    await loadProjects(); // refresh member count
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function leaveProject(memberId) {
  if (!confirm("Are you sure you want to leave this project?")) return;
  try {
    const data = await apiDelete(`/projects/${activeMemberProjectId}/members/${memberId}`);
    showToast(data.message || "Left project", "success");
    closeMembersModal();
    await loadProjects();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ── Auth ──────────────────────────────────────────────────────────────────
async function handleLogout() {
  try { await apiPost("/auth/logout", {}); } catch { /* ignore */ }
  clearAuth();
}

// ── Keyboard / Overlay close ───────────────────────────────────────────────
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeProjectModal();
    closeMembersModal();
    closeDeleteModal();
  }
});

["project-modal", "members-modal", "delete-modal"].forEach(id => {
  document.getElementById(id)?.addEventListener("click", e => {
    if (e.target.id === id) {
      closeProjectModal();
      closeMembersModal();
      closeDeleteModal();
    }
  });
});

// ── Utils ─────────────────────────────────────────────────────────────────
function escHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}