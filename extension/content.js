(() => {
  "use strict";

  const BUTTON_ID = "ado-migrate-to-github-btn";

  /**
   * Parse the Azure DevOps URL to extract org, project, and repo name.
   * Supports both dev.azure.com/{org}/{project}/_git/{repo}
   * and {org}.visualstudio.com/{project}/_git/{repo}
   */
  const parseAdoUrl = (url) => {
    try {
      const u = new URL(url);
      const pathParts = u.pathname.split("/").filter(Boolean);

      if (u.hostname === "dev.azure.com") {
        // dev.azure.com/{org}/{project}/_git/{repo}
        // or dev.azure.com/{org}/_git/{repo} (project = repo)
        const gitIndex = pathParts.indexOf("_git");
        if (gitIndex === -1 || gitIndex < 1) return null;
        const org = pathParts[0];
        const repo = pathParts[gitIndex + 1] || pathParts[gitIndex - 1];
        const project = gitIndex >= 2 ? pathParts[1] : repo;
        return {
          organization: org,
          project: project,
          repository: repo,
        };
      }

      if (u.hostname.endsWith(".visualstudio.com")) {
        // {org}.visualstudio.com/{project}/_git/{repo}
        const org = u.hostname.replace(".visualstudio.com", "");
        const gitIndex = pathParts.indexOf("_git");
        if (gitIndex === -1) return null;
        return {
          organization: org,
          project: pathParts[0],
          repository: pathParts[gitIndex + 1] || pathParts[0],
        };
      }

      return null;
    } catch {
      return null;
    }
  };

  const isRepoPage = () => location.href.includes("/_git/");

  // ---------------------------------------------------------------------------
  // Toast notification for in-page feedback
  // ---------------------------------------------------------------------------

  const TOAST_ID = "ado-migrate-toast";

  const showToast = (message, type = "info") => {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement("div");
      toast.id = TOAST_ID;
      toast.className = "ado-migrate-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.setAttribute("data-type", type);
    toast.style.display = "block";
    toast.style.opacity = "1";

    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => { toast.style.display = "none"; }, 300);
    }, type === "error" ? 6000 : 4000);
  };

  // Listen for progress/AI result messages from the background worker
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "migration-progress") {
      showToast(message.message, message.status || "info");
    }
    if (message.type === "migration-ai-result") {
      const label = message.stage === "analysis" ? "🤖 Copilot Analysis" : "🤖 Copilot Review";
      showToast(`${label} complete — check the extension popup for details.`, "success");
    }
  });

  const createMigrateButton = () => {
    if (document.getElementById(BUTTON_ID)) return;

    const repoInfo = parseAdoUrl(location.href);
    if (!repoInfo) return;

    const btn = document.createElement("button");
    btn.id = BUTTON_ID;
    btn.className = "ado-migrate-btn";
    btn.textContent = "🚀 Move Repo to GitHub";
    btn.title = `Move ${repoInfo.organization}/${repoInfo.project}/${repoInfo.repository} to GitHub`;

    btn.addEventListener("click", async () => {
      // Store repo info so the popup can also read it
      chrome.storage.local.set({ currentRepo: repoInfo });

      // Read saved settings and trigger migration directly
      const data = await chrome.storage.local.get([
        "githubOrg",
        "githubPat",
        "adoPat",
        "copilotApiKey",
        "migrationMethod",
      ]);

      if (!data.githubOrg || !data.githubPat || !data.adoPat) {
        showToast(
          "⚠️ Missing settings — opening configuration panel…",
          "error"
        );
        // Open the popup in a new window so the user can fill in the fields
        chrome.runtime.sendMessage({ type: "open-settings" });
        return;
      }

      const method = "graphql";
      const methodLabel = "GraphQL";

      btn.disabled = true;
      btn.textContent = `⏳ Moving (${methodLabel})...`;
      showToast(`Starting ${methodLabel} migration...`, "info");

      chrome.runtime.sendMessage(
        {
          type: "migrate",
          config: {
            githubOrg: data.githubOrg,
            githubPat: data.githubPat,
            adoPat: data.adoPat,
            copilotApiKey: data.copilotApiKey || "",
            migrationMethod: method,
          },
          repoInfo,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            showToast(`Error: ${chrome.runtime.lastError.message}`, "error");
            btn.disabled = false;
            btn.textContent = "🚀 Move Repo to GitHub";
            return;
          }

          if (response?.success) {
            showToast(`✅ ${response.message}`, "success");
            btn.textContent = "✅ Done";
            setTimeout(() => {
              btn.disabled = false;
              btn.textContent = "🚀 Move Repo to GitHub";
            }, 5000);
          } else {
            showToast(`❌ ${response?.message || "Migration failed."}`, "error");
            btn.disabled = false;
            btn.textContent = "🚀 Move Repo to GitHub";
          }
        }
      );
    });

    // Try to inject into the ADO repo header toolbar
    const headerSelectors = [
      // Current ADO UI command bar selectors
      ".repos-files-header-commandbar",
      ".bolt-header-commandbar-area",
      ".bolt-header-command-bar",
      ".bolt-header-command-bar-button-group",
      // Repos header area
      ".repos-summary-header .flex-row",
      ".repos-summary-header",
      // Hub header
      ".vss-HubHeader--header",
      ".hub-title",
      ".page-content .flex-row",
    ];

    let injected = false;
    for (const selector of headerSelectors) {
      const target = document.querySelector(selector);
      if (target) {
        target.appendChild(btn);
        injected = true;
        break;
      }
    }

    // Try to place next to the Clone button if not injected yet
    if (!injected) {
      const cloneBtn = document.querySelector(
        '[command="repos-files-clone"], [aria-label="Clone"], button[id*="clone"], .clone-button'
      );
      if (cloneBtn && cloneBtn.parentElement) {
        cloneBtn.parentElement.appendChild(btn);
        injected = true;
      }
    }

    // Fallback: inject as a fixed-position button
    if (!injected) {
      btn.classList.add("ado-migrate-btn--fixed");
      document.body.appendChild(btn);
    }
  };

  const removeMigrateButton = () => {
    const btn = document.getElementById(BUTTON_ID);
    if (btn) btn.remove();
  };

  const handleNavigation = () => {
    if (isRepoPage()) {
      createMigrateButton();
    } else {
      removeMigrateButton();
    }
  };

  // Initial injection
  handleNavigation();

  // Handle SPA navigation via MutationObserver
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      removeMigrateButton();
      // Delay slightly to let the new page content render
      setTimeout(handleNavigation, 500);
    }
    // Re-inject if the button was removed by ADO re-rendering
    if (isRepoPage() && !document.getElementById(BUTTON_ID)) {
      createMigrateButton();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();
