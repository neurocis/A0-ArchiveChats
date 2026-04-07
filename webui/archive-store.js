import { createStore } from "/js/AlpineStore.js";
import { callJsonApi } from "/js/api.js";
import {
  toastFrontendError,
  toastFrontendSuccess,
} from "/components/notifications/notification-store.js";
import { store as chatsStore } from "/components/sidebar/chats/chats-store.js";
import { store as sidebarStore } from "/components/sidebar/sidebar-store.js";

const model = {
  archivedChats: [],
  _archivedIds: new Set(),
  _sidebarMounted: false,
  _sidebarObserver: null,
  _syncScheduled: false,
  _sectionInjected: false,
  _refreshInterval: null,
  _origApplyContexts: null,

  // --- Sidebar Enhancer (archive button injection + context filtering) ---

  mountSidebarEnhancer() {
    if (this._sidebarMounted) {
      this.scheduleSidebarSync();
      return;
    }

    this._sidebarMounted = true;

    // Monkey-patch applyContexts to filter out archived chats
    if (!this._origApplyContexts && chatsStore.applyContexts) {
      this._origApplyContexts = chatsStore.applyContexts.bind(chatsStore);
      const self = this;
      chatsStore.applyContexts = function (contextsList) {
        const filtered = contextsList.filter(
          (ctx) => !self._archivedIds.has(ctx.id)
        );
        self._origApplyContexts(filtered);
      };
    }

    this._sidebarObserver = new MutationObserver(() => {
      this.scheduleSidebarSync();
    });
    this._sidebarObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
    this.scheduleSidebarSync();
    this.refreshArchivedList();

    // Periodically refresh archived list
    this._refreshInterval = setInterval(() => this.refreshArchivedList(), 10000);
  },

  cleanupSidebarEnhancer() {
    if (this._sidebarObserver) {
      this._sidebarObserver.disconnect();
      this._sidebarObserver = null;
    }
    if (this._refreshInterval) {
      clearInterval(this._refreshInterval);
      this._refreshInterval = null;
    }
    // Restore original applyContexts
    if (this._origApplyContexts) {
      chatsStore.applyContexts = this._origApplyContexts;
      this._origApplyContexts = null;
    }
    this._sidebarMounted = false;
    this._syncScheduled = false;
  },

  scheduleSidebarSync() {
    if (this._syncScheduled) return;
    this._syncScheduled = true;
    globalThis.requestAnimationFrame(() => {
      this._syncScheduled = false;
      this.syncSidebarButtons();
      this.ensureArchivedSection();
    });
  },

  // --- Archive button injection (next to close button) ---

  syncSidebarButtons() {
    const list = document.querySelector(".chats-config-list");
    if (!list) return;

    const rows = Array.from(list.querySelectorAll(".chat-container"));
    const contexts = Array.isArray(chatsStore.contexts)
      ? chatsStore.contexts
      : [];

    rows.forEach((row, index) => {
      const context = contexts[index];
      const existing = row.querySelector(".chat-archive-action-btn");

      if (!context) {
        existing?.remove();
        return;
      }

      if (existing?.dataset.contextId === context.id) return;
      existing?.remove();

      const button = this.createArchiveButton(context.id);
      const closeButton = this.findCloseButton(row);
      if (closeButton?.parentElement === row) {
        row.insertBefore(button, closeButton);
      } else {
        row.appendChild(button);
      }
    });
  },

  createArchiveButton(contextId) {
    const button = document.createElement("button");
    button.type = "button";
    button.className =
      "btn-icon-action chat-list-action-btn chat-archive-action-btn";
    button.dataset.contextId = contextId;
    button.setAttribute("title", "Archive chat");
    button.setAttribute("aria-label", "Archive chat");
    button.innerHTML =
      '<span class="material-symbols-outlined">archive</span>';
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void this.archiveChat(contextId);
    });
    return button;
  },

  findCloseButton(row) {
    return Array.from(
      row.querySelectorAll("button.chat-list-action-btn")
    ).find(
      (button) =>
        !button.classList.contains("chat-archive-action-btn") &&
        !button.classList.contains("chat-rename-action-btn") &&
        !button.classList.contains("chat-more-actions-btn") &&
        button
          .querySelector(".material-symbols-outlined")
          ?.textContent?.trim() === "close"
    );
  },

  // --- Archived section (between Chats and Tasks) ---

  ensureArchivedSection() {
    if (document.getElementById("archived-section")) return;

    const chatsSection = document.getElementById("chats-section");
    const tasksSection = document.getElementById("tasks-section");
    if (!chatsSection || !tasksSection) return;

    const section = document.createElement("div");
    section.className = "config-section";
    section.id = "archived-section";
    section.innerHTML = this._buildArchivedSectionHTML();
    chatsSection.parentElement.insertBefore(section, tasksSection);

    this._sectionInjected = true;
    this._bindArchivedSection();
  },

  _buildArchivedSectionHTML() {
    return `
      <div class="archived-list-root">
        <div class="archived-list-inner">
          <h3 class="section-header section-header-collapsible archived-section-header"
              id="archived-section-toggle">
            Chat Archives
            <svg class="arrow-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <path d="M8 4l8 8-8 8" />
            </svg>
          </h3>
          <div class="collapse archived-collapse" id="archived-collapse">
            <div class="archived-list-body">
              <div class="archived-list-container">
                <ul class="config-list archived-config-list no-scrollbar" id="archived-chat-list">
                </ul>
                <div class="empty-list-message" id="archived-empty"
                     style="display:none">
                  <p><i>No archived chats.</i></p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  },

  _bindArchivedSection() {
    const header = document.getElementById("archived-section-toggle");
    const collapse = document.getElementById("archived-collapse");
    if (!header || !collapse) return;

    // Register 'archived' in sidebar section states if not present
    if (!("archived" in sidebarStore.sectionStates)) {
      sidebarStore.sectionStates.archived = false;
    }

    // Initialize collapse state from sidebar store
    const isOpen = sidebarStore.isSectionOpen("archived");
    if (isOpen) {
      collapse.classList.add("show");
    } else {
      header.classList.add("collapsed");
    }

    header.addEventListener("click", () => {
      sidebarStore.toggleSection("archived");
      const open = sidebarStore.isSectionOpen("archived");
      if (open) {
        collapse.classList.add("show");
        header.classList.remove("collapsed");
      } else {
        collapse.classList.remove("show");
        header.classList.add("collapsed");
      }
    });

    this.renderArchivedList();
  },

  renderArchivedList() {
    const listEl = document.getElementById("archived-chat-list");
    const emptyEl = document.getElementById("archived-empty");
    if (!listEl) return;

    if (this.archivedChats.length === 0) {
      listEl.innerHTML = "";
      if (emptyEl) emptyEl.style.display = "flex";
      return;
    }

    if (emptyEl) emptyEl.style.display = "none";

    listEl.innerHTML = this.archivedChats
      .map(
        (chat) => `
      <li>
        <div class="chat-container archived-chat-container" data-archived-id="${chat.id}">
          <div class="chat-list-button">
            <span class="project-color-ball"
                  style="${chat.project?.color ? "background-color:" + chat.project.color : "border:1px solid var(--color-border)"}"></span>
            <span class="chat-name">${this._escapeHtml(chat.name || "Archived Chat")}</span>
          </div>
          <button class="btn-icon-action chat-list-action-btn archived-unarchive-btn"
                  title="Unarchive" data-ctx="${chat.id}">
            <span class="material-symbols-outlined">unarchive</span>
          </button>
          <button class="btn-icon-action chat-list-action-btn archived-delete-btn"
                  title="Delete permanently" data-ctx="${chat.id}">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
      </li>`
      )
      .join("");

    // Bind click handlers
    listEl.querySelectorAll(".archived-unarchive-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.unarchiveChat(btn.dataset.ctx);
      });
    });

    listEl.querySelectorAll(".archived-delete-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        // Double-click confirm pattern
        if (btn.dataset.confirmPending === "true") {
          void this.deleteArchivedChat(btn.dataset.ctx);
          btn.dataset.confirmPending = "false";
          btn.querySelector(".material-symbols-outlined").textContent = "close";
        } else {
          btn.dataset.confirmPending = "true";
          btn.querySelector(".material-symbols-outlined").textContent =
            "delete_forever";
          btn.title = "Click again to confirm";
          setTimeout(() => {
            if (btn.dataset.confirmPending === "true") {
              btn.dataset.confirmPending = "false";
              btn.querySelector(".material-symbols-outlined").textContent =
                "close";
              btn.title = "Delete permanently";
            }
          }, 3000);
        }
      });
    });
  },

  _escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  },

  // --- API calls ---

  async archiveChat(contextId) {
    try {
      const result = await callJsonApi(
        "/plugins/archive_chat/archive_chat",
        { context: contextId }
      );
      if (result?.ok) {
        toastFrontendSuccess("Chat archived", "Archive");
        await this.refreshArchivedList();
      } else {
        toastFrontendError(result?.error || "Archive failed", "Archive");
      }
    } catch (e) {
      toastFrontendError("Failed to archive chat", "Archive");
      console.error("archive_chat error:", e);
    }
  },

  async unarchiveChat(contextId) {
    try {
      const result = await callJsonApi(
        "/plugins/archive_chat/archive_chat",
        { context: contextId }
      );
      if (result?.ok) {
        toastFrontendSuccess("Chat unarchived", "Archive");
        await this.refreshArchivedList();
      } else {
        toastFrontendError(result?.error || "Unarchive failed", "Archive");
      }
    } catch (e) {
      toastFrontendError("Failed to unarchive chat", "Archive");
      console.error("unarchive_chat error:", e);
    }
  },

  async deleteArchivedChat(contextId) {
    try {
      const result = await callJsonApi(
        "/plugins/archive_chat/delete_archived",
        { context: contextId }
      );
      if (result?.ok) {
        toastFrontendSuccess("Chat permanently deleted", "Archive");
        await this.refreshArchivedList();
      } else {
        toastFrontendError(
          result?.error || "Delete failed",
          "Archive"
        );
      }
    } catch (e) {
      toastFrontendError("Failed to delete archived chat", "Archive");
      console.error("delete_archived error:", e);
    }
  },

  async refreshArchivedList() {
    try {
      const result = await callJsonApi(
        "/plugins/archive_chat/list_archived",
        {}
      );
      if (result?.ok) {
        this.archivedChats = result.archived || [];
        // Update the set of archived IDs for context filtering
        this._archivedIds = new Set(this.archivedChats.map((c) => c.id));

        // Re-filter current contexts if any archived IDs are present
        if (this._archivedIds.size > 0 && chatsStore.contexts) {
          const hasArchived = chatsStore.contexts.some((ctx) =>
            this._archivedIds.has(ctx.id)
          );
          if (hasArchived) {
            chatsStore.contexts = chatsStore.contexts.filter(
              (ctx) => !this._archivedIds.has(ctx.id)
            );
          }
        }

        this.renderArchivedList();
      }
    } catch (e) {
      console.error("Failed to refresh archived list:", e);
    }
  },
};

export const store = createStore("archiveChat", model);
