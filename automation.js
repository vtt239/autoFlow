import { dom } from './dom.js';
import { state } from './state.js';
import { logMessage, updateLiveStatus, updateProgressBar, updateButtonStates, updateFailedPromptsUI, updateQueueModal } from './ui.js';
import { i18n } from './i18n.js';
import { injectScript, clickNewProjectButton, scanExistingVideos, setInitialSettings, selectImageMode, selectTextMode, processImageAndPromptOnPage, processPromptOnPage, clickElementByXPath, scanForQueueFullPopup } from './injector.js';
import { getProjectIdFromUrl, readFileAsDataURL, getRandomWait, pauseIfNeeded, interruptibleSleep, interruptibleSleepAndScan, waitForTabLoad } from './utils.js';
import { startScanner, stopScanner } from './scanner.js';
import { getImage } from './db.js';

export function addFailedPrompt(item, reason, index, jobIndex) {
    const key = (typeof item === 'string') ? item : (item.name || 'unknown file');
    const uniqueKey = `job${jobIndex+1}_${key}`;
    if (!state.failedPromptsList.some(p => p.key === uniqueKey)) {
        const newItem = { 
            key: uniqueKey, 
            item: item, 
            reason: reason, 
            index: index 
        };
        state.failedPromptsList.push(newItem);
        updateFailedPromptsUI();
        
        const job = state.masterQueue[jobIndex];
        if (job) {
            const failedTask = state.masterTaskList.find(t => t.jobId === job.id && t.index === index);
            if (failedTask) {
                failedTask.status = 'failed';
            }
        }
    }
}

async function applyGridView() {
    if (!state.selectors.GRID_VIEW_BUTTON_XPATH) {
        logMessage(i18n('log_grid_view_selector_not_found'), 'warning');
        return;
    }
    logMessage(i18n('log_applying_grid_view'), "info");
    const clicked = await injectScript(clickElementByXPath, [state.selectors.GRID_VIEW_BUTTON_XPATH]);
    
    if (clicked === true) {
        logMessage(i18n('log_grid_view_clicked'), 'info');
        await interruptibleSleep(500);
    }
    else if (clicked === false) logMessage(i18n('log_grid_view_not_clickable'), 'warning');
    else logMessage(i18n('log_grid_view_xpath_error'), 'warning');
}

export async function applyPageSettings(job) {
    await interruptibleSleep(2000); 
    
    try {
        await chrome.tabs.setZoom(state.flowTabId, 0.5);
    } catch (e) {
        logMessage(i18n('log_set_zoom_fail'), "warn");
    }
    
    await applyGridView();
    
    try {
        const existingUrls = await injectScript(scanExistingVideos); 
        if (Array.isArray(existingUrls) && existingUrls.length > 0) {
            existingUrls.forEach(url => state.downloadedVideoUrls.add(url));
            logMessage(i18n('log_initial_scan_found', { count: existingUrls.length }), 'info');
        }
    } catch (scanError) {
            logMessage(i18n('log_scan_existing_fail'), 'warn');
    }
    
    // Select mode FIRST before applying settings
    let modeSelected = false;
    if (job.mode === 'image-to-video') {
        modeSelected = await injectScript(selectImageMode);
    } else { 
        modeSelected = await injectScript(selectTextMode);
    }
    
    if (!modeSelected) {
         logMessage(i18n('log_cannot_select_mode_after_reload', { mode: job.mode }), 'error');
         return false;
    }
    
    // Wait a bit after mode selection before applying settings
    await interruptibleSleep(1000);
    
    const videoCount = job.repeatCount || "1";
    const model = job.model || "default";
    const aspectRatio = job.aspectRatio || "landscape"; 
    
    const settingsApplied = await injectScript(setInitialSettings, [videoCount, model, aspectRatio]); 
    if (!settingsApplied) {
        logMessage(i18n('log_settings_fail'), 'error');
        return false;
    }
    
    logMessage(i18n('log_settings_applied'), 'info');
    return true;
}

export async function startQueue(runFirstJobOnCurrentPage = false) {
    if (state.zoomResetTimerId) { clearTimeout(state.zoomResetTimerId); state.zoomResetTimerId = null; }
    if (state.finalScanTimerId) { clearInterval(state.finalScanTimerId); state.finalScanTimerId = null; }
    
    const firstJobIndex = state.masterQueue.findIndex(j => j.status === 'pending');
    
    if (firstJobIndex === -1) {
        logMessage(i18n('log_no_pending_jobs'), 'warn');
        return; 
    }
    
    try {
        if (Object.keys(state.selectors).length === 0) {
             throw new Error(i18n('log_load_selectors_fail'));
        }
        
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id) throw new Error(i18n('log_no_active_tab'));
        state.flowTabId = tab.id;
        
        state.isRunning = true;
        state.stopRequested = false;
        state.isPaused = false;
        state.currentJobIndex = firstJobIndex;
        state.failedPromptsList = [];
        state.masterTaskList = [];
        updateButtonStates();
        updateFailedPromptsUI();
        dom.logDisplay.innerHTML = '';
        
        logMessage(i18n('log_session_ready'), 'system');
        
        await runNextJob(runFirstJobOnCurrentPage);
        
    } catch (error) {
        logMessage(i18n('status_start_error', { error: error.message }), "CRITICAL");
        updateLiveStatus(i18n('status_start_error', { error: error.message }), 'error');
        resetState(i18n('reset_error'));
    }
}

async function runNextJob(runOnCurrentPage = false) {
    if (state.stopRequested) {
        resetState(i18n('reset_user_stop'));
        return;
    }
    
    if (state.finalScanTimerId) {
        clearInterval(state.finalScanTimerId);
        state.finalScanTimerId = null;
    }
    
    state.currentJobIndex = state.masterQueue.findIndex((j, i) => j.status === 'pending' && i >= state.currentJobIndex);

    if (state.currentJobIndex === -1) {
        logMessage(i18n('log_all_jobs_complete'), 'system');
        updateLiveStatus(i18n('log_all_jobs_complete'), 'success');
        
        resetState(null); 
        updateButtonStates();
        return;
    }
    
    const currentJob = state.masterQueue[state.currentJobIndex];
    currentJob.status = 'running';
    updateQueueModal();
    
    const videosPerTask = parseInt(currentJob.repeatCount, 10) || 1;
    
    const startFrom = currentJob.startFrom || 1;
    let startIndex = Math.max(0, startFrom - 1);
    
    if (currentJob.currentIndex > 0 && currentJob.currentIndex > startIndex) {
        startIndex = currentJob.currentIndex;
    } else {
        currentJob.currentIndex = startIndex;
    }
    
    state.taskList = [];
    if (currentJob.mode === 'image-to-video') {
        // Group images in pairs: every 2 images = 1 task (START + END frame)
        for (let i = 0; i < currentJob.images.length; i += 2) {
            const taskIndex = Math.floor(i / 2) + 1;
            const startImage = currentJob.images[i];
            const endImage = (i + 1 < currentJob.images.length) ? currentJob.images[i + 1] : null;
            
            const task = {
                index: taskIndex,
                item: startImage, // START image
                endImage: endImage, // END image (null if odd number of images)
                prompt: currentJob.prompts[taskIndex - 1] || currentJob.prompts[currentJob.prompts.length - 1],
                status: "pending",
                expectedVideos: videosPerTask,
                foundVideos: 0,
                jobId: currentJob.id
            };
            state.taskList.push(task);
            state.masterTaskList.push(task);
        }
    } else {
        for (let i = 0; i < currentJob.prompts.length; i++) {
            const taskIndex = i + 1;
            const task = {
                index: taskIndex,
                item: currentJob.prompts[i],
                prompt: currentJob.prompts[i],
                status: "pending",
                expectedVideos: videosPerTask,
                foundVideos: 0,
                jobId: currentJob.id
            };
            state.taskList.push(task);
            state.masterTaskList.push(task);
        }
    }
    
    state.promptList = state.taskList.map(t => t.item);
    state.currentMode = currentJob.mode;
    state.currentIndex = currentJob.currentIndex;
    
    await processJob(currentJob, runOnCurrentPage);
}

async function processJob(job, runOnCurrentPage) {
    
    let effectiveRunOnCurrentPage = runOnCurrentPage && (await chrome.tabs.get(state.flowTabId)).url?.includes("/tools/flow/project");

    try {
        if (!effectiveRunOnCurrentPage) {
             state.downloadedVideoUrls.clear();
             updateLiveStatus(i18n('status_creating_project'), 'info');
             logMessage(i18n('log_starting_job', { index: state.currentJobIndex + 1 }), 'system');
             
             await chrome.tabs.update(state.flowTabId, { url: "https://labs.google/fx/tools/flow" });
             
             await new Promise((resolve, reject) => {
                  const listener = (tabId, changeInfo, updatedTab) => {
                       if (tabId === state.flowTabId && updatedTab.url?.includes("/tools/flow") && !updatedTab.url?.includes("/project") && changeInfo.status === 'complete') {
                            chrome.tabs.onUpdated.removeListener(listener);
                            resolve();
                       }
                       else if (tabId === state.flowTabId && changeInfo.status === 'complete' && !updatedTab.url?.includes("/tools/flow")) {
                            if (!updatedTab.url?.includes("accounts.google.com")) {
                                 chrome.tabs.onUpdated.removeListener(listener);
                                 reject(new Error(i18n('log_nav_error_or_unexpected_page', { url: updatedTab.url })));
                            }
                       }
                  };
                  chrome.tabs.onUpdated.addListener(listener);
                  setTimeout(() => { 
                      chrome.tabs.onUpdated.removeListener(listener); 
                      reject(new Error(i18n('log_timeout_nav_homepage')));
                  }, 60000);
             });
             
             await interruptibleSleep(2000);
             if (state.stopRequested) { resetState(i18n('reset_user_stop')); return; }
             
             logMessage(i18n('log_homepage_loaded'), "info");
             const clicked = await injectScript(clickNewProjectButton);
             if (!clicked) {
                 throw new Error(i18n('log_click_new_project_fail'));
             }
             
             logMessage(i18n('log_wait_for_project'), "info");
             await new Promise((resolve, reject) => {
                  const listener = (tabId, changeInfo, updatedTab) => {
                       if (tabId === state.flowTabId && updatedTab.url?.includes("/project/") && changeInfo.status === 'complete') {
                            chrome.tabs.onUpdated.removeListener(listener);
                            resolve();
                       }
                       else if (tabId === state.flowTabId && changeInfo.status === 'complete' && !updatedTab.url?.includes("/project/")) {
                           if (updatedTab.url?.includes("/tools/flow")) {
                                chrome.tabs.onUpdated.removeListener(listener);
                                reject(new Error(i18n('log_fail_nav_from_homepage')));
                           }
                           else if (!updatedTab.url?.includes("accounts.google.com")) {
                                chrome.tabs.onUpdated.removeListener(listener);
                                reject(new Error(i18n('log_unexpected_page_after_click', { url: updatedTab.url })));
                           }
                       }
                  };
                  chrome.tabs.onUpdated.addListener(listener);
                  setTimeout(() => { 
                      chrome.tabs.onUpdated.removeListener(listener); 
                      reject(new Error(i18n('error_timeout_new_project')));
                  }, 60000);
             });
             
             const finalUrl = (await chrome.tabs.get(state.flowTabId)).url;
             state.currentProjectId = getProjectIdFromUrl(finalUrl);
             logMessage(i18n('log_navigated_to_project', {id: state.currentProjectId || 'N/A'}), "info");
             
        } else {
             state.currentProjectId = getProjectIdFromUrl((await chrome.tabs.get(state.flowTabId)).url);
             logMessage(i18n('log_continuing_job', { index: state.currentJobIndex + 1 }), 'system');
             logMessage(i18n('log_continue_on_project', {id: state.currentProjectId || 'N/A'}), "info");
             
             try {
                const existingUrls = await injectScript(scanExistingVideos);
                if (Array.isArray(existingUrls) && existingUrls.length > 0) {
                    existingUrls.forEach(url => state.downloadedVideoUrls.add(url));
                    logMessage(i18n('log_initial_scan_found', { count: existingUrls.length }), 'info');
                }
             } catch (scanError) {
                logMessage(i18n('log_scan_existing_fail'), 'warn');
             }
        }
        
        if (!(await applyPageSettings(job))) {
             throw new Error(i18n('log_apply_initial_settings_fail'));
        }
        
        if (state.stopRequested) { resetState(i18n('reset_user_stop')); return; }
        
        if (state.currentIndex >= state.taskList.length) {
             const errorMsg = i18n('status_invalid_start_pos', { start: state.currentIndex + 1, total: state.taskList.length });
             updateLiveStatus(errorMsg, 'error');
             logMessage(errorMsg, 'error');
             
             job.status = 'done'; 
             updateQueueModal();
             chrome.storage.local.set({ masterQueue: state.masterQueue });
             
             state.currentJobIndex++;
             await runNextJob(false);
             return;
        }
        
        stopScanner();
        
        if (dom.autoDownloadCheckbox.checked) {
            startScanner('main');
            logMessage(i18n('log_scanner_started', { interval: state.scanIntervalMs / 1000 }), "info");
        } else {
            logMessage(i18n('log_auto_scan_off'), "info");
        }

        state.newlyDownloadedCount = 0;
        state.activeRunMode = state.currentMode;
        chrome.storage.local.set({ lastRunMode: state.currentMode });
        
        await processJobLoop(job);
        
    } catch (error) {
        logMessage(i18n('log_critical_job_error', { index: state.currentJobIndex + 1, error: error.message }), "CRITICAL");
        updateLiveStatus(i18n('status_start_error', { error: error.message }), 'error');
        
        job.status = 'failed';
        updateQueueModal();
        
        state.currentJobIndex++;
        await runNextJob(false);
    }
}

async function pollForQueueClear(attempts, delay, logOffset) {
    for (let i = 1; i <= attempts; i++) {
        await pauseIfNeeded();
        if (state.stopRequested) return 'STOPPED';

        const isQueueFull = await injectScript(scanForQueueFullPopup);
        if (isQueueFull === undefined) {
             return 'ERROR';
        }
        if (!isQueueFull) {
            logMessage(i18n('log_queue_cleared_after_wait'), 'info');
            return 'CLEARED';
        }
        
        const logMsg = i18n('log_queue_full_retrying', { attempt: i + logOffset, total: 30 });
        logMessage(logMsg, 'warn');
        updateLiveStatus(logMsg, 'warn');
        
        await interruptibleSleep(delay);
    }
    return 'STILL_FULL';
}

async function handleQueueFull() {
    let result;

    result = await pollForQueueClear(10, 10000, 0); 
    if (result === 'CLEARED') return true;
    if (result === 'STOPPED' || result === 'ERROR') return false; 

    logMessage(i18n('log_queue_full_wait_30s'), 'warn');
    await interruptibleSleep(30000); 
    if (state.stopRequested) return false;

    result = await pollForQueueClear(10, 10000, 10); 
    if (result === 'CLEARED') return true;
    if (result === 'STOPPED' || result === 'ERROR') return false;

    return false;
}

async function handleQueueFullAfterReload() {
    let result = await pollForQueueClear(10, 10000, 20); 
    if (result === 'CLEARED') return true;
    if (result === 'STOPPED' || result === 'ERROR') return false; 

    const errorMsg = i18n('log_queue_full_gave_up');
    logMessage(errorMsg, 'CRITICAL');
    resetState(errorMsg);
    return false;
}

async function processJobLoop(job) {
    const totalTasks = state.taskList.length;
    const aspectRatio = job.aspectRatio || "landscape"; 
    
    while (state.currentIndex < totalTasks && state.isRunning && !state.stopRequested) {
        await pauseIfNeeded();
        if (state.stopRequested) break;
        
        const task = state.taskList[state.currentIndex];
        let taskHasFailed = false;
        let isPolicyError = false; // Đánh dấu nếu gặp lỗi policy
        
        job.progress.completed = state.currentIndex;
        updateQueueModal();
        
        for (let retry = 0; retry <= state.MAX_RETRIES; retry++) {
            await pauseIfNeeded();
            if (state.stopRequested) break;
            
            if (retry > 0) {
                logMessage(i18n('log_retry_task', { index: task.index, retry: retry }), "warn");
                
                if (dom.autoDownloadCheckbox.checked) {
                    await interruptibleSleep(state.scanIntervalMs);
                }
                
                try {
                    await new Promise((resolve, reject) => {
                        chrome.tabs.reload(state.flowTabId, { bypassCache: true }, () => {
                            if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
                            resolve();
                        });
                    });
                    await waitForTabLoad(state.flowTabId);
                    
                    if (!(await applyPageSettings(job))) {
                         throw new Error(i18n('log_settings_fail'));
                    }
                } catch (e) {
                    if (e.message === i18n('reset_user_stop')) {
                        logMessage(i18n('reset_user_stop'), 'warn');
                        taskHasFailed = true;
                        break; 
                    }
                    const errorMsg = i18n('log_page_reload_fail') + `: ${e.message}`;
                    logMessage(errorMsg, "CRITICAL");
                    addFailedPrompt(task.item, errorMsg, task.index, state.currentJobIndex);
                    taskHasFailed = true;
                    break;
                }
                
                const stillFull = await handleQueueFullAfterReload();
                if (!stillFull) {
                    taskHasFailed = true; 
                    break;
                }
            }
            
            let statusMessage, success;
            updateProgressBar(state.currentIndex, totalTasks, state.currentJobIndex, state.masterQueue.length);
            
            if (job.mode === 'image-to-video') {
                const startImageMetadata = task.item;
                const endImageMetadata = task.endImage;
                
                if (endImageMetadata) {
                    statusMessage = i18n('log_processing_image', { index: task.index, total: totalTasks, retry: retry, maxRetry: state.MAX_RETRIES }) + ` (START + END)`;
                } else {
                    statusMessage = i18n('log_processing_image', { index: task.index, total: totalTasks, retry: retry, maxRetry: state.MAX_RETRIES }) + ` (START only)`;
                }
                logMessage(statusMessage, 'info');
                updateLiveStatus(statusMessage, 'info');
                
                let dataUrl, endDataUrl = null, endFileName = null, endFileType = null;
                try {
                    // Get START image
                    const startFileObject = await getImage(startImageMetadata.id);
                    if (!startFileObject) {
                        success = 'FILE_READ_ERROR';
                    } else {
                        dataUrl = await readFileAsDataURL(startFileObject);
                    }
                    
                    // Get END image if available
                    if (endImageMetadata) {
                        const endFileObject = await getImage(endImageMetadata.id);
                        if (endFileObject) {
                            endDataUrl = await readFileAsDataURL(endFileObject);
                            endFileName = endImageMetadata.name;
                            endFileType = endImageMetadata.type;
                            logMessage(`✓ Using END image: ${endFileName}`, 'info');
                        } else {
                            logMessage(`⚠ END image not found in DB`, 'warn');
                        }
                    }
                } catch (e) {
                    success = 'FILE_READ_ERROR';
                }
                
                if (success !== 'FILE_READ_ERROR') {
                    if (!dataUrl) {
                        success = 'FILE_READ_ERROR';
                    } else {
                        // Pass END image parameters if available
                        success = await injectScript(processImageAndPromptOnPage, [
                            dataUrl,
                            startImageMetadata.name,
                            startImageMetadata.type,
                            task.prompt,
                            aspectRatio,
                            state.selectors,
                            endDataUrl,
                            endFileName,
                            endFileType
                        ]);
                    }
                }

            } else { 
                statusMessage = i18n('log_processing', { index: task.index, total: totalTasks, retry: retry, maxRetry: state.MAX_RETRIES });
                logMessage(statusMessage, 'info');
                updateLiveStatus(statusMessage, 'info');
                
                success = await injectScript(processPromptOnPage, [task.prompt, state.selectors.PROMPT_TEXTAREA_ID, state.selectors.GENERATE_BUTTON_XPATH]);
            }
            
            if (success === true) {
                logMessage(i18n('log_submit_success', { index: task.index }), 'success');
                taskHasFailed = false;
                break; 
            } else if (success === 'QUEUE_FULL') {
                logMessage(i18n('log_queue_full'), 'warn');
                const cleared = await handleQueueFull();
                if (cleared) {
                    retry--; 
                    continue;
                } else {
                    taskHasFailed = true; 
                    if (retry === state.MAX_RETRIES) {
                        logMessage(i18n('log_queue_full_gave_up'), 'error');
                        addFailedPrompt(task.item, i18n('log_queue_full'), task.index, state.currentJobIndex);
                    }
                    continue; 
                }
            } else {
                taskHasFailed = true;
                let reason = i18n('reason_unknown');
                const filename = (job.mode === 'image-to-video') ? task.item.name : 'N/A';
                if (success === 'POLICY_IMAGE') reason = i18n('log_policy_error_image', {filename: filename});
                else if (success === 'POLICY_PROMPT') reason = i18n('log_policy_error_prompt');
                else if (success === 'FILE_READ_ERROR') reason = i18n('log_file_read_error', {filename: filename});
                else if (success === false) reason = (job.mode === 'image-to-video') ? i18n('log_image_inject_fail') : i18n('log_submit_fail');
                
                logMessage(reason, 'error');
                
                if (success === 'POLICY_IMAGE' || success === 'POLICY_PROMPT') {
                    isPolicyError = true; // Đánh dấu là lỗi Policy
                    addFailedPrompt(task.item, reason, task.index, state.currentJobIndex);
                    break; // Thoát vòng lặp retry ngay lập tức
                }
                
                if (retry === state.MAX_RETRIES) {
                    logMessage(i18n('log_skip_task', { index: task.index, maxRetry: state.MAX_RETRIES }), 'error');
                    addFailedPrompt(task.item, reason, task.index, state.currentJobIndex);
                }
            }
            
        } 
        
        if (state.stopRequested) break; 
        
        // Điều kiện chờ: Thành công HOẶC Lỗi Policy
        if (!taskHasFailed || isPolicyError) {
            const waitTime = getRandomWait(dom.minInitialWaitTimeInput.value, dom.maxInitialWaitTimeInput.value);
            logMessage(i18n('log_wait_for_video', { seconds: Math.round(waitTime/1000) }), 'info');
            
            if (isPolicyError) {
                // Nếu là lỗi Policy, chỉ ngủ (Sleep) cho hết giờ chứ không quét (Scan)
                // để tránh việc tool quét thấy lỗi lại và báo lỗi lần nữa
                await interruptibleSleep(waitTime); 
            } else {
                // Nếu chạy bình thường thì dùng SleepAndScan để tìm lỗi phát sinh (nếu có)
                const waitResult = await interruptibleSleepAndScan(waitTime);
                if (waitResult === 'STOPPED') {
                    break; 
                }
                
                if (waitResult === 'POLICY_ERROR') {
                    logMessage(i18n('log_policy_error_prompt'), 'error');
                    taskHasFailed = true; 
                }
            }
        }
        
        if (state.stopRequested) break; 
        
        if (!taskHasFailed) {
            logMessage(i18n('log_prompt_completed', { index: task.index }), 'system');
        }
        
        state.currentIndex++;
        job.currentIndex = state.currentIndex;
    } 
    
    if (state.stopRequested) { 
        job.status = 'pending';
        updateQueueModal();
        resetState(i18n('reset_user_stop')); 
    }
    else if (state.isRunning) {
         job.status = 'done';
         job.progress.completed = totalTasks;
         updateQueueModal();
         chrome.storage.local.set({ masterQueue: state.masterQueue });
         
         if (dom.autoDownloadCheckbox.checked) {
            logMessage(i18n('log_job_scan_started', { index: state.currentJobIndex + 1 }), 'system');
            updateLiveStatus(i18n('log_job_scan_started', { index: state.currentJobIndex + 1 }), 'info');

            const startTime = Date.now();
            const maxWaitMs = 180000;
            const checkIntervalMs = 5000;

            state.finalScanTimerId = setInterval(async () => {
                if (state.currentJobIndex >= state.masterQueue.length || !state.masterQueue[state.currentJobIndex]) {
                    clearInterval(state.finalScanTimerId);
                    state.finalScanTimerId = null;
                    return;
                }
                
                const currentJobId = state.masterQueue[state.currentJobIndex].id;
                const tasksForThisJob = state.masterTaskList.filter(t => t.jobId === currentJobId);
                const allTasksComplete = tasksForThisJob.length > 0 && tasksForThisJob.every(t => t.status === 'complete' || t.status === 'failed');
                const timeElapsed = Date.now() - startTime;
                
                let shouldStop = false;
                let logKey = '';

                if (allTasksComplete) {
                    logKey = 'log_job_scan_complete_early';
                    shouldStop = true;
                } else if (timeElapsed >= maxWaitMs) {
                    logKey = 'log_job_scan_timeout';
                    shouldStop = true;
                }

                if (shouldStop) {
                    logMessage(i18n(logKey, { index: state.currentJobIndex + 1 }), 'success');
                    clearInterval(state.finalScanTimerId);
                    state.finalScanTimerId = null;
                    
                    state.currentJobIndex++;
                    await runNextJob(false);
                }
                
            }, checkIntervalMs);

         } else {
            state.currentJobIndex++;
            await runNextJob(false); 
         }
    }
}

export function resetState(message) {
    stopScanner();
    
    if (state.finalScanTimerId) {
        clearInterval(state.finalScanTimerId);
        state.finalScanTimerId = null;
    }
    
    if (state.flowTabId) {
        const finalTabId = state.flowTabId;
        if (state.zoomResetTimerId) clearTimeout(state.zoomResetTimerId);
        
        state.zoomResetTimerId = setTimeout(() => {
            try {
                chrome.tabs.get(finalTabId, (tab) => {
                    if (tab && tab.id === finalTabId) {
                        chrome.tabs.setZoom(finalTabId, 1.0).catch(e => {});
                    }
                });
            }
            catch (e) { }
            state.zoomResetTimerId = null;
        }, 500);
    }
    
    state.isRunning = false; 
    state.stopRequested = false; 
    state.isPaused = false; 
    state.currentIndex = 0;
    state.currentJobIndex = 0;
    
    state.flowTabId = null; 
    state.currentProjectId = null; 
    state.newlyDownloadedCount = 0;
    state.imageFileList = [];
    state.promptList = [];
    state.taskList = [];
    state.masterTaskList = [];
    
    state.masterQueue.forEach(job => {
        if (job.status === 'running') {
            job.status = 'pending';
        }
    });
    
    if(dom.imageFileSummary) dom.imageFileSummary.style.display = 'none';
    if(dom.imageCount) dom.imageCount.textContent = '0';
    if(dom.imageInput) dom.imageInput.value = null;
    state.activeRunMode = null;
    
    chrome.storage.local.set({ lastRunMode: null, masterQueue: state.masterQueue });
    updateQueueModal();
    
    updateButtonStates();
    
    if (!state.isRunning && !state.downloadInterval && !state.finalScanTimerId) {
        if (dom.mainActionButton) dom.mainActionButton.style.display = 'flex';
        if (dom.startNewProjectButton) dom.startNewProjectButton.style.display = 'none';
        if (dom.startCurrentProjectButton) dom.startCurrentProjectButton.style.display = 'none';
        if (dom.progressBar) dom.progressBar.value = 0;
    }
    
    if (message) {
        let statusType = 'warn';
        if (message.includes('✅') || message === i18n('log_all_jobs_complete')) {
            statusType = 'success';
        } else if (message.includes('Lỗi') || message.includes('Error') || message.includes('Stopped') || message.includes('Dừng') || message.includes(i18n('log_queue_full_gave_up')) || message.includes(i18n('error_tab_closed'))) {
            statusType = 'error';
        }

        let logType = statusType;
        if (statusType === 'success' || statusType === 'info') {
            logType = 'system';
        }
        
        logMessage(message, logType);
        updateLiveStatus(message, statusType);
        
    } else {
        updateLiveStatus(i18n('status_ready'));
    }
}