import { dom } from './dom.js';
import { state } from './state.js';

export function loadSettings(callback) {
    const browserLang = chrome.i18n.getUILanguage().split('-')[0];

    const supportedLangs = ['vi', 'en', 'hi', 'th', 'ur', 'bn', 'es'];
    const initialLang = supportedLangs.includes(browserLang) ? browserLang : 'en';
    
    const defaults = {
        prompts: '', 
        startFrom: 1, 
        language: initialLang, 
        videoCount: "1",
        minInitialWait: 30, 
        maxInitialWait: 60, 
        autoDownload: true,
        downloadFolder: 'Flow Downloads',
        mode: 'text-to-video',
        aspectRatio: 'landscape', 
        model: 'default',
        lastRunMode: null,
        imageSort: 'az',
        masterQueue: [],
        nextProjectCounter: 1
    };

    chrome.storage.local.get(defaults, (result) => {
        dom.promptsTextarea.value = result.prompts;
        dom.startFromInput.value = result.startFrom;
        dom.repeatCountInput.value = result.videoCount;
        dom.minInitialWaitTimeInput.value = result.minInitialWait;
        dom.maxInitialWaitTimeInput.value = result.maxInitialWait;
        dom.languageSelector.value = result.language;
        dom.autoDownloadCheckbox.checked = result.autoDownload;
        
        dom.modeSelector.value = result.mode;
        
        dom.aspectRatioSelector.value = result.aspectRatio; 
        dom.modelSelector.value = result.model;
        dom.imageSortSelector.value = result.imageSort;
        
        state.activeRunMode = result.lastRunMode;
        state.currentLang = result.language;
        state.currentMode = result.mode;
        
        const loadedQueue = result.masterQueue || [];
        state.masterQueue = loadedQueue.map(job => ({
            ...job,
            repeatCount: job.repeatCount || result.videoCount || "1",
            model: job.model || result.model || "default",
            aspectRatio: job.aspectRatio || result.aspectRatio || "landscape"
        }));
        
        state.nextProjectCounter = result.nextProjectCounter;
        
        if (callback) callback();
    });
}