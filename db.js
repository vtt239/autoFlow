const DB_NAME = 'AutoFlowDB';
const STORE_NAME = 'imageStore';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
    if (dbPromise) {
        return dbPromise;
    }
    
    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        
        request.onsuccess = (event) => {
            resolve(event.target.result);
        };
        
        request.onerror = (event) => {
            console.error("IndexedDB open error:", event.target.error);
            reject(event.target.error);
        };
    });
    return dbPromise;
}

export async function saveImage(file) {
    const db = await openDB();
    const id = crypto.randomUUID();
    const metadata = {
        id: id,
        name: file.name,
        type: file.type
    };
    
    const dataToStore = {
        id: id,
        file: file
    };

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(dataToStore);
        
        request.onsuccess = () => {
            resolve(metadata);
        };
        
        request.onerror = (event) => {
            console.error("IndexedDB put error:", event.target.error);
            reject(event.target.error);
        };
    });
}

export async function getImage(id) {
    const db = await openDB();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(id);
        
        request.onsuccess = (event) => {
            if (event.target.result) {
                resolve(event.target.result.file);
            } else {
                resolve(null);
            }
        };
        
        request.onerror = (event) => {
            console.error("IndexedDB get error:", event.target.error);
            reject(event.target.error);
        };
    });
}

export async function deleteImage(id) {
    const db = await openDB();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);
        
        request.onsuccess = () => {
            resolve();
        };
        
        request.onerror = (event) => {
            console.error("IndexedDB delete file error:", event.target.error);
            reject(event.target.error);
        };
    });
}

export async function clearAllImages() {
    const db = await openDB();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.clear();
        
        request.onsuccess = () => {
            resolve();
        };
        
        request.onerror = (event) => {
            console.error("IndexedDB clear error:", event.target.error);
            reject(event.target.error);
        };
    });
}