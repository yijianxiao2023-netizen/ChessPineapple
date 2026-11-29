chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.create({ id: 'cp-scan', title: 'Scan chessboard on this page', contexts: ['page', 'image', 'video', 'frame'] });
  chrome.contextMenus.create({ id: 'cp-select', title: 'Select area to scan…', contexts: ['page', 'image', 'video', 'frame'] });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

async function trigger(tab, action) {
  if (!tab) return;
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (e) {}
  await chrome.storage.session.set({ pendingAction: { action, tabId: tab.id, at: Date.now() } });
  chrome.runtime.sendMessage({ type: 'cp-action', action, tabId: tab.id }).catch(() => {});
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  trigger(tab, info.menuItemId === 'cp-select' ? 'select' : 'scan');
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'scan') trigger(tab, 'scan');
});
