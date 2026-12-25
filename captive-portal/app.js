const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const query = params.has('mac') ? `?mac=${encodeURIComponent(params.get('mac'))}` : ''; // Only used by the demo

let seconds = 0;
let status = 'disconnected';
let inserting = false;

const COLORS = {
    connected: ['bg-emerald-400', 'bg-emerald-500'],
    paused: ['bg-yellow-400', 'bg-yellow-500'],
    disconnected: ['bg-red-400', 'bg-red-500'],
};
const LABELS = { connected: 'Connected', paused: 'Paused', disconnected: 'Disconnected' };
const icon = (path) => `<svg class="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${path}"></path></svg>`;
const PAUSE = icon('M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z') + 'Pause Time';
const RESUME = icon('M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z M21 12a9 9 0 11-18 0 9 9 0 0118 0z') + 'Resume Time';

async function api(path = '', body) {
    const res = await fetch(`/api/me${path}${query}`, body && {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data;
}

async function run(path, body) {
    try {
        show(await api(path, body));
        $('message').textContent = '';
        return true;
    } catch (error) {
        $('message').textContent = error instanceof TypeError ? "Can't reach the machine. Check that you're still on this Wi-Fi." : error.message;
        return false;
    }
}

function show(me) {
    seconds = me.seconds;
    status = me.status;
    $('macAddressDisplay').textContent = me.mac;
    $('rate').textContent = `₱1 = ${me.rate} min${me.rate === 1 ? '' : 's'}`;
    $('simulatorContainer').classList.toggle('hidden', !me.demo);
    $('statusText').textContent = LABELS[status];
    for (const [name, [ping, dot]] of Object.entries(COLORS)) {
        $('statusPing').classList.toggle(ping, name === status);
        $('statusDot').classList.toggle(dot, name === status);
    }
    $('btnPauseTime').disabled = status === 'disconnected';
    $('btnPauseTime').firstElementChild.innerHTML = status === 'paused' ? RESUME : PAUSE;

    if (inserting && me.slot.state !== 'yours') closeInsert();
    if (inserting) $('insertStatus').textContent = me.slot.pesos ? `₱${me.slot.pesos} received` : `Waiting for coins… ${me.slot.seconds}s`;
    showTime();
}

function showTime() {
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    $('timeDisplay').textContent = parts.map((n) => String(n).padStart(2, '0')).join(':');
}

function closeInsert() {
    inserting = false;
    $('insertOverlay').classList.remove('active');
}

$('btnInsertCoin').addEventListener('click', async () => {
    inserting = true;
    if (await run('/insert', {})) $('insertOverlay').classList.add('active');
    else inserting = false;
});
$('btnDoneInsert').addEventListener('click', () => { closeInsert(); run('/insert/done', {}); });
$('btnPauseTime').addEventListener('click', () => run(status === 'paused' ? '/resume' : '/pause', {}));
document.querySelectorAll('[data-coin]').forEach((b) => b.addEventListener('click', () => run('/demo-coin', { coins: Number(b.dataset.coin) })));

run();
setInterval(() => {
    if (status !== 'connected' || seconds <= 0) return;
    seconds--;
    showTime();
    if (seconds === 0) run();
}, 1000);
setInterval(() => { if (inserting) run(); }, 1500);
setInterval(() => { if (!inserting && !document.hidden) run(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
