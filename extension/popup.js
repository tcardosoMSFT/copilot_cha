(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const statusEl = $("status");
  const repoInfoEl = $("repoInfo");
  const githubOrgInput = $("githubOrg");
  const githubPatInput = $("githubPat");
  const adoPatInput = $("adoPat");
  const copilotApiKeyInput = $("copilotApiKey");
  const saveBtn = $("saveBtn");
  const migrateBtn = $("migrateBtn");
  const aiAnalysisSection = $("aiAnalysisSection");
  const aiAnalysisContent = $("aiAnalysis");
  const aiReviewSection = $("aiReviewSection");
  const aiReviewContent = $("aiReview");

  /** Get selected migration method from radio buttons */
  const getSelectedMethod = () => {
    const radio = document.querySelector('input[name="migrationMethod"]:checked');
    return radio ? radio.value : "cli";
  };

  /** Set migration method radio button */
  const setSelectedMethod = (method) => {
    const radio = document.querySelector(`input[name="migrationMethod"][value="${method}"]`);
    if (radio) radio.checked = true;
  };

  const showStatus = (message, type = "info") => {
    statusEl.textContent = message;
    statusEl.className = type;
  };

  const clearStatus = () => {
    statusEl.textContent = "";
    statusEl.className = "";
  };

  // Load saved settings and current repo info on popup open
  const loadState = async () => {
    try {
      const data = await chrome.storage.local.get([
        "githubOrg",
        "githubPat",
        "adoPat",
        "copilotApiKey",
        "migrationMethod",
        "currentRepo",
      ]);

      if (data.githubOrg) githubOrgInput.value = data.githubOrg;
      if (data.githubPat) githubPatInput.value = data.githubPat;
      if (data.adoPat) adoPatInput.value = data.adoPat;
      if (data.copilotApiKey) copilotApiKeyInput.value = data.copilotApiKey;
      if (data.migrationMethod) setSelectedMethod(data.migrationMethod);

      if (data.currentRepo) {
        const { organization, project, repository } = data.currentRepo;
        repoInfoEl.innerHTML = `
          <strong>Org:</strong> ${organization}<br>
          <strong>Project:</strong> ${project}<br>
          <strong>Repo:</strong> ${repository}
        `;
      }
    } catch (err) {
      console.error("Failed to load state:", err);
    }
  };

  // Save settings to chrome.storage
  const saveSettings = async () => {
    const githubOrg = githubOrgInput.value.trim();
    const githubPat = githubPatInput.value.trim();
    const adoPat = adoPatInput.value.trim();
    const copilotApiKey = copilotApiKeyInput.value.trim();
    const migrationMethod = getSelectedMethod();

    if (!githubOrg) {
      showStatus("GitHub Organization is required.", "error");
      return;
    }

    try {
      await chrome.storage.local.set({ githubOrg, githubPat, adoPat, copilotApiKey, migrationMethod });
      showStatus("Settings saved successfully.", "success");
      setTimeout(clearStatus, 2000);
    } catch (err) {
      showStatus(`Failed to save settings: ${err.message}`, "error");
    }
  };

  // Validate inputs before migration
  const validateInputs = () => {
    const errors = [];
    if (!githubOrgInput.value.trim()) errors.push("GitHub Organization");
    if (!githubPatInput.value.trim()) errors.push("GitHub PAT");
    if (!adoPatInput.value.trim()) errors.push("Azure DevOps PAT");
    return errors;
  };

  // Trigger migration
  const triggerMigration = async () => {
    const missing = validateInputs();
    if (missing.length > 0) {
      showStatus(`Missing required fields: ${missing.join(", ")}`, "error");
      return;
    }

    try {
      const data = await chrome.storage.local.get(["currentRepo"]);
      if (!data.currentRepo) {
        showStatus("No repository detected. Navigate to an ADO repo page first.", "error");
        return;
      }

      migrateBtn.disabled = true;
      showStatus("Starting migration...", "info");

      // Hide previous AI results
      aiAnalysisSection.style.display = "none";
      aiReviewSection.style.display = "none";

      // Save settings first
      await chrome.storage.local.set({
        githubOrg: githubOrgInput.value.trim(),
        githubPat: githubPatInput.value.trim(),
        adoPat: adoPatInput.value.trim(),
        copilotApiKey: copilotApiKeyInput.value.trim(),
        migrationMethod: getSelectedMethod(),
      });

      // Send migration request to background worker
      const response = await chrome.runtime.sendMessage({
        type: "migrate",
        config: {
          githubOrg: githubOrgInput.value.trim(),
          githubPat: githubPatInput.value.trim(),
          adoPat: adoPatInput.value.trim(),
          copilotApiKey: copilotApiKeyInput.value.trim(),
          migrationMethod: getSelectedMethod(),
        },
        repoInfo: data.currentRepo,
      });

      if (response?.success) {
        showStatus(response.message || "Migration script generated!", "success");
      } else {
        showStatus(response?.message || "Migration failed.", "error");
      }
    } catch (err) {
      showStatus(`Error: ${err.message}`, "error");
    } finally {
      migrateBtn.disabled = false;
    }
  };

  // Listen for progress updates and AI results from background
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "migration-progress") {
      showStatus(message.message, message.status || "info");
    }
    if (message.type === "migration-ai-result") {
      if (message.stage === "analysis") {
        aiAnalysisContent.textContent = message.content;
        aiAnalysisSection.style.display = "block";
      }
      if (message.stage === "review") {
        aiReviewContent.textContent = message.content;
        aiReviewSection.style.display = "block";
      }
    }
  });

  // Event listeners
  saveBtn.addEventListener("click", saveSettings);
  migrateBtn.addEventListener("click", triggerMigration);

  // Initialize
  loadState();
})();
