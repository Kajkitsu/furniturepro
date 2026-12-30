/* ═══════════════════════════════════════════════════════
   FurniturePro — 3D Viewport (Three.js)
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Models } = FP;

    let scene, camera, renderer, controls;
    let meshMap = {};              // elementId -> THREE.Mesh (for selection/highlight)
    let sceneObjMap = {};          // elementId -> scene object (Mesh or Group) added to scene
    let outlineMesh = null;        // highlight outline
    let gridHelper = null;
    let hardwareGroup = null;      // drawer slides — drawn from the model, never picked, not formatki
    let _slideMaterials = null;
    let labels = [];               // CSS2D labels (we'll use sprites)
    let labelSprites = [];
    let explodeOffset = 0;
    let container, canvas;
    let raycaster, mouse;
    let animId = null;
    let _hasUserCamera = false;  // once user manually moves camera, stop auto-fitting
    let _lastActiveFurnitureId = null; // track switches to re-fit on new furniture
    let _programmingCamera = false; // suppress _hasUserCamera during programmatic moves

    // Pointer handling: a press that moves less than this many px is a click, more is a camera drag
    const CLICK_TOLERANCE = 4;
    let _pointerDown = null;          // { x, y, button } of the press being tracked
    let _pointerInterceptor = null;   // (event) => true when a tool (gizmo) takes the press
    let _clickInterceptor = null;     // (event) => true when a tool uses a left click itself (measuring)
    let _contextHandler = null;       // ({ clientX, clientY, elementId, point }) => void
    const _sceneChangeHooks = [];     // called after the scene or the highlight was rebuilt
    const _frameHooks = [];           // called every frame before render

    const SCALE = 0.001;          // mm -> Three.js units (1mm = 0.001 unit, so 1000mm = 1 unit)
    const COLLISION_COLOR = new THREE.Color(0xef4444);
    const SLIDE_HEIGHT = 45;          // mm — profile height of a ball-bearing slide
    const SLIDE_SETBACK = 2;          // mm — the cabinet member starts this far behind the carcass front
    const DRAWER_OPEN_MIN = 0.4;      // share of the slide travel the top drawer opens to
    const SEAM_HALF = 2 * SCALE;      // half-width of the seam marker drawn on a cut edge
    const SEAM_PROUD = 0.3 * SCALE;   // how far the marker stands out of the board faces

    // ─── Color helpers ───
    function hexToThreeColor(hex) {
        return new THREE.Color(hex || '#CCCCCC');
    }

    // ─── Init ───
    function init() {
        container = document.getElementById('viewport-container');
        canvas = document.getElementById('viewport-canvas');
        if (!container || !canvas) return;

        // Scene
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0xe8ecf1);

        // Camera
        camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.01, 100);
        camera.position.set(1.5, 1.2, 1.5);

        // Renderer
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
        // updateStyle=false: let CSS (position:absolute; inset:0) handle sizing, not inline px values
        renderer.setSize(container.clientWidth, container.clientHeight, false);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;

        // OrbitControls
        if (THREE.OrbitControls) {
            controls = new THREE.OrbitControls(camera, renderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.08;
            controls.minDistance = 0.1;
            controls.maxDistance = 20;
            controls.mouseButtons = {
                LEFT:   THREE.MOUSE.ROTATE,
                MIDDLE: THREE.MOUSE.DOLLY,
                RIGHT:  THREE.MOUSE.PAN,
            };
            controls.target.set(0, 0, 0);
            controls.update();

            // Mark that user has taken manual control of camera (only on actual movement)
            controls.addEventListener('change', () => {
                if (!_programmingCamera) _hasUserCamera = true;
            });
        }

        // Prevent browser context menu on canvas (needed for right-click pan)
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        // Lights
        const ambient = new THREE.AmbientLight(0xffffff, 0.55);
        scene.add(ambient);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
        dirLight.position.set(4, 6, 3);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.set(1024, 1024);
        dirLight.shadow.camera.near = 0.1;
        dirLight.shadow.camera.far = 20;
        dirLight.shadow.camera.left = -3;
        dirLight.shadow.camera.right = 3;
        dirLight.shadow.camera.top = 3;
        dirLight.shadow.camera.bottom = -3;
        scene.add(dirLight);

        const fillLight = new THREE.DirectionalLight(0xb0c4de, 0.3);
        fillLight.position.set(-3, 2, -2);
        scene.add(fillLight);

        // Grid
        gridHelper = new THREE.GridHelper(4, 40, 0xc0c8d4, 0xdce0e8);
        gridHelper.position.y = -0.001;
        scene.add(gridHelper);

        // Floor
        const floorGeo = new THREE.PlaneGeometry(4, 4);
        const floorMat = new THREE.ShadowMaterial({ opacity: 0.08 });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        scene.add(floor);

        // Raycaster
        raycaster = new THREE.Raycaster();
        mouse = new THREE.Vector2();

        // Events
        // Clicks are derived from pointerdown/up so that a camera drag (rotate with LMB, pan
        // with RMB) is never mistaken for a selection click or a context-menu click.
        // Capture phase: runs before OrbitControls, so a tool can claim the press first.
        renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('dblclick', onCanvasDblClick);
        window.addEventListener('resize', onResize);

        // Start loop
        animate();

        // Force correct sizing after first paint (in case layout wasn't settled at DOMContentLoaded)
        requestAnimationFrame(() => onResize());
    }

    // ─── Render loop ───
    function animate() {
        animId = requestAnimationFrame(animate);
        if (controls) controls.update();
        _frameHooks.forEach(fn => fn());
        if (renderer && scene && camera) {
            renderer.render(scene, camera);
        }
    }

    // ─── Resize ───
    function onResize() {
        if (!container || !renderer || !camera) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
    }

    // ─── Pointer: click vs drag ───
    function onPointerDown(event) {
        if (_pointerInterceptor && _pointerInterceptor(event)) {
            _pointerDown = null;   // a tool took this press — no click afterwards
            return;
        }
        _pointerDown = { x: event.clientX, y: event.clientY, button: event.button };
    }

    function onPointerUp(event) {
        const down = _pointerDown;
        if (!down || event.button !== down.button) return;
        _pointerDown = null;
        if (event.target !== renderer.domElement) return;
        if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_TOLERANCE) return;
        if (down.button === 0) {
            if (_clickInterceptor && _clickInterceptor(event)) return;   // e.g. a measuring point, not a selection
            onCanvasClick(event);
        } else if (down.button === 2) {
            onCanvasContextClick(event);
        }
    }

    // Ray for a pointer position given in client coordinates
    function setRayFromClient(clientX, clientY) {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        return raycaster;
    }

    // Element under the pointer: { elementId, point } with point in furniture mm, or null
    function pick(clientX, clientY) {
        if (!renderer || !camera) return null;
        setRayFromClient(clientX, clientY);
        const intersects = raycaster.intersectObjects(Object.values(meshMap), false);
        if (intersects.length === 0) return null;
        const p = intersects[0].point;
        return {
            elementId: intersects[0].object.userData.elementId,
            point: { x: p.x / SCALE, y: p.y / SCALE, z: p.z / SCALE },
        };
    }

    // First element surface under the pointer as a raw three.js intersection
    // ({ object: mesh, point, face }) — for tools that need the exact face that was hit.
    function raycastElements(clientX, clientY) {
        if (!renderer || !camera) return null;
        setRayFromClient(clientX, clientY);
        return raycaster.intersectObjects(Object.values(meshMap), false)[0] || null;
    }

    // ─── Click selection ───
    function onCanvasClick(event) {
        const hit = pick(event.clientX, event.clientY);
        Store.selectElement(hit ? hit.elementId : null);
    }

    // ─── Right click without drag: select + context menu ───
    function onCanvasContextClick(event) {
        const hit = pick(event.clientX, event.clientY);
        if (hit && Store.getState().selectedElementId !== hit.elementId) {
            Store.selectElement(hit.elementId);
        }
        if (_contextHandler) {
            _contextHandler({
                clientX: event.clientX,
                clientY: event.clientY,
                elementId: hit ? hit.elementId : null,
                point: hit ? hit.point : null,
            });
        }
    }

    function onCanvasDblClick(event) {
        // Double click = fit view to selected or all
        fitView();
    }

    // ─── Mount / unmount one element ───
    // sceneObjMap holds what was actually added to the scene (a pivot Group when a door is
    // open), meshMap the mesh used for picking and highlighting.
    function unmountElement(elementId) {
        const obj = sceneObjMap[elementId];
        if (!obj) return;
        scene.remove(obj);
        obj.traverse(child => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(mat => { if (mat) mat.dispose(); });
                } else {
                    child.material.dispose();
                }
            }
        });
        delete sceneObjMap[elementId];
        delete meshMap[elementId];
    }

    function mountElement(el, furniture, idx) {
        if (!el.visible) return;
        // Hide back panels if toggle is off
        if (el.type === 'back_panel' && !Store.getState().showBackPanels) return;

        try {
            const sceneObj = createElementMesh(el, furniture, idx);
            if (!sceneObj) return;
            scene.add(sceneObj);
            sceneObjMap[el.id] = sceneObj;
            // If a pivot group was returned, store the actual mesh (first child) in meshMap
            // so that selection/highlight still works correctly
            if (sceneObj instanceof THREE.Group && sceneObj.children[0] instanceof THREE.Mesh) {
                meshMap[el.id] = sceneObj.children[0];
            } else {
                meshMap[el.id] = sceneObj;
            }
        } catch (err) {
            console.error('FurniturePro: failed to create mesh for element', el.id, el.type, err);
        }
    }

    // Redraw ONE element from the given (possibly not yet committed) data.
    // Used by the 3D tools for live preview while dragging; the Store is not touched.
    // Returns { colliding } — whether the element would collide in that state.
    function previewElement(el) {
        const furniture = Store.getActiveFurniture();
        if (!furniture) return { colliding: false };
        const idx = furniture.elements.filter(e => !e.deleted).findIndex(e => e.id === el.id);
        unmountElement(el.id);
        mountElement(el, furniture, idx);
        buildHardware(furniture, el);
        refreshHighlightOnly();
        return { colliding: markCollisions(furniture, el).has(el.id) };
    }

    // ─── Collisions: paint every element taking part in one red ───
    // Same rule as the "Kolizja 3D" validation error (Models.findCollisions).
    // `override` = element data that is being dragged and is not in the Store yet.
    function markCollisions(furniture, override) {
        const ids = new Set();
        Models.findCollisions(furniture, override).forEach(([a, b]) => { ids.add(a.id); ids.add(b.id); });
        Object.keys(meshMap).forEach(id => {
            const mesh = meshMap[id];
            const colliding = ids.has(id);
            if (!!mesh.userData.colliding === colliding) return;
            mesh.userData.colliding = colliding;
            mesh.material.forEach(mat => {
                mat.color.copy(mat.userData.baseColor);
                if (colliding) mat.color.lerp(COLLISION_COLOR, 0.75);
            });
        });
        return ids;
    }

    // ─── Build furniture 3D ───
    function buildScene() {
        Object.keys(sceneObjMap).forEach(unmountElement);
        meshMap = {};
        sceneObjMap = {};

        // Clear outline
        if (outlineMesh) {
            scene.remove(outlineMesh);
            outlineMesh = null;
        }

        // Clear labels
        labelSprites.forEach(s => scene.remove(s));
        labelSprites = [];

        const state = Store.getState();
        const furniture = Store.getActiveFurniture();
        if (!furniture) {
            clearHardware();
            _sceneChangeHooks.forEach(fn => fn('build'));
            return;
        }

        // Reset camera auto-fit when switching to a different furniture
        if (furniture.id !== _lastActiveFurnitureId) {
            _lastActiveFurnitureId = furniture.id;
            _hasUserCamera = false;
        }

        const elements = furniture.elements.filter(e => !e.deleted);

        elements.forEach((el, idx) => mountElement(el, furniture, idx));
        buildHardware(furniture);
        markCollisions(furniture);

        // Highlight selected
        highlightSelected();

        // Update grid visibility
        if (gridHelper) gridHelper.visible = state.showGrid;

        // Auto-fit view if user hasn't manually moved the camera yet
        if (Object.keys(meshMap).length > 0) {
            if (!_hasUserCamera) {
                fitView();
            } else {
                // Still center the orbit target even if user has moved camera
                const box = new THREE.Box3();
                Object.values(meshMap).forEach(m => box.expandByObject(m));
                if (!box.isEmpty() && controls) {
                    const center = box.getCenter(new THREE.Vector3());
                    _programmingCamera = true;
                    controls.target.copy(center);
                    controls.update();
                    _programmingCamera = false;
                }
            }
        }

        // Update status
        updateStatus(furniture);

        _sceneChangeHooks.forEach(fn => fn('build'));
    }

    // ─── Raw chipboard edge (single shared texture) ───
    // What you see on an edge WITHOUT edge banding: the cross-section of particle board —
    // fine dense layers under both faces and coarse flakes in the core. The texture spans
    // the board thickness once (V) and repeats every CHIP_TILE_MM along the edge (U), so
    // the flakes keep their real size on every element; see applyEdgeUVs().
    const CHIP_TILE_MM = 128;
    let _chipboardTexture = null;

    function createChipboardTexture() {
        if (_chipboardTexture) return _chipboardTexture;

        const W = 512, H = 64;     // ≈ 4 px per mm along the edge, 64 px across the thickness
        const canvas2d = document.createElement('canvas');
        canvas2d.width = W;
        canvas2d.height = H;
        const ctx = canvas2d.getContext('2d');

        // Deterministic noise: the same pattern on every load
        let seed = 20240917;
        const rnd = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        ctx.fillStyle = '#b9945f';
        ctx.fillRect(0, 0, W, H);

        // A flake drawn three times so the pattern tiles seamlessly along U
        const flake = (x, y, len, thick, angle, color, alpha) => {
            ctx.fillStyle = color;
            ctx.globalAlpha = alpha;
            [x - W, x, x + W].forEach(px => {
                ctx.save();
                ctx.translate(px, y);
                ctx.rotate(angle);
                ctx.fillRect(-len / 2, -thick / 2, len, thick);
                ctx.restore();
            });
        };
        const CORE = ['#e9d3a4', '#dcc08a', '#8a6236', '#6b4a26', '#a47c48', '#f0deb6', '#59391b'];
        const FACE = ['#a17a47', '#8f6a3a', '#c2a06c', '#7a5830'];
        const FACE_BAND = H * 0.2;   // fine surface layer, top and bottom

        // Core: large flakes lying roughly flat, strong light/dark contrast
        for (let i = 0; i < 520; i++) {
            flake(
                rnd() * W,
                FACE_BAND + rnd() * (H - 2 * FACE_BAND),
                14 + rnd() * 38,                 // 3.5–13 mm long
                2.5 + rnd() * 6,                 // 0.7–2.4 mm thick
                (rnd() - 0.5) * 0.7,
                CORE[Math.floor(rnd() * CORE.length)],
                0.55 + rnd() * 0.45
            );
        }
        // Surface layers: fine, dense, darker particles
        for (let i = 0; i < 900; i++) {
            const top = rnd() < 0.5;
            flake(
                rnd() * W,
                top ? rnd() * FACE_BAND : H - rnd() * FACE_BAND,
                3 + rnd() * 7,
                1 + rnd() * 1.6,
                (rnd() - 0.5) * 0.3,
                FACE[Math.floor(rnd() * FACE.length)],
                0.6 + rnd() * 0.4
            );
        }
        // Dark line where the laminate meets the board, on both faces
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#4a3418';
        ctx.fillRect(0, 0, W, 2);
        ctx.fillRect(0, H - 2, W, 2);
        ctx.globalAlpha = 1;

        const texture = new THREE.CanvasTexture(canvas2d);
        texture.wrapS = THREE.RepeatWrapping;        // along the edge
        texture.wrapT = THREE.ClampToEdgeWrapping;   // across the thickness
        if (renderer) texture.anisotropy = renderer.capabilities.getMaxAnisotropy();   // edges are seen at grazing angles
        _chipboardTexture = texture;
        return texture;
    }

    // BoxGeometry maps every face to UV 0..1, which would stretch the chipboard pattern over
    // an 18 × 800 mm edge. Re-map the four edge faces: V = across the thickness (0..1),
    // U = along the edge in tiles of CHIP_TILE_MM.
    // World axes carried by (U, V) on each box face, in face order [+X, -X, +Y, -Y, +Z, -Z]:
    const FACE_UV_AXES = [['z', 'y'], ['z', 'y'], ['x', 'z'], ['x', 'z'], ['x', 'y'], ['x', 'y']];

    function applyEdgeUVs(geo, elementType, size) {
        const thicknessAxis = Models.elementAxes(elementType).thickness;
        const uv = geo.attributes.uv;
        FACE_UV_AXES.forEach(([uAxis, vAxis], face) => {
            if (uAxis !== thicknessAxis && vAxis !== thicknessAxis) return;   // laminate face
            const alongAxis = uAxis === thicknessAxis ? vAxis : uAxis;
            const tiles = size[alongAxis] / (CHIP_TILE_MM * SCALE);
            for (let i = face * 4; i < face * 4 + 4; i++) {
                const u = uv.getX(i);
                const v = uv.getY(i);
                if (vAxis === thicknessAxis) uv.setXY(i, u * tiles, v);
                else uv.setXY(i, v * tiles, u);    // thickness runs along U here: swap
            }
        });
        uv.needsUpdate = true;
    }

    /**
     * Map element edges (front/back/left/right) to BoxGeometry face groups.
     * BoxGeometry face order: [+X, -X, +Y, -Y, +Z, -Z]
     *
     * Furniture coordinate system: z=0 is the FRONT, z=depth is the BACK.
     * For a box centered at depth/2:
     *   -Z face (index 5) = z=0 = FRONT of furniture
     *   +Z face (index 4) = z=depth = BACK of furniture
     *
     * Returns an array of 6 items indicating the edge for each face,
     * or null if the face is a laminate surface (large flat face, not an edge).
     */
    function mapEdgesToFaces(el) {
        const edges = el.edges || {};
        return Models.faceSides(el.type).map(side => (side ? edges[side] : null));
    }

    function createElementMaterials(el) {
        const faceMapping = mapEdgesToFaces(el);
        const panelColor  = hexToThreeColor(Store.elementColor(el));   // always the board's colour
        const chipboardTex = createChipboardTexture(); // raw board cross-section, same for every laminate

        // Build 6 materials for 6 face groups
        const materials = faceMapping.map(edge => {
            if (edge === null) {
                // Laminate surface — smooth panel color
                return new THREE.MeshStandardMaterial({
                    color: panelColor,
                    roughness: 0.5,
                    metalness: 0.0,
                });
            }
            if (edge && edge.has) {
                // Edgebanded face — same colour as the panel, slightly smoother
                return new THREE.MeshStandardMaterial({
                    color: panelColor,
                    roughness: 0.45,
                    metalness: 0.0,
                });
            }
            // Raw chipboard — no edge band
            return new THREE.MeshStandardMaterial({
                map: chipboardTex,
                roughness: 0.9,
                metalness: 0.0,
            });
        });

        // Remember the real colour so the collision tint can be put on and taken off
        materials.forEach(mat => { mat.userData.baseColor = mat.color.clone(); });

        return materials;
    }

    // ─── Drawer slides ───
    // The slide chosen for a drawer unit (Models.drawerLayout): nominal length, room per
    // side, and where the carcass front is. null for furniture without drawers.
    function slideSpec(furniture) {
        return Models.slideInfo(furniture);   // { length, gap, cabinetFront } or null
    }

    // How far (mm) a drawer is pulled out when "open doors and drawers" is on.
    // The travel of a full-extension slide equals its length. The bottom drawer is drawn
    // at that full travel; the ones above open less, stepped, so every box can be looked into.
    function drawerExtension(drawerIndex, furniture) {
        if (!Store.getState().doorsOpen) return 0;
        const parts = furniture.elements.filter(e => !e.deleted && e.drawer);
        const count = parts.reduce((max, e) => Math.max(max, e.drawer), 0);
        const spec = slideSpec(furniture);
        const side = parts.find(e => e.drawer === drawerIndex && e.type === 'drawer_side');
        const travel = (spec && spec.length) || (side ? side.length : 300);
        const share = count > 1 ? DRAWER_OPEN_MIN + (1 - DRAWER_OPEN_MIN) * (drawerIndex - 1) / (count - 1) : 1;
        return travel * share;
    }

    function clearHardware() {
        if (!hardwareGroup) return;
        scene.remove(hardwareGroup);
        hardwareGroup.traverse(child => { if (child.geometry) child.geometry.dispose(); });
        hardwareGroup = null;
    }

    // Draws one telescopic slide beside every drawer side, in the gap to the carcass:
    // cabinet member (fixed), intermediate member (moves half the way) and drawer member
    // (moves with the box). All three have the nominal length of the selected slide.
    // `override` = element data being dragged and not yet in the Store.
    function buildHardware(furniture, override) {
        clearHardware();
        const spec = slideSpec(furniture);
        if (!spec || !spec.length) return;   // no drawers, or no slide length fits

        const sides = furniture.elements
            .map(e => (override && e.id === override.id ? override : e))
            .filter(e => !e.deleted && e.visible && e.drawer && e.type === 'drawer_side');
        if (sides.length === 0) return;

        if (!_slideMaterials) {
            const steel = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 });
            _slideMaterials = { cabinet: steel(0x8f98a3), middle: steel(0xaab2bc), drawer: steel(0xc9cfd6) };
        }
        hardwareGroup = new THREE.Group();
        hardwareGroup.userData.isHardware = true;
        const layer = spec.gap / 3;   // the three members share the gap side by side

        sides.forEach(side => {
            const mates = sides.filter(s => s.drawer === side.drawer);
            const isLeft = mates.length > 1
                ? side.x === Math.min(...mates.map(s => s.x))
                : side.x + side.thickness / 2 < furniture.width / 2;
            const dir = isLeft ? -1 : 1;                                  // from the box toward the carcass side
            const boxFace = isLeft ? side.x : side.x + side.thickness;
            const height = Math.min(SLIDE_HEIGHT, side.width);
            const centerY = side.y + side.width / 2;
            const extension = drawerExtension(side.drawer, furniture);
            const cabinetZ = spec.cabinetFront + SLIDE_SETBACK;

            [
                { member: 'drawer',  material: _slideMaterials.drawer,  slot: 0.5, h: height * 0.6, z: side.z - extension },
                { member: 'middle',  material: _slideMaterials.middle,  slot: 1.5, h: height * 0.8, z: cabinetZ - extension / 2 },
                { member: 'cabinet', material: _slideMaterials.cabinet, slot: 2.5, h: height,       z: cabinetZ },
            ].forEach(part => {
                const mesh = new THREE.Mesh(
                    new THREE.BoxGeometry(layer * 0.9 * SCALE, part.h * SCALE, spec.length * SCALE),
                    part.material
                );
                mesh.position.set(
                    (boxFace + dir * layer * part.slot) * SCALE,
                    centerY * SCALE,
                    (part.z + spec.length / 2) * SCALE
                );
                mesh.userData = { drawer: side.drawer, side: isLeft ? 'L' : 'R', member: part.member, slideLength: spec.length };
                hardwareGroup.add(mesh);
            });
        });
        scene.add(hardwareGroup);
    }

    // ─── Create mesh for one element ───
    function createElementMesh(el, furniture, idx) {
        // Determine 3D box dimensions based on element type
        let geoW, geoH, geoD;
        let posX, posY, posZ;

        const state = Store.getState();
        const explode = state.explodedView ? 0.03 : 0;

        switch (el.type) {
            case 'side_left':
            case 'side_right':
                // Side panels: thickness in X, height(=width) in Y, depth(=length) in Z
                geoW = el.thickness * SCALE;
                geoH = el.width * SCALE;      // width of side = height of furniture
                geoD = el.length * SCALE;      // length of side = depth of furniture
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                if (el.type === 'side_left') posX -= explode;
                if (el.type === 'side_right') posX += explode;
                break;

            case 'bottom':
            case 'top':
            case 'shelf':
            case 'baseboard':
                // Horizontal panels: length in X, thickness in Y, width in Z
                geoW = el.length * SCALE;
                geoH = el.thickness * SCALE;
                geoD = el.width * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                if (el.type === 'top') posY += explode;
                if (el.type === 'bottom') posY -= explode;
                if (el.type === 'shelf') posY += explode * (idx * 0.5);
                break;

            case 'back_panel':
                // Back panel: length in X, width(=height) in Y, thickness in Z
                geoW = el.length * SCALE;
                geoH = el.width * SCALE;
                geoD = el.thickness * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                posZ += explode;
                break;

            case 'drawer_front':
                geoW = el.length * SCALE;
                geoH = el.width * SCALE;
                geoD = el.thickness * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                posZ -= explode * 2;
                break;

            case 'door':
                geoW = el.length * SCALE;
                geoH = el.width * SCALE;
                geoD = el.thickness * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                posZ -= explode * 2;
                break;

            case 'drawer_side':
            case 'divider':   // vertical divider of a cabinet: stands like a side panel
                geoW = el.thickness * SCALE;
                geoH = el.width * SCALE;
                geoD = el.length * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                break;

            case 'drawer_back':
                geoW = el.length * SCALE;
                geoH = el.width * SCALE;
                geoD = el.thickness * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                break;

            case 'drawer_bottom':
                geoW = el.length * SCALE;
                geoH = el.thickness * SCALE;
                geoD = el.width * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                break;

            case 'panel':
                geoW = el.length * SCALE;
                geoH = el.thickness * SCALE;
                geoD = el.width * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
                break;

            default:
                geoW = el.length * SCALE;
                geoH = el.thickness * SCALE;
                geoD = el.width * SCALE;
                posX = el.x * SCALE + geoW / 2;
                posY = el.y * SCALE + geoH / 2;
                posZ = el.z * SCALE + geoD / 2;
        }

        // "Open doors" also slides the drawers out
        if (el.drawer) posZ -= drawerExtension(el.drawer, furniture) * SCALE;

        // Split parts: in exploded view push each part away from its cut edge so the cut opens up
        const faceSides = Models.faceSides(el.type);
        const cutFaces = (el.cutEdges || []).map(side => faceSides.indexOf(side)).filter(fi => fi !== -1);
        if (explode) {
            cutFaces.forEach(fi => {
                const off = explode * 0.5 * (fi % 2 === 0 ? -1 : 1);   // cut on the +face -> move toward -axis
                if (fi < 2) posX += off;
                else if (fi < 4) posY += off;
                else posZ += off;
            });
        }

        const geo = new THREE.BoxGeometry(geoW, geoH, geoD);
        applyEdgeUVs(geo, el.type, { x: geoW, y: geoH, z: geoD });

        // Per-face materials: laminate surface, edge band color, or chipboard texture
        const faceMaterials = createElementMaterials(el);
        const mesh = new THREE.Mesh(geo, faceMaterials);
        mesh.position.set(posX, posY, posZ);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.elementId = el.id;
        mesh.userData.elementType = el.type;

        // Add edge lines
        const edges = new THREE.EdgesGeometry(geo);
        const lineMat = new THREE.LineBasicMaterial({ color: 0x999999, opacity: 0.3, transparent: true });
        const edgeLines = new THREE.LineSegments(edges, lineMat);
        mesh.add(edgeLines);

        // Seam markers: a thin contrasting band on every edge created by a split, so the cut
        // stays visible even when both parts touch and share one colour
        if (cutFaces.length > 0) {
            const c = hexToThreeColor(Store.elementColor(el));
            const luminance = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
            const seamColor = luminance > 0.5 ? 0x1f2937 : 0xf3f4f6;
            const dims = [geoW, geoH, geoD];
            cutFaces.forEach(fi => {
                const axisIdx = fi >> 1;
                const sign = fi % 2 === 0 ? 1 : -1;
                const size = dims.map((d, i) => (i === axisIdx ? SEAM_HALF : d + 2 * SEAM_PROUD));
                const seam = new THREE.Mesh(
                    new THREE.BoxGeometry(size[0], size[1], size[2]),
                    new THREE.MeshBasicMaterial({ color: seamColor })
                );
                const pos = [0, 0, 0];
                pos[axisIdx] = sign * (dims[axisIdx] / 2 - SEAM_HALF / 2);
                seam.position.set(pos[0], pos[1], pos[2]);
                mesh.add(seam);
            });
        }

        // Label sprite
        if (state && state.showLabels) {
            // Number and element part of the formatka name, as on the sticker (FP.Labels)
            const label = FP.Labels.forFurniture(furniture).get(el.id);
            const sprite = createTextSprite(label ? `${label.number} ${label.short}` : `${idx + 1}`, 0.025);
            sprite.position.set(0, geoH / 2 + 0.015, 0);
            mesh.add(sprite);
            labelSprites.push(sprite);
        }

        // ── Door open/close rotation ──
        if (el.type === 'door' && el.name && el.name.startsWith('Drzwi') && state && state.doorsOpen) {
            const DOOR_OPEN_ANGLE = 110 * (Math.PI / 180);
            const isRight = el.name.startsWith('Drzwi prawe');   // also parts of a split right door
            const pivot = new THREE.Group();
            pivot.userData.elementId = el.id;
            pivot.userData.elementType = el.type;

            if (isRight) {
                // Pivot at right edge of door — opens to the right (rotation -110° around Y)
                const hingeX = (el.x + el.length) * SCALE;
                const hingeY = el.y * SCALE + geoH / 2;
                const hingeZ = posZ;
                pivot.position.set(hingeX, hingeY, hingeZ);
                // Mesh center is geoW/2 to the LEFT of right edge
                mesh.position.set(-geoW / 2, 0, 0);
                pivot.rotation.y = -DOOR_OPEN_ANGLE;
            } else {
                // Pivot at left edge of door (single or left door) — opens to the left (rotation +110° around Y)
                const hingeX = el.x * SCALE;
                const hingeY = el.y * SCALE + geoH / 2;
                const hingeZ = posZ;
                pivot.position.set(hingeX, hingeY, hingeZ);
                // Mesh center is geoW/2 to the RIGHT of left edge
                mesh.position.set(geoW / 2, 0, 0);
                pivot.rotation.y = DOOR_OPEN_ANGLE;
            }

            pivot.add(mesh);
            return pivot;
        }

        return mesh;
    }

    // ─── Text sprite for labels ───
    // `size` = height of the tag in scene units; it grows sideways with the text
    function createTextSprite(text, size) {
        const FONT = 'bold 20px Inter, sans-serif';
        const HEIGHT = 32;
        const canvas2d = document.createElement('canvas');
        const ctx = canvas2d.getContext('2d');
        ctx.font = FONT;
        canvas2d.width = Math.max(64, Math.ceil(ctx.measureText(text).width) + 20);
        canvas2d.height = HEIGHT;
        ctx.font = FONT;               // resizing the canvas resets the context
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, 0, canvas2d.width, HEIGHT);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, canvas2d.width / 2, HEIGHT / 2);

        const texture = new THREE.CanvasTexture(canvas2d);
        texture.minFilter = THREE.LinearFilter;    // the width is not a power of two
        const spriteMat = new THREE.SpriteMaterial({ map: texture, depthTest: false });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(size * canvas2d.width / HEIGHT, size, 1);
        return sprite;
    }

    // ─── Highlight selected element ───
    function highlightSelected() {
        if (outlineMesh) {
            scene.remove(outlineMesh);
            outlineMesh = null;
        }

        const state = Store.getState();
        const selId = state.selectedElementId;
        if (!selId || !meshMap[selId]) return;

        const mesh = meshMap[selId];

        // Create outline effect
        const outlineGeo = mesh.geometry.clone();
        const outlineMat = new THREE.MeshBasicMaterial({
            color: 0x2563eb,
            side: THREE.BackSide,
            transparent: true,
            opacity: 0.3,
        });
        outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
        // Use world position/quaternion in case mesh is inside a pivot group (e.g. open door)
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        mesh.getWorldPosition(worldPos);
        mesh.getWorldQuaternion(worldQuat);
        outlineMesh.position.copy(worldPos);
        outlineMesh.quaternion.copy(worldQuat);
        outlineMesh.scale.multiplyScalar(1.04);
        scene.add(outlineMesh);

        // Also color the original mesh edges
        mesh.children.forEach(child => {
            if (child instanceof THREE.LineSegments) {
                child.material.color.set(0x2563eb);
                child.material.opacity = 1;
            }
        });
    }

    // ─── Fit camera to all objects ───
    function fitView() {
        if (!camera || !controls) return;

        const box = new THREE.Box3();
        Object.values(meshMap).forEach(m => box.expandByObject(m));

        if (box.isEmpty()) return;

        const center = box.getCenter(new THREE.Vector3());
        const size   = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const fov    = camera.fov * (Math.PI / 180);
        let dist     = (maxDim / (2 * Math.tan(fov / 2))) * 1.8;

        // Position camera at isometric-ish angle around the center
        _programmingCamera = true;
        camera.position.set(
            center.x + dist * 0.65,
            center.y + dist * 0.55,
            center.z + dist * 0.65
        );
        controls.target.copy(center);
        controls.update();
        _programmingCamera = false;
    }

    // ─── Camera preset views ───
    function setView(viewName) {
        if (!camera || !controls) return;

        const box = new THREE.Box3();
        Object.values(meshMap).forEach(m => box.expandByObject(m));
        if (box.isEmpty()) return;

        const center = box.getCenter(new THREE.Vector3());
        const size   = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) * 1.8;

        _hasUserCamera = false;  // allow auto-fit again after explicit view reset
        _programmingCamera = true;

        switch (viewName) {
            case 'front':
                camera.position.set(center.x, center.y, center.z - maxDim);
                break;
            case 'top':
                camera.position.set(center.x, center.y + maxDim, center.z);
                break;
            case 'right':
                camera.position.set(center.x + maxDim, center.y, center.z);
                break;
            case 'perspective':
            default:
                camera.position.set(center.x + maxDim * 0.6, center.y + maxDim * 0.4, center.z + maxDim * 0.6);
                break;
        }

        controls.target.copy(center);
        controls.update();
        _programmingCamera = false;
    }

    // ─── Update status bar ───
    function updateStatus(furniture) {
        const dimsEl = document.getElementById('vp-status-dims');
        const infoEl = document.getElementById('vp-status-info');
        if (!dimsEl || !infoEl) return;

        if (furniture) {
            const outer = Models.outerSize(furniture);   // real outer size, not the parameters
            dimsEl.textContent = `${outer.width} × ${outer.height} × ${outer.depth} mm`;
            const active = furniture.elements.filter(e => !e.deleted).length;
            infoEl.textContent = `${furniture.name} — ${active} elementów`;
        } else {
            dimsEl.textContent = '—';
            infoEl.textContent = 'Brak aktywnego mebla';
        }
    }

    // ─── Refresh just highlight (no full rebuild) ───
    function refreshHighlight() {
        refreshHighlightOnly();
        _sceneChangeHooks.forEach(fn => fn('highlight'));
    }

    function refreshHighlightOnly() {
        // Reset all edge colors
        Object.values(meshMap).forEach(m => {
            m.children.forEach(child => {
                if (child instanceof THREE.LineSegments) {
                    child.material.color.set(0x999999);
                    child.material.opacity = 0.3;
                }
            });
        });
        highlightSelected();
    }

    // ─── Public API ───
    FP.Viewport = {
        init,
        buildScene,
        fitView,
        setView,
        refreshHighlight,
        onResize,
        pick,
        raycastElements,
        previewElement,
        setRayFromClient,
        getScene: () => scene,
        getCamera: () => camera,
        getControls: () => controls,
        getDom: () => (renderer ? renderer.domElement : null),
        getMesh: (elementId) => meshMap[elementId] || null,
        SCALE,
        // Hooks for tools living outside this module (gizmo, context menu)
        setPointerInterceptor: (fn) => { _pointerInterceptor = fn; },
        setClickInterceptor: (fn) => { _clickInterceptor = fn; },
        onContextClick: (fn) => { _contextHandler = fn; },
        onSceneChange: (fn) => { _sceneChangeHooks.push(fn); },   // fn('build' | 'highlight')
        onFrame: (fn) => { _frameHooks.push(fn); },
    };

})(window.FP);
