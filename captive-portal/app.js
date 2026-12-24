const API_URL = 'http://localhost:4000/api';
let userMacAddress = "00:00:00:00:00:00"; // Mock default
let pollingInterval;

const DOM = {
    timeDisplay: document.getElementById('timeDisplay'),
    statusPing: document.getElementById('statusPing'),
    statusDot: document.getElementById('statusDot'),
    statusText: document.getElementById('statusText'),
    btnInsertCoin: document.getElementById('btnInsertCoin'),
    btnPauseTime: document.getElementById('btnPauseTime'),
    macAddressDisplay: document.getElementById('macAddressDisplay'),
    insertOverlay: document.getElementById('insertOverlay'),
    btnDoneInsert: document.getElementById('btnDoneInsert'),
    simulatorContainer: document.getElementById('simulatorContainer')
};

// Extracted from captive portal URL parameters typically appended by the router (e.g. ?mac=AA:BB:CC:DD:EE)
function extractMacAddress() {
    const urlParams = new URLSearchParams(window.location.search);
    const mac = urlParams.get('mac');
    if (mac) {
        userMacAddress = mac;
    } else {
        // Fallback or dev testing string
        userMacAddress = "AA:BB:CC:DD:EE:01";
        DOM.simulatorContainer.classList.remove('hidden'); // Show dev tools if no real MAC is present
    }
    DOM.macAddressDisplay.textContent = userMacAddress;
}

// Fetch session standing
async function fetchStatus() {
    try {
        const response = await fetch(`${API_URL}/status/${userMacAddress}`);
        const data = await response.json();
        
        if (data && data.success) {
            updateUI(data.time_balance_minutes, data.status);
        } else {
            updateUI(0, 'disconnected');
        }
    } catch (e) {
        console.error("API unreachable", e);
        updateUI(0, 'error');
    }
}

// Update the glowing UI based on states
function updateUI(minutes, status) {
    DOM.timeDisplay.textContent = formatTime(minutes);
    DOM.statusText.textContent = status.charAt(0).toUpperCase() + status.slice(1);
    
    if (status === 'connected') {
        DOM.statusPing.classList.replace('bg-red-400', 'bg-emerald-400');
        DOM.statusDot.classList.replace('bg-red-500', 'bg-emerald-500');
        DOM.statusPing.classList.replace('bg-yellow-400', 'bg-emerald-400');
        DOM.statusDot.classList.replace('bg-yellow-500', 'bg-emerald-500');
        
        DOM.btnPauseTime.disabled = false;
        DOM.btnPauseTime.innerHTML = `<span class="relative z-10 flex flex-col items-center"><svg class="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>Pause Time</span>`;
        DOM.btnPauseTime.onclick = pauseTime;
    } else if (status === 'paused') {
        DOM.statusPing.classList.replace('bg-emerald-400', 'bg-yellow-400');
        DOM.statusDot.classList.replace('bg-emerald-500', 'bg-yellow-500');
        
        DOM.btnPauseTime.disabled = false;
        DOM.btnPauseTime.innerHTML = `<span class="relative z-10 flex flex-col items-center"><svg class="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>Resume Time</span>`;
        DOM.btnPauseTime.onclick = resumeTime;
    } else {
        // Disconnected or Error
        DOM.statusPing.classList.replace('bg-emerald-400', 'bg-red-400');
        DOM.statusDot.classList.replace('bg-emerald-500', 'bg-red-500');
        DOM.statusPing.classList.replace('bg-yellow-400', 'bg-red-400');
        DOM.statusDot.classList.replace('bg-yellow-500', 'bg-red-500');
        DOM.btnPauseTime.disabled = true;
    }
}

async function pauseTime() {
    try {
        await fetch(`${API_URL}/pause`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mac_address: userMacAddress })
        });
        fetchStatus();
    } catch (e) {
        console.error('Failed to pause', e);
    }
}

async function resumeTime() {
    try {
        await fetch(`${API_URL}/resume`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mac_address: userMacAddress })
        });
        fetchStatus();
    } catch (e) {
        console.error('Failed to resume', e);
    }
}

function formatTime(minutes) {
    if (!minutes || minutes <= 0) return "00:00:00";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const s = 0; // Backend handles minutes mostly
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// -----------------------------------------------------------------
// UI Interactions and Simulator
// -----------------------------------------------------------------

DOM.btnInsertCoin.addEventListener('click', () => {
    DOM.insertOverlay.classList.add('active');
});

DOM.btnDoneInsert.addEventListener('click', () => {
    DOM.insertOverlay.classList.remove('active');
    fetchStatus(); // Immediately poll after inserting
});

// DEV: Simulate ESP32 HTTP trigger from hardware coin slot
async function simulateCoin(amount) {
    try {
        const res = await fetch(`${API_URL}/coin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mac_address: userMacAddress, coins: amount })
        });
        const data = await res.json();
        if (data.success) {
            console.log(`Inserted ₱${amount}`);
            fetchStatus();
        }
    } catch (e) {
        console.error('Error simulating coin insertion');
    }
}

// Init
extractMacAddress();
fetchStatus();
pollingInterval = setInterval(fetchStatus, 30000); // Poll every 30s
