import { state } from './state.js';
import { dom } from './dom.js';
import { logMessage, renderToolsList, updateLiveStatus } from './ui.js';
import { i18n } from './i18n.js';

const WORKER_URL = "https://autoflow.dangduc131.workers.dev";
const DEFAULT_KEY = "af-key-v1-duckmartians-initial-release";

export async function fetchConfigAndAuthorInfo() {
  const currentKey = DEFAULT_KEY;
  const extensionId = chrome.runtime.id;

  try {
    const response = await fetch(WORKER_URL, {
      method: 'GET',
      headers: {
        'X-AutoFlow-Key': currentKey,
        'X-Extension-Id': extensionId,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      if (response.status === 403) {
        logMessage(i18n('log_key_invalid_error'), 'CRITICAL');
        updateLiveStatus(i18n('log_key_invalid_error'), 'error');
      } else {
        const errorText = await response.text();
        logMessage(i18n('log_config_load_error_status', { status: response.status, text: errorText }), 'CRITICAL');
        updateLiveStatus(i18n('log_config_load_error'), 'error');
      }
      return false;
    }

    const configData = await response.json();

    state.selectors = configData.selectors || {};
    state.fetchedToolsList = configData.otherTools || [];

    if (dom.authorContainer && configData.authorInfo) {
      const info = configData.authorInfo;
      dom.authorContainer.innerHTML = `<a href="${info.website || '#'}" target="_blank" rel="noopener noreferrer">by ${info.name}<br>${info.handle}</a>`;
    }
    if (dom.donateLinkAnchor && configData.authorInfo) {
      dom.donateLinkAnchor.href = configData.authorInfo.donateLink;
    }
    
    renderToolsList();
    
    if (Object.keys(state.selectors).length === 0) {
        logMessage(i18n('log_load_selectors_fail'), 'CRITICAL');
        updateLiveStatus(i18n('log_load_selectors_fail'), 'error');
        return false;
    }
    
    return true;

  } catch (error) {
    logMessage(i18n('log_config_fetch_exception', { error: error.message }), 'CRITICAL');
    updateLiveStatus(i18n('log_config_load_error'), 'error');
    return false;
  }
}