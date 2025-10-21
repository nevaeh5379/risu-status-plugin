// --- START OF FILE status.js ---

//@name Risu Chat Stats
//@display-name Risu Chat Stats
//@version 11.1 (Natural Window Resizing)
//@description Implements intuitive, standard window resizing behavior by fixing the top-left corner during resizing actions.
//@arg backup string

if (globalThis.__pluginApis__ && globalThis.__pluginApis__.setArg) {
    const originalSetArg = globalThis.__pluginApis__.setArg;
    globalThis.__pluginApis__.setArg = function (arg, value) {
        if (typeof arg !== 'string') {
            console.warn('Auto Title Patcher: A plugin called setArg with an invalid argument. Crash prevented. Arg:', arg);
            return;
        }
        return originalSetArg.call(this, arg, value);
    };
}

(async () => {
    // --- PLUGIN API SETUP ---
    const { onUnload, getArg, getChar, setArg } = globalThis.__pluginApis__ || { onUnload: () => {}, getArg: () => null, getChar: null, setArg: () => {} };

    // --- GLOBAL VARIABLES & CONSTANTS ---
    let statsPanel = null;
    let statsButton = null;
    let observer = null;
    let timeTrackerInterval = null;
    const TIME_SAVE_INTERVAL_SECONDS = 15;
    let secondsUntilSave = TIME_SAVE_INTERVAL_SECONDS;
    let deviceId = null;
    let cachedAggregatedData = null;

    const PLUGIN_NAME = 'Risu Chat Stats';
    const BACKUP_ARG_KEY = 'backup';
    const FULL_ARG_KEY = `${PLUGIN_NAME}::${BACKUP_ARG_KEY}`;
    const STYLE_ID = 'risu-stats-styles';

    // --- HELPER FUNCTIONS ---
    const safeBtoa = (str) => btoa(unescape(encodeURIComponent(str)));
    const safeAtob = (b64) => decodeURIComponent(escape(atob(b64)));

    function getDeviceId() {
        let id = localStorage.getItem('risuStatsDeviceId');
        if (!id) {
            id = `device_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            localStorage.setItem('risuStatsDeviceId', id);
        }
        return id;
    }

    // --- DATA MANAGEMENT (이전과 동일) ---
    const statsManager = { data: { totalMessages: 0, totalRerolls: 0, timeSpentSeconds: 0, dailyActivity: {}, botInteractions: {} } };
    statsManager.load = async function() { /* ... v10.4와 동일 ... */ };
    statsManager.save = async function(allDataOverride = null) { /* ... v10.4와 동일 ... */ };
    statsManager.getTodayString = function() { /* ... */ };
    statsManager.incrementActivity = function() { /* ... */ };
    statsManager.trackMessage = function() { /* ... */ };
    statsManager.trackReroll = function() { /* ... */ };
    statsManager.updateDisplayDebounced = debounce(updateStatsDisplay, 100);

    // --- UI & STYLING ---
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #risu-stats-panel {
                /* 기본 스타일 */
                position: fixed;
                display: flex;
                flex-direction: column;
                background-color: #1f2937;
                z-index: 10000;
                color: #d1d5db;
                font-family: sans-serif;
                user-select: none;
                box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);
                border: 1px solid #4b5563;
                border-radius: 8px;
                overflow: hidden;
                /* 초기 크기 및 위치 (JS에서 설정) */
            }
            .risu-stats-resize-handle {
                position: absolute;
                bottom: 0;
                right: 0;
                width: 16px;
                height: 16px;
                cursor: nwse-resize;
                background-image: linear-gradient(135deg, transparent 50%, #6b7280 50%);
                opacity: 0.6;
                transition: opacity 0.2s;
            }
            .risu-stats-resize-handle:hover {
                opacity: 1;
            }
            .risu-stats-stat-box-value {
                 font-size: 1.875rem;
                 font-weight: bold;
            }
            @media (max-width: 768px) {
                #risu-stats-panel {
                    width: 95vw !important;
                    height: 90vh !important;
                    top: 50% !important;
                    left: 50% !important;
                    transform: translate(-50%, -50%) !important;
                }
                .risu-stats-resize-handle {
                    display: none;
                }
                .risu-stats-stat-box-value {
                    font-size: 1.5rem; /* 모바일에서 글자 크기 살짝 줄임 */
                }
            }
        `;
        document.head.appendChild(style);
    }
    
    // [수정] 창 생성, 드래그, 리사이즈 로직 통합 및 개선
    function createStatsPanel() {
        if (statsPanel) {
            statsPanel.style.display = 'flex';
            recalculateAndCacheAggregatedData();
            updateStatsDisplay();
            return;
        }

        statsPanel = document.createElement('div');
        statsPanel.id = 'risu-stats-panel';
        // 초기 위치는 CSS Transform으로 중앙 정렬
        Object.assign(statsPanel.style, {
            top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
            width: 'clamp(350px, 80vw, 700px)', minWidth: '350px',
            height: 'clamp(400px, 80vh, 600px)', minHeight: '300px',
        });
        
        const header = document.createElement('div');
        header.textContent = 'Risu Chat Statistics';
        Object.assign(header.style, { padding: '12px', backgroundColor: '#374151', fontWeight: 'bold', textAlign: 'center', cursor: 'move' });
        
        const closeButton = document.createElement('button');
        Object.assign(closeButton, { innerHTML: '&times;', style: 'position:absolute;top:8px;right:12px;background:none;border:none;color:#d1d5db;font-size:24px;cursor:pointer;line-height:1' });
        closeButton.onclick = () => {
             // [수정] 닫을 때 위치 정보도 초기화하도록 함
            statsPanel.style.display = 'none';
            statsPanel.style.transform = 'translate(-50%, -50%)';
            statsPanel.style.top = '50%';
            statsPanel.style.left = '50%';
            cachedAggregatedData = null;
        };
        
        const mainContent = document.createElement('div');
        Object.assign(mainContent.style, { padding: '16px', overflowY: 'auto', flex: '1' });
        mainContent.innerHTML = `<!-- ... content ... -->`;

        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'risu-stats-resize-handle';
        
        header.append(closeButton);
        statsPanel.append(header, mainContent, resizeHandle);
        document.body.appendChild(statsPanel);
        
        // --- 드래그 & 리사이즈 이벤트 핸들러 ---

        // [추가] 상호작용 시작 시 Transform을 고정된 top/left로 변환하는 함수
        const switchToAbsolutePositioning = () => {
            if (statsPanel.style.transform !== 'none') {
                const rect = statsPanel.getBoundingClientRect();
                statsPanel.style.left = `${rect.left}px`;
                statsPanel.style.top = `${rect.top}px`;
                statsPanel.style.transform = 'none';
            }
        };

        let isDragging = false, dragOffset = { x: 0, y: 0 };
        const startDrag = (e) => {
            switchToAbsolutePositioning(); // 상호작용 시작
            isDragging = true;
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            const rect = statsPanel.getBoundingClientRect();
            dragOffset = { x: clientX - rect.left, y: clientY - rect.top };
            document.body.style.userSelect = 'none';
        };
        const doDrag = (e) => {
            if (!isDragging) return;
            if (e.touches) e.preventDefault();
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            statsPanel.style.left = `${clientX - dragOffset.x}px`;
            statsPanel.style.top = `${clientY - dragOffset.y}px`;
        };
        const stopDrag = () => {
            isDragging = false;
            document.body.style.userSelect = '';
        };

        header.addEventListener('mousedown', startDrag);
        header.addEventListener('touchstart', startDrag);
        document.addEventListener('mousemove', doDrag);
        document.addEventListener('touchmove', doDrag, { passive: false });
        document.addEventListener('mouseup', stopDrag);
        document.addEventListener('touchend', stopDrag);

        resizeHandle.onmousedown = (e) => {
            e.preventDefault();
            switchToAbsolutePositioning(); // 상호작용 시작
            const startX = e.clientX;
            const startY = e.clientY;
            const startWidth = statsPanel.offsetWidth;
            const startHeight = statsPanel.offsetHeight;

            const doResize = (moveEvent) => {
                statsPanel.style.width = `${startWidth + moveEvent.clientX - startX}px`;
                statsPanel.style.height = `${startHeight + moveEvent.clientY - startY}px`;
            };
            const stopResize = () => {
                document.removeEventListener('mousemove', doResize);
                document.removeEventListener('mouseup', stopResize);
            };
            document.addEventListener('mousemove', doResize);
            document.addEventListener('mouseup', stopResize);
        };
        
        // 최초 데이터 로드 및 UI 업데이트
        mainContent.innerHTML = `
            <div id="stats-general" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin-bottom: 2rem;"></div>
            <h3 style="margin-top: 0; margin-bottom: 0.5rem; font-size: 1.25rem; border-bottom: 1px solid #374151; padding-bottom: 0.5rem;">Activity Calendar</h3>
            <div id="stats-calendar-container" style="margin: 1rem 0 2rem 0; display: flex; justify-content: center;"></div>
            <h3 style="margin-top: 0; margin-bottom: 0.5rem; font-size: 1.25rem; border-bottom: 1px solid #374151; padding-bottom: 0.5rem;">Per-Bot Statistics</h3>
            <div id="stats-per-bot" style="display: flex; flex-direction: column; gap: 0.5rem;"></div>
        `;
        recalculateAndCacheAggregatedData();
        updateStatsDisplay();
    }
    
    function createStatBox(label, value) {
        return `<div style="background-color: #374151; padding: 1rem; border-radius: 6px; text-align: center;"><div style="font-size: 0.875rem; color: #9ca3af; margin-bottom: 0.5rem;">${label}</div><div class="risu-stats-stat-box-value">${value}</div></div>`;
    }

    // --- MAIN EXECUTION ---
    (async () => {
        console.log('[Stats] Plugin loading...');
        injectStyles();
        await statsManager.load();
        initializeHijack();
        setupDomObserver();
        injectStatsButton();
        console.log('[Stats] Plugin loaded successfully.');

        document.addEventListener('visibilitychange', handleVisibilityChange);
        if (!document.hidden) startTimeTracking();

        onUnload(() => {
            document.getElementById(STYLE_ID)?.remove();
            if (observer) observer.disconnect();
            if (statsButton) statsButton.remove();
            if (statsPanel) statsPanel.remove();
            stopTimeTracking();
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            statsManager.save();
            console.log('[Stats] Plugin unloaded');
        });
    })();

    statsManager.load = async function() { deviceId = getDeviceId(); const backupDataRaw = getArg(FULL_ARG_KEY); const legacyDataRaw = localStorage.getItem('risuChatStats'); let allDevicesData = {}; let isBackupValid = false; let legacyData = null; if (backupDataRaw && typeof backupDataRaw === 'string') { try { allDevicesData = JSON.parse(safeAtob(backupDataRaw)); if (typeof allDevicesData === 'object' && allDevicesData !== null && Object.keys(allDevicesData).length > 0) { isBackupValid = true; } } catch (e) { console.warn('[Stats] Backup data is corrupted.', e); } } if (legacyDataRaw) { try { legacyData = JSON.parse(legacyDataRaw); } catch (e) { console.warn('[Stats] Legacy localStorage data is corrupted.', e); legacyData = null; } } if (!isBackupValid && legacyData) { console.log('[Stats] Backup is invalid or empty. Restoring from localStorage data.'); allDevicesData = { [deviceId]: legacyData }; await this.save(allDevicesData); localStorage.removeItem('risuChatStats'); isBackupValid = true; } else if (isBackupValid && legacyData) { if (!allDevicesData[deviceId] || legacyData.totalMessages > (allDevicesData[deviceId]?.totalMessages || 0)) { console.log('[Stats] Merging newer localStorage data into backup for device:', deviceId); allDevicesData[deviceId] = legacyData; await this.save(allDevicesData); } localStorage.removeItem('risuChatStats'); } this.data = allDevicesData[deviceId] || { totalMessages: 0, totalRerolls: 0, timeSpentSeconds: 0, dailyActivity: {}, botInteractions: {} }; };
    statsManager.save = async function(allDataOverride = null) { try { let allDevicesData = allDataOverride; if (!allDevicesData) { const backupDataRaw = getArg(FULL_ARG_KEY); allDevicesData = {}; if (backupDataRaw && typeof backupDataRaw === 'string') { try { allDevicesData = JSON.parse(safeAtob(backupDataRaw)); } catch (e) { console.error('[Stats] Could not parse existing backup data on save. Starting fresh.', e); } } } allDevicesData[deviceId] = this.data; const backupData = safeBtoa(JSON.stringify(allDevicesData)); if (setArg) { await setArg(FULL_ARG_KEY, backupData); } else { console.error('[Stats] setArg API is not available.'); } } catch (e) { console.error('[Stats] Failed to save stats to plugin arguments.', e); } };
    statsManager.getTodayString = function() { const today = new Date(); return `${today.getFullYear()}-${(today.getMonth() + 1).toString().padStart(2, '0')}-${today.getDate().toString().padStart(2, '0')}`; };
    statsManager.incrementActivity = function() { const today = this.getTodayString(); this.data.dailyActivity[today] = (this.data.dailyActivity[today] || 0) + 1; };
    statsManager.trackMessage = function() { this.data.totalMessages = (this.data.totalMessages || 0) + 1; this.incrementActivity(); const today = this.getTodayString(); let charId = null; let charName = 'Unknown Bot'; if (getChar) { const character = getChar(); if (character && character.chaId) { charId = String(character.chaId); charName = character.name || 'Unnamed Bot'; } } else { const charNameElement = document.querySelector('.chat-with-name'); charName = charNameElement?.textContent?.trim() || 'Unknown Bot'; charId = charName; } if (charId !== 'Unknown Bot') { if (!this.data.botInteractions[charId]) this.data.botInteractions[charId] = { name: charName, messages: 0 }; this.data.botInteractions[charId].name = charName; this.data.botInteractions[charId].messages = (this.data.botInteractions[charId].messages || 0) + 1; } if (cachedAggregatedData) { cachedAggregatedData.totalMessages++; cachedAggregatedData.dailyActivity[today] = (cachedAggregatedData.dailyActivity[today] || 0) + 1; if (charId !== 'Unknown Bot') { if (!cachedAggregatedData.botInteractions[charId]) cachedAggregatedData.botInteractions[charId] = { name: charName, messages: 0 }; cachedAggregatedData.botInteractions[charId].name = charName; cachedAggregatedData.botInteractions[charId].messages++; } } this.save(); this.updateDisplayDebounced(); };
    statsManager.trackReroll = function() { this.data.totalRerolls = (this.data.totalRerolls || 0) + 1; this.incrementActivity(); const today = this.getTodayString(); if (cachedAggregatedData) { cachedAggregatedData.totalRerolls++; cachedAggregatedData.dailyActivity[today] = (cachedAggregatedData.dailyActivity[today] || 0) + 1; } this.save(); this.updateDisplayDebounced(); };
    function debounce(func, delay) { let timeout; return function(...args) { clearTimeout(timeout); timeout = setTimeout(() => func.apply(this, args), delay); }; }
    function formatSeconds(totalSeconds) { const hours = Math.floor(totalSeconds / 3600); const minutes = Math.floor((totalSeconds % 3600) / 60); const seconds = Math.floor(totalSeconds % 60); return `${hours}h ${minutes}m ${seconds}s`; }
    function startTimeTracking() { if (timeTrackerInterval) return; timeTrackerInterval = setInterval(() => { statsManager.data.timeSpentSeconds = (statsManager.data.timeSpentSeconds || 0) + 1; if (cachedAggregatedData) { cachedAggregatedData.timeSpentSeconds++; } secondsUntilSave--; if (secondsUntilSave <= 0) { statsManager.save(); secondsUntilSave = TIME_SAVE_INTERVAL_SECONDS; } if (statsPanel && statsPanel.style.display !== 'none') { statsManager.updateDisplayDebounced(); } }, 1000); }
    function stopTimeTracking() { clearInterval(timeTrackerInterval); timeTrackerInterval = null; }
    function handleVisibilityChange() { if (document.hidden) { stopTimeTracking(); statsManager.save(); console.log('[Stats] ⏸️ Time tracking paused.'); } else { startTimeTracking(); console.log('[Stats] ▶️ Time tracking resumed.'); } }
    function recalculateAndCacheAggregatedData() { const backupDataRaw = getArg(FULL_ARG_KEY); let allDevicesData = {}; if (backupDataRaw && typeof backupDataRaw === 'string') { try { allDevicesData = JSON.parse(safeAtob(backupDataRaw)); } catch (e) { allDevicesData = {}; } } cachedAggregatedData = aggregateStats(allDevicesData); }
    function aggregateStats(allDevicesData) { const aggregated = { totalMessages: 0, totalRerolls: 0, timeSpentSeconds: 0, dailyActivity: {}, botInteractions: {} }; for (const deviceId in allDevicesData) { const deviceData = allDevicesData[deviceId]; aggregated.totalMessages += deviceData.totalMessages || 0; aggregated.totalRerolls += deviceData.totalRerolls || 0; aggregated.timeSpentSeconds += deviceData.timeSpentSeconds || 0; for (const date in deviceData.dailyActivity) { aggregated.dailyActivity[date] = (aggregated.dailyActivity[date] || 0) + deviceData.dailyActivity[date]; } for (const botId in deviceData.botInteractions) { const botData = deviceData.botInteractions[botId]; if (!aggregated.botInteractions[botId]) aggregated.botInteractions[botId] = { name: botData.name, messages: 0 }; aggregated.botInteractions[botId].name = botData.name; aggregated.botInteractions[botId].messages += botData.messages || 0; } } return aggregated; }
    function updateStatsDisplay() { if (!statsPanel || statsPanel.style.display === 'none' || !cachedAggregatedData) return; const aggregatedData = cachedAggregatedData; statsPanel.querySelector('#stats-general').innerHTML = `${createStatBox('Total Messages', aggregatedData.totalMessages.toLocaleString())}${createStatBox('Total Rerolls', aggregatedData.totalRerolls.toLocaleString())}${createStatBox('Time Spent', formatSeconds(aggregatedData.timeSpentSeconds))}`; renderActivityCalendar(statsPanel.querySelector('#stats-calendar-container'), aggregatedData.dailyActivity); const perBotContainer = statsPanel.querySelector('#stats-per-bot'); const sortedBots = Object.entries(aggregatedData.botInteractions).sort(([, a], [, b]) => b.messages - a.messages); if (sortedBots.length === 0) { perBotContainer.innerHTML = `<p style="color: #9ca3af;">No bot-specific data yet. Start chatting!</p>`; } else { perBotContainer.innerHTML = sortedBots.map(([id, data]) => `<div style="display: flex; justify-content: space-between; align-items: center; background-color: #374151; padding: 8px 12px; border-radius: 4px;"><span style="font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 1rem;">${data.name}</span><span style="flex-shrink: 0;">${data.messages.toLocaleString()} messages</span></div>`).join(''); } }
    function renderActivityCalendar(container, dailyActivity) { container.innerHTML = ''; const calendar = document.createElement('div'); Object.assign(calendar.style, { display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gridAutoFlow: 'column', gap: '3px' }); const today = new Date(); const startDate = new Date(today); startDate.setDate(today.getDate() - 364); let currentDate = new Date(startDate); currentDate.setDate(currentDate.getDate() - currentDate.getDay()); for (let i = 0; i < 7 * 53; i++) { const dayKey = `${currentDate.getFullYear()}-${(currentDate.getMonth() + 1).toString().padStart(2, '0')}-${currentDate.getDate().toString().padStart(2, '0')}`; const daySquare = document.createElement('div'); if (currentDate >= startDate && currentDate <= today) { const count = dailyActivity[dayKey] || 0; Object.assign(daySquare.style, { width: '12px', height: '12px', backgroundColor: getColorForCount(count), borderRadius: '2px', cursor: 'pointer' }); daySquare.title = `${dayKey}: ${count} interactions`; } else { Object.assign(daySquare.style, { width: '12px', height: '12px', backgroundColor: 'transparent' }); } calendar.appendChild(daySquare); currentDate.setDate(currentDate.getDate() + 1); } container.append(calendar); }
    function getColorForCount(count) { if (count === 0) return '#2d3340'; if (count <= 5) return '#0e4429'; if (count <= 15) return '#006d32'; if (count <= 30) return '#26a641'; return '#39d353'; }
    async function safeCallOriginalHandler(originalHandler, context, args) { if (Array.isArray(originalHandler)) { for (const handler of originalHandler) { if (typeof handler === 'function') { await handler.apply(context, args); } } } else if (typeof originalHandler === 'function') { return await originalHandler.apply(context, args); } }
    function waitForElement(selector) { return new Promise(resolve => { const el = document.querySelector(selector); if (el) return resolve(el); const obs = new MutationObserver(() => { const el = document.querySelector(selector); if (el) { obs.disconnect(); resolve(el); } }); obs.observe(document.body, { childList: true, subtree: true }); }); }
    async function initializeHijack() { try { console.log('[Stats] Initializing function hooks...'); const textarea = await waitForElement('textarea.text-input-area'); if (textarea.__keydown) { const originalKeydown = textarea.__keydown; textarea.__keydown = function(event) { if (event?.key?.toLowerCase() === 'enter' && !event.isComposing && this.value.trim() !== '') { setTimeout(() => { if (this.value.trim() === '') statsManager.trackMessage(); }, 150); } return safeCallOriginalHandler(originalKeydown, this, arguments); }; console.log('[Stats] ✅ Message tracking hooked.'); } const hookActionButtons = () => { document.querySelectorAll('.risu-chat button:not([data-stats-hooked])').forEach(button => { button.dataset.statsHooked = 'scanned'; if (!button.__click) return; const originalClick = button.__click; if (button.classList.contains('button-icon-reroll')) { button.__click = async function(...args) { statsManager.trackReroll(); return await safeCallOriginalHandler(originalClick, this, args); }; button.dataset.statsHooked = 'true'; console.log(`[Stats] ✅ Reroll function hooked successfully.`); } }); }; const chatContainer = await waitForElement('.default-chat-screen'); hookActionButtons(); const chatObserver = new MutationObserver(hookActionButtons); chatObserver.observe(chatContainer, { childList: true, subtree: true }); onUnload(() => { chatObserver.disconnect(); }); console.log('[Stats] ✅ All hooks initialized and observer is active.'); } catch (error) { console.error('[Stats] Initialization failed:', error); } }
    function setupDomObserver() { observer = new MutationObserver(injectStatsButton); observer.observe(document.body, { childList: true, subtree: true }); }
    function injectStatsButton() { if (document.getElementById('risu-stats-btn')) return; const targetArea = document.querySelector('.rs-sidebar .flex.flex-col.items-center.space-y-2.px-2'); if (!targetArea) return; statsButton = document.createElement('button'); statsButton.id = 'risu-stats-btn'; statsButton.title = 'View Chat Stats'; statsButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: block;"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`; Object.assign(statsButton.style, { height: '56px', width: '56px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'colors .2s', borderRadius: '9999px', border: '1px solid #4b5563', color: '#10b981', background: 'transparent', marginTop: '8px', padding: '0' }); statsButton.onmouseover = () => { statsButton.style.borderColor = '#10b981'; statsButton.style.color = '#34d399'; }; statsButton.onmouseout = () => { statsButton.style.borderColor = '#4b5563'; statsButton.style.color = '#10b981'; }; statsButton.onclick = createStatsPanel; targetArea.appendChild(statsButton); }
})();