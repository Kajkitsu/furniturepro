/* ═══════════════════════════════════════════════════════
   FurniturePro — Measuring tool
   Click two features of the furniture — a corner, an edge or a face —
   and read the distance between them. The pointer snaps to the corners
   and edges of the face under it, so results are exact to the millimetre.
   Driven by the gizmo module as the tool 'measure'.
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Viewport } = FP;

    const SCALE = Viewport.SCALE;
    const CORNER_PX = 12;       // pointer this close to a corner snaps to it
    const EDGE_PX = 9;          // ... and this close to an edge snaps onto the edge
    const MARKER_PX = 9;        // on-screen size of the point markers
    const COLOR = 0xea580c;
    const COLOR_HOVER = 0xf59e0b;
    const AXIS_UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const KIND_NAME = { corner: 'narożnik', edge: 'krawędź', face: 'płaszczyzna' };
    const KIND_RANK = { corner: 0, edge: 1, face: 2 };

    let group = null;           // everything this tool draws in the scene
    let labelEl = null;         // distance label following the measured line
    let onChange = () => {};    // asks the tool panel to re-render
    let pointA = null;          // first picked feature
    let pointB = null;          // second picked feature
    let hover = null;           // feature under the pointer right now
    let markers = [];           // meshes kept at a constant on-screen size
    let labelAnchor = null;     // world point the label sticks to

    // ─── Picking: which corner / edge / face is under the pointer ───
    function clientPoint(world) {
        const camera = Viewport.getCamera();
        const rect = Viewport.getDom().getBoundingClientRect();
        const p = world.clone().project(camera);
        return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height, behind: p.z > 1 };
    }

    function pickFeature(event) {
        const hit = Viewport.raycastElements(event.clientX, event.clientY);
        if (!hit || !hit.face) return null;
        const mesh = hit.object;
        const box = mesh.geometry.parameters;
        const half = [box.width / 2, box.height / 2, box.depth / 2];

        // The face that was hit: its axis `a` and side `s`; `u`, `v` are the two axes spanning it
        const n = hit.face.normal.toArray().map(Math.abs);
        const a = n.indexOf(Math.max(...n));
        const s = hit.face.normal.getComponent(a) > 0 ? 1 : -1;
        const [u, v] = [0, 1, 2].filter(i => i !== a);
        const local = mesh.worldToLocal(hit.point.clone());

        const toWorld = (coords) => mesh.localToWorld(new THREE.Vector3(coords[0], coords[1], coords[2]));
        const worldDir = (axis, sign = 1) => new THREE.Vector3(...AXIS_UNIT[axis]).multiplyScalar(sign).transformDirection(mesh.matrixWorld);
        const onFace = (cu, cv) => { const c = [0, 0, 0]; c[a] = s * half[a]; c[u] = cu; c[v] = cv; return c; };
        const pointerDistance = (world) => {
            const p = clientPoint(world);
            return Math.hypot(p.x - event.clientX, p.y - event.clientY);
        };
        // whole millimetres measured from the low end of the element along an axis
        const snapMm = (value, axis) => {
            const snapped = Math.round((value + half[axis]) / SCALE) * SCALE - half[axis];
            return Math.min(Math.max(snapped, -half[axis]), half[axis]);
        };
        const base = { elementId: mesh.userData.elementId };
        let best = null;

        // 1. corners of the face
        [-1, 1].forEach(su => [-1, 1].forEach(sv => {
            const point = toWorld(onFace(su * half[u], sv * half[v]));
            const d = pointerDistance(point);
            if (d <= CORNER_PX && (!best || d < best.d)) best = { ...base, kind: 'corner', point, d };
        }));
        if (best) return best;

        // 2. the four edges of the face: nearest point on each, in whole mm along the edge
        [[u, v], [v, u]].forEach(([fixed, free]) => [-1, 1].forEach(side => {
            const at = (freeValue) => {
                const c = [0, 0, 0];
                c[a] = s * half[a];
                c[fixed] = side * half[fixed];
                c[free] = freeValue;
                return toWorld(c);
            };
            const point = at(snapMm(local.getComponent(free), free));
            const d = pointerDistance(point);
            if (d <= EDGE_PX && (!best || d < best.d)) {
                best = { ...base, kind: 'edge', point, d, dir: worldDir(free), outline: [at(-half[free]), at(half[free])] };
            }
        }));
        if (best) return best;

        // 3. a point on the face itself
        return {
            ...base,
            kind: 'face',
            point: toWorld(onFace(snapMm(local.getComponent(u), u), snapMm(local.getComponent(v), v))),
            dir: worldDir(a, s),
            outline: [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([su, sv]) => toWorld(onFace(su * half[u], sv * half[v]))),
        };
    }

    // ─── The measurement between two features ───
    // The more point-like feature gives the reference point; the other one (a whole edge or
    // a whole face) is measured to at right angles. Two parallel edges therefore give the
    // distance between the edges, wherever along them they were clicked.
    function compute(first, second) {
        const [ref, target] = KIND_RANK[first.kind] > KIND_RANK[second.kind] ? [second, first] : [first, second];
        const from = ref.point.clone();
        let to;
        if (target.kind === 'corner') {
            to = target.point.clone();
        } else {
            const along = from.clone().sub(target.point).dot(target.dir);
            to = target.kind === 'edge'
                ? target.point.clone().addScaledVector(target.dir, along)    // foot of the perpendicular on the edge line
                : from.clone().addScaledVector(target.dir, -along);         // foot of the perpendicular on the face plane
        }
        const mm = (value) => Math.round(Math.abs(value) / SCALE * 10) / 10;
        const delta = to.clone().sub(from);
        return { from, to, distance: mm(delta.length()), dx: mm(delta.x), dy: mm(delta.y), dz: mm(delta.z), ref, target };
    }

    function describe(result) {
        const { ref, target } = result;
        if (target.kind === 'corner') return 'między punktami';
        if (target.kind === 'edge') return ref.kind === 'edge' ? 'między krawędziami' : 'od punktu prostopadle do krawędzi';
        return ref.kind === 'face' ? 'między płaszczyznami' : `${KIND_NAME[ref.kind]} → prostopadle do płaszczyzny`;
    }

    function elementName(feature) {
        const furniture = Store.getActiveFurniture();
        const el = furniture ? furniture.elements.find(e => e.id === feature.elementId) : null;
        return el ? el.name : '';
    }

    // ─── Drawing ───
    function clearGroup() {
        if (!group) return;
        while (group.children.length) {
            const child = group.children[0];
            group.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) child.material.dispose();
        }
        markers = [];
    }

    function addLine(points, color, opacity = 1) {
        const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false })
        );
        line.renderOrder = 1001;
        group.add(line);
    }

    function addMarker(point, color) {
        const marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.5, 14, 10),
            new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })
        );
        marker.position.copy(point);
        marker.renderOrder = 1002;
        group.add(marker);
        markers.push(marker);
    }

    function drawFeature(feature, color) {
        if (feature.outline) addLine(feature.outline, color, 0.9);
        addMarker(feature.point, color);
    }

    function redraw() {
        if (!group) return;
        clearGroup();
        labelAnchor = null;

        const result = current();
        if (pointA) drawFeature(pointA, COLOR);
        if (pointB) drawFeature(pointB, COLOR);
        // feature under the pointer — while a measurement is finished it only previews the next start
        if (hover) drawFeature(hover, COLOR_HOVER);

        if (result) {
            addLine([result.from, result.to], COLOR, result.live ? 0.6 : 1);
            addMarker(result.from, COLOR);
            addMarker(result.to, COLOR);
            labelAnchor = result.from.clone().add(result.to).multiplyScalar(0.5);
            if (labelEl) {
                labelEl.textContent = `${result.distance} mm`;
                labelEl.classList.toggle('live', !!result.live);
            }
        }
        updateFrame();
    }

    // Finished measurement, or the live one from point A to whatever is under the pointer
    function current() {
        if (pointA && pointB) return compute(pointA, pointB);
        if (pointA && hover) return { ...compute(pointA, hover), live: true };
        return null;
    }

    // Every frame: keep markers the same size on screen and the label on its line
    function updateFrame() {
        if (!group || !group.visible) return;
        const camera = Viewport.getCamera();
        const dom = Viewport.getDom();
        const perPx = (point) => 2 * camera.position.distanceTo(point) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, dom.clientHeight);
        markers.forEach(m => m.scale.setScalar(perPx(m.position) * MARKER_PX));

        if (!labelEl) return;
        if (!labelAnchor) {
            labelEl.style.display = 'none';
            return;
        }
        const p = clientPoint(labelAnchor);
        const rect = dom.getBoundingClientRect();
        labelEl.style.display = p.behind ? 'none' : 'block';
        labelEl.style.left = `${p.x - rect.left}px`;
        labelEl.style.top = `${p.y - rect.top}px`;
    }

    // ─── Tool lifecycle (called by the gizmo module) ───
    function init(notifyChange) {
        const scene = Viewport.getScene();
        if (!scene) return;
        onChange = notifyChange || onChange;
        group = new THREE.Group();
        group.visible = false;
        scene.add(group);
        labelEl = document.getElementById('vp-measure-label');
        Viewport.onFrame(updateFrame);
        // A rebuilt scene (edit, undo, another furniture) makes picked points stale
        Viewport.onSceneChange(reason => {
            if (reason === 'build' && group.visible && (pointA || pointB || hover)) {
                reset();
                onChange();
            }
        });
    }

    function reset() {
        pointA = null;
        pointB = null;
        hover = null;
        redraw();
    }

    function activate() {
        if (!group) return;
        group.visible = true;
        reset();
    }

    function deactivate() {
        if (!group) return;
        reset();
        group.visible = false;
        if (labelEl) labelEl.style.display = 'none';
        const dom = Viewport.getDom();
        if (dom) dom.style.cursor = '';
    }

    function onHover(event) {
        hover = pickFeature(event);
        Viewport.getDom().style.cursor = hover ? 'crosshair' : '';
        redraw();
        if (pointA && !pointB) onChange();   // live distance in the panel
    }

    function onLeave() {
        if (!hover) return;
        hover = null;
        redraw();
        if (pointA && !pointB) onChange();
    }

    // A click sets the first point, then the second; the next one starts over.
    // Returns true so the click is not also treated as a selection.
    function onClick(event) {
        const feature = pickFeature(event);
        if (feature) {
            if (!pointA || pointB) {
                pointA = feature;
                pointB = null;
            } else {
                pointB = feature;
            }
            hover = null;
            redraw();
            onChange();
        }
        return true;
    }

    // ─── Panel body (rendered inside the gizmo's tool panel) ───
    function panelHtml() {
        const esc = (str) => String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const featureRow = (label, feature) => `
            <div class="tp-measure-point"><b>${label}</b> ${feature ? `${KIND_NAME[feature.kind]} — ${esc(elementName(feature))}` : '<span class="tp-was">kliknij element</span>'}</div>`;
        const state = Store.getState();
        const result = current();
        const distorted = state.explodedView || state.doorsOpen;

        let html = featureRow('A', pointA) + featureRow('B', pointB || (result && result.live ? hover : null));
        if (result) {
            html += `
                <div class="tp-measure-result ${result.live ? 'live' : ''}">
                    <strong>${result.distance} mm</strong>
                    <span>${describe(result)}</span>
                </div>
                <div class="tp-measure-axes">
                    <span class="tp-label tp-axis-x" title="lewo / prawo">X ${result.dx}</span>
                    <span class="tp-label tp-axis-y" title="dół / góra">Y ${result.dy}</span>
                    <span class="tp-label tp-axis-z" title="przód / tył">Z ${result.dz}</span>
                </div>`;
        }
        if (distorted) {
            html += '<div class="tp-warn tp-measure-note">Widok rozstrzelony lub otwarte fronty przesuwają elementy — wyłącz je, żeby mierzyć rzeczywiste odległości.</div>';
        }
        if (pointA) {
            html += '<div class="tp-actions"><button class="btn-ghost btn-sm" data-tp-measure-clear>Wyczyść</button></div>';
        }
        html += `<div class="tp-hint">${pointA && pointB
            ? 'Kolejne kliknięcie zaczyna nowy pomiar.'
            : 'Kliknij narożnik, krawędź lub płaszczyznę — kursor przyciąga do narożników i krawędzi.'}</div>`;
        return html;
    }

    FP.Measure = {
        init,
        activate,
        deactivate,
        reset,
        onHover,
        onLeave,
        onClick,
        panelHtml,
        // read-only view of the state, for the panel and for checks
        getState: () => {
            const result = current();
            return {
                a: pointA ? { kind: pointA.kind, element: elementName(pointA) } : null,
                b: pointB ? { kind: pointB.kind, element: elementName(pointB) } : null,
                hover: hover ? hover.kind : null,
                result: result ? { distance: result.distance, dx: result.dx, dy: result.dy, dz: result.dz, live: !!result.live, what: describe(result) } : null,
            };
        },
    };

})(window.FP);
