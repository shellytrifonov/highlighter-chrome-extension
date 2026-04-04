let clients = [];
let currentView = 'main';
let currentClientId = null;
let editMode = false;
let editClientId = null;
let editKeywordId = null;
let formVisible = false;
let currentTheme = 'light';
let confirmCallback = null;
let isEnabled = true;

document.addEventListener('DOMContentLoaded', async () => {
  await loadTheme();
  await loadMasterToggle();
  await loadClients();
  await updateStats();
  setupEventListeners();
  showView('main');
});

async function loadTheme() {
  const result = await chrome.storage.sync.get(['theme']);
  currentTheme = result.theme || 'light';
  applyTheme(currentTheme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  updateThemeIcon(theme);
}

function updateThemeIcon(theme) {
  const themeIcon = document.getElementById('themeIcon');
  if (theme === 'dark') {
    themeIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />';
  } else {
    themeIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />';
  }
}

async function toggleTheme() {
  currentTheme = currentTheme === 'light' ? 'dark' : 'light';
  applyTheme(currentTheme);
  await chrome.storage.sync.set({ theme: currentTheme });
}

async function loadMasterToggle() {
  const result = await chrome.storage.sync.get(['isEnabled']);
  isEnabled = result.isEnabled !== false;
  applyMasterToggle();
}

function applyMasterToggle() {
  const toggle = document.getElementById('masterToggle');
  const label = document.querySelector('.master-toggle-label');
  const body = document.body;
  if (toggle) toggle.checked = isEnabled;
  if (label) label.textContent = isEnabled ? 'ON' : 'OFF';
  if (isEnabled) {
    body.classList.remove('highlights-disabled');
  } else {
    body.classList.add('highlights-disabled');
  }
}

async function toggleMasterSwitch() {
  isEnabled = !isEnabled;
  applyMasterToggle();
  await chrome.storage.sync.set({ isEnabled });
}

function setupEventListeners() {
  document.getElementById('addClientBtn').addEventListener('click', () => openClientModal());
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  document.getElementById('masterToggle').addEventListener('change', toggleMasterSwitch);
  document.getElementById('menuToggle').addEventListener('click', toggleDropdown);
  document.getElementById('exportMenuItem').addEventListener('click', () => {
    closeDropdown();
    exportConfig();
  });
  document.getElementById('importMenuItem').addEventListener('click', () => {
    closeDropdown();
    document.getElementById('fileInput').click();
  });
  document.getElementById('fileInput').addEventListener('change', importConfig);
  
  document.getElementById('saveClientBtn').addEventListener('click', saveClient);
  document.getElementById('cancelClientBtn').addEventListener('click', () => closeModal('clientModal'));
  
  document.getElementById('backBtn').addEventListener('click', () => showView('main'));
  document.getElementById('addKeywordBtn').addEventListener('click', addKeyword);
  document.getElementById('fabToggle').addEventListener('click', toggleFormVisibility);
  document.getElementById('cancelAddKeywordBtn').addEventListener('click', hideForm);
  document.getElementById('deleteClientModalBtn').addEventListener('click', deleteClientFromModal);
  
  document.getElementById('clientModal').addEventListener('click', (e) => {
    if (e.target.id === 'clientModal') closeModal('clientModal');
  });
  
  document.getElementById('keywordEditModal').addEventListener('click', (e) => {
    if (e.target.id === 'keywordEditModal') closeModal('keywordEditModal');
  });
  
  document.getElementById('saveKeywordEditBtn').addEventListener('click', saveKeywordChanges);
  document.getElementById('cancelKeywordEditBtn').addEventListener('click', () => closeModal('keywordEditModal'));
  document.getElementById('deleteKeywordModalBtn').addEventListener('click', deleteKeywordFromModal);
  
  document.getElementById('confirmModal').addEventListener('click', (e) => {
    if (e.target.id === 'confirmModal') closeConfirmModal();
  });
  
  document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('confirmActionBtn').addEventListener('click', () => {
    if (confirmCallback) {
      confirmCallback();
      confirmCallback = null;
    }
    closeConfirmModal();
  });
  
  document.addEventListener('click', (e) => {
    const dropdown = document.getElementById('dropdownMenu');
    const menuBtn = document.getElementById('menuToggle');
    if (!dropdown.contains(e.target) && !menuBtn.contains(e.target)) {
      closeDropdown();
    }
  });
  
  document.getElementById('clientList').addEventListener('click', handleClientListClick);
  document.getElementById('keywordTableBody').addEventListener('click', handleKeywordTableClick);
  
  document.getElementById('clientSearch').addEventListener('input', (e) => filterClients(e.target.value));
  document.getElementById('keywordSearch').addEventListener('input', (e) => filterKeywords(e.target.value));
}

function filterClients(searchTerm) {
  const term = searchTerm.toLowerCase().trim();
  const clientList = document.getElementById('clientList');
  
  if (!term) {
    renderClients();
    return;
  }
  
  const filtered = clients.filter(client => 
    client.name.toLowerCase().includes(term)
  );
  
  if (filtered.length === 0) {
    clientList.innerHTML = '<div class="no-results">No results found for "' + escapeHtml(searchTerm) + '"</div>';
    return;
  }
  
  clientList.innerHTML = filtered.map(client => {
    const keywordCount = client.keywords ? client.keywords.length : 0;
    const activeCount = client.keywords ? client.keywords.filter(k => !isExpired(k)).length : 0;
    
    let totalMatches = 0;
    if (client.keywords) {
      client.keywords.forEach(keyword => {
        totalMatches += keyword.matchCount || 0;
      });
    }
    
    const badgeClass = totalMatches > 0 ? 'match-badge active' : 'match-badge';
    
    return `
      <div class="client-card" data-client-id="${client.id}">
        <div class="client-info">
          <div class="color-indicator" style="background-color: ${client.color}"></div>
          <div>
            <div class="client-name">${escapeHtml(client.name)}</div>
            <div class="client-meta">${activeCount} active / ${keywordCount} total keywords</div>
          </div>
        </div>
        <div class="client-actions">
          <span class="${badgeClass}">${totalMatches}</span>
          <button class="icon-btn edit-btn" title="Edit Client">
            ✏️
          </button>
          <span class="arrow-icon">›</span>
        </div>
      </div>
    `;
  }).join('');
}

function filterKeywords(searchTerm) {
  const term = searchTerm.toLowerCase().trim();
  const client = clients.find(c => c.id === currentClientId);
  
  if (!client || !client.keywords) return;
  
  const filtered = term 
    ? client.keywords.filter(keyword => keyword.text.toLowerCase().includes(term))
    : client.keywords;
  
  const tbody = document.getElementById('keywordTableBody');
  
  if (filtered.length === 0) {
    tbody.innerHTML = '<div class="no-results">No keywords found matching "' + escapeHtml(searchTerm) + '"</div>';
    return;
  }
  
  tbody.innerHTML = filtered.map(keyword => {
    const expired = isExpired(keyword);
    const expirationText = keyword.expiration 
      ? formatExpiration(keyword.expiration)
      : '<span class="expiration-cell">∞ Never expires</span>';
    
    const countdown = keyword.expiration && !expired 
      ? getCountdown(keyword.expiration)
      : '';
    
    const matchCount = keyword.matchCount || 0;
    const matchBadgeClass = matchCount > 0 ? 'match-badge active' : 'match-badge';
    
    const triggerBadge = keyword.triggerWords && keyword.triggerWords.length > 0
      ? `<div class="trigger-badge active">IF: ${escapeHtml(keyword.triggerWords.join(', '))}</div>`
      : '';
    
    const commentIcon = keyword.comment
      ? `<span class="comment-icon">?<span class="comment-tooltip">${escapeHtml(keyword.comment)}</span></span>`
      : '';
    
    return `
      <div class="keyword-row">
        <div class="keyword-row-col">
          <div class="keyword-name-wrapper">
            <div class="keyword-string">${escapeHtml(keyword.text)}</div>
            ${commentIcon}
          </div>
          ${triggerBadge}
        </div>
        <div class="keyword-row-col">
          ${expirationText}
          ${countdown}
        </div>
        <div class="keyword-row-col">
          <span class="${matchBadgeClass}">${matchCount}</span>
        </div>
        <div class="keyword-row-col">
          <div class="table-actions">
            <button class="icon-btn edit edit-keyword-btn" data-keyword-id="${keyword.id}" title="Edit">
              ✏️
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function toggleDropdown() {
  const dropdown = document.getElementById('dropdownMenu');
  dropdown.classList.toggle('active');
}

function closeDropdown() {
  document.getElementById('dropdownMenu').classList.remove('active');
}

function handleClientListClick(e) {
  const card = e.target.closest('.client-card');
  if (!card) return;
  
  const editBtn = e.target.closest('.icon-btn');
  if (editBtn && editBtn.classList.contains('edit-btn')) {
    e.stopPropagation();
    const clientId = card.dataset.clientId;
    editClient(clientId);
    return;
  }
  
  const clientId = card.dataset.clientId;
  if (clientId) {
    viewClientDetails(clientId);
  }
}

function handleKeywordTableClick(e) {
  const editBtn = e.target.closest('.edit-keyword-btn');
  if (editBtn) {
    const keywordId = editBtn.dataset.keywordId;
    openKeywordEditModal(keywordId);
  }
}

async function loadClients() {
  const result = await chrome.storage.sync.get(['clients']);
  clients = result.clients || [];
  sortClients();
  if (currentView === 'main') {
    renderClients();
  } else if (currentView === 'details') {
    renderDetailView();
  }
}

function sortClients() {
  clients.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

async function saveClients() {
  await chrome.storage.sync.set({ clients });
  notifyContentScripts();
}

function notifyContentScripts() {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { action: 'updateHighlights' }).catch(() => {});
      }
    });
  });
}

function showView(view) {
  currentView = view;
  
  const mainView = document.getElementById('main-view');
  const detailView = document.getElementById('client-details-view');
  const mainActions = document.getElementById('mainActions');
  
  if (view === 'main') {
    mainView.classList.add('active');
    detailView.classList.remove('active');
    mainActions.style.display = 'flex';
    document.getElementById('clientSearch').value = '';
    hideForm();
    renderClients();
  } else if (view === 'details') {
    mainView.classList.remove('active');
    detailView.classList.add('active');
    mainActions.style.display = 'none';
    renderDetailView(true); // Clear search when switching views
  }
}

function renderClients() {
  const clientList = document.getElementById('clientList');
  
  if (clients.length === 0) {
    clientList.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-text">No clients yet</div>
        <div style="font-size: 12px; color: var(--text-tertiary);">Create your first client...</div>
      </div>
    `;
    return;
  }
  
  clientList.innerHTML = clients.map(client => {
    const keywordCount = client.keywords ? client.keywords.length : 0;
    const activeCount = client.keywords ? client.keywords.filter(k => !isExpired(k)).length : 0;
    
    let totalMatches = 0;
    if (client.keywords) {
      client.keywords.forEach(keyword => {
        totalMatches += keyword.matchCount || 0;
      });
    }
    
    const badgeClass = totalMatches > 0 ? 'match-badge active' : 'match-badge';
    
    return `
      <div class="client-card" data-client-id="${client.id}">
        <div class="client-info">
          <div class="color-indicator" style="background-color: ${client.color}"></div>
          <div>
            <div class="client-name">${escapeHtml(client.name)}</div>
            <div class="client-meta">${activeCount} active / ${keywordCount} total keywords</div>
          </div>
        </div>
        <div class="client-actions">
          <span class="${badgeClass}">${totalMatches}</span>
          <button class="icon-btn edit-btn" title="Edit Client">
            ✏️
          </button>
          <span class="arrow-icon">›</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderDetailView(clearSearch = false) {
  const client = clients.find(c => c.id === currentClientId);
  if (!client) {
    showView('main');
    return;
  }
  
  document.getElementById('detailClientName').textContent = client.name;
  document.getElementById('detailColorIndicator').style.backgroundColor = client.color;
  
  if (clearSearch) {
    document.getElementById('keywordSearch').value = '';
  }
  
  // Preserve search filter if active
  const searchTerm = document.getElementById('keywordSearch').value;
  if (searchTerm) {
    filterKeywords(searchTerm);
  } else {
    renderKeywordTableBody(client.keywords || []);
  }
  
  startCountdownUpdates();
}

function renderKeywordTableBody(keywords) {
  const tbody = document.getElementById('keywordTableBody');
  
  if (!keywords || keywords.length === 0) {
    tbody.innerHTML = '<div class="no-results">No keywords yet. Add one above to start highlighting.</div>';
    return;
  }
  
  tbody.innerHTML = keywords.map(keyword => {
    const expired = isExpired(keyword);
    const expirationText = keyword.expiration 
      ? formatExpiration(keyword.expiration)
      : '<span class="expiration-cell">∞ Never expires</span>';
    
    const countdown = keyword.expiration && !expired 
      ? getCountdown(keyword.expiration)
      : '';
    
    const matchCount = keyword.matchCount || 0;
    const matchBadgeClass = matchCount > 0 ? 'match-badge active' : 'match-badge';
    
    const triggerBadge = keyword.triggerWords && keyword.triggerWords.length > 0
      ? `<div class="trigger-badge active">IF: ${escapeHtml(keyword.triggerWords.join(', '))}</div>`
      : '';
    
    const commentIcon = keyword.comment
      ? `<span class="comment-icon">?<span class="comment-tooltip">${escapeHtml(keyword.comment)}</span></span>`
      : '';
    
    return `
      <div class="keyword-row">
        <div class="keyword-row-col">
          <div class="keyword-name-wrapper">
            <div class="keyword-string">${escapeHtml(keyword.text)}</div>
            ${commentIcon}
          </div>
          ${triggerBadge}
        </div>
        <div class="keyword-row-col">
          ${expirationText}
          ${countdown}
        </div>
        <div class="keyword-row-col">
          <span class="${matchBadgeClass}">${matchCount}</span>
        </div>
        <div class="keyword-row-col">
          <div class="table-actions">
            <button class="icon-btn edit edit-keyword-btn" data-keyword-id="${keyword.id}" title="Edit">
              ✏️
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

let countdownInterval = null;

function startCountdownUpdates() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
  }
  
  countdownInterval = setInterval(() => {
    if (currentView === 'details') {
      const searchTerm = document.getElementById('keywordSearch').value;
      if (searchTerm) {
        filterKeywords(searchTerm);
      } else {
        const client = clients.find(c => c.id === currentClientId);
        if (client) {
          renderKeywordTableBody(client.keywords || []);
        }
      }
    } else {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }, 1000);
}

function isExpired(keyword) {
  return keyword.expiration && new Date(keyword.expiration) < new Date();
}

function formatExpiration(expirationStr) {
  const date = new Date(expirationStr);
  const now = new Date();
  
  if (date < now) {
    return '<span class="expiration-cell" style="color: #ef4444; font-weight: 600;">EXPIRED</span>';
  }
  
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear()).slice(-2);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  
  const formatted = `${day}/${month}/${year} ${hours}:${minutes}`;
  
  return `<span class="expiration-time">${formatted}</span>`;
}

function getCountdown(expirationStr) {
  const expiration = new Date(expirationStr);
  const now = new Date();
  const diff = expiration - now;
  
  if (diff < 0) return '';
  
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);
  
  let countdownText = '';
  let cssClass = 'countdown';
  
  if (days > 0) {
    countdownText = `${days}d ${hours}h`;
  } else if (hours > 0) {
    countdownText = `${hours}h ${minutes}m`;
    if (hours < 24) cssClass += ' warning';
  } else if (minutes > 0) {
    countdownText = `${minutes}m ${seconds}s`;
    cssClass += ' warning';
    if (minutes < 5) cssClass += ' urgent';
  } else {
    countdownText = `${seconds}s`;
    cssClass += ' urgent';
  }
  
  return `<span class="${cssClass}">${countdownText}</span>`;
}

function viewClientDetails(clientId) {
  currentClientId = clientId;
  formVisible = false;
  showView('details'); // showView will call renderDetailView(true)
}

function toggleFormVisibility() {
  formVisible = !formVisible;
  const formContainer = document.getElementById('keywordFormContainer');
  const fabToggle = document.getElementById('fabToggle');
  
  if (formVisible) {
    formContainer.classList.add('show');
    fabToggle.classList.add('rotate');
    setTimeout(() => {
      document.getElementById('newKeywordText').focus();
    }, 300);
  } else {
    formContainer.classList.remove('show');
    fabToggle.classList.remove('rotate');
    clearFormInputs();
  }
}

function hideForm() {
  formVisible = false;
  const formContainer = document.getElementById('keywordFormContainer');
  const fabToggle = document.getElementById('fabToggle');
  
  formContainer.classList.remove('show');
  fabToggle.classList.remove('rotate');
  clearFormInputs();
}

function clearFormInputs() {
  document.getElementById('newKeywordText').value = '';
  document.getElementById('newKeywordExpiration').value = '';
  document.getElementById('newTriggerWords').value = '';
  document.getElementById('newKeywordComment').value = '';
}

function parseTriggerWords(input) {
  if (!input || !input.trim()) return [];
  return input.split(',').map(w => w.trim()).filter(w => w.length > 0);
}

function formatTriggerWords(triggerWords) {
  if (!triggerWords || triggerWords.length === 0) return '';
  return triggerWords.join(', ');
}

function openClientModal(clientId = null) {
  editMode = !!clientId;
  editClientId = clientId;
  
  const modal = document.getElementById('clientModal');
  const title = document.getElementById('clientModalTitle');
  const nameInput = document.getElementById('clientName');
  const colorInput = document.getElementById('clientColor');
  const deleteSection = document.getElementById('deleteClientSection');
  
  if (editMode) {
    const client = clients.find(c => c.id === clientId);
    title.textContent = 'Edit Group';
    nameInput.value = client.name;
    colorInput.value = client.color;
    deleteSection.style.display = 'flex';
  } else {
    title.textContent = 'Add New Group';
    nameInput.value = '';
    colorInput.value = '#ffeb3b';
    deleteSection.style.display = 'none';
  }
  
  modal.classList.add('active');
  nameInput.focus();
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

function showConfirm(message, onConfirm) {
  const modal = document.getElementById('confirmModal');
  const messageEl = document.getElementById('confirmMessage');
  
  messageEl.textContent = message;
  confirmCallback = onConfirm;
  
  modal.classList.add('active');
  
  // Focus on cancel button to prevent accidental deletions
  setTimeout(() => {
    document.getElementById('confirmCancelBtn').focus();
  }, 100);
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.remove('active');
  confirmCallback = null;
}

async function saveClient() {
  const name = document.getElementById('clientName').value.trim();
  const color = document.getElementById('clientColor').value;
  
  if (!name) {
    showToast('Please enter a group name');
    return;
  }
  
  if (editMode && editClientId) {
    const client = clients.find(c => c.id === editClientId);
    client.name = name;
    client.color = color;
    showToast('Group updated successfully');
  } else {
    const newClient = {
      id: generateId(),
      name,
      color,
      keywords: []
    };
    clients.push(newClient);
    showToast('Group created successfully');
  }
  
  sortClients();
  await saveClients();
  renderClients();
  closeModal('clientModal');
}

function editClient(clientId) {
  openClientModal(clientId);
}

function deleteClientFromModal() {
  showConfirm('Are you sure you want to delete this group and all its items?', async () => {
    clients = clients.filter(c => c.id !== editClientId);
    await saveClients();
    closeModal('clientModal');
    showToast('Deleted successfully');
    
    if (currentClientId === editClientId) {
      showView('main');
    } else {
      renderClients();
    }
  });
}

async function addKeyword() {
  const text = document.getElementById('newKeywordText').value.trim();
  const expiration = document.getElementById('newKeywordExpiration').value;
  
  if (!text) {
    showToast('Please enter a keyword');
    return;
  }
  
  const client = clients.find(c => c.id === currentClientId);
  if (!client) return;
  
  const triggerWordsRaw = document.getElementById('newTriggerWords').value;
  const triggerWords = parseTriggerWords(triggerWordsRaw);
  const comment = document.getElementById('newKeywordComment').value.trim();
  
  const newKeyword = {
    id: generateId(),
    text,
    expiration: expiration || null,
    triggerWords: triggerWords,
    comment: comment || null,
    matchCount: 0
  };
  
  client.keywords.push(newKeyword);
  
  hideForm();
  
  await saveClients();
  renderDetailView(false); // Preserve search after adding
  showToast('Keyword added successfully');
}

function openKeywordEditModal(keywordId) {
  editKeywordId = keywordId;
  
  const client = clients.find(c => c.id === currentClientId);
  if (!client) return;
  
  const keyword = client.keywords.find(k => k.id === keywordId);
  if (!keyword) return;
  
  const modal = document.getElementById('keywordEditModal');
  const textInput = document.getElementById('editKeywordText');
  const expirationInput = document.getElementById('editKeywordExpiration');
  
  const triggerInput = document.getElementById('editTriggerWords');
  const commentInput = document.getElementById('editKeywordComment');
  
  textInput.value = keyword.text;
  expirationInput.value = keyword.expiration || '';
  triggerInput.value = formatTriggerWords(keyword.triggerWords);
  commentInput.value = keyword.comment || '';
  
  modal.classList.add('active');
  textInput.focus();
}

async function saveKeywordChanges() {
  const text = document.getElementById('editKeywordText').value.trim();
  const expiration = document.getElementById('editKeywordExpiration').value;
  
  if (!text) {
    showToast('Please enter a keyword');
    return;
  }
  
  const client = clients.find(c => c.id === currentClientId);
  if (!client) return;
  
  const keyword = client.keywords.find(k => k.id === editKeywordId);
  if (!keyword) return;
  
  const triggerWordsRaw = document.getElementById('editTriggerWords').value;
  const triggerWords = parseTriggerWords(triggerWordsRaw);
  
  const comment = document.getElementById('editKeywordComment').value.trim();
  
  keyword.text = text;
  keyword.expiration = expiration || null;
  keyword.triggerWords = triggerWords;
  keyword.comment = comment || null;
  
  await saveClients();
  closeModal('keywordEditModal');
  renderDetailView(false); // Preserve search after editing
  showToast('Keyword updated successfully');
}

function deleteKeywordFromModal() {
  showConfirm('Are you sure you want to delete this item?', async () => {
    const client = clients.find(c => c.id === currentClientId);
    if (!client) return;
    
    client.keywords = client.keywords.filter(k => k.id !== editKeywordId);
    
    await saveClients();
    closeModal('keywordEditModal');
    renderDetailView(false); // Preserve search after deleting
    showToast('Keyword deleted successfully');
  });
}

async function updateStats() {
  // Reset all match counts to 0 first to prevent ghost stats
  clients.forEach(client => {
    if (!client.keywords) return;
    client.keywords.forEach(keyword => {
      keyword.matchCount = 0;
    });
  });
  
  // Show zeros immediately
  if (currentView === 'main') {
    renderClients();
  } else if (currentView === 'details') {
    const searchTerm = document.getElementById('keywordSearch').value;
    if (searchTerm) {
      filterKeywords(searchTerm);
    } else {
      const client = clients.find(c => c.id === currentClientId);
      if (client) {
        renderKeywordTableBody(client.keywords || []);
      }
    }
  }
  
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab || !tab.id) {
    setTimeout(updateStats, 2000);
    return;
  }
  
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'getStats' });
    
    if (response && response.stats) {
      clients.forEach(client => {
        if (!client.keywords) return;
        client.keywords.forEach(keyword => {
          keyword.matchCount = response.stats[keyword.id] || 0;
        });
      });
      
      if (currentView === 'main') {
        renderClients();
      } else if (currentView === 'details') {
        const searchTerm = document.getElementById('keywordSearch').value;
        if (searchTerm) {
          filterKeywords(searchTerm);
        } else {
          const client = clients.find(c => c.id === currentClientId);
          if (client) {
            renderKeywordTableBody(client.keywords || []);
          }
        }
      }
    }
  } catch (error) {
    // Page doesn't have extension enabled, silently continue
  }
  
  setTimeout(updateStats, 2000);
}

function exportConfig() {
  const config = {
    version: '1.0.0',
    exportDate: new Date().toISOString(),
    clients: clients
  };
  
  const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `universal-highlighter-config-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  
  showToast('Configuration exported successfully');
}

async function importConfig(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  try {
    const text = await file.text();
    const config = JSON.parse(text);
    
    if (!config.clients || !Array.isArray(config.clients)) {
      throw new Error('Invalid configuration file');
    }
    
    showConfirm('This will replace your current configuration. Continue?', async () => {
      clients = config.clients;
      sortClients();
      await saveClients();
      renderClients();
      showView('main');
      showToast('Configuration imported successfully');
    });
  } catch (error) {
    showToast('Failed to import configuration: ' + error.message);
  }
  
  event.target.value = '';
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
