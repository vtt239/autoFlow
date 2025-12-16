import { dom } from './dom.js';
import { state } from './state.js';
import { updateMainButton, updateFailedPromptsUI, updateUIAfterModeChange, updateLiveStatus, renderToolsList } from './ui.js';
import { i18n, translations } from './i18n.js';

export function setLanguage(lang) {
    state.currentLang = translations[lang] ? lang : 'en';
    chrome.storage.local.set({ language: state.currentLang });
    
    document.querySelectorAll('[data-lang-key]').forEach(el => {
        const key = el.getAttribute('data-lang-key');
        if (translations[state.currentLang]?.[key]) {
             if (el.id === 'wrong-page-message') {
                 el.innerHTML = i18n(key);
             }
             else {
                 let target = el;
                 if (el.tagName === 'BUTTON' && el.querySelector('.material-symbols-outlined')) {
                     const spans = el.querySelectorAll('span:not(.material-symbols-outlined)');
                     if (spans.length > 0) target = spans[spans.length - 1];
                 } 
                 else if (el.classList.contains('tab-button') && el.querySelector('span')) {
                      target = el.querySelector('span:last-of-type');
                 }
                 else if (el.matches('a.sample-link') || el.matches('a#openDownloadsSettingsLink')) {
                      target = el;
                 }
                 else if (el.tagName === 'LABEL' || el.classList.contains('section-title') || el.classList.contains('donate-text') || el.tagName === 'OPTION' || el.classList.contains('mode-toggle-button')) {
                     target = el;
                 }
                 
                 if (target && target.textContent !== i18n(key)) {
                    if (target.classList.contains('mode-toggle-button')) {
                        const icon = target.querySelector('.material-symbols-outlined');
                        target.textContent = i18n(key);
                        target.prepend(icon);
                    } else {
                        target.textContent = i18n(key);
                    }
                 }
             }
        }
    });

    document.querySelectorAll('[data-lang-placeholder]').forEach(el => {
        const key = el.getAttribute('data-lang-placeholder');
        if (translations[state.currentLang]?.[key]) el.placeholder = i18n(key);
    });

    document.querySelectorAll('[data-lang-title]').forEach(el => {
        const key = el.getAttribute('data-lang-title');
        if (translations[state.currentLang]?.[key]) el.title = i18n(key);
    });
    
    const userGuideNote = document.getElementById('userGuideNote');
    const userGuideLink = document.getElementById('userGuideLink');
    if (userGuideNote) userGuideNote.textContent = i18n('user_guide_note');
    if (userGuideLink) {
        userGuideLink.textContent = i18n('user_guide_link_text');
        if (state.currentLang === 'vi') {
            userGuideLink.href = "https://github.com/duckmartians/Auto-Flow/blob/main/README_vi.md";
        } else {
            userGuideLink.href = "https://github.com/duckmartians/Auto-Flow/blob/main/README.md";
        }
    }
    
    updateMainButton(); 
    updateFailedPromptsUI();
    updateUIAfterModeChange();
    if (!state.isRunning && !state.downloadInterval && !state.finalScanTimerId) {
        updateLiveStatus(i18n('status_ready'));
    }
    renderToolsList();
}