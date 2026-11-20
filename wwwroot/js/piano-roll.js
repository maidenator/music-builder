import * as audio from "./audio-engine.js";

export function init(grid, playhead, dotnetHelper, opts) {
    const beatWidth = opts.beatWidth;
    const keyHeight = opts.keyHeight;
    const minPitch = opts.minPitch;
    const maxPitch = opts.maxPitch;
    const totalBeats = opts.totalBeats || (opts.bars * 4);

    let dragging = null;

    function snapBeat(px) { return Math.round(px / beatWidth); }
    function snapPitch(px) { return maxPitch - Math.round(px / keyHeight); }

    const scroller = grid.parentElement;

    grid.addEventListener("click", (e) => {
        if (e.target.closest(".note")) return;
        const rect = grid.getBoundingClientRect();
        const x = e.clientX - rect.left + (scroller ? scroller.scrollLeft : 0);
        const y = e.clientY - rect.top + (scroller ? scroller.scrollTop : 0);
        const beat = Math.floor(x / beatWidth);
        const pitch = maxPitch - Math.floor(y / keyHeight);
        dotnetHelper.invokeMethodAsync("OnGridClicked", beat, pitch);
    });

    grid.addEventListener("contextmenu", (e) => {
        const noteEl = e.target.closest(".note");
        if (!noteEl) return;
        e.preventDefault();
        dotnetHelper.invokeMethodAsync("OnNoteDeleted", noteEl.dataset.id);
    });

    grid.addEventListener("pointerdown", (e) => {
        const noteEl = e.target.closest(".note");
        const resizeEl = e.target.closest(".note-resize");
        if (noteEl) {
            const id = noteEl.dataset.id;
            dragging = {
                el: noteEl,
                mode: resizeEl ? "resize" : "move",
                startX: e.clientX,
                startY: e.clientY,
                origLeft: parseFloat(noteEl.style.left),
                origTop: parseFloat(noteEl.style.top),
                origWidth: parseFloat(noteEl.style.width),
                id
            };
            noteEl.setPointerCapture(e.pointerId);
            noteEl.classList.add("is-dragging");
            e.stopPropagation();
            e.preventDefault();
            return;
        }
    });

    function onMove(e) {
        if (!dragging) return;
        const dx = e.clientX - dragging.startX;
        const dy = e.clientY - dragging.startY;
        if (dragging.mode === "move") {
            let newLeft = dragging.origLeft + dx;
            let newTop = dragging.origTop + dy;
            newLeft = Math.round(newLeft / beatWidth) * beatWidth;
            newTop = Math.round(newTop / keyHeight) * keyHeight;
            const maxLeft = (totalBeats * beatWidth) - beatWidth;
            newLeft = Math.max(0, Math.min(maxLeft, newLeft));
            const maxTop = (maxPitch - minPitch) * keyHeight;
            newTop = Math.max(0, Math.min(maxTop, newTop));
            dragging.el.style.left = newLeft + "px";
            dragging.el.style.top = newTop + "px";
        } else {
            let newWidth = dragging.origWidth + dx;
            newWidth = Math.max(beatWidth * 0.25, Math.round(newWidth / beatWidth) * beatWidth);
            dragging.el.style.width = newWidth + "px";
        }
    }

    function onUp(e) {
        if (!dragging) return;
        const el = dragging.el;
        const id = dragging.id;
        el.classList.remove("is-dragging");
        try { el.releasePointerCapture(e.pointerId); } catch { }
        const left = parseFloat(el.style.left);
        const top = parseFloat(el.style.top);
        const width = parseFloat(el.style.width);
        const pitch = snapPitch(top);
        const startBeat = snapBeat(left);
        const durationBeat = Math.max(0.25, width / beatWidth);
        dragging = null;
        dotnetHelper.invokeMethodAsync("OnNoteChanged", id, pitch, startBeat, durationBeat);
    }

    grid.addEventListener("pointermove", onMove);
    grid.addEventListener("pointerup", onUp);
    grid.addEventListener("pointercancel", onUp);

    // playhead animation
    if (playhead) {
        playhead.style.display = "none";
        let rafId = null;
        function tick() {
            const p = audio.getPlayhead();
            if (p && p.playing) {
                const left = p.currentBeat * beatWidth;
                playhead.style.left = left + "px";
                playhead.style.display = "block";
                if (p.currentBeat >= totalBeats) {
                    audio.stop();
                    playhead.style.display = "none";
                }
            } else {
                playhead.style.display = "none";
            }
            rafId = requestAnimationFrame(tick);
        }
        rafId = requestAnimationFrame(tick);
    }

    return { destroy() { } };
}
