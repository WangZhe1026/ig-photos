import {profile} from './photos.js';
chrome.action.onClicked.addListener(tab => {
  const user = profile(tab.url);
  const url = new URL(chrome.runtime.getURL('task.html'));
  if (user) url.search = new URLSearchParams({user, id: String(tab.id)});
  chrome.tabs.create({url: url.href});
});
