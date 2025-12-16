import { dom } from './dom.js';
import { state } from './state.js';
import { logMessage, updateLiveStatus } from './ui.js';
import { i18n } from './i18n.js';
import { injectScript, findAndGroupNewVideos } from './injector.js';
import { interruptibleSleep } from './utils.js';

async function scanAndDownloadVideos() {
    if (!dom.autoDownloadCheckbox.checked || !state.flowTabId) return;
    
    let currentJob = null;
    if (state.isRunning && state.masterQueue.length > 0 && state.currentJobIndex < state.masterQueue.length) {
        currentJob = state.masterQueue[state.currentJobIndex];
    }
    
    let pendingTasks = state.masterTaskList.filter(t => t.status === "pending");

    if (pendingTasks.length === 0 && !state.finalScanTimerId) {
        if (!state.isRunning) return; 
    }

    let groupedResults;
    try {
        groupedResults = await injectScript(findAndGroupNewVideos, [Array.from(state.downloadedVideoUrls)]);
    } catch (injectError) {
         if (injectError.message.includes("No tab with id") || injectError.message.includes("Receiving end does not exist")) {
            if (!state.stopRequested) {
                logMessage(i18n('error_tab_closed'), 'error');
            }
            stopScanner();
         } else if (!state.stopRequested) {
            logMessage(i18n('log_scan_error', { error: injectError.message }), 'error'); 
         }
         return;
    }
    
    if (!Array.isArray(groupedResults) || groupedResults.length === 0) {
        return;
    }

    for (const result of groupedResults) {
        const task = state.masterTaskList.find(t => t.prompt.trim() === result.prompt.trim() && t.status === "pending");
        
        if (!task) continue;
        
        const jobForThisTask = state.masterQueue.find(j => j.id === task.jobId);
        if (!jobForThisTask) continue;
        
        const newVideoUrls = result.videos.filter(url => !state.downloadedVideoUrls.has(url.split('?')[0]));
        if (newVideoUrls.length === 0) continue;

        logMessage(i18n('log_scan_found_videos', { count: newVideoUrls.length, prompt: task.prompt.substring(0, 30) + '...' }), 'info');
        
        const subIndices = 'abcdefghijklmnopqrstuvwxyz';

        for (const videoUrl of newVideoUrls) {
            if (task.foundVideos >= task.expectedVideos) break; 
            
            const cleanVideoUrl = videoUrl.split('?')[0];
            if (state.downloadedVideoUrls.has(cleanVideoUrl)) continue; 

            state.downloadedVideoUrls.add(cleanVideoUrl);
            task.foundVideos++;
            state.newlyDownloadedCount++;
            
            const subIndex = subIndices[task.foundVideos - 1] || task.foundVideos;
            const d = new Date();
            const timestamp = `${d.getFullYear()}${(d.getMonth() + 1).toString().padStart(2, '0')}${d.getDate().toString().padStart(2, '0')}_${d.getHours().toString().padStart(2, '0')}${d.getMinutes().toString().padStart(2, '0')}${d.getSeconds().toString().padStart(2, '0')}`;
            
            const filename = `${task.index}.${subIndex}. ${timestamp}.mp4`;
            const folderName = jobForThisTask.downloadFolder || 'Flow Downloads';
            const finalFilename = `${folderName}/${filename}`;

            chrome.runtime.sendMessage({ type: 'downloadFile', url: videoUrl, filename: finalFilename }, (response) => {
                if (chrome.runtime.lastError) {
                    const errorMsg = chrome.runtime.lastError.message || i18n('log_download_runtime_error');
                    if (!state.stopRequested && !errorMsg.includes(i18n('log_connection_error')) && !errorMsg.includes(i18n('log_receiving_end_error'))) {
                        logMessage(i18n('log_download_request_failed', { filename: finalFilename, error: errorMsg }), 'error');
                    }
                    state.downloadedVideoUrls.delete(cleanVideoUrl);
                    task.foundVideos--;
                    state.newlyDownloadedCount--;
                } else if (response?.success) {
                    logMessage(i18n('log_download_video_named', {filename: finalFilename}), 'success');
                    if (task.foundVideos >= task.expectedVideos) {
                        task.status = "complete";
                        logMessage(i18n('log_task_complete', { index: task.index }), 'success');
                    }
                } else {
                    const errorMsg = response?.error || i18n('log_download_unknown_error');
                    logMessage(i18n('log_download_request_failed', { filename: finalFilename, error: errorMsg }), 'error');
                    state.downloadedVideoUrls.delete(cleanVideoUrl); 
                    task.foundVideos--;
                    state.newlyDownloadedCount--;
                }
            });
            await interruptibleSleep(300);
        }
    }
}

export function startScanner(type) {
    stopScanner(); 
    state.downloadInterval = setInterval(scanAndDownloadVideos, state.scanIntervalMs);
}

export function stopScanner() {
    if (state.downloadInterval) {
        clearInterval(state.downloadInterval);
        state.downloadInterval = null;
    }
}