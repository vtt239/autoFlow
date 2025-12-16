import { dom } from './dom.js';
import { state } from './state.js';
import { i18n } from './i18n.js';

export function renderToolsList() {
    if (!state.fetchedToolsList || state.fetchedToolsList.length === 0 || !state.currentLang) return;
    if (!dom.toolListContainer) return;
    
    let toolsHTML = '';
    for (const tool of state.fetchedToolsList) {
        const title = (tool.title && tool.title[state.currentLang]) || (tool.title && tool.title['en']) || 'No Title';
        const desc = (tool.description && tool.description[state.currentLang]) || (tool.description && tool.description['en']) || '';
        toolsHTML += `
          <a href="${tool.url}" target="_blank" rel="noopener noreferrer" class="tool-card">
            <span class="material-symbols-outlined tool-card-icon">${tool.icon || 'extension'}</span>
            <div class="tool-card-content">
              <h4 class="tool-card-title">${title}</h4>
              <p class="tool-card-desc">${desc}</p>
            </div>
          </a>
        `;
    }
    dom.toolListContainer.innerHTML = toolsHTML;
}

export async function updateInterfaceVisibility() {
     try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          const url = tab?.url || '';
          const isOnFlow = url.startsWith("https://labs.google/fx/") || url.startsWith("https://veo.genaipro.vn/fx/");
          dom.mainInterface.style.display = isOnFlow ? 'flex' : 'none';
          dom.wrongPageInterface.style.display = isOnFlow ? 'none' : 'flex';
          if (dom.wrongPageMessageElement && !isOnFlow) {
              dom.wrongPageMessageElement.innerHTML = i18n('wrong_page_message');
          }
     } catch (e) {
          dom.mainInterface.style.display = 'none';
          dom.wrongPageInterface.style.display = 'flex';
          if (dom.wrongPageMessageElement) {
              dom.wrongPageMessageElement.innerHTML = i18n('wrong_page_message');
          }
     }
}

export function updateButtonStates() {
    const isAnyActivityRunning = state.isRunning || !!state.downloadInterval || !!state.finalScanTimerId;
    const pendingJobExists = state.masterQueue.some(j => j.status === 'pending');
    
    dom.mainActionButton.disabled = (!state.isRunning && !!state.finalScanTimerId) || (state.masterQueue.length === 0 && !state.isRunning) || (!pendingJobExists && !state.isRunning);
    
    updateMainButton();
    dom.stopButton.disabled = !isAnyActivityRunning;
    dom.clearQueueButton.disabled = isAnyActivityRunning || state.masterQueue.length === 0;

    if (dom.queueResetAllButton) {
        const canReset = state.masterQueue.some(j => j.status === 'done' || j.status === 'failed');
        dom.queueResetAllButton.disabled = isAnyActivityRunning || !canReset;
    }
    if (dom.queueDeleteAllButton) {
        dom.queueDeleteAllButton.disabled = isAnyActivityRunning || state.masterQueue.length === 0;
    }
     
     if (!state.isRunning) {
         updateUIAfterModeChange();
     }
}

export function updateMainButton() {
    const icon = dom.mainActionButton.querySelector('.material-symbols-outlined');
    const text = dom.mainActionButton.querySelector('span:last-child');
    if (!icon || !text) return;

    if (!state.isRunning && (state.downloadInterval || state.finalScanTimerId)) {
        icon.textContent = 'play_arrow'; text.textContent = i18n('start_button'); dom.mainActionButton.title = i18n('start_button_title');
    } else if (!state.isRunning) {
        icon.textContent = 'play_arrow'; text.textContent = i18n('start_button'); dom.mainActionButton.title = i18n('start_button_title');
    } else if (state.isPaused) {
        icon.textContent = 'play_arrow'; text.textContent = i18n('continue_button'); dom.mainActionButton.title = i18n('continue_button_title');
    } else {
        icon.textContent = 'pause'; text.textContent = i18n('pause_button'); dom.mainActionButton.title = i18n('pause_button_title');
    }
}

export function updateFailedPromptsUI() {
    dom.failedPromptsDisplay.innerHTML = '';
    
    const sortedList = state.failedPromptsList.sort((a, b) => {
        if (a.index != null && b.index != null) return a.index - b.index;
        else if (a.index != null) return -1;
        else if (b.index != null) return 1;
        return 0;
    });

    sortedList.forEach(item => {
        const div = document.createElement('div');
        const displayKey = item.key.length > 100 ? item.key.substring(0, 97) + "..." : item.key;
        const displayText = (item.index != null) 
            ? `${item.key}` 
            : item.key; 
            
        div.textContent = displayText; 
        div.title = `Tác vụ #${item.index || 'N/A'}: ${item.key}\nLý do: ${item.reason}`;
        dom.failedPromptsDisplay.appendChild(div);
    });
    dom.failedSummary.textContent = i18n('failed_prompts_summary', { count: state.failedPromptsList.length });
}

export function updateProgressBar(taskCompleted, taskTotal, jobCompleted = 0, jobTotal = 0) {
    if (dom.progressBar) {
        let overallProgress = 0;
        if (jobTotal > 0) {
            const jobWeight = 100 / jobTotal;
            const taskProgress = (taskTotal > 0) ? (taskCompleted / taskTotal) : 0;
            overallProgress = (jobCompleted * jobWeight) + (taskProgress * jobWeight);
        } else if (taskTotal > 0) {
            overallProgress = (taskCompleted / taskTotal) * 100;
        }
        dom.progressBar.value = overallProgress;
    }
}

export function updateLiveStatus(message, type = 'info') {
    if (!dom.liveStatus) return;
    const colorMap = { 'info': 'var(--text-color)', 'success': 'var(--success-color)', 'warn': 'var(--warning-color)', 'error': 'var(--error-color)', 'CRITICAL': 'var(--error-color)' };
    dom.liveStatus.textContent = message;
    dom.liveStatus.style.color = colorMap[type];
    
    if (state.isRunning && state.masterQueue.length > 0 && state.currentJobIndex < state.masterQueue.length) {
        const job = state.masterQueue[state.currentJobIndex];
        if (job) {
            const jobStatus = `[Job ${state.currentJobIndex + 1}/${state.masterQueue.length}]`;
            dom.liveStatus.textContent = `${jobStatus} ${message}`;
            return;
        }
    }
    dom.liveStatus.textContent = message;
}

export function logMessage(message, type = 'info') {
    if (!dom.logDisplay) return;
    const iconMap = { system: '🔵', success: '🟢', warn: '🟡', error: '🔴', info: '⚪️', 'CRITICAL': '🔴' };
    const entry = document.createElement('div');
    const safeMessage = String(message).replace(/<|>/g, "&lt;");
    entry.innerHTML = `<span style="color: #9aa0a6; margin-right: 5px;">${new Date().toLocaleTimeString('vi-VN')}</span> ${iconMap[type] || '⚪️'} ${safeMessage}`;
    dom.logDisplay.appendChild(entry);
    dom.logDisplay.scrollTop = dom.logDisplay.scrollHeight;
}

export function updateUIAfterModeChange() {
    if (state.currentMode === 'image-to-video') {
        dom.imageModeContainer.style.display = 'block';
        dom.promptListTitle.textContent = i18n('prompt_list_for_images');
        dom.promptsTextarea.placeholder = i18n('prompt_placeholder');
        dom.aspectRatioSelector.disabled = false;
    } else { 
        dom.imageModeContainer.style.display = 'none';
        dom.promptListTitle.textContent = i18n('prompt_list');
        dom.promptsTextarea.placeholder = i18n('prompt_placeholder');
        dom.aspectRatioSelector.disabled = false;
    }
}

export function updateQueueModal() {
    if (!dom.queueTableBody || !dom.queueListDisplay) return;

    dom.queueTableBody.innerHTML = '';
    const queueTable = dom.queueTableBody.parentElement;
    const emptyMessage = dom.queueListDisplay.querySelector('.queue-list-empty-message');

    if (state.masterQueue.length === 0) {
        queueTable.classList.add('empty-queue');
        if(emptyMessage) emptyMessage.style.display = 'block';
    } else {
        queueTable.classList.remove('empty-queue');
        if(emptyMessage) emptyMessage.style.display = 'none';
        
        state.masterQueue.forEach((job, index) => {
            const tr = document.createElement('tr');
            tr.dataset.jobId = job.id;
            
            const desc = job.mode === 'image-to-video'
                ? i18n('job_summary_image', { count: job.images.length })
                : i18n('job_summary_text', { count: job.prompts.length });
            
            const modeText = job.mode === 'image-to-video' ? i18n('mode_image') : i18n('mode_text');

            let progressText = '';
            const isPending = job.status === 'pending';
            const isRunning = job.status === 'running';

            switch(job.status) {
                case 'pending':
                    progressText = i18n('job_status_pending');
                    break;
                case 'running':
                    progressText = `${i18n('job_status_running')} (${job.progress.completed}/${job.progress.total})`;
                    break;
                case 'done':
                    progressText = i18n('job_status_done');
                    break;
                case 'failed':
                    progressText = i18n('job_status_failed'); 
                    break;
                default:
                    progressText = job.status;
            }

            const tdIndex = document.createElement('td');
            tdIndex.textContent = index + 1;
            tr.appendChild(tdIndex);

            const tdDesc = document.createElement('td');
            tdDesc.innerHTML = `
                <div class="queue-job-desc">${desc}</div>
                <div class="queue-job-mode">${modeText}</div>
            `;
            tr.appendChild(tdDesc);

            const tdFolder = document.createElement('td');
            if (isPending) {
                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'queue-folder-input';
                input.value = job.downloadFolder;
                input.dataset.jobId = job.id;
                input.title = i18n('queue_edit_folder_title');
                tdFolder.appendChild(input);
            } else {
                tdFolder.textContent = job.downloadFolder;
            }
            tr.appendChild(tdFolder);

            const tdProgress = document.createElement('td');
            tdProgress.textContent = progressText;
            tr.appendChild(tdProgress);

            const tdActions = document.createElement('td');
            tdActions.innerHTML = `
                <button class="queue-job-button queue-reset-job" title="${i18n('queue_reset_job_title')}" data-job-id="${job.id}" ${isPending || isRunning ? 'disabled' : ''}>
                    <span class="material-symbols-outlined">restart_alt</span>
                </button>
                <button class="queue-job-button queue-delete-job" title="${i18n('queue_delete_job_title')}" data-job-id="${job.id}" ${isRunning ? 'disabled' : ''}>
                    <span class="material-symbols-outlined">delete</span>
                </button>
            `;
            tr.appendChild(tdActions);
            
            dom.queueTableBody.appendChild(tr);
        });
    }

    if (dom.queueTaskCount) {
        dom.queueTaskCount.textContent = state.masterQueue.length;
    }
    
    if (dom.queueResetAllButton) {
        const canReset = state.masterQueue.some(j => j.status === 'done' || j.status === 'failed');
        dom.queueResetAllButton.disabled = state.isRunning || !canReset;
    }
    if (dom.queueDeleteAllButton) {
        dom.queueDeleteAllButton.disabled = state.isRunning || state.masterQueue.length === 0;
    }
    
    updateButtonStates();
}