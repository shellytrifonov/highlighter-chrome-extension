let clients = [];
let highlightedNodes = new Map();
let observer = null;
let debounceTimer = null;
let rehighlightInterval = null;
let isEnabled = true;
const DEBOUNCE_DELAY = 300;
const REHIGHLIGHT_INTERVAL_MS = 2000;

initialize();

async function initialize() {
  await loadConfiguration();
  setupMessageListener();
  startObserving();
  highlightPage();
}

async function loadConfiguration() {
  const result = await chrome.storage.sync.get(['clients', 'isEnabled']);
  clients = result.clients || [];
  isEnabled = result.isEnabled !== false;
}

function setupMessageListener() {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'updateHighlights') {
      handleUpdateHighlights();
      sendResponse({ success: true });
    } else if (message.action === 'getStats') {
      const stats = calculateStats();
      sendResponse({ stats });
    } else if (message.action === 'addKeywordToClient') {
      handleAddKeywordFromContext(message.clientId, message.selectedText);
      sendResponse({ success: true });
    }
    return true;
  });
  
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.clients) {
      handleUpdateHighlights();
    }
    if (area === 'sync' && changes.isEnabled) {
      isEnabled = changes.isEnabled.newValue !== false;
      if (!isEnabled) {
        removeAllHighlights();
      } else {
        handleUpdateHighlights();
      }
    }
  });
}

async function handleUpdateHighlights() {
  await loadConfiguration();
  removeAllHighlights();
  highlightPage();
}

async function handleAddKeywordFromContext(clientId, selectedText) {
  await loadConfiguration();
  
  const client = clients.find(c => c.id === clientId);
  if (!client) return;
  
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  
  const newKeyword = {
    id: generateId(),
    text: selectedText,
    expiration: tomorrow.toISOString().slice(0, 16),
    triggerWords: [],
    comment: null,
    urgent: false,
    matchCount: 0
  };
  
  client.keywords.push(newKeyword);
  await chrome.storage.sync.set({ clients });
  
  removeAllHighlights();
  highlightPage();
}

function startObserving() {
  if (observer) {
    observer.disconnect();
  }
  if (rehighlightInterval) {
    clearInterval(rehighlightInterval);
  }

  observer = new MutationObserver((mutations) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      handleMutations(mutations);
    }, DEBOUNCE_DELAY);
  });

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
    
    observeShadowRoots(document.body);
  }

  rehighlightInterval = setInterval(() => {
    highlightPage();
  }, REHIGHLIGHT_INTERVAL_MS);
}

function observeShadowRoots(root) {
  const elements = root.querySelectorAll('*');
  
  elements.forEach(element => {
    if (element.shadowRoot) {
      observer.observe(element.shadowRoot, {
        childList: true,
        subtree: true,
        characterData: true
      });
      
      observeShadowRoots(element.shadowRoot);
    }
  });
}

function handleMutations(mutations) {
  let shouldRehighlight = false;
  let newShadowRootsDetected = false;
  
  for (const mutation of mutations) {
    if (mutation.type === 'childList') {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains('noc-highlight')) {
          shouldRehighlight = true;
          
          if (node.shadowRoot) {
            newShadowRootsDetected = true;
          }
          
          const shadowElements = node.querySelectorAll ? node.querySelectorAll('*') : [];
          for (const el of shadowElements) {
            if (el.shadowRoot) {
              newShadowRootsDetected = true;
              break;
            }
          }
          break;
        }
      }
    } else if (mutation.type === 'characterData') {
      const parent = mutation.target.parentNode;
      if (parent && !parent.classList.contains('noc-highlight')) {
        shouldRehighlight = true;
      }
    }
    
    if (shouldRehighlight) break;
  }
  
  if (shouldRehighlight) {
    highlightPage();
    
    if (newShadowRootsDetected && document.body) {
      observeShadowRoots(document.body);
    }
  }
}

function highlightPage() {
  if (!isEnabled) return;
  
  const activeKeywords = getActiveKeywords();
  
  if (activeKeywords.length === 0) {
    return;
  }
  
  if (!document.body) {
    return;
  }
  
  scanNode(document.body, activeKeywords);
}

function scanNode(root, activeKeywords) {
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        if (!node.parentNode) return NodeFilter.FILTER_REJECT;
        
        const parent = node.parentNode;
        if (parent.classList && parent.classList.contains('noc-highlight')) {
          return NodeFilter.FILTER_REJECT;
        }
        
        const tagName = parent.tagName;
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'TEXTAREA'].includes(tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        
        if (node.nodeValue && node.nodeValue.trim().length > 0) {
          return NodeFilter.FILTER_ACCEPT;
        }
        
        return NodeFilter.FILTER_REJECT;
      }
    }
  );
  
  const textNodes = [];
  let node;
  while (node = walker.nextNode()) {
    textNodes.push(node);
  }
  
  textNodes.forEach(textNode => {
    highlightTextNode(textNode, activeKeywords);
  });
  
  scanForShadowRoots(root, activeKeywords);
}

function scanForShadowRoots(root, activeKeywords) {
  const elements = root.querySelectorAll('*');
  
  elements.forEach(element => {
    if (element.shadowRoot) {
      scanNode(element.shadowRoot, activeKeywords);
    }
  });
}

function getActiveKeywords() {
  const now = new Date();
  const activeKeywords = [];
  const pageText = getPageText();
  
  clients.forEach(client => {
    if (!client.keywords) return;
    
    client.keywords.forEach(keyword => {
      const isExpired = keyword.expiration && new Date(keyword.expiration) < now;
      
      if (!isExpired) {
        if (keyword.triggerWords && keyword.triggerWords.length > 0) {
          const allTriggersPresent = keyword.triggerWords.every(
            tw => pageText.includes(tw.toLowerCase())
          );
          if (!allTriggersPresent) return;
        }
        
        activeKeywords.push({
          text: keyword.text,
          color: client.color,
          urgent: keyword.urgent,
          id: keyword.id,
          groupName: client.name
        });
      }
    });
  });
  
  return activeKeywords;
}

function getPageText() {
  if (!document.body) return '';
  return document.body.innerText.toLowerCase();
}

function highlightTextNode(textNode, activeKeywords) {
  const originalText = textNode.nodeValue;
  let matches = [];
  
  activeKeywords.forEach(keyword => {
    const searchText = keyword.text;
    const lowerOriginal = originalText.toLowerCase();
    const lowerSearch = searchText.toLowerCase();
    
    let index = 0;
    while ((index = lowerOriginal.indexOf(lowerSearch, index)) !== -1) {
      matches.push({
        start: index,
        end: index + searchText.length,
        keyword: keyword
      });
      index++;
    }
  });
  
  if (matches.length === 0) return;
  
  matches.sort((a, b) => a.start - b.start);
  
  const mergedMatches = [];
  matches.forEach(match => {
    const lastMerged = mergedMatches[mergedMatches.length - 1];
    
    if (lastMerged && match.start < lastMerged.end) {
      if (match.end > lastMerged.end) {
        lastMerged.end = match.end;
      }
      if (!lastMerged.keywords) {
        lastMerged.keywords = [lastMerged.keyword];
        delete lastMerged.keyword;
      }
      lastMerged.keywords.push(match.keyword);
    } else {
      mergedMatches.push({ ...match });
    }
  });
  
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  
  mergedMatches.forEach(match => {
    if (match.start > lastIndex) {
      fragment.appendChild(document.createTextNode(originalText.substring(lastIndex, match.start)));
    }
    
    const highlightSpan = document.createElement('span');
    highlightSpan.className = 'noc-highlight';
    
    const keywords = match.keywords || [match.keyword];
    const primaryKeyword = keywords[0];
    
    highlightSpan.style.setProperty('background-color', hexToRgba(primaryKeyword.color, 0.4), 'important');
    highlightSpan.style.setProperty('color', 'inherit', 'important');
    
    if (primaryKeyword.urgent) {
      highlightSpan.classList.add('noc-urgent');
    }
    
    if (keywords.length > 1) {
      highlightSpan.classList.add('noc-multiple');
      const groups = [...new Set(keywords.map(k => k.groupName))];
      highlightSpan.title = `Multiple matches: ${keywords.map(k => k.text).join(', ')}\nGroups: ${groups.join(', ')}`;
    } else {
      highlightSpan.title = `${primaryKeyword.text} [${primaryKeyword.groupName}]`;
    }
    
    highlightSpan.textContent = originalText.substring(match.start, match.end);
    
    keywords.forEach(kw => {
      highlightSpan.setAttribute(`data-keyword-${kw.id}`, 'true');
    });
    
    fragment.appendChild(highlightSpan);
    lastIndex = match.end;
  });
  
  if (lastIndex < originalText.length) {
    fragment.appendChild(document.createTextNode(originalText.substring(lastIndex)));
  }
  
  const parent = textNode.parentNode;
  parent.replaceChild(fragment, textNode);
}

function removeAllHighlights() {
  if (!document.body) return;
  
  removeHighlightsFromNode(document.body);
  document.body.normalize();
}

function removeHighlightsFromNode(root) {
  const highlights = root.querySelectorAll('.noc-highlight');
  highlights.forEach(highlight => {
    const text = highlight.textContent;
    const textNode = document.createTextNode(text);
    highlight.parentNode.replaceChild(textNode, highlight);
  });
  
  const elements = root.querySelectorAll('*');
  elements.forEach(element => {
    if (element.shadowRoot) {
      removeHighlightsFromNode(element.shadowRoot);
      element.shadowRoot.normalize();
    }
  });
}

function calculateStats() {
  const stats = {};
  
  if (!isEnabled) return stats;
  if (!document.body) return stats;
  
  collectStatsFromNode(document.body, stats);
  console.log('Stats found:', stats);
  
  return stats;
}

function collectStatsFromNode(root, stats) {
  const highlights = root.querySelectorAll('.noc-highlight');
  
  highlights.forEach(highlight => {
    const attrs = highlight.attributes;
    for (let i = 0; i < attrs.length; i++) {
      const attr = attrs[i];
      if (attr.name.startsWith('data-keyword-')) {
        const keywordId = attr.name.replace('data-keyword-', '');
        stats[keywordId] = (stats[keywordId] || 0) + 1;
      }
    }
  });
  
  const elements = root.querySelectorAll('*');
  elements.forEach(element => {
    if (element.shadowRoot) {
      collectStatsFromNode(element.shadowRoot, stats);
    }
  });
}

function hexToRgba(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function getContrastColor(hexColor) {
  const rgb = hexToRgb(hexColor);
  if (!rgb) return '#000000';
  
  const brightness = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
  return brightness > 128 ? '#000000' : '#ffffff';
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}
