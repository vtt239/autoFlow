import { dom } from './dom.js';
import { state } from './state.js';
import { updateMainButton, updateLiveStatus, updateButtonStates, updateInterfaceVisibility, updateUIAfterModeChange, logMessage, updateQueueModal } from './ui.js';
import { i18n } from './i18n.js';
import { setLanguage } from './language.js';
import { startQueue, resetState } from './automation.js';
import { startScanner, stopScanner } from './scanner.js';
import { sortImageFiles, readFileAsDataURL } from './utils.js';
import { saveImage, clearAllImages, deleteImage } from './db.js';

function handleMainActionClick() {
    if (!dom.mainActionButton || !dom.startNewProjectButton || !dom.startCurrentProjectButton) return;
    
    const pendingJobExists = state.masterQueue.some(j => j.status === 'pending');
    
    if ( (state.masterQueue.length === 0 || !pendingJobExists) && !state.isRunning ) {
        return; 
    }
    
    if (state.isRunning) {
        state.isPaused = !state.isPaused;
        updateMainButton();
        if (state.isPaused) {
            const currentJob = state.masterQueue[state.currentJobIndex] || { taskList: [] };
            const taskIndex = currentJob.currentIndex || 0;
            updateLiveStatus(i18n('status_paused', { index: taskIndex + 1 }), 'warn');
            logMessage(i18n('log_paused'), 'warn');
        } else {
            logMessage(i18n('log_resumed'), 'info');
            updateLiveStatus(i18n('log_resumed'), 'info');
        }
    } else {
        dom.mainActionButton.style.display = 'none';
        dom.startNewProjectButton.style.display = 'flex';
        dom.startCurrentProjectButton.style.display = 'flex';
    }
}

function handleStartChoice(runOnCurrentPage) {
     if (!dom.mainActionButton || !dom.startNewProjectButton || !dom.startCurrentProjectButton) return;
    dom.mainActionButton.style.display = 'flex';
    dom.startNewProjectButton.style.display = 'none';
    dom.startCurrentProjectButton.style.display = 'none';
    startQueue(runOnCurrentPage);
}

function handleStopClick() {
     if (state.isRunning || state.downloadInterval) {
          state.stopRequested = true;
          state.isPaused = false;
          logMessage(i18n('log_stop_request'), "warn");
          
          const wasInWaitState = !!state.finalScanTimerId;

          if (state.finalScanTimerId) {
              clearInterval(state.finalScanTimerId);
              state.finalScanTimerId = null;
          }
          
          if (wasInWaitState && state.isRunning) {
               resetState(i18n('reset_user_stop'), false);
          }
          
          if (!state.isRunning) {
               resetState(i18n('reset_user_stop'), false);
          }
     }
}

function handleModeChange(event) {
    state.currentMode = event.target.value;
    chrome.storage.local.set({ mode: state.currentMode });
    updateUIAfterModeChange();
}

function handleImageFileSelect(event) {
    state.imageFileList = Array.from(event.target.files);
    
    const sortOrder = dom.imageSortSelector.value;
    sortImageFiles(sortOrder);
    
    dom.imageCount.textContent = state.imageFileList.length;
    dom.imageFileSummary.style.display = 'block';
    
    const sortOrderText = dom.imageSortSelector.options[dom.imageSortSelector.selectedIndex].text;
    logMessage(i18n('log_images_sorted', { count: state.imageFileList.length, order: sortOrderText }), 'info');
}

function handleImageSortChange(event) {
    const newSortOrder = event.target.value;
    chrome.storage.local.set({ imageSort: newSortOrder });
    sortImageFiles(newSortOrder);
    
    const sortOrderText = dom.imageSortSelector.options[dom.imageSortSelector.selectedIndex].text;
    logMessage(i18n('log_images_sorted', { count: state.imageFileList.length, order: sortOrderText }), 'info');
}

function handleTxtImport(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            if (dom.promptsTextarea) {
                const existingPrompts = dom.promptsTextarea.value.trim();
                const newPromptsString = e.target.result.trim();
                dom.promptsTextarea.value = existingPrompts ? `${existingPrompts}\n\n${newPromptsString}` : newPromptsString;
                chrome.storage.local.set({ prompts: dom.promptsTextarea.value });
            }
        };
        reader.onerror = (e) => logMessage(i18n('log_txt_read_error', { error: e.target.error }), 'error');
        reader.readAsText(file);
    }
    event.target.value = null; 
}

async function handleNavigateToFlow() {
    const flowHomeUrl = "https://labs.google/fx/tools/flow";
    const flowUrlPattern = "/tools/flow";
    
    try {
        const tabs = await chrome.tabs.query({ url: "*://*/*tools/flow*" });
        let flowTabFound = tabs.find(tab => tab.url?.includes("/project")) || tabs.find(tab => tab.url?.includes(flowUrlPattern));
        if (flowTabFound) {
            await chrome.tabs.update(flowTabFound.id, { active: true });
            await chrome.windows.update(flowTabFound.windowId, { focused: true });
        }
        else {
            await chrome.tabs.create({ url: flowHomeUrl });
        }
    } catch (e) { 
        logMessage(i18n('log_nav_to_flow_error'), "error");
    }
}

function handleCopyFailedClick() {
    const sortedList = state.failedPromptsList.sort((a, b) => {
        if (a.index != null && b.index != null) return a.index - b.index;
        else if (a.index != null) return -1;
        else if (b.index != null) return 1;
        return 0;
    });

    const text = sortedList.map(p => {
        return (p.index != null) 
            ? `${p.index}. ${p.key}` 
            : p.key;
    }).join('\n\n');
    
    if (text) {
         try {
             navigator.clipboard.writeText(text).then(
                 () => updateLiveStatus(i18n('status_copy_success'), 'success'),
                 () => updateLiveStatus(i18n('status_copy_fail'), 'error')
             );
         }
         catch (err) { 
             updateLiveStatus(i18n('status_copy_fail'), 'error');
         }
    }
}

export function handleTabRemoval(tabId) {
    if (tabId === state.flowTabId && (state.isRunning || state.downloadInterval)) {
        resetState(i18n("error_tab_closed"), false);
    }
}

function saveDownloadSettings() {
     chrome.storage.local.set({
         autoDownload: dom.autoDownloadCheckbox.checked
     });
     
     if (!dom.autoDownloadCheckbox.checked && state.downloadInterval && !state.isRunning) {
         stopScanner();
     }
     updateButtonStates();
}

async function handleAddToQueueClick() {
    const mode = dom.modeSelector.value;
    const prompts = dom.promptsTextarea.value.trim().split(/[\r\n]{2,}/).filter(p => p.trim());
    const images = [...state.imageFileList]; 
    
    let rawDownloadFolder = dom.jobDownloadFolderInput.value.trim();
    if (!rawDownloadFolder) {
        rawDownloadFolder = i18n('job_folder_default');
    }
    const downloadFolder = rawDownloadFolder;
    dom.jobDownloadFolderInput.value = downloadFolder;
    
    const repeatCount = dom.repeatCountInput.value;
    const model = dom.modelSelector.value;
    const aspectRatio = dom.aspectRatioSelector.value;
    const startFrom = parseInt(dom.startFromInput.value, 10) || 1;
    
    let imageTasks = [];

    if (mode === 'text-to-video' && prompts.length === 0) {
        logMessage(i18n('log_queue_job_add_fail_prompt'), 'error');
        updateLiveStatus(i18n('log_queue_job_add_fail_prompt'), 'error');
        return;
    }
    
    if (mode === 'image-to-video') {
        if (images.length === 0) {
            logMessage(i18n('log_queue_job_add_fail_image'), 'error');
            updateLiveStatus(i18n('log_queue_job_add_fail_image'), 'error');
            return;
        }
        if (prompts.length === 0) {
            logMessage(i18n('log_queue_job_add_fail_prompt'), 'error');
            updateLiveStatus(i18n('log_queue_job_add_fail_prompt'), 'error');
            return;
        }
        
        try {
            for (const img of images) {
                const imageMetadata = await saveImage(img);
                imageTasks.push(imageMetadata);
            }
        } catch (error) {
            logMessage(i18n('log_db_save_error', { error: error.message }), 'error');
            updateLiveStatus(i18n('status_db_save_error', { error: error.message }), 'error');
            return;
        }
        
        if (imageTasks.length === 0 && images.length > 0) {
            logMessage(i18n('log_db_read_all_fail'), 'error');
            updateLiveStatus(i18n('status_db_read_all_fail'), 'error');
            return;
        }
    }

    const newJob = {
        id: Date.now().toString(),
        mode: mode,
        prompts: prompts,
        images: imageTasks, 
        downloadFolder: downloadFolder,
        repeatCount: repeatCount,
        model: model,
        aspectRatio: aspectRatio,
        startFrom: startFrom,
        status: 'pending',
        progress: { completed: 0, total: mode === 'image-to-video' ? imageTasks.length : prompts.length },
        currentIndex: 0
    };
    
    state.masterQueue.push(newJob);
    chrome.storage.local.set({ masterQueue: state.masterQueue });
    
    logMessage(i18n('log_queue_job_added', { count: state.masterQueue.length }), 'success');
    updateQueueModal();
    
    dom.promptsTextarea.value = '';
    state.imageFileList = [];
    dom.imageInput.value = null;
    dom.imageCount.textContent = '0';
    dom.imageFileSummary.style.display = 'none';
    chrome.storage.local.set({ prompts: '' });

    state.nextProjectCounter++;
    chrome.storage.local.set({ nextProjectCounter: state.nextProjectCounter });
    const folderPrefix = i18n('job_folder_prefix') || 'Project-';
    const nextProjectName = `${folderPrefix}${state.nextProjectCounter.toString().padStart(2, '0')}`;
    dom.jobDownloadFolderInput.value = nextProjectName;
}

function handleOpenQueueClick() {
    updateQueueModal();
    dom.queueModalOverlay.style.display = 'flex';
}

function handleCloseQueueModalClick() {
    dom.queueModalOverlay.style.display = 'none';
}

function handleQueueFolderEdit(event) {
    if (event.target.classList.contains('queue-folder-input')) {
        const jobId = event.target.dataset.jobId;
        const newFolderName = event.target.value.trim();
        
        const job = state.masterQueue.find(j => j.id === jobId);
        
        if (job && job.status === 'pending') {
            job.downloadFolder = newFolderName;
            event.target.value = newFolderName;
            chrome.storage.local.set({ masterQueue: state.masterQueue });
        }
    }
}

async function handleQueueListClick(event) {
    const resetButton = event.target.closest('.queue-reset-job');
    if (resetButton) {
        const row = resetButton.closest('tr');
        const jobId = row.dataset.jobId;
        const job = state.masterQueue.find(j => j.id === jobId);
        
        if (job && job.status !== 'pending' && job.status !== 'running') {
            job.status = 'pending';
            job.progress.completed = 0;
            job.currentIndex = 0; 
            chrome.storage.local.set({ masterQueue: state.masterQueue });
            updateQueueModal();
        }
        return;
    }

    const deleteButton = event.target.closest('.queue-delete-job');
    if (deleteButton) {
        const row = deleteButton.closest('tr');
        const jobId = row.dataset.jobId;
        
        const jobIndex = state.masterQueue.findIndex(job => job.id === jobId);
        if (jobIndex > -1) {
            const job = state.masterQueue[jobIndex];
            
            if (job.status === 'running') {
                logMessage(i18n('log_queue_delete_fail_running'), 'error');
                return; 
            }
            
            if (job.mode === 'image-to-video' && job.images) {
                try {
                    for (const img of job.images) {
                        await deleteImage(img.id);
                    }
                } catch (e) {
                    logMessage(i18n('log_db_delete_error', { error: e.message }), 'error');
                }
            }
            
            state.masterQueue.splice(jobIndex, 1);
            chrome.storage.local.set({ masterQueue: state.masterQueue });
            updateQueueModal();
            logMessage(i18n('log_queue_job_deleted', { index: jobIndex + 1 }), 'warn');
        }
    }
}

function handleClearQueueClick() {
    if (state.isRunning) return; 
    if (dom.confirmClearQueueModal) {
        dom.confirmClearQueueModal.style.display = 'flex';
    }
}

function handleQueueResetAllClick() {
    if (state.isRunning) return;
    
    let wasReset = false;
    state.masterQueue.forEach(job => {
        if (job.status === 'done' || job.status === 'failed') {
            job.status = 'pending';
            job.progress.completed = 0;
            job.currentIndex = 0;
            wasReset = true;
        }
    });
    
    if (wasReset) {
        chrome.storage.local.set({ masterQueue: state.masterQueue });
        updateQueueModal();
    }
}

function handleConfirmClearQueueClick() {
    if (state.isRunning) return; 
    if (dom.confirmClearQueueModal) {
        dom.confirmClearQueueModal.style.display = 'none';
    }
    
    state.masterQueue = [];
    chrome.storage.local.set({ masterQueue: [] }, () => {
        clearAllImages().then(() => {
            logMessage(i18n('log_queue_cleared'), 'warn');
            updateQueueModal();
        });
    });
}

function handleCancelClearQueueClick() {
    if (dom.confirmClearQueueModal) {
        dom.confirmClearQueueModal.style.display = 'none';
    }
}

export function attachEventListeners() {
    try {
        document.querySelectorAll('.tab-button').forEach(button => {
            button.addEventListener('click', () => {
                const tabId = button.getAttribute('data-tab');
                document.querySelectorAll('.tab-button.active').forEach(btn => btn.classList.remove('active'));
                document.querySelectorAll('.tab-pane.active').forEach(pane => pane.classList.remove('active'));
                button.classList.add('active');
                document.getElementById(`content-${tabId}`)?.classList.add('active');
            });
        });
        
        dom.mainActionButton.addEventListener('click', handleMainActionClick);
        dom.startNewProjectButton.addEventListener('click', () => handleStartChoice(false));
        dom.startCurrentProjectButton.addEventListener('click', () => handleStartChoice(true));
        dom.stopButton.addEventListener('click', handleStopClick);
        
        dom.promptsTextarea.addEventListener('input', () => chrome.storage.local.set({ prompts: dom.promptsTextarea.value }));
        dom.startFromInput.addEventListener('input', () => chrome.storage.local.set({ startFrom: dom.startFromInput.value }));
        dom.repeatCountInput.addEventListener('change', (e) => chrome.storage.local.set({ videoCount: e.target.value }));
        dom.minInitialWaitTimeInput.addEventListener('input', () => chrome.storage.local.set({ minInitialWait: dom.minInitialWaitTimeInput.value }));
        dom.maxInitialWaitTimeInput.addEventListener('input', () => chrome.storage.local.set({ maxInitialWait: dom.maxInitialWaitTimeInput.value }));
        dom.languageSelector.addEventListener('change', (e) => setLanguage(e.target.value));

        dom.autoDownloadCheckbox.addEventListener('change', saveDownloadSettings);
        
        dom.modeSelector.addEventListener('change', handleModeChange);
        dom.aspectRatioSelector.addEventListener('change', (e) => chrome.storage.local.set({ aspectRatio: e.target.value })); 
        dom.modelSelector.addEventListener('change', (e) => chrome.storage.local.set({ model: e.target.value }));
        
        dom.uploadImageButton.addEventListener('click', () => dom.imageInput.click());
        dom.imageInput.addEventListener('change', handleImageFileSelect);
        dom.imageSortSelector.addEventListener('change', handleImageSortChange);
        
        dom.uploadPromptButton.addEventListener('click', () => dom.fileInput.click());
        dom.fileInput.addEventListener('change', handleTxtImport);
        
        dom.navigateToFlowButton.addEventListener('click', handleNavigateToFlow);
        dom.copyFailedButton.addEventListener('click', handleCopyFailedClick);
        
        dom.openDownloadsSettingsLink.addEventListener('click', (event) => {
            event.preventDefault();
             try {
                 chrome.runtime.sendMessage({ type: 'openDownloadsSettings' });
             }
             catch (e) { 
                 logMessage(i18n('log_open_settings_fail'), "error");
             }
        });
        
        dom.addToQueueButton.addEventListener('click', handleAddToQueueClick);
        dom.openQueueButton.addEventListener('click', handleOpenQueueClick);
        dom.clearQueueButton.addEventListener('click', handleClearQueueClick);
        dom.closeQueueModal.addEventListener('click', handleCloseQueueModalClick);
        dom.queueListDisplay.addEventListener('click', handleQueueListClick);
        dom.queueListDisplay.addEventListener('change', handleQueueFolderEdit);
        
        dom.confirmClearQueueButton.addEventListener('click', handleConfirmClearQueueClick);
        dom.cancelClearQueueButton.addEventListener('click', handleCancelClearQueueClick);

        dom.queueResetAllButton.addEventListener('click', handleQueueResetAllClick);
        dom.queueDeleteAllButton.addEventListener('click', handleClearQueueClick);
        
    } catch (error) {
         logMessage(i18n('log_event_listener_error', { error: error.message }), 'error');
    }
}

export function attachChromeListeners() {
     chrome.tabs.onActivated.addListener(updateInterfaceVisibility);
     chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
           chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs?.length > 0 && tabId === tabs[0].id && (changeInfo.status || changeInfo.url)) {
                     updateInterfaceVisibility();
                }
           });
     });
     chrome.tabs.onRemoved.addListener(handleTabRemoval);
}