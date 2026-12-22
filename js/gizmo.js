/* ═══════════════════════════════════════════════════════
   FurniturePro — 3D tools (gizmo): move / resize / split
   Handles dragged directly on the selected element plus a small
   panel showing every value before and after the change.
   Tool state lives here, not in the Store, so it never ends up in undo.
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Models, Ops, Viewport } = FP;

    const SCALE = Viewport.SCALE;
    const AXES = ['x', 'y', 'z'];
    const AXIS_VEC = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const AXIS_COLOR = { x: 0xe5484d, y: 0x2f9e5b, z: 0x3b82f6 };
    const SNAP_FINE = 1;      // mm
    const SNAP_COARSE = 10;   // mm
    const HOVER_COLOR = 0xf59e0b;
    const CUT_COLOR = 0x2563eb;
    const AXIS_TITLE = { x: 'lewo / prawo', y: 'dół / góra', z: 'przód / tył' };
    const SIDE_NAME = {
        x: { min: 'lewa', max: 'prawa' },
        y: { min: 'dolna', max: 'górna' },
        z: { min: 'przednia', max: 'tylna' },
    };
    const FROM_NAME = { x: 'od lewej', y: 'od dołu', z: 'od przodu' };
    const DIM_NAME = { length: 'Długość', width: 'Szerokość' };
    const TOOL_TITLE = {
        move:   { label: 'Przesuń', icon: 'arrows-alt' },
        resize: { label: 'Zmień rozmiar', icon: 'expand-alt' },
        split:  { label: 'Podziel płytę', icon: 'cut' },
        measure: { label: 'Miara', icon: 'ruler' },   // logic lives in js/measure.js
    };

    let tool = 'select';                 // 'select' | 'move' | 'resize' | 'split'
    let root = null;                     // group glued to the selected mesh (its position + rotation)
    let handles = [];                    // { kind, axis, dim, side, object, hit, material, fixedSize }
    let hovered = null;
    let drag = null;                     // active drag, see startDrag()
    let baseline = null;                 // { id, tool, el } — values when the tool was turned on ("było")
    let slab = null;                     // cut plane of the split tool
    const anchors = { length: 'min', width: 'min' };   // side that stays put for typed sizes
    const split = { forId: null, along: 'length', at: 0, gap: 0, band: false };
    let panelEl = null;
    let tipEl = null;

    // ─── Small helpers ───
    function esc(str) {
        return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function fmt(v) {
        return String(Ops.round1(v));
    }

    function fmtDelta(v) {
        const r = Ops.round1(v);
        if (r === 0) return '0';
        return (r > 0 ? '+' : '−') + Math.abs(r);
    }

    function deltaClass(v) {
        const r = Ops.round1(v);
        return r === 0 ? '' : (r > 0 ? 'pos' : 'neg');
    }

    // Selected element with its furniture and mesh, or null
    function context() {
        const furniture = Store.getActiveFurniture();
        const el = Store.getSelectedElement();
        if (!furniture || !el || el.deleted) return null;
        return { furniture, el, mesh: Viewport.getMesh(el.id) };
    }

    // ─── Init ───
    function init() {
        const scene = Viewport.getScene();
        const dom = Viewport.getDom();
        if (!scene || !dom) return;

        root = new THREE.Group();
        root.visible = false;
        scene.add(root);

        panelEl = document.getElementById('vp-tool-panel');
        tipEl = document.getElementById('vp-drag-tip');

        Viewport.setPointerInterceptor(onPointerDown);
        Viewport.onSceneChange(sync);
        Viewport.onFrame(updateScreenScale);
        dom.addEventListener('pointermove', onHoverMove);
        dom.addEventListener('pointerleave', () => {
            if (drag) return;
            setHover(null);
            if (tool === 'measure') FP.Measure.onLeave();
        });

        // Measuring: a left click picks a point instead of selecting an element
        FP.Measure.init(renderPanel);
        Viewport.setClickInterceptor(event => (tool === 'measure' ? FP.Measure.onClick(event) : false));

        if (panelEl) {
            panelEl.addEventListener('change', onPanelChange);
            panelEl.addEventListener('input', onPanelInput);
            panelEl.addEventListener('click', onPanelClick);
            panelEl.addEventListener('keydown', onPanelKeydown);
        }
    }

    // ─── Tool switching ───
    function setTool(name) {
        if (drag) cancelDrag();
        const next = TOOL_TITLE[name] ? name : 'select';
        if (tool === 'measure' && next !== 'measure') FP.Measure.deactivate();
        tool = next;
        baseline = null;
        split.forId = null;
        if (tool === 'measure') FP.Measure.activate();
        sync();
    }

    function toggleTool(name) {
        setTool(tool === name ? 'select' : name);
    }

    // ─── Handle construction (all sizes in screen px; scaled every frame) ───
    function handleMaterial(color) {
        return new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95 });
    }

    function hitMaterial() {
        // Fully transparent but still raycast-able: a generous grab area around each handle
        return new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false });
    }

    function addHandle(spec, visibleMeshes, hitMesh) {
        const object = new THREE.Group();
        visibleMeshes.forEach(m => { m.renderOrder = 1000; object.add(m); });
        object.add(hitMesh);
        root.add(object);
        const handle = { ...spec, object, hit: hitMesh, material: visibleMeshes[0].material };
        hitMesh.userData.handle = handle;
        handles.push(handle);
        return handle;
    }

    function addArrow(axis) {
        const material = handleMaterial(AXIS_COLOR[axis]);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 52, 8), material);
        shaft.position.y = 34;
        const head = new THREE.Mesh(new THREE.ConeGeometry(6, 18, 14), material);
        head.position.y = 69;
        const hit = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 78, 6), hitMaterial());
        hit.position.y = 42;
        const handle = addHandle({ kind: 'move', axis }, [shaft, head], hit);
        handle.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...AXIS_VEC[axis]));
    }

    function addGrip(spec) {
        const cube = new THREE.Mesh(new THREE.BoxGeometry(11, 11, 11), handleMaterial(spec.color));
        const hit = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 24), hitMaterial());
        return addHandle(spec, [cube], hit);
    }

    function addSlab(el, axis) {
        // Unit-thick along the cut axis; the real thickness (gap) is applied as scale in layout()
        const size = { x: 1, y: 1, z: 1 };
        size[axis] = 0.001;
        const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
        slab = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: CUT_COLOR, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
        }));
        slab.renderOrder = 998;
        const outline = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo),
            new THREE.LineBasicMaterial({ color: CUT_COLOR, depthTest: false, transparent: true })
        );
        outline.renderOrder = 999;
        slab.add(outline);
        root.add(slab);
        const handle = { kind: 'split', axis, object: slab, hit: slab, material: slab.material, fixedSize: true, color: CUT_COLOR };
        slab.userData.handle = handle;
        handles.push(handle);
        addGrip({ kind: 'split', axis, color: CUT_COLOR, onSlab: true });
    }

    function clearHandles() {
        setHover(null);
        while (root.children.length) {
            const child = root.children[0];
            root.remove(child);
            child.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) o.material.dispose();
            });
        }
        handles = [];
        slab = null;
    }

    // ─── Layout: glue handles to the mesh as it is drawn right now ───
    function layout(mesh) {
        if (!mesh) return;
        mesh.updateWorldMatrix(true, false);
        mesh.getWorldPosition(root.position);
        mesh.getWorldQuaternion(root.quaternion);

        const p = mesh.geometry.parameters;
        const size = { x: p.width, y: p.height, z: p.depth };

        handles.forEach(h => {
            if (h.kind === 'resize') {
                h.object.position.set(0, 0, 0);
                h.object.position[h.axis] = (h.side === 'max' ? 1 : -1) * size[h.axis] / 2;
            }
        });

        if (slab) {
            const ctx = context();
            const axis = handles.find(h => h.kind === 'split').axis;
            const thicknessAxis = ctx ? Models.elementAxes(ctx.el.type).thickness : 'y';
            const cutCenter = -size[axis] / 2 + (split.at + split.gap / 2) * SCALE;
            AXES.forEach(a => {
                // Wider than the board so the blade shows on every side; much taller than the
                // board is thick, otherwise it would be a hairline on an 18 mm panel
                const margin = (a === thicknessAxis ? 90 : 12) * SCALE;
                slab.scale[a] = a === axis ? Math.max(split.gap, 0.8) : size[a] * 1.2 + margin;
            });
            slab.position.set(0, 0, 0);
            slab.position[axis] = cutCenter;
            const grip = handles.find(h => h.onSlab);
            grip.object.position.set(0, 0, 0);
            grip.object.position[axis] = cutCenter;
            grip.object.position[thicknessAxis] = size[thicknessAxis] / 2;
        }

        root.updateMatrixWorld(true);
        updateScreenScale();
    }

    // World size of one screen pixel at a world position
    function pxToWorld(position) {
        const camera = Viewport.getCamera();
        const dom = Viewport.getDom();
        const dist = camera.position.distanceTo(position);
        return 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, dom.clientHeight);
    }

    const _tmpPos = new THREE.Vector3();
    function updateScreenScale() {
        if (!root || !root.visible) return;
        handles.forEach(h => {
            if (h.fixedSize) return;
            h.object.getWorldPosition(_tmpPos);
            h.object.scale.setScalar(pxToWorld(_tmpPos));
        });
    }

    // ─── Sync with selection / scene (called after every scene rebuild or highlight change) ───
    function sync() {
        if (!root) return;
        if (drag) abortDrag();
        clearHandles();

        const ctx = context();
        const elementTool = tool !== 'select' && tool !== 'measure';   // tools with handles on the selected element
        const usable = elementTool && ctx && ctx.mesh && !ctx.furniture.locked;
        root.visible = !!usable;
        if (usable) {
            const { el, mesh } = ctx;
            if (!baseline || baseline.id !== el.id || baseline.tool !== tool) {
                baseline = { id: el.id, tool, el: Store.deepClone(el) };
            }
            const axes = Models.elementAxes(el.type);
            if (tool === 'move') {
                AXES.forEach(addArrow);
            } else if (tool === 'resize') {
                ['length', 'width'].forEach(dim => {
                    ['min', 'max'].forEach(side => {
                        addGrip({ kind: 'resize', axis: axes[dim], dim, side, color: AXIS_COLOR[axes[dim]] });
                    });
                });
            } else if (tool === 'split') {
                if (split.forId !== el.id) {
                    split.forId = el.id;
                    split.along = 'length';
                    split.gap = 0;
                    split.band = false;
                    split.at = Math.round(el.length / 2);
                }
                split.at = clampCut(el, split.at);
                addSlab(el, axes[split.along]);
            }
            layout(mesh);
        }
        renderPanel();
    }

    // ─── Picking ───
    function pickHandle(event) {
        if (!root.visible || handles.length === 0) return null;
        root.updateMatrixWorld(true);
        const raycaster = Viewport.setRayFromClient(event.clientX, event.clientY);
        const hits = raycaster.intersectObjects(handles.map(h => h.hit), false);
        if (hits.length === 0) return null;
        // A grip beats the big cut plane it sits on
        const grip = hits.find(h => !h.object.userData.handle.fixedSize);
        return (grip || hits[0]).object.userData.handle;
    }

    function setHover(handle) {
        if (hovered === handle) return;
        if (hovered) hovered.material.color.set(hovered.color || AXIS_COLOR[hovered.axis]);
        hovered = handle;
        if (hovered && !hovered.fixedSize) hovered.material.color.set(HOVER_COLOR);
        const dom = Viewport.getDom();
        if (dom) dom.style.cursor = handle ? 'grab' : '';
        // Keep the camera still while the pointer is on a handle
        const controls = Viewport.getControls();
        if (controls && !drag) controls.enabled = !handle;
    }

    function onHoverMove(event) {
        if (drag || event.buttons !== 0) return;
        if (tool === 'measure') {
            FP.Measure.onHover(event);
            return;
        }
        setHover(tool === 'select' ? null : pickHandle(event));
    }

    // ─── Dragging along an axis ───
    // Parameter of the point on the axis line (origin + t·dir) closest to the pointer ray
    function axisParam(event, origin, dir) {
        const ray = Viewport.setRayFromClient(event.clientX, event.clientY).ray;
        const w = origin.clone().sub(ray.origin);
        const b = dir.dot(ray.direction);
        const d = dir.dot(w);
        const e = ray.direction.dot(w);
        const denom = 1 - b * b;
        if (Math.abs(denom) < 1e-6) return null;   // looking straight down the axis
        return (b * e - d) / denom;
    }

    function onPointerDown(event) {
        if (event.button !== 0 || tool === 'select' || !root || !root.visible) return false;
        const handle = pickHandle(event);
        const ctx = context();
        if (!handle || !ctx) return false;

        const dir = new THREE.Vector3(...AXIS_VEC[handle.axis]).applyQuaternion(root.quaternion).normalize();
        const origin = root.getWorldPosition(new THREE.Vector3());
        const t0 = axisParam(event, origin, dir);
        if (t0 === null) return false;

        drag = {
            handle, origin, dir, t0,
            furnitureId: ctx.furniture.id,
            startEl: Store.deepClone(ctx.el),
            startAt: split.at,
            current: null,
        };
        setHover(handle);
        const controls = Viewport.getControls();
        if (controls) controls.enabled = false;
        Viewport.getDom().style.cursor = 'grabbing';
        window.addEventListener('pointermove', onDragMove);
        window.addEventListener('pointerup', onDragEnd);
        event.preventDefault();
        return true;
    }

    function onDragMove(event) {
        if (!drag) return;
        const t = axisParam(event, drag.origin, drag.dir);
        if (t === null) return;
        const deltaMm = (t - drag.t0) / SCALE;
        const { handle, startEl } = drag;
        // Sizes snap to full centimetres, positions to millimetres; Shift switches to the other step
        const coarse = handle.kind === 'resize' ? !event.shiftKey : event.shiftKey;
        const step = coarse ? SNAP_COARSE : SNAP_FINE;
        // Snap the resulting VALUE to the grid, but only once the pointer has travelled half
        // a step — otherwise merely touching a 764 mm board would jump it to 760
        const snapFrom = (start, travel) => (Math.abs(travel) < step / 2 ? start : Math.round((start + travel) / step) * step);
        const snap = (v) => Math.round(v / step) * step;

        if (handle.kind === 'split') {
            split.at = clampCut(startEl, snap(drag.startAt + deltaMm));
            layout(Viewport.getMesh(startEl.id));
            refreshSplitReadout(true);
            showTip(event, `Cięcie: ${fmt(split.at)} mm ${FROM_NAME[handle.axis]}`);
            return;
        }

        let updates;
        let tip;
        if (handle.kind === 'move') {
            const value = snap(startEl[handle.axis] + deltaMm);
            updates = { [handle.axis]: value };
            tip = `${handle.axis.toUpperCase()}: ${fmt(startEl[handle.axis])} → ${fmt(value)} mm (${fmtDelta(value - startEl[handle.axis])})`;
        } else {
            const sign = handle.side === 'max' ? 1 : -1;
            const { dim } = handle;
            updates = event.ctrlKey
                ? Ops.resizeElement(startEl, dim, snapFrom(startEl[dim], 2 * sign * deltaMm), 'center')
                : Ops.resizeElement(startEl, dim, snapFrom(startEl[dim], sign * deltaMm), handle.side === 'max' ? 'min' : 'max');
            tip = `${DIM_NAME[dim]}: ${fmt(startEl[dim])} → ${fmt(updates[dim])} mm (${fmtDelta(updates[dim] - startEl[dim])})`;
        }

        drag.current = { ...startEl, ...updates };
        const { colliding } = Viewport.previewElement(drag.current);
        layout(Viewport.getMesh(startEl.id));
        renderPanel();
        showTip(event, colliding ? `${tip} · kolizja` : tip, colliding);
    }

    function stopDragListeners() {
        window.removeEventListener('pointermove', onDragMove);
        window.removeEventListener('pointerup', onDragEnd);
        const controls = Viewport.getControls();
        if (controls) controls.enabled = true;
        const dom = Viewport.getDom();
        if (dom) dom.style.cursor = '';
        hideTip();
    }

    function onDragEnd() {
        if (!drag) return;
        const d = drag;
        drag = null;
        stopDragListeners();
        setHover(null);

        if (d.handle.kind === 'split') {
            renderPanel();
            return;
        }
        const changes = {};
        if (d.current) {
            ['x', 'y', 'z', 'length', 'width'].forEach(k => {
                if (d.current[k] !== d.startEl[k]) changes[k] = d.current[k];
            });
        }
        if (Object.keys(changes).length > 0) {
            // One Store write per drag = one undo step; the rebuild re-syncs the gizmo
            Store.updateElement(d.furnitureId, d.startEl.id, changes);
        } else {
            if (d.current) Viewport.previewElement(d.startEl);
            sync();
        }
    }

    // Esc while dragging: put everything back
    function cancelDrag() {
        if (!drag) return;
        const d = drag;
        drag = null;
        stopDragListeners();
        split.at = d.startAt;
        if (d.current) Viewport.previewElement(d.startEl);
        sync();
    }

    // The scene was rebuilt under an active drag (e.g. undo): just drop the drag
    function abortDrag() {
        drag = null;
        stopDragListeners();
    }

    function showTip(event, text, warn = false) {
        if (!tipEl) return;
        tipEl.textContent = text;
        tipEl.classList.toggle('collision', warn);
        tipEl.style.display = 'block';
        tipEl.style.left = `${event.clientX + 16}px`;
        tipEl.style.top = `${event.clientY + 18}px`;
    }

    function hideTip() {
        if (tipEl) tipEl.style.display = 'none';
    }

    // ─── Split ───
    function clampCut(el, at) {
        const max = el[split.along] - split.gap - Ops.MIN_SIZE;
        return Ops.round1(Math.min(Math.max(at, Ops.MIN_SIZE), Math.max(Ops.MIN_SIZE, max)));
    }

    function splitPreview(el) {
        const other = split.along === 'length' ? 'width' : 'length';
        const a = Ops.round1(split.at);
        const b = Ops.round1(el[split.along] - split.at - split.gap);
        const dims = (v) => (split.along === 'length' ? `${fmt(v)} × ${fmt(el[other])}` : `${fmt(el[other])} × ${fmt(v)}`);
        return { valid: a >= Ops.MIN_SIZE && b >= Ops.MIN_SIZE, a: dims(a), b: dims(b) };
    }

    // Update the readout (and optionally the position field) without re-rendering the panel,
    // so a focused input keeps its caret
    function refreshSplitReadout(updateInput) {
        const ctx = context();
        if (!panelEl || !ctx) return;
        const result = panelEl.querySelector('[data-tp-result]');
        const doBtn = panelEl.querySelector('[data-tp-do-split]');
        const preview = splitPreview(ctx.el);
        if (result) {
            result.innerHTML = preview.valid
                ? `<span class="tp-was">Przed: ${fmt(ctx.el.length)} × ${fmt(ctx.el.width)} mm</span>
                   <span>Po: <strong>A</strong> ${preview.a} · <strong>B</strong> ${preview.b} mm</span>`
                : `<span class="tp-warn">Każda część musi mieć co najmniej ${Ops.MIN_SIZE} mm</span>`;
        }
        if (doBtn) doBtn.disabled = !preview.valid;
        if (updateInput) {
            const input = panelEl.querySelector('[data-tp-split="at"]');
            if (input) input.value = fmt(split.at);
        }
    }

    function performSplit() {
        const ctx = context();
        if (!ctx || tool !== 'split') return;
        const res = Ops.splitElement(ctx.furniture, ctx.el, {
            along: split.along,
            at: split.at,
            gap: split.gap,
            bandId: split.band ? Store.edgeBandIdFor(ctx.furniture) : null,
        });
        if (!res) {
            FP.UI.notify(`Każda część musi mieć co najmniej ${Ops.MIN_SIZE} mm`, 'error');
            return;
        }
        tool = 'select';
        Store.commitElements(ctx.furniture.id, {
            replace: [{ id: ctx.el.id, with: [res.a, res.b] }],
            select: res.a.id,
        });
        FP.UI.notify('Płyta podzielona na 2 części', 'success');
    }

    // ─── Tool panel ───
    function renderPanel() {
        document.querySelectorAll('[data-tool]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tool === tool);
        });
        if (!panelEl) return;
        if (tool === 'select') {
            panelEl.style.display = 'none';
            panelEl.innerHTML = '';
            return;
        }

        const ctx = context();
        const title = TOOL_TITLE[tool];
        let body;
        if (tool === 'measure') body = FP.Measure.panelHtml();
        else if (!ctx) body = '<div class="tp-empty">Zaznacz element w widoku 3D</div>';
        else if (ctx.furniture.locked) body = '<div class="tp-empty">Mebel jest zablokowany</div>';
        else if (!ctx.mesh) body = '<div class="tp-empty">Element jest ukryty</div>';
        else if (tool === 'move') body = moveBody(ctx);
        else if (tool === 'resize') body = resizeBody(ctx);
        else body = splitBody(ctx);

        panelEl.innerHTML = `
            <div class="tp-header">
                <i class="fas fa-${title.icon}"></i>
                <span class="tp-title">${title.label}${ctx && tool !== 'measure' ? ` — ${esc(ctx.el.name)}` : ''}</span>
                <button class="tp-close" data-tp-close title="Zakończ (Esc)"><i class="fas fa-times"></i></button>
            </div>
            ${body}`;
        panelEl.style.display = 'block';
        if (ctx && ctx.mesh && tool === 'split') refreshSplitReadout(false);
    }

    function valueRow(label, labelClass, title, was, now, inputAttr, extra = '') {
        return `
            <span class="tp-label ${labelClass}" title="${title}">${label}</span>
            <span class="tp-was">${fmt(was)}</span>
            <i class="fas fa-arrow-right tp-arrow"></i>
            <input type="number" step="1" value="${fmt(now)}" ${inputAttr}>
            <span class="tp-delta ${deltaClass(now - was)}">${fmtDelta(now - was)}</span>
            ${extra}`;
    }

    function moveBody(ctx) {
        const now = (drag && drag.current) || ctx.el;
        const was = baseline.el;
        return `
            <div class="tp-grid">
                <span></span><span class="tp-head">było</span><span></span><span class="tp-head">jest (mm)</span><span class="tp-head">Δ</span>
                ${AXES.map(a => valueRow(a.toUpperCase(), `tp-axis-${a}`, AXIS_TITLE[a], was[a], now[a], `data-tp-move="${a}"`)).join('')}
            </div>
            <div class="tp-hint">Ciągnij strzałki. Skok 1 mm (Shift: 1 cm).</div>`;
    }

    function resizeBody(ctx) {
        const now = (drag && drag.current) || ctx.el;
        const was = baseline.el;
        const axes = Models.elementAxes(ctx.el.type);
        const row = (dim) => {
            const axis = axes[dim];
            const anchor = `
                <select data-tp-anchor="${dim}" title="Strona, która stoi w miejscu przy wpisaniu wymiaru">
                    <option value="min" ${anchors[dim] === 'min' ? 'selected' : ''}>stoi ${SIDE_NAME[axis].min}</option>
                    <option value="max" ${anchors[dim] === 'max' ? 'selected' : ''}>stoi ${SIDE_NAME[axis].max}</option>
                    <option value="center" ${anchors[dim] === 'center' ? 'selected' : ''}>stoi środek</option>
                </select>`;
            return valueRow(DIM_NAME[dim], `tp-axis-${axis}`, AXIS_TITLE[axis], was[dim], now[dim], `data-tp-size="${dim}" min="${Ops.MIN_SIZE}"`, anchor);
        };
        return `
            <div class="tp-grid tp-grid-size">
                <span></span><span class="tp-head">było</span><span></span><span class="tp-head">jest (mm)</span><span class="tp-head">Δ</span><span></span>
                ${row('length')}${row('width')}
            </div>
            <div class="tp-hint">Ciągnij uchwyty na krawędziach. Skok 1 cm (Shift: 1 mm), Ctrl: symetrycznie.</div>`;
    }

    function splitBody(ctx) {
        const { el } = ctx;
        const axis = Models.elementAxes(el.type)[split.along];
        const alongBtn = (dim) => `
            <button data-tp-along="${dim}" class="${split.along === dim ? 'active' : ''}">
                Dzieli ${dim === 'length' ? 'długość' : 'szerokość'} <small>${fmt(el[dim])}</small>
            </button>`;
        return `
            <div class="tp-field">
                <label>Kierunek cięcia</label>
                <div class="tp-seg">${alongBtn('length')}${alongBtn('width')}</div>
            </div>
            <div class="tp-field">
                <label>Pozycja cięcia</label>
                <div class="tp-inline">
                    <input type="number" step="1" data-tp-split="at" value="${fmt(split.at)}">
                    <span>mm ${FROM_NAME[axis]}</span>
                    <button class="tp-chip" data-tp-frac="0.5" title="W połowie">½</button>
                    <button class="tp-chip" data-tp-frac="0.3333" title="W jednej trzeciej">⅓</button>
                    <button class="tp-chip" data-tp-frac="0.25" title="W jednej czwartej">¼</button>
                </div>
            </div>
            <div class="tp-field">
                <label>Szczelina między częściami</label>
                <div class="tp-inline">
                    <input type="number" step="0.5" min="0" data-tp-split="gap" value="${fmt(split.gap)}">
                    <span>mm</span>
                </div>
            </div>
            <label class="check-label tp-check">
                <input type="checkbox" data-tp-split="band" ${split.band ? 'checked' : ''}> Oklej krawędzie cięcia
            </label>
            <div class="tp-result" data-tp-result></div>
            <div class="tp-actions">
                <button class="btn-ghost btn-sm" data-tp-close>Anuluj</button>
                <button class="btn-accent btn-sm" data-tp-do-split><i class="fas fa-cut"></i> Wykonaj cięcie</button>
            </div>
            <div class="tp-hint">Ciągnij niebieską płaszczyznę. Enter: tnij.</div>`;
    }

    // ─── Panel events ───
    function onPanelChange(event) {
        const t = event.target;
        const ctx = context();
        if (!ctx) return;

        if (t.dataset.tpAnchor) {
            anchors[t.dataset.tpAnchor] = t.value;
            return;
        }
        const value = parseFloat(t.value);
        if (t.dataset.tpMove) {
            if (!isFinite(value)) { renderPanel(); return; }
            if (value !== ctx.el[t.dataset.tpMove]) {
                Store.updateElement(ctx.furniture.id, ctx.el.id, { [t.dataset.tpMove]: Ops.round1(value) });
            }
        } else if (t.dataset.tpSize) {
            const dim = t.dataset.tpSize;
            if (!isFinite(value)) { renderPanel(); return; }
            const updates = Ops.resizeElement(ctx.el, dim, value, anchors[dim]);
            if (updates[dim] !== ctx.el[dim]) Store.updateElement(ctx.furniture.id, ctx.el.id, updates);
            else renderPanel();
        } else if (t.dataset.tpSplit === 'at' || t.dataset.tpSplit === 'gap') {
            // Leaving the field: show the clamped value actually used
            split.at = clampCut(ctx.el, split.at);
            layout(ctx.mesh);
            refreshSplitReadout(true);
        }
    }

    function onPanelInput(event) {
        const t = event.target;
        const ctx = context();
        if (!ctx || !t.dataset.tpSplit) return;
        if (t.dataset.tpSplit === 'band') {
            split.band = t.checked;
            return;
        }
        const value = parseFloat(t.value);
        if (!isFinite(value)) return;
        if (t.dataset.tpSplit === 'at') split.at = value;
        if (t.dataset.tpSplit === 'gap') split.gap = Math.max(0, value);
        layout(ctx.mesh);
        refreshSplitReadout(false);
    }

    function onPanelClick(event) {
        const btn = event.target.closest('button');
        if (!btn) return;
        const ctx = context();
        if (btn.hasAttribute('data-tp-close')) {
            setTool('select');
        } else if (btn.hasAttribute('data-tp-measure-clear')) {
            FP.Measure.reset();
            renderPanel();
        } else if (btn.hasAttribute('data-tp-do-split')) {
            performSplit();
        } else if (btn.dataset.tpAlong && ctx) {
            split.along = btn.dataset.tpAlong;
            split.at = Math.round((ctx.el[split.along] - split.gap) / 2);
            sync();
        } else if (btn.dataset.tpFrac && ctx) {
            split.at = clampCut(ctx.el, Math.round((ctx.el[split.along] - split.gap) * parseFloat(btn.dataset.tpFrac)));
            layout(ctx.mesh);
            refreshSplitReadout(true);
        }
    }

    function onPanelKeydown(event) {
        if (event.key === 'Escape') {
            event.stopPropagation();
            setTool('select');
        } else if (event.key === 'Enter' && tool === 'split' && event.target.tagName === 'INPUT') {
            event.preventDefault();
            const ctx = context();
            if (ctx) split.at = clampCut(ctx.el, split.at);
            performSplit();
        }
    }

    FP.Gizmo = {
        init,
        setTool,
        toggleTool,
        getTool: () => tool,
        isDragging: () => !!drag,
        cancelDrag,
    };

})(window.FP);
