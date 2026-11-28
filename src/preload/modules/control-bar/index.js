//custom module: always-visible control bar (top centre) with back button, audio output picker and volume slider
//output choice is stored in config.json as audio_output_id / audio_output_label

const fs = require('fs')
const path = require('path')
const css = require('../../util/css')
const functions = require('../../util/functions')
const configManager = require('../../config')
const bus = require('../../util/vt-bus')

//remote key codes, same as mouse.js / touch-support.js
const KEY = { BACK: 32769, UP: 32780, DOWN: 32781, LEFT: 32782, RIGHT: 32783 }

function simulateKey(type, keyCode) {
    let event = new Event(type)
    event.keyCode = keyCode;
    document.dispatchEvent(event)
}

function pressKey(keyCode, holdMs = 0) {
    simulateKey('keydown', keyCode)
    if (holdMs) setTimeout(() => simulateKey('keyup', keyCode), holdMs)
    else simulateKey('keyup', keyCode)
}

function getVol() {
    return bus.volume ? bus.volume.get() : null;
}

function isSettingsOpen() {
    let root = document.getElementById('vt-settings-overlay-root')
    return !!root && !root.classList.contains('vt-settings-hidden');
}

//replaces mouse.js's wheel handler. must be registered synchronously: modules load alphabetically,
//so this runs before mouse.js registers its own listener, and stopImmediatePropagation then blocks it.
// - over the bar: volume
// - dominant axis wins, so a touchpad swipe sideways actually goes sideways
// - shift + wheel = sideways for normal mice
function installWheel(onBarWheel) {
    let accX = 0, accY = 0, wheelLock = 0, lastWheel = 0

    window.addEventListener('wheel', (e) => {
        e.stopImmediatePropagation()
        e.preventDefault()

        let now = Date.now()
        let bar = document.getElementById('vt-control-bar')
        if (bar && bar.contains(e.target)) {
            if (now - lastWheel < 60) return;
            lastWheel = now
            onBarWheel(e.deltaY < 0 || e.deltaX < 0 ? 5 : -5)
            return;
        }

        if (isSettingsOpen()) return;

        let scale = e.deltaMode === 1 ? 40 : (e.deltaMode === 2 ? 800 : 1)
        let dx = e.deltaX * scale, dy = e.deltaY * scale
        if (e.shiftKey && !dx) { dx = dy; dy = 0 }

        if (now - lastWheel > 250) { accX = 0; accY = 0 } //new gesture
        lastWheel = now
        accX += dx
        accY += dy

        if (now < wheelLock) return;

        const threshold = 50
        let key = null
        if (Math.abs(accX) > Math.abs(accY) && Math.abs(accX) >= threshold) {
            key = accX < 0 ? KEY.LEFT : KEY.RIGHT
        } else if (Math.abs(accY) >= threshold) {
            key = accY < 0 ? KEY.UP : KEY.DOWN
        }
        if (key === null) return;

        accX = 0; accY = 0
        wheelLock = now + 110
        pressKey(key)
    }, { passive: false, capture: true })
}

module.exports = async () => {
    const el = functions.el;

    let barApi = null //set once the bar exists
    installWheel((step) => barApi?.stepVolume(step))

    //mouse side button (back) goes back too
    window.addEventListener('mouseup', (e) => {
        if (e.button === 3) {
            e.preventDefault()
            pressKey(KEY.BACK, 50)
        }
    }, true)

    await functions.waitForCondition(() => !!document.body)

    css.inject('vt-cb-styles', fs.readFileSync(path.join(__dirname, 'style.css'), 'utf-8'))

    let config = configManager.get()
    let wanted = { id: config.audio_output_id || 'default', label: config.audio_output_label || '' }
    let devices = []
    let dragging = false

    // ---------- elements ----------
    const backButton = el('button', { className: 'vt-cb-back', title: 'Terug' }, [
        el('span', { className: 'vt-cb-backarrow', textContent: '←' }),
        el('span', { textContent: 'Terug' })
    ])

    const outName = el('span', { className: 'vt-cb-outname' })
    const outButton = el('button', { className: 'vt-cb-out', title: 'Geluidsuitgang kiezen' }, [
        el('span', { className: 'vt-cb-icon', textContent: '🔈' }),
        outName,
        el('span', { className: 'vt-cb-caret', textContent: '▾' })
    ])
    const menu = el('div', { className: 'vt-cb-menu' })

    const muteButton = el('button', { className: 'vt-cb-mute', title: 'Dempen' })
    //own slider: leanback prevents the default action of <input type=range>
    const sliderFill = el('div', { className: 'vt-cb-fill' })
    const sliderThumb = el('div', { className: 'vt-cb-thumb' })
    const sliderTrack = el('div', { className: 'vt-cb-track' }, [sliderFill, sliderThumb])
    const slider = el('div', { className: 'vt-cb-slider', title: 'Volume' }, [sliderTrack])
    const volText = el('span', { className: 'vt-cb-voltext' })

    const zoomOut = el('button', { className: 'vt-cb-zoombtn', title: 'Kleiner: meer filmpjes in beeld' }, [el('span', { textContent: '−' })])
    const zoomText = el('span', { className: 'vt-cb-zoomtext', title: 'Weergavegrootte (niet tijdens afspelen)' })
    const zoomIn = el('button', { className: 'vt-cb-zoombtn', title: 'Groter' }, [el('span', { textContent: '+' })])

    const bar = el('div', { id: 'vt-control-bar' }, [
        backButton,
        el('div', { className: 'vt-cb-sep' }),
        zoomOut, zoomText, zoomIn,
        el('div', { className: 'vt-cb-sep' }),
        el('div', { className: 'vt-cb-outwrap' }, [outButton, menu]),
        el('div', { className: 'vt-cb-sep' }),
        muteButton, slider, volText
    ])
    document.body.appendChild(bar)

    //keep leanback from reacting to clicks/keys inside the bar
    for (let type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'dblclick']) {
        bar.addEventListener(type, (e) => e.stopPropagation())
    }

    // ---------- back ----------
    backButton.addEventListener('click', (e) => {
        e.stopPropagation()
        closeMenu()
        pressKey(KEY.BACK, 50)
    })

    // ---------- ui scale (browse pages only, playback stays full size) ----------
    //leanback sizes everything from html font-size = viewport height / 720 * 16px; scaling that down shows more content
    let uiScale = Number(config.ui_scale) || 80

    //on browse pages the bar gets its own strip at the top and leanback fills the rest of the window
    //(leanback normally centres a fixed 16:9 box, which gives black bars once it is scaled)
    const STRIP = 60

    function applyScale() {
        zoomText.textContent = uiScale + '%'
        const browse = 'html:not(:has(body.WEB_PAGE_TYPE_WATCH)):not(:has(body.WEB_PAGE_TYPE_SHORTS))'
        css.inject('cb-density', `
${browse} body {
    background: #0f0f0f !important;
}
${uiScale < 100 ? `${browse} {
    font-size: calc((100vh - ${STRIP}px) / 720 * 16 * ${uiScale / 100}) !important;
}` : ''}
${browse} #container {
    top: ${STRIP}px !important;
    left: 0 !important;
    margin: 0 !important;
    height: calc(100vh - ${STRIP}px) !important;
    max-height: none !important;
}
${browse} #app-background {
    top: ${STRIP}px !important;
    left: 0 !important;
    margin: 0 !important;
    width: 100vw !important;
    height: calc(100vh - ${STRIP}px) !important;
}
${browse} :is(ytlr-app-background-container, ytlr-surface-page, ytlr-tv-browse-renderer,
    ytlr-tv-surface-content-renderer, yt-unified-overlay-stage, ytlr-section-list-renderer[idomkey="content"],
    yt-virtual-list[idomkey="contents-list"]) {
    height: 100% !important;
    max-height: none !important;
}
${browse} :is(div#container, yt-virtual-list, ytlr-section-list-renderer, ytlr-horizontal-list-renderer,
    ytlr-tv-surface-content-renderer, div[idomkey="shadow"], ytlr-two-column-renderer, yt-route) {
    width: 100vw !important;
    max-width: 100vw !important;
    min-width: 100vw !important;
    box-sizing: border-box !important;
}
${browse} #vt-control-bar {
    top: ${(STRIP - 50) / 2}px;
    opacity: 1;
    background: rgba(40, 40, 40, 0.9);
}`)
    }

    function setScale(v) {
        uiScale = Math.max(50, Math.min(100, v))
        configManager.set({ ui_scale: uiScale })
        applyScale()
    }

    zoomOut.addEventListener('click', (e) => { e.stopPropagation(); setScale(uiScale - 10) })
    zoomIn.addEventListener('click', (e) => { e.stopPropagation(); setScale(uiScale + 10) })
    applyScale()

    // ---------- audio output ----------
    function cleanLabel(d) {
        if (d.deviceId === 'default') return 'Windows-standaard'
        return d.label || 'Onbekend apparaat'
    }

    async function loadDevices() {
        try {
            let all = await navigator.mediaDevices.enumerateDevices()
            devices = all.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'communications')
        } catch (err) {
            console.error('[control-bar] enumerateDevices failed', err)
            devices = []
        }
        updateOutButton()
    }

    //device ids can change, so fall back to matching on the label
    function resolveSinkId() {
        if (devices.some((d) => d.deviceId === wanted.id)) return wanted.id;
        let byLabel = devices.find((d) => wanted.label && d.label === wanted.label)
        if (byLabel) {
            wanted.id = byLabel.deviceId;
            return byLabel.deviceId;
        }
        return 'default';
    }

    function applySink() {
        let sinkId = resolveSinkId()
        if (sinkId === 'default') sinkId = '';
        for (let media of document.querySelectorAll('video, audio')) {
            if (typeof media.setSinkId !== 'function' || media.sinkId === sinkId) continue;
            media.setSinkId(sinkId).catch((err) => console.error('[control-bar] setSinkId failed', err))
        }
    }

    function updateOutButton() {
        let current = devices.find((d) => d.deviceId === resolveSinkId())
        outName.textContent = current ? cleanLabel(current) : 'Windows-standaard'
    }

    function renderMenu() {
        menu.textContent = ''
        let current = resolveSinkId()
        for (let d of devices) {
            let item = el('div', { className: 'vt-cb-item' + (d.deviceId === current ? ' active' : '') }, [
                el('span', { className: 'vt-cb-check', textContent: d.deviceId === current ? '✓' : '' }),
                el('span', { textContent: cleanLabel(d) })
            ])
            item.addEventListener('click', (e) => {
                e.stopPropagation()
                wanted = { id: d.deviceId, label: d.deviceId === 'default' ? '' : d.label }
                configManager.set({ audio_output_id: wanted.id, audio_output_label: wanted.label })
                applySink()
                updateOutButton()
                closeMenu()
            })
            menu.appendChild(item)
        }
    }

    function closeMenu() {
        menu.classList.remove('open')
        bar.classList.remove('menu-open')
    }

    outButton.addEventListener('click', async (e) => {
        e.stopPropagation()
        if (menu.classList.contains('open')) return closeMenu();
        await loadDevices()
        renderMenu()
        menu.classList.add('open')
        bar.classList.add('menu-open')
    })

    document.addEventListener('pointerdown', (e) => {
        if (!bar.contains(e.target)) closeMenu()
    }, true)

    navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
        await loadDevices()
        if (menu.classList.contains('open')) renderMenu()
    })

    // ---------- volume ----------
    function setVol(v) {
        if (!bus.volume) return;
        bus.volume.set(Math.max(0, Math.min(100, v)))
        renderVolume()
    }

    function renderVolume() {
        let v = getVol()
        if (!v) return;
        let shown = v.muted ? 0 : v.volume;
        sliderFill.style.width = shown + '%'
        sliderThumb.style.left = shown + '%'
        volText.textContent = shown + '%'
        muteButton.textContent = (v.muted || v.volume === 0) ? '🔇' : (v.volume <= 50 ? '🔉' : '🔊')
    }

    function volFromX(clientX) {
        let r = sliderTrack.getBoundingClientRect()
        setVol(Math.round(((clientX - r.left) / r.width) * 100))
    }

    slider.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault()
        dragging = true
        bar.classList.add('menu-open')
        volFromX(e.clientX)
    })
    window.addEventListener('pointermove', (e) => {
        if (dragging) volFromX(e.clientX)
    }, true)
    window.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false
        bar.classList.remove('menu-open')
    }, true)

    muteButton.addEventListener('click', (e) => {
        e.stopPropagation()
        bus.volume?.toggleMute()
        renderVolume()
    })

    barApi = {
        stepVolume: (step) => {
            let v = getVol()
            if (v) setVol(v.volume + step)
        }
    }

    // ---------- auto hide (like the cursor), except in music mode ----------
    let lastMove = Date.now()
    for (let type of ['pointermove', 'pointerdown']) {
        window.addEventListener(type, () => { lastMove = Date.now() }, true)
    }

    function isMusicMode() {
        let c = configManager.get()
        return c.features_enabled === true && c.music_mode_feature === true && c.music_mode === true;
    }

    function updateHidden() {
        let watching = document.body.classList.contains('WEB_PAGE_TYPE_WATCH') || document.body.classList.contains('WEB_PAGE_TYPE_SHORTS')
        let keepVisible = !watching || isMusicMode() || dragging || menu.classList.contains('open') || bar.matches(':hover')
        let idle = (Date.now() - lastMove) > 3000
        bar.classList.toggle('vt-cb-hidden', idle && !keepVisible)
    }

    // ---------- loop ----------
    await loadDevices()
    setInterval(() => {
        applySink()
        renderVolume()
        updateHidden()
    }, 300)
}
