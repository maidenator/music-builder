import * as audio from "./audio-engine.js";

export function init(grid, playhead, dotnetHelper, opts) {
    const beatWidth = opts.beatWidth;
    const keyHeight = opts.keyHeight;
    const minPitch = opts.minPitch;
    const maxPitch = opts.maxPitch;
    let totalBeats = opts.totalBeats || (opts.bars * 4);

    let dragging = null;
    let selecting = null; // { startX, startY, marquee }
    let didDrag = false;
    let rafId = 0;
    let wasPlaying = false;
    let disposed = false;
    let scrollContainerEl = null;
    let onScroll = null;

    // Blazor may have already torn down the circuit when a late event fires;
    // never let that surface as an unhandled rejection.
    function send(method, ...args) {
        if (disposed) return;
        try {
            dotnetHelper.invokeMethodAsync(method, ...args).catch(() => { });
        } catch (e) { }
    }

    function snapBeat(px) { return Math.round(px / beatWidth); }
    function snapPitch(px) { return maxPitch - Math.round(px / keyHeight); }

    const scroller = grid.parentElement;
    const scrollContainer = grid.closest(".pr-scroll");

    if (scrollContainer) {
        let scrollTimer = null;
        scrollContainerEl = scrollContainer;
        onScroll = () => {
            scrollContainer.classList.add("is-scrolling");
            if (scrollTimer) clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => scrollContainer.classList.remove("is-scrolling"), 900);
        };
        scrollContainerEl.addEventListener("scroll", onScroll, { passive: true });
    }

    const rowHover = grid.querySelector(".row-hover");
    const ghostNote = grid.querySelector(".ghost-note");

    if (rowHover) rowHover.style.display = "none";
    if (ghostNote) ghostNote.style.display = "none";

    grid.addEventListener("mousemove", (e) => {
        const rect = grid.getBoundingClientRect();
        const y = e.clientY - rect.top + (scroller ? scroller.scrollTop : 0);
        const x = e.clientX - rect.left + (scroller ? scroller.scrollLeft : 0);
        const pitchRow = Math.floor(y / keyHeight);
        const pitch = maxPitch - pitchRow;
        if (pitch < minPitch || pitch > maxPitch) {
            if (rowHover) rowHover.style.display = "none";
            if (ghostNote) ghostNote.style.display = "none";
            return;
        }
        const top = pitchRow * keyHeight;
        if (rowHover) {
            rowHover.style.top = top + "px";
            rowHover.style.height = keyHeight + "px";
            rowHover.style.display = "block";
        }

        const beat = Math.floor(x / beatWidth);
        const left = beat * beatWidth;
        if (ghostNote) {
            ghostNote.style.left = (left + 2) + "px";
            ghostNote.style.top = (top + 2) + "px";
            ghostNote.style.width = (beatWidth - 4) + "px";
            ghostNote.style.height = (keyHeight - 4) + "px";
            ghostNote.style.display = "block";
        }
    });

    grid.addEventListener("mouseleave", () => {
        rowHover.style.display = "none";
        ghostNote.style.display = "none";
    });

    function contentCoords(e) {
        const rect = grid.getBoundingClientRect();
        return {
            x: e.clientX - rect.left + (scroller ? scroller.scrollLeft : 0),
            y: e.clientY - rect.top + (scroller ? scroller.scrollTop : 0)
        };
    }

    // click to add note (only if not a drag-select)
    grid.addEventListener("click", (e) => {
        if (didDrag) { didDrag = false; return; }
        if (e.target.closest(".note")) return;
        const c = contentCoords(e);
        const beat = Math.floor(c.x / beatWidth);
        const pitch = maxPitch - Math.floor(c.y / keyHeight);
        send("OnGridClicked", beat, pitch);
    });

    // right-click remove
    grid.addEventListener("contextmenu", (e) => {
        const noteEl = e.target.closest(".note");
        if (!noteEl) return;
        e.preventDefault();
        send("OnNoteDeleted", noteEl.dataset.id);
    });

    // pointer down
    grid.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;

        // Reset per gesture: a marquee released outside the grid never fires the
        // click that used to clear this flag, which swallowed the next click.
        didDrag = false;

        const noteEl = e.target.closest(".note");
        const resizeEl = e.target.closest(".note-resize");
        if (noteEl) {
            const id = noteEl.dataset.id;
            const isGroup = (!resizeEl) && noteEl.classList.contains("selected") && grid.querySelectorAll(".note.selected").length > 1;
            const groupItems = [];
            if (isGroup) {
                grid.querySelectorAll(".note.selected").forEach((el) => {
                    const left = parseFloat(el.style.left);
                    const top = parseFloat(el.style.top);
                    groupItems.push({
                        el,
                        id: el.dataset.id,
                        origLeft: left,
                        origTop: top,
                        origWidth: parseFloat(el.style.width),
                        origStart: left / beatWidth,
                        origPitch: maxPitch - (top / keyHeight)
                    });
                });
            }
            dragging = {
                el: noteEl,
                mode: resizeEl ? "resize" : "move",
                startX: e.clientX,
                startY: e.clientY,
                origLeft: parseFloat(noteEl.style.left),
                origTop: parseFloat(noteEl.style.top),
                origWidth: parseFloat(noteEl.style.width),
                id,
                group: isGroup,
                groupItems
            };
            noteEl.setPointerCapture(e.pointerId);
            noteEl.classList.add("is-dragging");
            e.stopPropagation();
            e.preventDefault();
            return;
        }
        // start marquee selection on empty grid
        const c = contentCoords(e);
        const marquee = grid.querySelector(".marquee");
        if (!marquee) return;
        marquee.style.left = c.x + "px";
        marquee.style.top = c.y + "px";
        marquee.style.width = "0px";
        marquee.style.height = "0px";
        marquee.style.display = "block";
        selecting = { startX: c.x, startY: c.y, marquee, pointerId: e.pointerId };
        grid.setPointerCapture(e.pointerId);
    });

    function onMove(e) {
        if (dragging) {
            const dx = e.clientX - dragging.startX;
            const dy = e.clientY - dragging.startY;
            if (dragging.mode === "move") {
                if (dragging.group) {
                    const deltaBeat = Math.round(dx / beatWidth);
                    const deltaPitch = -Math.round(dy / keyHeight);
                    for (const item of dragging.groupItems) {
                        let newStart = item.origStart + deltaBeat;
                        let newPitch = item.origPitch + deltaPitch;
                        newStart = Math.max(0, Math.min(totalBeats - 1, newStart));
                        newPitch = Math.max(minPitch, Math.min(maxPitch, newPitch));
                        item.el.style.left = (newStart * beatWidth) + "px";
                        item.el.style.top = ((maxPitch - newPitch) * keyHeight) + "px";
                    }
                } else {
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
                }
            } else {
                let newWidth = dragging.origWidth + dx;
                newWidth = Math.max(beatWidth * 0.25, Math.round(newWidth / beatWidth) * beatWidth);
                dragging.el.style.width = newWidth + "px";
            }
            return;
        }
        if (selecting) {
            const c = contentCoords(e);
            const x = Math.min(selecting.startX, c.x);
            const y = Math.min(selecting.startY, c.y);
            const w = Math.abs(c.x - selecting.startX);
            const h = Math.abs(c.y - selecting.startY);
            if (w > 3 || h > 3) didDrag = true;
            selecting.marquee.style.left = x + "px";
            selecting.marquee.style.top = y + "px";
            selecting.marquee.style.width = w + "px";
            selecting.marquee.style.height = h + "px";
        }
    }

    function onUp(e) {
        if (dragging) {
            const id = dragging.id;
            dragging.el.classList.remove("is-dragging");
            try { dragging.el.releasePointerCapture(e.pointerId); } catch { }
            if (dragging.group) {
                for (const item of dragging.groupItems) {
                    const left = parseFloat(item.el.style.left);
                    const top = parseFloat(item.el.style.top);
                    const width = parseFloat(item.el.style.width);
                    const pitch = snapPitch(top);
                    const startBeat = snapBeat(left);
                    const durationBeat = Math.max(0.25, width / beatWidth);
                    send("OnNoteChanged", item.id, pitch, startBeat, durationBeat);
                }
            } else {
                const el = dragging.el;
                const left = parseFloat(el.style.left);
                const top = parseFloat(el.style.top);
                const width = parseFloat(el.style.width);
                const pitch = snapPitch(top);
                const startBeat = snapBeat(left);
                const durationBeat = Math.max(0.25, width / beatWidth);
                send("OnNoteChanged", id, pitch, startBeat, durationBeat);
            }
            dragging = null;
            return;
        }
        if (selecting) {
            try { grid.releasePointerCapture(selecting.pointerId); } catch { }
            const m = selecting.marquee;
            const mRect = { left: parseFloat(m.style.left), top: parseFloat(m.style.top), width: parseFloat(m.style.width), height: parseFloat(m.style.height) };
            const right = mRect.left + mRect.width;
            const bottom = mRect.top + mRect.height;
            const ids = [];
            grid.querySelectorAll(".note").forEach((noteEl) => {
                const nLeft = parseFloat(noteEl.style.left);
                const nTop = parseFloat(noteEl.style.top);
                const nRight = nLeft + parseFloat(noteEl.style.width);
                const nBottom = nTop + parseFloat(noteEl.style.height);
                if (nLeft < right && nRight > mRect.left && nTop < bottom && nBottom > mRect.top) {
                    ids.push(noteEl.dataset.id);
                }
            });
            m.style.display = "none";
            selecting = null;
            if (didDrag) {
                send("SetSelection", ids);
            }
        }
    }

    grid.addEventListener("pointermove", onMove);
    grid.addEventListener("pointerup", onUp);
    grid.addEventListener("pointercancel", onUp);

    // keyboard shortcuts
    function onKeyDown(e) {
        const t = e.target;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
        if (e.ctrlKey || e.metaKey) {
            if (e.key === "c" || e.key === "C") { e.preventDefault(); send("CopySelection"); }
            else if (e.key === "v" || e.key === "V") { e.preventDefault(); send("PasteSelection"); }
            else if (e.key === "a" || e.key === "A") { e.preventDefault(); const ids = Array.from(grid.querySelectorAll(".note")).map(n => n.dataset.id); send("SetSelection", ids); }
        } else if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault(); send("DeleteSelected");
        } else if (e.key === "Escape") {
            send("ClearSelection");
        }
    }

    document.addEventListener("keydown", onKeyDown);

    // playhead animation (visual only — the audio clock owns playback)
    if (playhead) {
        playhead.style.display = "none";
        function tick() {
            if (disposed) return;
            const p = audio.getPlayhead();
            if (p && p.playing) {
                wasPlaying = true;
                playhead.style.left = (p.currentBeat * beatWidth) + "px";
                playhead.style.display = "block";
            } else {
                playhead.style.display = "none";
                if (wasPlaying) {
                    wasPlaying = false;
                    send("OnPlaybackEnded");
                }
            }
            rafId = requestAnimationFrame(tick);
        }
        rafId = requestAnimationFrame(tick);
    }

    return {
        setTotalBeats(value) {
            const next = Number(value);
            if (Number.isFinite(next) && next > 0) totalBeats = next;
        },
        destroy() {
            disposed = true;
            if (rafId) cancelAnimationFrame(rafId);
            document.removeEventListener("keydown", onKeyDown);
            if (scrollContainerEl && onScroll) {
                scrollContainerEl.removeEventListener("scroll", onScroll);
            }
        }
    };
}
