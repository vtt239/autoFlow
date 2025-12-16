export const dom = {
    mainActionButton: null,
    stopButton: null,
    startNewProjectButton: null,
    startCurrentProjectButton: null,
    promptsTextarea: null,
    uploadPromptButton: null,
    fileInput: null,
    progressBar: null,
    liveStatus: null,
    logDisplay: null,
    mainInterface: null,
    wrongPageInterface: null,
    navigateToFlowButton: null,
    startFromInput: null,
    languageSelector: null,
    repeatCountInput: null,
    minInitialWaitTimeInput: null,
    maxInitialWaitTimeInput: null,
    failedPromptsDisplay: null,
    copyFailedButton: null,
    failedSummary: null,
    autoDownloadCheckbox: null,
    openDownloadsSettingsLink: null,
    wrongPageMessageElement: null,
    modeSelector: null,
    imageModeContainer: null,
    imageInput: null,
    uploadImageButton: null,
    imageFileSummary: null,
    imageCount: null,
    promptListTitle: null,
    promptContainer: null,
    aspectRatioSelector: null,
    modelSelector: null,
    imageSortSelector: null,
    toolListContainer: null,
    authorContainer: null,
    donateLinkAnchor: null,
    
    openQueueButton: null,
    queueTaskCount: null,
    addToQueueButton: null,
    clearQueueButton: null,
    
    queueModalOverlay: null,
    closeQueueModal: null,
    queueListDisplay: null,
    queueTableBody: null,
    
    jobDownloadFolderInput: null,
    
    confirmClearQueueModal: null,
    confirmClearQueueButton: null,
    cancelClearQueueButton: null,
    confirmClearQueueMessage: null,

    queueResetAllButton: null,
    queueDeleteAllButton: null,
};

export function queryDOMElements() {
    dom.mainActionButton = document.getElementById('mainActionButton');
    dom.stopButton = document.getElementById('stopButton');
    dom.startNewProjectButton = document.getElementById('startNewProjectButton');
    dom.startCurrentProjectButton = document.getElementById('startCurrentProjectButton');
    dom.promptsTextarea = document.getElementById('prompts');
    dom.uploadPromptButton = document.getElementById('uploadPromptButton');
    dom.fileInput = document.getElementById('fileInput');
    dom.progressBar = document.getElementById('progressBar');
    dom.liveStatus = document.getElementById('liveStatus');
    dom.logDisplay = document.getElementById('logDisplay');
    dom.mainInterface = document.getElementById('main-interface');
    dom.wrongPageInterface = document.getElementById('wrong-page-interface');
    dom.navigateToFlowButton = document.getElementById('navigateToFlowButton');
    dom.startFromInput = document.getElementById('startFromInput');
    dom.languageSelector = document.getElementById('languageSelector');
    dom.repeatCountInput = document.getElementById('repeatCountInput');
    dom.minInitialWaitTimeInput = document.getElementById('minInitialWaitTime');
    dom.maxInitialWaitTimeInput = document.getElementById('maxInitialWaitTime');
    dom.failedPromptsDisplay = document.getElementById('failedPromptsDisplay');
    dom.copyFailedButton = document.getElementById('copyFailedButton');
    dom.failedSummary = document.getElementById('failedSummary');
    dom.autoDownloadCheckbox = document.getElementById('autoDownloadCheckbox');
    dom.openDownloadsSettingsLink = document.getElementById('openDownloadsSettingsLink');
    dom.wrongPageMessageElement = document.getElementById('wrong-page-message');
    dom.modeSelector = document.getElementById('modeSelector');
    dom.imageModeContainer = document.getElementById('imageModeContainer');
    dom.imageInput = document.getElementById('imageInput');
    dom.uploadImageButton = document.getElementById('uploadImageButton');
    dom.imageFileSummary = document.getElementById('imageFileSummary');
    dom.imageCount = document.getElementById('imageCount');
    dom.promptListTitle = document.getElementById('promptListTitle');
    dom.promptContainer = document.getElementById('promptContainer');
    dom.aspectRatioSelector = document.getElementById('aspectRatioSelector');
    dom.modelSelector = document.getElementById('modelSelector');
    dom.imageSortSelector = document.getElementById('imageSortSelector');
    dom.toolListContainer = document.querySelector('#content-tools .tool-list');
    dom.authorContainer = document.getElementById('author-info');
    dom.donateLinkAnchor = document.getElementById('donate-link-anchor');
    
    dom.openQueueButton = document.getElementById('openQueueButton');
    dom.queueTaskCount = document.getElementById('queueTaskCount');
    dom.addToQueueButton = document.getElementById('addToQueueButton');
    dom.clearQueueButton = document.getElementById('clearQueueButton');
    
    dom.queueModalOverlay = document.getElementById('queueModalOverlay');
    dom.closeQueueModal = document.getElementById('closeQueueModal');
    dom.queueListDisplay = document.getElementById('queue-list-display');
    dom.queueTableBody = document.getElementById('queueTableBody');
    
    dom.jobDownloadFolderInput = document.getElementById('jobDownloadFolderInput');
    
    dom.confirmClearQueueModal = document.getElementById('confirmClearQueueModal');
    dom.confirmClearQueueButton = document.getElementById('confirmClearQueueButton');
    dom.cancelClearQueueButton = document.getElementById('cancelClearQueueButton');
    dom.confirmClearQueueMessage = document.querySelector('.confirm-modal-message');

    dom.queueResetAllButton = document.getElementById('queueResetAllButton');
    dom.queueDeleteAllButton = document.getElementById('queueDeleteAllButton');
}