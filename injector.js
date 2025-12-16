import { state } from './state.js';
import { logMessage } from './ui.js';
import { i18n } from './i18n.js';

export async function injectScript(func, args = []) {
    let currentTabId = state.flowTabId;
    if (!currentTabId) {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab?.url?.includes("/tools/flow")) {
                currentTabId = tab.id;
                state.flowTabId = tab.id;
            } else {
                logMessage(i18n('log_critical_error'), 'error');
                return undefined;
            }
        } catch(e) {
             logMessage(i18n('log_critical_error'), 'error');
             return undefined;
        }
    }
    
    try { 
        await chrome.tabs.get(currentTabId); 
    }
    catch (tabError) { 
        if (state.isRunning || state.downloadInterval) {
        }
        throw tabError;
    }
    
    try {
        const results = await chrome.scripting.executeScript({
            target: { tabId: currentTabId },
            func: func,
            args: [...args, state.selectors], 
            world: 'MAIN'
        });
        
        if (chrome.runtime.lastError) {
             const errorMessage = chrome.runtime.lastError.message || i18n('log_unknown_runtime_error');
             if (!state.stopRequested && !errorMessage.includes(i18n('log_connection_error')) && !errorMessage.includes(i18n('log_no_tab_error')) && !errorMessage.includes(i18n('log_receiving_end_error')) && !errorMessage.includes(i18n('log_target_page_error'))) {
                 logMessage(i18n('log_scripting_error', { error: i18n('log_runtime_error', { error: errorMessage }) }), 'error');
             }
             else if (state.isRunning || state.downloadInterval) {
                 if (!errorMessage.includes(i18n('log_no_tab_error')) && !errorMessage.includes(i18n('log_target_page_error'))) {
                 }
             }
             return undefined;
        }
        
        if (results?.[0]?.error) {
            logMessage(i18n('log_scripting_error', { error: i18n('log_injected_script_error', { error: results[0].error.message || results[0].error }) }), 'error'); 
            return undefined;
        }
        
        if (results?.[0]?.result !== undefined) {
            return results[0].result;
        }
        
        return undefined; 
        
    } catch (e) {
        const errorMessage = e.message || String(e);
        if (!state.stopRequested && !errorMessage.includes(i18n('log_connection_error')) && !errorMessage.includes(i18n('log_no_tab_error'))) { 
            logMessage(i18n('log_scan_inject_failed', { error: errorMessage }), 'error'); 
        }
        else if (state.isRunning || state.downloadInterval) { 
        }
        return undefined;
    }
}

export function clickElementByXPath(xpath) {
    try {
        const element = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (element) {
             try {
                 element.click();
                 return true;
             }
             catch (e1) {
                  try {
                      element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
                      return true;
                  }
                  catch (e2) { 
                      return false;
                  }
             }
        }
        return undefined;
    } catch (e) { 
        return undefined;
    }
}

export function clickNewProjectButton(injectedSelectors) {
    const configXPath = injectedSelectors?.NEW_PROJECT_BUTTON_XPATH;
    if (!configXPath) {
        return false;
    }
    
    let button = null;
    
    try {
        button = document.evaluate(configXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    } catch (e) {
        return false;
    }
    
    if (button) {
        try {
            button.click();
            return true;
        } catch (e) {
            return false;
        }
    }
    return false;
}

export async function scanForQueueFullPopup(injectedSelectors) {
    const queueFullPopup = document.evaluate(injectedSelectors.QUEUE_FULL_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    return !!queueFullPopup;
}

export async function processPromptOnPage(prompt, textareaId, buttonXPath, injectedSelectors) {
    if (!textareaId || !buttonXPath) {
        return false;
    }
    
    const promptInput = document.getElementById(textareaId);
    if (!promptInput) { 
        return false;
    }
    
    const effectiveButtonXPath = buttonXPath;
    
    try {
        promptInput.focus(); await new Promise(r => setTimeout(r, 50));
        Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(promptInput, prompt);
        promptInput.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 50));
        promptInput.blur(); await new Promise(r => setTimeout(r, 50));
    } catch (e) { 
        return false;
    }

    for (let i = 0; i < 30; i++) {
        let generateButton = null;
        try {
            generateButton = document.evaluate(effectiveButtonXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        } catch (e) {}
        
        if (generateButton && !generateButton.disabled) {
             try { 
                 generateButton.click(); 
                 
                 await new Promise(r => setTimeout(r, 1000));
                 
                 for (let j = 0; j < 10; j++) {
                    const queueFull = document.evaluate(injectedSelectors.QUEUE_FULL_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                    if (queueFull) {
                        return 'QUEUE_FULL';
                    }
                    
                    const policyErrorPrompt = document.evaluate(injectedSelectors.PROMPT_POLICY_ERROR_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                    if (policyErrorPrompt) {
                        return 'POLICY_PROMPT';
                    }
                    await new Promise(r => setTimeout(r, 1000));
                 }

                 return true; 
             }
             catch (clickError) { 
                 return false;
             }
        }
        await new Promise(resolve => setTimeout(resolve, 200));
    }
     return false;
}

export async function selectImageMode(injectedSelectors) {
    try {
        const modeDropdown = document.evaluate(injectedSelectors.MODE_DROPDOWN_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modeDropdown) { 
            return false;
        }
        
        if (modeDropdown.textContent && (modeDropdown.textContent.includes("Tạo video từ các khung hình") || modeDropdown.textContent.includes("Image-to-Video")) ) {
            return true;
        }
        
        modeDropdown.click();
        await new Promise(r => setTimeout(r, 500));
        
        const modeOption = document.evaluate(injectedSelectors.IMAGE_TO_VIDEO_MODE_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modeOption) { 
            return false;
        }
        
        modeOption.click();
        await new Promise(r => setTimeout(r, 500));
        return true;
    } catch (e) {
        return false;
    }
}

export async function selectTextMode(injectedSelectors) {
    try {
        const modeDropdown = document.evaluate(injectedSelectors.MODE_DROPDOWN_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modeDropdown) { 
            return false;
        }
        
        if (modeDropdown.textContent && (modeDropdown.textContent.includes("Từ văn") || modeDropdown.textContent.includes("Text-to-Video")) ) {
            return true;
        }
        
        modeDropdown.click();
        await new Promise(r => setTimeout(r, 500));
        
        const modeOption = document.evaluate(injectedSelectors.TEXT_TO_VIDEO_MODE_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modeOption) { 
            return false;
        }
        
        modeOption.click();
        await new Promise(r => setTimeout(r, 500));
        return true;
    } catch (e) {
        return false;
    }
}

export async function setInitialSettings(videoCount, model, aspectRatio, injectedSelectors) {
    try {
        const settingsButton = document.evaluate(injectedSelectors.SETTINGS_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!settingsButton) { 
            return false;
        }
        settingsButton.click();
        await new Promise(r => setTimeout(r, 1000));
        
        const countMap = {
            "1": injectedSelectors.OUTPUT_NUMBER_ONE_XPATH,
            "2": injectedSelectors.OUTPUT_NUMBER_TWO_XPATH,
            "3": injectedSelectors.OUTPUT_NUMBER_THREE_XPATH,
            "4": injectedSelectors.OUTPUT_NUMBER_FOUR_XPATH
        };
        const countButton = document.evaluate(injectedSelectors.OUTPUT_NUMBER_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!countButton) { 
            return false;
        }
        countButton.click();
        await new Promise(r => setTimeout(r, 500));
        
        const countOption = document.evaluate(countMap[videoCount], document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!countOption) { 
            return false;
        }
        countOption.click();
        await new Promise(r => setTimeout(r, 500));

        const modelMap = {
            "veo2_fast": injectedSelectors.MODEL_VEO_2_FAST_XPATH,
            "veo3_quality": injectedSelectors.MODEL_VEO_3_QUALITY_XPATH,
            "veo2_quality": injectedSelectors.MODEL_VEO_2_QUALITY_XPATH,
            "default": injectedSelectors.MODEL_VEO_3_FAST_XPATH,
            "veo3_fast_low": injectedSelectors.MODEL_VEO_3_FAST_LOW_XPATH
        };
        const modelKeyToUse = (model === 'default' || !modelMap[model]) ? 'default' : model;
        
        const modelButton = document.evaluate(injectedSelectors.MODEL_SELECTION_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modelButton) { 
            return false;
        }
        modelButton.click();
        await new Promise(r => setTimeout(r, 500));
        
        const modelOption = document.evaluate(modelMap[modelKeyToUse], document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!modelOption) { 
            return false;
        }
        modelOption.click();
        await new Promise(r => setTimeout(r, 500));

        const ratioDropdown = document.evaluate(injectedSelectors.ASPECT_RATIO_DROPDOWN_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!ratioDropdown) { 
            return false;
        }
        ratioDropdown.click();
        await new Promise(r => setTimeout(r, 500));
        
        const ratioXPath = (aspectRatio === 'portrait')
            ? injectedSelectors.PORTRAIT_ASPECT_RATIO_XPATH
            : injectedSelectors.LANDSCAPE_ASPECT_RATIO_XPATH;
        const ratioOption = document.evaluate(ratioXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (!ratioOption) { 
            return false;
        }
        ratioOption.click();
        await new Promise(r => setTimeout(r, 500));
        
        document.body.dispatchEvent(new KeyboardEvent('keydown', { 'key': 'Escape', 'keyCode': 27, 'bubbles': true, 'cancelable': true, 'composed': true }));
        await new Promise(r => setTimeout(r, 1000));
        return true;
        
    } catch(e) {
        try {
            document.body.dispatchEvent(new KeyboardEvent('keydown', { 'key': 'Escape', 'keyCode': 27, 'bubbles': true, 'cancelable': true, 'composed': true }));
        } catch(e2) {}
        return false;
    }
}

export async function processImageAndPromptOnPage(dataUrl, fileName, fileType, prompt, aspectRatio, injectedSelectors) {
    try {
        let addImageButton = null;
        let addImageTimeout = 180000;
        const addImageInterval = 500;
        while (addImageTimeout > 0) {
            try { 
                addImageButton = document.evaluate(injectedSelectors.START_IMAGE_ADD_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; 
            } catch (e) { }
            
            if (addImageButton && !addImageButton.disabled) {
                 addImageButton.click();
                 await new Promise(r => setTimeout(r, 2000)); 
                 break;
            }
            
            await new Promise(resolve => setTimeout(resolve, addImageInterval));
            addImageTimeout -= addImageInterval;
        }
        if (addImageTimeout <= 0) {
            return false;
        }
        
        let inputElement = null;
        let inputTimeout = 10000;
        const inputInterval = 250;
        while (inputTimeout > 0) {
            let inputsSnapshot = null;
            try { 
                inputsSnapshot = document.evaluate(injectedSelectors.HIDDEN_FILE_INPUT_XPATH, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
            } catch (e) { 
            }
            if (inputsSnapshot && inputsSnapshot.snapshotLength > 0) {
                    inputElement = inputsSnapshot.snapshotItem(inputsSnapshot.snapshotLength - 1);
                    break;
            }
            
            await new Promise(resolve => setTimeout(resolve, inputInterval));
            inputTimeout -= inputInterval;
        }
        
        if (!inputElement) {
                return false;
        }
        
        const response = await fetch(dataUrl);
        const blob = await response.blob();
        const file = new File([blob], fileName, { type: fileType });
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        inputElement.files = dataTransfer.files;
        inputElement.dispatchEvent(new Event('change', { bubbles: true }));
        
        let uploadSpinner = document.evaluate(injectedSelectors.UPLOAD_SPINNER_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (uploadSpinner) {
            let timeout = 180000;
            const interval = 500;
            while (uploadSpinner && timeout > 0) {
                await new Promise(r => setTimeout(r, interval));
                timeout -= interval;
                uploadSpinner = document.evaluate(injectedSelectors.UPLOAD_SPINNER_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
            }
            if (timeout <= 0) {
                 return false;
            }
        } else {
            await new Promise(r => setTimeout(r, 2000));
        }
        
        const cropRatioDropdown = document.evaluate(injectedSelectors.IMAGE_CROP_RATIO_DROPDOWN_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (cropRatioDropdown) {
            cropRatioDropdown.click();
            await new Promise(r => setTimeout(r, 500));
            const ratioXPath = (aspectRatio === 'portrait') 
                ? injectedSelectors.IMAGE_CROP_RATIO_PORTRAIT_XPATH 
                : injectedSelectors.IMAGE_CROP_RATIO_LANDSCAPE_XPATH;
            
            const ratioOption = document.evaluate(ratioXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
            if (ratioOption) {
                ratioOption.click();
                await new Promise(r => setTimeout(r, 500));
            }
        }
        
        const cropSaveButton = document.evaluate(injectedSelectors.CROP_AND_SAVE_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        if (cropSaveButton) {
            cropSaveButton.click();
            await new Promise(r => setTimeout(r, 1000));
        }
        
        const promptInput = document.getElementById(injectedSelectors.PROMPT_TEXTAREA_ID);
        if (!promptInput) { 
             return false;
        }
        promptInput.focus(); await new Promise(r => setTimeout(r, 50));
        Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(promptInput, prompt);
        promptInput.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 50));
        promptInput.blur(); await new Promise(r => setTimeout(r, 50));
        
        await new Promise(r => setTimeout(r, 4000)); 
        let generateButton = null;
        let timeout = 180000; 
        const interval = 1000; 
        let timeElapsed = 0;
        
        while (timeElapsed < timeout) {
            try {
                const policyErrorImage = document.evaluate(injectedSelectors.IMAGE_POLICY_ERROR_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                if (policyErrorImage) {
                    return 'POLICY_IMAGE';
                }
            } catch(e) { }
            
            try { 
                generateButton = document.evaluate(injectedSelectors.GENERATE_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; 
            } catch (e) { }
    
            if (generateButton && !generateButton.disabled) {
                 generateButton.click();
                 
                 await new Promise(r => setTimeout(r, 1000));
                 
                 for (let j = 0; j < 10; j++) {
                    const queueFull = document.evaluate(injectedSelectors.QUEUE_FULL_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                    if (queueFull) {
                        return 'QUEUE_FULL';
                    }
                 
                    const policyErrorPrompt = document.evaluate(injectedSelectors.PROMPT_POLICY_ERROR_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                    if (policyErrorPrompt) {
                        return 'POLICY_PROMPT';
                    }
                    await new Promise(r => setTimeout(r, 1000));
                 }

                 return true; 
            }
            
            await new Promise(resolve => setTimeout(resolve, interval));
            timeElapsed += interval;
        }
        
        return false; 
    } catch (e) {
        return false;
    }
}

export function findAndGroupNewVideos(processedUrls, injectedSelectors) {
    const results = [];
    const containerXPath = injectedSelectors.RESULT_CONTAINER_XPATH;
    const promptXPath = injectedSelectors.PROMPT_IN_CONTAINER_XPATH;
    const videoXPath = injectedSelectors.VIDEOS_IN_CONTAINER_XPATH;

    if (!containerXPath || !promptXPath || !videoXPath) {
        return [];
    }

    try {
        const containerIterator = document.evaluate(containerXPath, document, null, XPathResult.ORDERED_NODE_ITERATOR_TYPE, null);
        let container = containerIterator.iterateNext();
        
        while (container) {
            try {
                const promptElement = document.evaluate(promptXPath, container, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                
                if (promptElement && promptElement.textContent) {
                    const foundPromptText = promptElement.textContent.trim();
                    const newVideosInBlock = [];
                    
                    const videoIterator = document.evaluate(videoXPath, container, null, XPathResult.ORDERED_NODE_ITERATOR_TYPE, null);
                    let videoElement = videoIterator.iterateNext();
                    while (videoElement) {
                        const videoSrc = videoElement.getAttribute('src');
                        if (videoSrc && videoSrc.startsWith('http')) {
                            const cleanVideoSrc = videoSrc.split('?')[0];
                            if (!processedUrls.includes(cleanVideoSrc)) {
                                newVideosInBlock.push(videoSrc);
                            }
                        }
                        videoElement = videoIterator.iterateNext();
                    }
                    
                    if (newVideosInBlock.length > 0) {
                        results.push({
                            prompt: foundPromptText,
                            videos: newVideosInBlock
                        });
                    }
                }
            } catch (e) {
            }
            container = containerIterator.iterateNext();
        }
    } catch (e) {
    }
    
    return results;
}

export function scanExistingVideos() {
    const existingUrls = new Set();
    try {
        const videoElements = document.querySelectorAll('video[src^="http"]');
        videoElements.forEach((video) => {
            const videoSrc = video.getAttribute('src');
            if (videoSrc) { 
                existingUrls.add(videoSrc.split('?')[0]); 
            }
        });
    } catch (e) { }
    return Array.from(existingUrls);
}

export function scanForPolicyError(injectedSelectors) {
    const policyError = document.evaluate(injectedSelectors.PROMPT_POLICY_ERROR_POPUP_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    return !!policyError; 
}