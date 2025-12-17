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

export async function processImageAndPromptOnPage(dataUrl, fileName, fileType, prompt, aspectRatio, injectedSelectors, endDataUrl = null, endFileName = null, endFileType = null) {
    console.log('START_IMAGE_ADD_BUTTON_XPATH:', injectedSelectors.START_IMAGE_ADD_BUTTON_XPATH);
    try {
        // Upload START image
        let addImageButton = null;
        let addImageTimeout = 180000;
        const addImageInterval = 500;
        let startInputElement = null;
        while (addImageTimeout > 0) {
            try { 
                addImageButton = document.evaluate(injectedSelectors.START_IMAGE_ADD_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; 
            } catch (e) { }
            
            if (addImageButton && !addImageButton.disabled) {
                 // Count existing input elements BEFORE clicking
                 let initialInputCount = 0;
                 try {
                     const initialSnapshot = document.evaluate(injectedSelectors.HIDDEN_FILE_INPUT_XPATH, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
                     initialInputCount = initialSnapshot.snapshotLength;
                 } catch (e) { }
                 
                 addImageButton.click();
                 await new Promise(r => setTimeout(r, 2000)); 
                 
                 // Wait for NEW input element to appear
                 let inputElement = null;
                 let inputTimeout = 10000;
                 const inputInterval = 250;
                 while (inputTimeout > 0) {
                     let inputsSnapshot = null;
                     try { 
                         inputsSnapshot = document.evaluate(injectedSelectors.HIDDEN_FILE_INPUT_XPATH, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
                     } catch (e) { }
                     
                     // Check if NEW input appeared (count increased)
                     if (inputsSnapshot && inputsSnapshot.snapshotLength > initialInputCount) {
                         // Get the NEWEST input (the one just created)
                         inputElement = inputsSnapshot.snapshotItem(inputsSnapshot.snapshotLength - 1);
                         break;
                     }
                     
                     await new Promise(resolve => setTimeout(resolve, inputInterval));
                     inputTimeout -= inputInterval;
                 }
                 
                 if (!inputElement) {
                     console.error('Could not find NEW input element for START image');
                     return false;
                 }
                 
                 // Upload START image to the NEW input
                 const response = await fetch(dataUrl);
                 const blob = await response.blob();
                 const file = new File([blob], fileName, { type: fileType });
                 const dataTransfer = new DataTransfer();
                 dataTransfer.items.add(file);
                 inputElement.files = dataTransfer.files;
                 inputElement.dispatchEvent(new Event('change', { bubbles: true }));
                 startInputElement = inputElement;
                 
                 break;
            }
            
            await new Promise(resolve => setTimeout(resolve, addImageInterval));
            addImageTimeout -= addImageInterval;
        }
        if (addImageTimeout <= 0) {
            return false;
        }
        
        // Wait for START image upload spinner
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

        // Ensure START image thumbnail is visible before proceeding to END upload
        const startPreviewXPaths = [];
        if (injectedSelectors.START_IMAGE_PREVIEW_XPATH) {
            startPreviewXPaths.push(injectedSelectors.START_IMAGE_PREVIEW_XPATH);
        }
        startPreviewXPaths.push(
            "(//div[contains(@data-testid,'frame-card')])[1]//img[contains(@src,'http') or starts-with(@src,'blob:')]"
        );
        startPreviewXPaths.push(
            "((//button[.//i[normalize-space()='add']])[1]/ancestor::div[contains(@class,'card') or @role='button'])[1]//img[contains(@src,'http') or starts-with(@src,'blob:')]"
        );

        let startPreviewReady = false;
        let startPreviewTimeout = 20000;
        const previewInterval = 500;
        while (startPreviewTimeout > 0 && !startPreviewReady) {
            for (const previewXPath of startPreviewXPaths) {
                if (!previewXPath) continue;
                try {
                    const previewNode = document.evaluate(previewXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                    if (previewNode && typeof previewNode.getAttribute === 'function') {
                        const src = previewNode.getAttribute('src');
                        if (src && src.length > 0) {
                            startPreviewReady = true;
                            break;
                        }
                    }
                } catch (e) {
                    console.warn('START preview XPath evaluation failed:', e);
                }
            }

            if (!startPreviewReady) {
                await new Promise(resolve => setTimeout(resolve, previewInterval));
                startPreviewTimeout -= previewInterval;
            }
        }

        if (!startPreviewReady) {
            console.warn('Timeout waiting for START image preview confirmation before uploading END image. Proceeding anyway.');
        }
        
        // Upload END image if provided
        if (endDataUrl && endFileName && endFileType) {
            // Wait for modal to close completely
            await new Promise(r => setTimeout(r, 1500));
            
            // XPath for END image button (2nd add button)
            const endImageXPath = "(//button[.//i[normalize-space()='add'] and .//div[@data-type='button-overlay']])[1]";
            
            // Wait for END image button to be ready and clickable
            let addEndImageButton = null;
            let endImageTimeout = 180000;
            const endImageInterval = 500;
            while (endImageTimeout > 0) {
                try { 
                    addEndImageButton = document.evaluate(endImageXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; 
                } catch (e) {
                    console.error('END image XPath evaluation failed:', e);
                }
                
                if (addEndImageButton && !addEndImageButton.disabled) {
                     // Count existing input elements BEFORE clicking
                     let initialEndInputCount = 0;
                     let initialFileInputs = [];
                     try {
                         const initialSnapshot = document.evaluate(injectedSelectors.HIDDEN_FILE_INPUT_XPATH, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
                         initialEndInputCount = initialSnapshot.snapshotLength;
                     } catch (e) {
                         console.error('Failed to count initial inputs for END image via selectors:', e);
                     }
                     try {
                         initialFileInputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(el => el.isConnected);
                     } catch (e) {
                         console.error('Failed to capture initial file inputs for END image:', e);
                     }
                     const initialFileInputSet = new Set(initialFileInputs);
                     
                     addEndImageButton.click();
                     await new Promise(r => setTimeout(r, 2000)); 
                     
                     // Wait for NEW input element to appear
                     let endInputElement = null;
                     let endInputTimeout = 10000;
                     const endInputInterval = 250;
                     let lastSnapshot = null;
                     let lastFileInputList = initialFileInputs;
                     while (endInputTimeout > 0) {
                         let inputsSnapshot = null;
                         try { 
                             inputsSnapshot = document.evaluate(injectedSelectors.HIDDEN_FILE_INPUT_XPATH, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
                         } catch (e) { }
                         lastSnapshot = inputsSnapshot;
                         try {
                             lastFileInputList = Array.from(document.querySelectorAll('input[type="file"]')).filter(el => el.isConnected);
                         } catch (e) {
                             lastFileInputList = [];
                         }
                         
                         // Check if NEW input appeared (count increased)
                         if (inputsSnapshot && inputsSnapshot.snapshotLength > initialEndInputCount) {
                             // Get the NEWEST input (the one just created)
                             endInputElement = inputsSnapshot.snapshotItem(inputsSnapshot.snapshotLength - 1);
                             console.log(`✓ Found NEW input for END image (count: ${initialEndInputCount} → ${inputsSnapshot.snapshotLength})`);
                             break;
                         }

                         // Check for new DOM file input not covered by selectors
                         if (!endInputElement && lastFileInputList.length > 0) {
                             const newInputCandidate = lastFileInputList.find(el => !initialFileInputSet.has(el));
                             if (newInputCandidate) {
                                 console.log('✓ Found NEW file input for END image via querySelectorAll fallback.');
                                 endInputElement = newInputCandidate;
                                 break;
                             }
                         }
                         
                         await new Promise(resolve => setTimeout(resolve, endInputInterval));
                         endInputTimeout -= endInputInterval;
                     }
                     
                     if (!endInputElement) {
                         const directInput = addEndImageButton.querySelector('input[type="file"]');
                         if (directInput) {
                             console.warn('Using file input found within END image button (may be reused).');
                             endInputElement = directInput;
                         }
                     }

                     if (!endInputElement && lastSnapshot && lastSnapshot.snapshotLength > 0) {
                         const fallbackInput = lastSnapshot.snapshotItem(lastSnapshot.snapshotLength - 1);
                         if (fallbackInput) {
                             console.warn('No new input detected for END image, falling back to last available hidden input.');
                             endInputElement = fallbackInput;
                         }
                     }

                     if (!endInputElement && startInputElement) {
                         console.warn('Reusing START image input for END image because platform keeps a single file input.');
                         endInputElement = startInputElement;
                     }

                     if (endInputElement) {
                         if (!endInputElement.isConnected) {
                             const connectedFallback = (lastFileInputList || []).find(el => el.isConnected) || document.querySelector('input[type="file"]');
                             if (connectedFallback) {
                                 console.warn('END file input reference was detached, switching to connected fallback input element.');
                                 endInputElement = connectedFallback;
                             }
                         }
                         // Upload END image to the NEW input
                         const endResponse = await fetch(endDataUrl);
                         const endBlob = await endResponse.blob();
                         const endFile = new File([endBlob], endFileName, { type: endFileType });
                         const endDataTransfer = new DataTransfer();
                         endDataTransfer.items.add(endFile);
                         endInputElement.files = endDataTransfer.files;
                         endInputElement.dispatchEvent(new Event('change', { bubbles: true }));
                         
                         // Wait for END image upload spinner
                         let endUploadSpinner = document.evaluate(injectedSelectors.UPLOAD_SPINNER_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                         if (endUploadSpinner) {
                             let timeout = 180000;
                             const interval = 500;
                             while (endUploadSpinner && timeout > 0) {
                                 await new Promise(r => setTimeout(r, interval));
                                 timeout -= interval;
                                 endUploadSpinner = document.evaluate(injectedSelectors.UPLOAD_SPINNER_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                             }
                             if (timeout <= 0) {
                                 console.error('END image upload spinner timeout');
                             }
                         } else {
                             await new Promise(r => setTimeout(r, 2000));
                         }
                         
                         // Crop and save END image
                         const endCropRatioDropdown = document.evaluate(injectedSelectors.IMAGE_CROP_RATIO_DROPDOWN_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                         if (endCropRatioDropdown) {
                             endCropRatioDropdown.click();
                             await new Promise(r => setTimeout(r, 500));
                             const ratioXPath = (aspectRatio === 'portrait') 
                                 ? injectedSelectors.IMAGE_CROP_RATIO_PORTRAIT_XPATH 
                                 : injectedSelectors.IMAGE_CROP_RATIO_LANDSCAPE_XPATH;
                             
                             const endRatioOption = document.evaluate(ratioXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                             if (endRatioOption) {
                                 endRatioOption.click();
                                 await new Promise(r => setTimeout(r, 500));
                             }
                         }
                         
                         const endCropSaveButton = document.evaluate(injectedSelectors.CROP_AND_SAVE_BUTTON_XPATH, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                         if (endCropSaveButton) {
                             endCropSaveButton.click();
                             await new Promise(r => setTimeout(r, 1000));
                         }

                         // Ensure END image thumbnail is visible before proceeding
                         const endPreviewXPaths = [];
                         if (injectedSelectors.END_IMAGE_PREVIEW_XPATH) {
                             endPreviewXPaths.push(injectedSelectors.END_IMAGE_PREVIEW_XPATH);
                         }
                         endPreviewXPaths.push(
                             "(//div[contains(@data-testid,'frame-card')])[2]//img[contains(@src,'http') or starts-with(@src,'blob:')]"
                         );
                         endPreviewXPaths.push(
                             "((//button[.//i[normalize-space()='add'] and .//div[@data-type='button-overlay']])[2]/ancestor::div[contains(@class,'card') or @role='button'])[1]//img[contains(@src,'http') or starts-with(@src,'blob:')]"
                         );

                         let endPreviewReady = false;
                         let endPreviewTimeout = 20000;
                         const endPreviewInterval = 500;
                         while (endPreviewTimeout > 0 && !endPreviewReady) {
                             for (const previewXPath of endPreviewXPaths) {
                                 if (!previewXPath) continue;
                                 try {
                                     const previewNode = document.evaluate(previewXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                                     if (previewNode && typeof previewNode.getAttribute === 'function') {
                                         const src = previewNode.getAttribute('src');
                                         if (src && src.length > 0) {
                                             endPreviewReady = true;
                                             break;
                                         }
                                     }
                                 } catch (e) {
                                     console.warn('END preview XPath evaluation failed:', e);
                                 }
                             }

                             if (!endPreviewReady) {
                                 await new Promise(resolve => setTimeout(resolve, endPreviewInterval));
                                 endPreviewTimeout -= endPreviewInterval;
                             }
                         }

                         if (!endPreviewReady) {
                             console.warn('Timeout waiting for END image preview confirmation before entering prompt. Proceeding anyway.');
                         }
                     } else {
                         console.error('Could not find NEW input element for END image');
                     }
                     
                     break;
                }
                
                await new Promise(resolve => setTimeout(resolve, endImageInterval));
                endImageTimeout -= endImageInterval;
            }
            
            if (endImageTimeout <= 0) {
                console.error('❌ Timeout waiting for END image button to become clickable');
            }
        }
        
        // Enter prompt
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