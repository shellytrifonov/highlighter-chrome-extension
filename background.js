let clients = [];

chrome.runtime.onInstalled.addListener(() => {
  initializeContextMenus();
  setupCleanupAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  initializeContextMenus();
  setupCleanupAlarm();
});

function setupCleanupAlarm() {
  chrome.alarms.create('cleanupExpired', {
    periodInMinutes: 1
  });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'cleanupExpired') {
    await cleanupExpiredKeywords();
  }
});

async function cleanupExpiredKeywords() {
  await loadClients();
  
  let hasChanges = false;
  const now = new Date();
  
  clients.forEach(client => {
    if (!client.keywords) return;
    
    const originalLength = client.keywords.length;
    const ONE_HOUR = 60 * 60 * 1000;
    client.keywords = client.keywords.filter(keyword => {
      if (!keyword.expiration) return true;
      return (new Date(keyword.expiration).getTime() + ONE_HOUR) >= now.getTime();
    });
    
    if (client.keywords.length !== originalLength) {
      hasChanges = true;
    }
  });
  
  if (hasChanges) {
    await chrome.storage.sync.set({ clients });
    
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { action: 'updateHighlights' }).catch(() => {});
        }
      });
    });
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.clients) {
    initializeContextMenus();
  }
});

async function initializeContextMenus() {
  await loadClients();
  await chrome.contextMenus.removeAll();
  
  if (clients.length === 0) {
    chrome.contextMenus.create({
      id: 'highlighter-no-clients',
      title: 'Universal Highlighter Pro: No groups configured',
      contexts: ['selection'],
      enabled: false
    });
    return;
  }
  
  chrome.contextMenus.create({
    id: 'highlighter-parent',
    title: 'Add to Group',
    contexts: ['selection']
  });
  
  clients.forEach(client => {
    chrome.contextMenus.create({
      id: `highlighter-client-${client.id}`,
      parentId: 'highlighter-parent',
      title: `📌 ${client.name}`,
      contexts: ['selection']
    });
  });
}

async function loadClients() {
  const result = await chrome.storage.sync.get(['clients']);
  clients = result.clients || [];
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId.startsWith('highlighter-client-')) {
    const clientId = info.menuItemId.replace('highlighter-client-', '');
    const selectedText = info.selectionText;
    
    if (!selectedText || !selectedText.trim()) {
      return;
    }
    
    await loadClients();
    const client = clients.find(c => c.id === clientId);
    
    if (!client) {
      return;
    }
    
    const isDuplicate = client.keywords.some(k => k.text.toLowerCase() === selectedText.toLowerCase());
    
    if (isDuplicate) {
      chrome.notifications.create({
        type: 'basic',
        title: 'Universal Highlighter Pro',
        message: `"${selectedText}" already exists in ${client.name}`
      });
      return;
    }
    
    const newKeyword = {
      id: generateId(),
      text: selectedText,
      expiration: getDefaultExpiration(),
      triggerWords: [],
      comment: null,
      matchCount: 0
    };
    
    client.keywords.push(newKeyword);
    await chrome.storage.sync.set({ clients });
    
    chrome.notifications.create({
      type: 'basic',
      title: 'Universal Highlighter Pro',
      message: `Added "${selectedText}" to ${client.name}`
    });
    
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, {
        action: 'addKeywordToClient',
        clientId: clientId,
        selectedText: selectedText
      }).catch(() => {});
    }
  }
});

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function getDefaultExpiration() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow.toISOString().slice(0, 16);
}
