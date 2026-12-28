/* ═══════════════════════════════════════════════════════
   FurniturePro — Furniture Models & Geometry Generators
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, MATERIALS } = FP;

    // ─── Default edge configuration ───
    // An edge is either banded or not ({ has }). The band itself is not chosen anywhere:
    // it always matches the board — colour from the material, thickness from the material's
    // "Obrzeże (mm)" field (Store.edgeBandFor).
    function defaultEdges() {
        return {
            front: { has: true },
            back:  { has: false },
            left:  { has: false },
            right: { has: false },
        };
    }

    function allEdges() {
        return { front: { has: true }, back: { has: true }, left: { has: true }, right: { has: true } };
    }

    function noEdges() {
        return { front: { has: false }, back: { has: false }, left: { has: false }, right: { has: false } };
    }

    // ─── Element geometry: single source of truth for 3D, validation and element ops ───
    // Which world axis each formatka dimension runs along.
    const AXES_UPRIGHT    = { length: 'z', width: 'y', thickness: 'x' };  // boki
    const AXES_HORIZONTAL = { length: 'x', width: 'z', thickness: 'y' };  // dół, góra, półki
    const AXES_FRONTAL    = { length: 'x', width: 'y', thickness: 'z' };  // plecy, drzwi, czoła

    // Edge side sitting on each BoxGeometry face, in face order [+X, -X, +Y, -Y, +Z, -Z].
    // null = large laminate face (not an edge). Furniture z=0 is the FRONT.
    const FACES_UPRIGHT    = [null, null, 'left', 'right', 'back', 'front'];
    const FACES_HORIZONTAL = ['right', 'left', null, null, 'back', 'front'];
    const FACES_FRONTAL    = ['right', 'left', 'front', 'back', null, null];

    function elementOrientation(type) {
        switch (type) {
            case 'side_left':
            case 'side_right':
            case 'drawer_side':
            case 'divider':
                return 'upright';
            case 'back_panel':
            case 'door':
            case 'drawer_front':
            case 'drawer_back':
                return 'frontal';
            default:
                return 'horizontal';
        }
    }

    function elementAxes(type) {
        const o = elementOrientation(type);
        return o === 'upright' ? AXES_UPRIGHT : o === 'frontal' ? AXES_FRONTAL : AXES_HORIZONTAL;
    }

    function faceSides(type) {
        const o = elementOrientation(type);
        return o === 'upright' ? FACES_UPRIGHT : o === 'frontal' ? FACES_FRONTAL : FACES_HORIZONTAL;
    }

    // Axis-aligned box of an element in furniture mm: min corner + size per world axis.
    function elementBox(el) {
        const axes = elementAxes(el.type);
        const size = { x: 0, y: 0, z: 0 };
        size[axes.length] = el.length;
        size[axes.width] = el.width;
        size[axes.thickness] = el.thickness;
        return { x: el.x, y: el.y, z: el.z, sx: size.x, sy: size.y, sz: size.z };
    }

    // Drops keys whose value is undefined, so `{ ...defaults, ...withoutUndefined(params) }`
    // treats an explicit undefined like a missing key (same as destructuring defaults)
    function withoutUndefined(obj) {
        const out = {};
        Object.keys(obj || {}).forEach(k => { if (obj[k] !== undefined) out[k] = obj[k]; });
        return out;
    }

    // ─── Create Element helper ───
    function createElement(opts) {
        const mat = Store.getMaterial(opts.materialId) || MATERIALS[0];
        return {
            id:          Store.uid(),
            name:        opts.name || 'Element',
            type:        opts.type || 'generic',
            length:      opts.length || 100,       // "długość" = dłuższy wymiar formatki
            width:       opts.width || 100,        // "szerokość" = krótszy wymiar formatki
            thickness:   opts.thickness || mat.thickness,
            x:           opts.x || 0,
            y:           opts.y || 0,
            z:           opts.z || 0,
            rotX:        opts.rotX || 0,           // rotation in degrees
            rotY:        opts.rotY || 0,
            rotZ:        opts.rotZ || 0,
            materialId:  opts.materialId || MATERIALS[0].id,
            color:       opts.color || mat.color,
            edges:       opts.edges || defaultEdges(),
            grain:       opts.grain || 'R',         // R = wzdłuż długości, N = brak
            visible:     opts.visible !== undefined ? opts.visible : true,
            deleted:     false,
            locked:      false,
            notes:       opts.notes || '',
            elementNumber: opts.elementNumber || 0,
        };
    }

    // Overlay doors never touch the carcass: bumpers and hinges hold them about 1 mm off.
    // Fixed workshop constant, deliberately not a furniture parameter.
    const DOOR_STANDOFF = 1;

    // Nailed-on HDF back: cut `inset` mm short of the carcass outline on every edge, so it
    // neither shows from the side nor sticks out when a cut is slightly off.
    // Takes the outline the back would cover and returns the element's x / y / length / width.
    function hdfBackRect(x, y, length, width, inset) {
        const i = Math.max(0, Number(inset) || 0);
        return { x: x + i, y: y + i, length: length - 2 * i, width: width - 2 * i };
    }

    // ─── Side maskownice (shared by all carcass generators) ───
    // Upright cover panels on the outside of the carcass sides. They run the full depth
    // (covering door edges and the back) and sit between the top and bottom maskownice,
    // exactly like the carcass sides do.
    function addSideMasks(elements, o) {
        const make = (name, type, x) => elements.push(createElement({
            name, type,
            length: o.depth,
            width: o.height,
            thickness: o.thickness,
            x, y: o.y, z: 0,
            materialId: o.materialId,
            color: o.color,
            edges: defaultEdges(),
            grain: 'R',
            elementNumber: o.nextNumber(),
        }));
        if (o.maskL) make('Maskownica lewa', 'side_left', 0);
        if (o.maskR) make('Maskownica prawa', 'side_right', o.width - o.thickness);
    }

    // ═══════════════════════════════════════════════════════
    // CARCASS (shared by the cabinet and the drawer unit)
    // ═══════════════════════════════════════════════════════
    // All derived measurements of a carcass. `p.hasFronts` = doors or drawer fronts sit in
    // front of it, so the carcass starts one front thickness + DOOR_STANDOFF behind the face.
    function carcassGeometry(p) {
        const T = p.thickness;
        const mat = Store.getMaterial(p.materialId) || MATERIALS[0];
        // Side cover panels (maskownice boczne) take T of the overall width each;
        // the carcass sits between them: x0 = its left edge, cw = its width
        const maskL = (p.sideOption === 'left' || p.sideOption === 'both') ? T : 0;
        const maskR = (p.sideOption === 'right' || p.sideOption === 'both') ? T : 0;
        const isHdf = p.backMaterial === 'hdf3';
        const backT = isHdf ? 3 : T;
        const frontD = p.hasFronts ? T + DOOR_STANDOFF : 0;
        return {
            T, mat, maskL, maskR, isHdf, backT, frontD,
            // how far the carcass is raised above its usual seat — it then stands on another
            // carcass (the open shelf unit of a "Szafka z regałem"); covers are not raised
            lift: Number(p.lift) || 0,
            x0: maskL,
            cw: p.width - maskL - maskR,
            innerW: p.width - maskL - maskR - 2 * T,
            innerH: p.height - 2 * T,
            backMatId: isHdf ? 'hdf_bialy_3' : p.materialId,
            // clear depth in front of the back panel
            depthWithBack: p.hasBack ? (p.depth - backT - frontD) : (p.depth - frontD),
            // For HDF (outside wrap) shorten sides/top/bottom; for plate back they stay full depth
            panelD: (p.hasBack && isHdf) ? (p.depth - backT - frontD) : (p.depth - frontD),
            bottomOffset: p.baseboardType === 'cokol' ? p.baseboardHeight : (p.baseboardType === 'maskownica' ? T : 0),
            sideOffset: p.baseboardType === 'maskownica' ? T : 0,   // sides only raised for maskownica overlay
            topOffset: p.topOption === 'maskownica' ? T : 0,
        };
    }

    // Bottom, top and both sides
    function pushCarcassBox(elements, p, g, nextNumber) {
        const panel = (name, type, length, width, x, y) => elements.push(createElement({
            name, type, length, width,
            thickness: g.T,
            x, y, z: g.frontD,
            materialId: p.materialId,
            color: g.mat.color,
            edges: defaultEdges(),
            grain: 'R',
            elementNumber: nextNumber(),
        }));
        const sideH = p.height - g.sideOffset - g.lift - g.topOffset;
        panel('Dół', 'bottom', g.innerW, g.panelD, g.x0 + g.T, g.bottomOffset + g.lift);
        panel('Góra', 'top', g.innerW, g.panelD, g.x0 + g.T, p.height - g.T - g.topOffset);
        panel('Bok lewy', 'side_left', g.panelD, sideH, g.x0, g.sideOffset + g.lift);
        panel('Bok prawy', 'side_right', g.panelD, sideH, g.x0 + g.cw - g.T, g.sideOffset + g.lift);
    }

    // Back panel: HDF nailed on (trimmed to hide behind maskownice) or a plate between the panels
    function pushCarcassBack(elements, p, g, nextNumber) {
        if (!p.hasBack) return;
        const backMat = Store.getMaterial(g.backMatId);
        const hdfFrom = g.sideOffset + g.lift;
        const plateFrom = g.bottomOffset + g.lift + g.T;
        elements.push(createElement({
            name: 'Plecy',
            type: 'back_panel',
            ...(g.isHdf
                ? hdfBackRect(g.x0, hdfFrom, g.cw, p.height - hdfFrom - g.topOffset, p.backInset)
                : { x: g.x0 + g.T, y: plateFrom, length: g.innerW, width: p.height - g.topOffset - g.T - plateFrom }),
            thickness: g.backT,
            z: p.depth - g.backT,
            materialId: g.backMatId,
            color: backMat ? backMat.color : '#EFEFEF',
            edges: noEdges(),
            grain: 'N',
            elementNumber: nextNumber(),
        }));
    }

    // Cokół or maskownica dolna, maskownica górna, maskownice boczne
    function pushCarcassCovers(elements, p, g, nextNumber) {
        const common = { materialId: p.materialId, color: g.mat.color, grain: 'R' };
        if (p.hasBaseboard) {
            if (p.baseboardType === 'cokol') {
                // Cokół = vertical front kickboard (door-type: geoW=length, geoH=width, geoD=thickness)
                elements.push(createElement({
                    ...common,
                    name: 'Cokół', type: 'door',
                    length: g.innerW, width: p.baseboardHeight, thickness: g.T,
                    x: g.x0 + g.T, y: 0, z: g.frontD,
                    edges: noEdges(),
                    elementNumber: nextNumber(),
                }));
            } else {
                // Maskownica dolna = flat horizontal panel below the bottom panel, full width and depth
                elements.push(createElement({
                    ...common,
                    name: 'Maskownica dolna', type: 'bottom',
                    length: p.width, width: p.depth, thickness: g.T,
                    x: 0, y: 0, z: 0,
                    edges: defaultEdges(),
                    elementNumber: nextNumber(),
                }));
            }
        }
        if (p.topOption === 'maskownica') {
            elements.push(createElement({
                ...common,
                name: 'Maskownica górna', type: 'top',
                length: p.width, width: p.depth, thickness: g.T,
                x: 0, y: p.height - g.T, z: 0,
                edges: defaultEdges(),
                elementNumber: nextNumber(),
            }));
        }
        addSideMasks(elements, {
            maskL: g.maskL, maskR: g.maskR, width: p.width, depth: p.depth, thickness: g.T,
            y: g.sideOffset, height: p.height - g.sideOffset - g.topOffset,
            materialId: p.materialId, color: g.mat.color,
            nextNumber,
        });
    }

    // ═══════════════════════════════════════════════════════
    // CABINET GENERATOR (Szafka z półkami)
    // ═══════════════════════════════════════════════════════
    function generateCabinet(params) {
        return buildCabinet(params, 0);
    }

    const round1 = (v) => Math.round(v * 10) / 10;
    const DIVIDER_MIN_CLEAR = 50;   // mm of clear width a compartment must keep
    const DOOR_MIN_WIDTH = 50;      // mm

    // Vertical divider of a cabinet: null, or where it stands and how wide both compartments
    // are in the clear. p.divider: 'none' | 'center' | 'custom' (p.dividerPos = clear width
    // of the LEFT compartment).
    function cabinetDivider(p, g) {
        const mode = p.divider || 'none';
        if (mode === 'none') return null;
        const centred = (g.innerW - g.T) / 2;
        const leftClear = round1(mode === 'custom' && Number(p.dividerPos) > 0 ? Number(p.dividerPos) : centred);
        return {
            mode,
            leftClear,
            rightClear: round1(g.innerW - g.T - leftClear),
            x: g.x0 + g.T + leftClear,                    // left face of the divider
            centerX: g.x0 + g.T + leftClear + g.T / 2,
        };
    }

    // Door widths and positions. Two doors are equal by default; with a divider they meet on
    // its centre line; p.doorLeftWidth (mm) overrides both and the right door takes the rest.
    function cabinetDoors(p, g, divider) {
        const gap = p.doorGap;
        const avail = g.cw - gap.left - gap.right;
        const x = g.x0 + gap.left;
        if (p.doorCount === 1) return [{ name: 'Drzwi', x, width: avail }];

        const custom = Number(p.doorLeftWidth) > 0;
        if (!custom && !divider) {
            const w = Math.round(((avail - gap.between) / 2) * 10) / 10;
            return [{ name: 'Drzwi lewe', x, width: w }, { name: 'Drzwi prawe', x: x + w + gap.between, width: w }];
        }
        const left = round1(custom ? Number(p.doorLeftWidth) : divider.centerX - x - gap.between / 2);
        return [
            { name: 'Drzwi lewe', x, width: left },
            { name: 'Drzwi prawe', x: round1(x + left + gap.between), width: round1(avail - gap.between - left) },
        ];
    }

    // Divider and doors of a generated cabinet, for the properties panel and validation
    function cabinetLayout(furniture) {
        const niche = furniture.type === 'niche_cabinet' ? Number(furniture.nicheHeight) || 0 : 0;
        const g = carcassGeometry({ ...furniture, hasFronts: furniture.hasDoors, lift: niche > 0 ? niche + 2 * furniture.thickness : 0 });
        const divider = cabinetDivider(furniture, g);
        const doorGap = furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 };
        const doors = furniture.hasDoors ? cabinetDoors({ ...furniture, doorGap, doorCount: furniture.doorCount || 1 }, g, divider) : [];
        return { divider, doors };
    }

    // Shared by the plain cabinet and the cabinet on a niche. `nicheHeight` is a separate
    // argument on purpose: a stray `nicheHeight` among the parameters (the form sends every
    // field for every type) must never put a niche under a plain cabinet.
    function buildCabinet(params, nicheHeight) {
        const p = {
            name: 'Szafka',
            width: 800,
            height: 720,
            depth: 560,
            materialId: 'lam_bialy_18',
            thickness: 18,
            shelfCount: 2,
            hasBack: true,
            backMaterial: 'hdf3',     // 'hdf3' or 'plate18'
            backOffset: 0,            // shelf setback from the carcass front
            backInset: 2,             // HDF back: mm cut off every edge
            hasBaseboard: false,
            baseboardType: 'none',    // 'none' | 'maskownica' | 'cokol'
            topOption: 'none',        // 'none' | 'maskownica'
            sideOption: 'none',       // 'none' | 'left' | 'right' | 'both'
            baseboardHeight: 100,
            hasDoors: false,
            doorCount: 1,
            doorGap: { top: 2, bottom: 2, left: 2, right: 2, between: 3 },
            doorLeftWidth: 0,         // two doors: width of the left one, 0 = automatic
            divider: 'none',          // vertical divider: 'none' | 'center' | 'custom'
            dividerPos: 0,            // 'custom': clear width of the left compartment
            ...withoutUndefined(params),
        };
        const { width, height, materialId, shelfCount, backOffset, hasDoors, doorCount, doorGap } = p;
        // With a shelf unit underneath, the cabinet is a complete carcass of its own standing
        // on top of it: raised by the unit's height (clear height + its bottom and top panel).
        const niche = Math.max(0, Number(nicheHeight) || 0);   // clear height of the open shelf unit, 0 = none
        const T = p.thickness;
        const g = carcassGeometry({ ...p, hasFronts: hasDoors, lift: niche > 0 ? niche + 2 * T : 0 });
        const { mat } = g;
        const elements = [];
        let num = 1;
        const nextNumber = () => num++;
        const floorY = g.bottomOffset + g.lift;   // bottom face of the cabinet's bottom panel

        pushCarcassBox(elements, p, g, nextNumber);
        if (niche > 0) pushShelfUnitBelow(elements, p, g, niche, nextNumber);

        // ── Vertical divider ── stands between the bottom and the top panel, from the carcass
        // front to the back panel, and splits the cabinet into a left and a right compartment
        const divider = cabinetDivider(p, g);
        const insideBottom = floorY + T;
        const insideTop = height - g.topOffset - T;
        if (divider) {
            elements.push(createElement({
                name: 'Przegroda',
                type: 'divider',
                length: g.depthWithBack,
                width: insideTop - insideBottom,
                thickness: T,
                x: divider.x,
                y: insideBottom,
                z: g.frontD,
                materialId,
                color: mat.color,
                edges: defaultEdges(),
                grain: 'R',
                elementNumber: nextNumber(),
            }));
        }

        // ── Shelves ── one run across the cabinet, or one set per compartment
        const shelfCountRight = Math.max(0, Math.round(p.shelfCountRight ?? shelfCount) || 0);
        const shelfRun = (count, label, x, length) => {
            const step = (insideTop - insideBottom) / (count + 1);
            for (let i = 0; i < count; i++) {
                elements.push(createElement({
                    name: `Półka ${label}${i + 1}`,
                    type: 'shelf',
                    length,
                    width: g.depthWithBack - backOffset,
                    thickness: T,
                    x,
                    y: Math.round(insideBottom + step * (i + 1) - T / 2),
                    z: g.frontD + backOffset,
                    materialId,
                    color: mat.color,
                    edges: defaultEdges(),
                    grain: 'R',
                    elementNumber: nextNumber(),
                }));
            }
        };
        if (divider) {
            shelfRun(shelfCount, 'L', g.x0 + T, divider.leftClear);
            shelfRun(shelfCountRight, 'P', divider.x + T, divider.rightClear);
        } else {
            shelfRun(shelfCount, '', g.x0 + T, g.innerW);
        }

        pushCarcassBack(elements, p, g, nextNumber);
        pushCarcassCovers(elements, p, g, nextNumber);

        // ── Doors ── (cover the cabinet only, never the shelf unit below)
        if (hasDoors) {
            const doorH = height - floorY - g.topOffset - doorGap.top - doorGap.bottom;
            cabinetDoors(p, g, divider).forEach(d => elements.push(createElement({
                name: d.name,
                type: 'door',
                length: d.width,
                width: doorH,
                thickness: T,
                x: d.x,
                y: floorY + doorGap.bottom,
                z: 0,
                materialId,
                color: mat.color,
                edges: allEdges(),
                grain: 'R',
                elementNumber: nextNumber(),
            })));
        }

        return {
            name: p.name,
            type: 'cabinet',
            width, height, depth: p.depth,
            materialId, thickness: T,
            hasBack: p.hasBack, backMaterial: p.backMaterial, backOffset, backInset: p.backInset,
            hasBaseboard: p.hasBaseboard,
            baseboardType: p.baseboardType || (p.hasBaseboard ? 'maskownica' : 'none'),
            baseboardHeight: p.baseboardHeight,
            topOption: p.topOption || 'none',
            sideOption: p.sideOption || 'none',
            hasDoors, doorCount, doorGap,
            shelfCount,
            ...(Number(p.doorLeftWidth) > 0 ? { doorLeftWidth: Number(p.doorLeftWidth) } : {}),
            ...(divider ? { divider: divider.mode, shelfCountRight } : {}),
            ...(divider && divider.mode === 'custom' ? { dividerPos: divider.leftClear } : {}),
            ...(niche > 0 ? { nicheHeight: niche } : {}),
            elements,
            brackets: [],
            locked: false,
        };
    }

    // ═══════════════════════════════════════════════════════
    // CABINET ON AN OPEN SHELF UNIT (Szafka z regałem)
    // ═══════════════════════════════════════════════════════
    // Two carcasses, one on the other, wrapped together in side and bottom maskownice:
    // a regular cabinet with doors (19 mm behind the face) on an open shelf unit for
    // decorative items whose front is FLUSH with the maskownice. `nicheHeight` is the clear
    // height of that shelf unit. Built by the cabinet generator; these options are fixed.

    // The open shelf unit: own sides, bottom, top and a back in the furniture colour.
    // Full depth, starting at z = 0, so its front edges line up with the maskownice.
    function pushShelfUnitBelow(elements, p, g, clearHeight, nextNumber) {
        const { T } = g;
        const y0 = g.bottomOffset;   // stands on the bottom maskownica
        const panel = (name, type, length, width, x, y, extra = {}) => elements.push(createElement({
            name, type, length, width,
            thickness: T,
            x, y, z: 0,
            materialId: p.materialId,
            color: g.mat.color,
            edges: defaultEdges(),
            grain: 'R',
            elementNumber: nextNumber(),
            ...extra,
        }));
        panel('Regał - dół', 'bottom', g.innerW, p.depth, g.x0 + T, y0);
        panel('Regał - góra', 'top', g.innerW, p.depth, g.x0 + T, y0 + T + clearHeight);
        panel('Regał - bok lewy', 'side_left', p.depth, clearHeight + 2 * T, g.x0, y0);
        panel('Regał - bok prawy', 'side_right', p.depth, clearHeight + 2 * T, g.x0 + g.cw - T, y0);
        // back between the four panels, flush with the rear
        panel('Regał - plecy', 'back_panel', g.innerW, clearHeight, g.x0 + T, y0 + T, { z: p.depth - T, edges: noEdges() });
    }

    const NICHE_CABINET_LOCKED = { sideOption: 'both', baseboardType: 'maskownica', hasBaseboard: true, hasDoors: true };
    const NICHE_MIN_HEIGHT = 50;            // mm, clear
    const NICHE_MIN_CABINET_INSIDE = 150;   // mm left for the cabinet interior above the niche

    function generateNicheCabinet(params) {
        const p = withoutUndefined(params);
        const furniture = buildCabinet({
            name: 'Szafka z regałem',
            width: 800,
            height: 920,
            depth: 560,
            backOffset: 10,
            ...p,
            ...NICHE_CABINET_LOCKED,
        }, Number(p.nicheHeight) > 0 ? Number(p.nicheHeight) : 200);
        furniture.type = 'niche_cabinet';
        return furniture;
    }

    // Derived measurements of a "Szafka z regałem", for the panel, the form and validation
    function nicheLayout(furniture) {
        const niche = Number(furniture.nicheHeight) || 0;
        const T = furniture.thickness;
        const g = carcassGeometry({ ...furniture, ...NICHE_CABINET_LOCKED, hasFronts: true, lift: niche + 2 * T });
        const floorY = g.bottomOffset + g.lift;               // bottom face of the cabinet's bottom panel
        const cabinetTop = furniture.height - g.topOffset;    // top face of the cabinet carcass
        return {
            nicheWidth: g.innerW,
            nicheHeight: niche,
            nicheDepth: furniture.depth - T,                    // full depth minus its back
            shelfUnitHeight: niche + 2 * T,
            cabinetFloorY: floorY,
            cabinetHeight: cabinetTop - floorY,                 // the cabinet carcass, outside
            cabinetInside: cabinetTop - T - (floorY + T),       // clear height inside the cabinet
            cabinetInsideCenterY: (floorY + T + cabinetTop - T) / 2,
        };
    }

    // Cabinet and cabinet-with-niche share doors, shelves and their options
    function isCabinetType(type) {
        return type === 'cabinet' || type === 'niche_cabinet';
    }

    // ═══════════════════════════════════════════════════════
    // SHELF GENERATOR (Regał)
    // ═══════════════════════════════════════════════════════
    function generateShelf(params) {
        const {
            name = 'Regał',
            width = 800,
            height = 300,
            depth = 250,
            materialId = 'lam_bialy_18',
            thickness = 18,
            shelfCount = 1,
            hasBack = false,
            backMaterial = 'hdf3',
            backOffset = 0,
            backInset = 2,             // HDF back: mm cut off every edge
            hasTop = true,
            hasBottom = true,
            baseboardType = 'none',   // 'none' | 'maskownica' | 'cokol'
            topOption = 'none',
            sideOption = 'none',       // 'none' | 'left' | 'right' | 'both'
            baseboardHeight = 100,
        } = params;

        const mat = Store.getMaterial(materialId) || MATERIALS[0];
        const T = thickness;
        const elements = [];
        let num = 1;
        // Side cover panels (maskownice boczne) take T of the overall width each;
        // the carcass sits between them: x0 = its left edge, cw = its width
        const maskL = (sideOption === 'left' || sideOption === 'both') ? T : 0;
        const maskR = (sideOption === 'right' || sideOption === 'both') ? T : 0;
        const x0 = maskL;
        const cw = width - maskL - maskR;
        const innerW = cw - 2 * T;
        const backT = hasBack ? (backMaterial === 'hdf3' ? 3 : T) : 0;
        const backMatId = backMaterial === 'hdf3' ? 'hdf_bialy_3' : materialId;
        const hasBaseboard = baseboardType !== 'none';
        const bbH = hasBaseboard ? baseboardHeight : 0;
        // For HDF (outside wrap) shorten sides/top/bottom; for plate back they stay full depth
        // backOffset applies only to shelves, not structural panels
        const panelD = (hasBack && backMaterial === 'hdf3') ? (depth - backT) : depth;

        const bottomOffset = baseboardType === 'cokol' ? bbH : (baseboardType === 'maskownica' ? T : 0);
        const sideOffset   = baseboardType === 'maskownica' ? T : 0;
        const topOffset = topOption === 'maskownica' ? T : 0;

        // Bottom
        if (hasBottom) {
            elements.push(createElement({
                name: 'Dół', type: 'bottom',
                length: innerW, width: panelD, thickness: T,
                x: x0 + T, y: bottomOffset, z: 0,
                materialId, color: mat.color,
                edges: defaultEdges(),
                elementNumber: num++,
            }));
        }

        // Top
        if (hasTop) {
            elements.push(createElement({
                name: 'Góra', type: 'top',
                length: innerW, width: panelD, thickness: T,
                x: x0 + T, y: height - T - topOffset, z: 0,
                materialId, color: mat.color,
                edges: defaultEdges(),
                elementNumber: num++,
            }));
        }

        // Side panels — shortened by maskownica offsets to avoid collision
        const sideH = height - sideOffset - topOffset;
        const sideY = sideOffset;

        // Left side
        elements.push(createElement({
            name: 'Bok lewy', type: 'side_left',
            length: panelD, width: sideH, thickness: T,
            x: x0, y: sideY, z: 0,
            materialId, color: mat.color,
            edges: defaultEdges(),
            elementNumber: num++,
        }));

        // Right side
        elements.push(createElement({
            name: 'Bok prawy', type: 'side_right',
            length: panelD, width: sideH, thickness: T,
            x: x0 + cw - T, y: sideY, z: 0,
            materialId, color: mat.color,
            edges: defaultEdges(),
            elementNumber: num++,
        }));

        // Shelves
        if (shelfCount > 0) {
            const shelfBaseY = bottomOffset + T;
            const shelfTopY = height - T - topOffset;
            const availH = shelfTopY - shelfBaseY;
            const step = availH / (shelfCount + 1);
            for (let i = 0; i < shelfCount; i++) {
                const sy = shelfBaseY + step * (i + 1) - T / 2;
                elements.push(createElement({
                    name: `Półka ${i + 1}`, type: 'shelf',
                    length: innerW, width: depth - backT - backOffset, thickness: T,
                    x: x0 + T, y: Math.round(sy), z: backOffset,
                    materialId, color: mat.color,
                    edges: defaultEdges(),
                    elementNumber: num++,
                }));
            }
        }

        // Back panel
        if (hasBack) {
            const bmat = Store.getMaterial(backMatId);
            const isHdf = backMaterial === 'hdf3';
            const backPanelY = hasBottom ? bottomOffset + T : bottomOffset;
            const backPanelTopY = hasTop ? height - T - topOffset : height - topOffset;
            // HDF trimmed vertically to hide behind maskownice; plate fits between structural panels
            elements.push(createElement({
                name: 'Plecy', type: 'back_panel',
                ...(isHdf
                    ? hdfBackRect(x0, sideOffset, cw, height - sideOffset - topOffset, backInset)
                    : { x: x0 + T, y: backPanelY, length: innerW, width: backPanelTopY - backPanelY }),
                thickness: backT,
                z: depth - backT,
                materialId: backMatId, color: bmat ? bmat.color : '#EFEFEF',
                edges: noEdges(), grain: 'N',
                elementNumber: num++,
            }));
        }

        // Cokół / Maskownica dolna
        if (hasBaseboard) {
            const isCokol = baseboardType === 'cokol';
            if (isCokol) {
                elements.push(createElement({
                    name: 'Cokół', type: 'door',
                    length: innerW, width: bbH, thickness: T,
                    x: x0 + T, y: 0, z: 0,
                    materialId, color: mat.color,
                    edges: noEdges(),
                    elementNumber: num++,
                }));
            } else {
                elements.push(createElement({
                    name: 'Maskownica dolna', type: 'bottom',
                    length: width, width: depth, thickness: T,
                    x: 0, y: 0, z: 0,
                    materialId, color: mat.color,
                    edges: defaultEdges(),
                    elementNumber: num++,
                }));
            }
        }

        // Maskownica górna
        if (topOption === 'maskownica') {
            elements.push(createElement({
                name: 'Maskownica górna', type: 'top',
                length: width, width: depth, thickness: T,
                x: 0, y: height - T, z: 0,
                materialId, color: mat.color,
                edges: defaultEdges(),
                elementNumber: num++,
            }));
        }

        // Maskownice boczne
        addSideMasks(elements, {
            maskL, maskR, width, depth, thickness: T,
            y: sideY, height: sideH,
            materialId, color: mat.color,
            nextNumber: () => num++,
        });

        return {
            name, type: 'shelf',
            width, height, depth,
            materialId, thickness,
            hasBack, backMaterial, backOffset, backInset,
            hasBaseboard: baseboardType !== 'none',
            baseboardType,
            baseboardHeight: bbH,
            topOption: topOption || 'none',
            sideOption: sideOption || 'none',
            hasTop, hasBottom,
            shelfCount,
            elements, brackets: [], locked: false,
        };
    }

    // ═══════════════════════════════════════════════════════
    // DRAWER UNIT GENERATOR (Komoda z szufladami)
    // ═══════════════════════════════════════════════════════
    // Overlay fronts, side-mounted ball-bearing slides, four-wall boxes with the front
    // screwed on, bottom from the same board fitted between the walls.

    // Fixed workshop clearances (mm) — deliberately not furniture parameters
    const SLIDE_LENGTHS = [250, 300, 350, 400, 450, 500, 550, 600];   // nominal ball-bearing slide lengths
    const BOX_CLEAR_BELOW = 15;    // under the box, to the panel or drawer below
    const BOX_CLEAR_ABOVE = 20;    // above the box
    const BOX_CLEAR_BEHIND = 10;   // between the box and the back panel
    const BOX_MIN_HEIGHT = 60;     // a ball-bearing slide needs about this much side height
    const BOX_MIN_WIDTH = 150;

    // Longest standard slide that fits into `maxLen` mm, or null
    function pickSlide(maxLen) {
        return [...SLIDE_LENGTHS].reverse().find(len => len <= maxLen) || null;
    }

    // One drawer: front, four-wall box, bottom. Shared by the drawer unit and the nightstand.
    //   o.k           drawer number (1 = top); stored as `drawer` on every part, which groups
    //                 the parts of one drawer (used to slide it out in 3D)
    //   o.front       { x, y, z, w, h }      o.box   { x, y, z, w, d, h }
    function pushDrawer(elements, o) {
        const { k, T, front, box } = o;
        const band = { has: true };
        const part = (opts) => {
            const el = createElement({ materialId: o.materialId, color: o.color, grain: 'R', elementNumber: o.nextNumber(), ...opts });
            el.drawer = k;
            elements.push(el);
        };

        part({
            name: `Czoło szuflady ${k}`, type: 'drawer_front',
            length: front.w, width: front.h, thickness: T,
            x: front.x, y: front.y, z: front.z,
            edges: allEdges(),
            notes: `Szuflada ${k}`,
        });
        // Sides run the full depth; only their top edge is visible
        const side = (name, x) => part({
            name: `Szuflada ${k} - ${name}`, type: 'drawer_side',
            length: box.d, width: box.h, thickness: T,
            x, y: box.y, z: box.z,
            edges: { ...noEdges(), left: { ...band } },   // 'left' = top edge of an upright panel
            notes: `Szuflada ${k} · ${o.slideNote}`,
        });
        side('bok L', box.x);
        side('bok P', box.x + box.w - T);
        // Box front and back fit between the sides (same formatka, so they aggregate)
        const wall = (name, z) => part({
            name: `Szuflada ${k} - ${name}`, type: 'drawer_back',
            length: box.w - 2 * T, width: box.h, thickness: T,
            x: box.x + T, y: box.y, z,
            edges: { ...noEdges(), front: { ...band } },  // 'front' = top edge of a frontal panel
            notes: `Szuflada ${k}`,
        });
        wall('przód', box.z);
        wall('tył', box.z + box.d - T);
        // Bottom from the same board, between all four walls, flush with their lower edge
        part({
            name: `Szuflada ${k} - dno`, type: 'drawer_bottom',
            length: box.w - 2 * T, width: box.d - 2 * T, thickness: T,
            x: box.x + T, y: box.y, z: box.z + T,
            edges: noEdges(),
            notes: `Szuflada ${k}`,
        });
    }

    function drawerUnitParams(params) {
        return {
            name: 'Komoda',
            width: 600,
            height: 720,
            depth: 500,
            materialId: 'lam_bialy_18',
            thickness: 18,
            drawerCount: 3,
            slideClearance: 13,       // per side: 12.7 mm ball-bearing slide
            doorGap: { top: 2, bottom: 2, left: 2, right: 2, between: 3 },   // gaps around the fronts
            hasBack: true,
            backMaterial: 'hdf3',
            backInset: 2,
            hasBaseboard: false,
            baseboardType: 'none',    // 'none' | 'maskownica' | 'cokol'
            baseboardHeight: 100,
            topOption: 'none',
            sideOption: 'none',       // 'none' | 'left' | 'right' | 'both'
            ...withoutUndefined(params),
        };
    }

    // The ONE place that sizes fronts, boxes and slides. Used by the generator, the
    // properties panel and validation. Drawer 1 is the top one.
    function drawerLayout(params) {
        const p = drawerUnitParams(params);
        const g = carcassGeometry({ ...p, hasFronts: true });
        const { T } = g;
        const gap = p.doorGap;
        const n = Math.max(1, Math.round(p.drawerCount) || 1);
        const r2 = (v) => Math.round(v * 100) / 100;

        // Fronts: the same region a door would cover, split evenly
        const regionBottom = g.bottomOffset + gap.bottom;
        const regionTop = p.height - g.topOffset - gap.top;
        const frontH = Math.floor(((regionTop - regionBottom - (n - 1) * gap.between) / n) * 10) / 10;
        const frontW = g.cw - gap.left - gap.right;
        const frontYs = [];   // index 0 = drawer 1 (top)
        for (let k = 1; k <= n; k++) frontYs.push(r2(regionBottom + (n - k) * (frontH + gap.between)));

        // Box width and depth
        const boxW = g.innerW - 2 * p.slideClearance;
        const boxZ = T;   // the box starts on the back face of its front
        const maxLen = (p.hasBack ? p.depth - g.backT : p.depth) - boxZ - BOX_CLEAR_BEHIND;
        const slideLength = pickSlide(maxLen);
        const boxD = slideLength || Math.floor(maxLen);

        // Box height: every drawer owns a cell from mid-gap below its front to mid-gap above,
        // limited by the carcass bottom and top. One box height for all, from the smallest cell.
        const low = g.bottomOffset + T;
        const high = p.height - g.topOffset - T;
        const cells = frontYs.map((y, i) => ({
            bottom: i === n - 1 ? low : y - gap.between / 2,
            top: i === 0 ? high : y + frontH + gap.between / 2,
        }));
        const minCell = Math.min(...cells.map(c => c.top - c.bottom));
        const boxH = Math.floor((minCell - BOX_CLEAR_BELOW - BOX_CLEAR_ABOVE) / 10) * 10;

        return {
            p, g, n,
            frontW, frontH, frontX: g.x0 + gap.left, frontYs,
            boxW, boxD, boxH, boxZ, maxLen,
            boxX: g.x0 + T + p.slideClearance,
            boxYs: cells.map(c => r2(c.bottom + BOX_CLEAR_BELOW)),
            slideLength,
        };
    }

    function generateDrawerUnit(params) {
        const L = drawerLayout(params);
        const { p, g } = L;
        const { T, mat } = g;
        const { materialId } = p;
        const elements = [];
        let num = 1;
        const nextNumber = () => num++;

        pushCarcassBox(elements, p, g, nextNumber);
        pushCarcassBack(elements, p, g, nextNumber);
        pushCarcassCovers(elements, p, g, nextNumber);

        // Keep the geometry drawable even when validation will reject the layout
        const boxW = Math.max(L.boxW, 2 * T + 10);
        const boxD = Math.max(L.boxD, 2 * T + 10);
        const boxH = Math.max(L.boxH, 10);
        const slideNote = L.slideLength ? `Prowadnica kulkowa ${L.slideLength} mm` : 'Brak pasującej prowadnicy';

        for (let k = 1; k <= L.n; k++) {
            pushDrawer(elements, {
                k, T, materialId, color: mat.color, nextNumber, slideNote,
                front: { x: L.frontX, y: L.frontYs[k - 1], z: 0, w: L.frontW, h: L.frontH },
                box: { x: L.boxX, y: L.boxYs[k - 1], z: L.boxZ, w: boxW, d: boxD, h: boxH },
            });
        }

        return {
            name: p.name, type: 'drawer_unit',
            width: p.width, height: p.height, depth: p.depth,
            materialId, thickness: T,
            hasBack: p.hasBack, backMaterial: p.backMaterial, backOffset: 0, backInset: p.backInset,
            hasBaseboard: p.hasBaseboard,
            baseboardType: p.baseboardType || (p.hasBaseboard ? 'maskownica' : 'none'),
            baseboardHeight: p.baseboardHeight,
            topOption: p.topOption || 'none',
            sideOption: p.sideOption || 'none',
            drawerCount: L.n, slideClearance: p.slideClearance, doorGap: p.doorGap,
            shelfCount: 0,
            elements, brackets: [], locked: false,
        };
    }

    // ═══════════════════════════════════════════════════════
    // NIGHTSTAND GENERATOR (Szafka nocna)
    // ═══════════════════════════════════════════════════════
    // An open niche at the top, one drawer below it. The drawer front is INSET: it sits
    // between the sides, above the carcass bottom and under a fixed middle panel, flush with
    // the carcass front — so the open niche and the front share one plane. The carcass
    // therefore starts at the face (no front in front of it), unlike the cabinet and the
    // drawer unit.
    const NIGHTSTAND_MIN_NICHE = 50;   // mm, clear

    function nightstandParams(params) {
        return {
            name: 'Szafka nocna',
            width: 450,
            height: 550,
            depth: 400,
            materialId: 'lam_bialy_18',
            thickness: 18,
            drawerFrontH: 140,        // height of the drawer front
            slideClearance: 13,       // per side: 12.7 mm ball-bearing slide
            doorGap: { top: 2, bottom: 2, left: 2, right: 2, between: 3 },   // gaps around the inset front
            shelfCount: 0,            // optional shelves in the niche
            backOffset: 0,            // their setback from the carcass front
            hasBack: true,
            backMaterial: 'plate18',  // the niche is open: a back in the furniture colour by default
            backInset: 2,
            hasBaseboard: false,
            baseboardType: 'none',    // 'none' | 'maskownica' | 'cokol'
            baseboardHeight: 100,
            topOption: 'none',
            sideOption: 'none',       // 'none' | 'left' | 'right' | 'both'
            ...withoutUndefined(params),
        };
    }

    // The ONE place that sizes the nightstand's front, drawer box, slide and niche
    function nightstandLayout(params) {
        const p = nightstandParams(params);
        const g = carcassGeometry({ ...p, hasFronts: false });
        const { T } = g;
        const gap = p.doorGap;
        const frontH = Math.max(0, Number(p.drawerFrontH) || 0);

        const insideTop = p.height - g.topOffset - T;   // underside of the top panel
        const insideBottom = g.bottomOffset + T;        // top face of the carcass bottom
        // from the bottom up: carcass bottom, gap, front, gap, middle panel, niche, top panel
        const frontY = insideBottom + gap.bottom;
        const middleY = frontY + frontH + gap.top;      // bottom face of the middle panel
        const nicheBottomY = middleY + T;               // its top face = floor of the niche

        const boxZ = T;   // the box starts on the back face of the inset front
        const maxLen = (p.hasBack ? p.depth - g.backT : p.depth) - boxZ - BOX_CLEAR_BEHIND;
        const slideLength = pickSlide(maxLen);

        return {
            p, g,
            frontW: g.innerW - gap.left - gap.right, frontH, frontX: g.x0 + T + gap.left, frontY,
            middleY,
            nicheWidth: g.innerW, nicheHeight: insideTop - nicheBottomY, nicheDepth: g.depthWithBack, nicheBottomY,
            boxW: g.innerW - 2 * p.slideClearance,
            boxD: slideLength || Math.floor(maxLen),
            boxH: Math.floor((middleY - insideBottom - BOX_CLEAR_BELOW - BOX_CLEAR_ABOVE) / 10) * 10,
            boxX: g.x0 + T + p.slideClearance, boxY: insideBottom + BOX_CLEAR_BELOW, boxZ,
            slideLength, maxLen,
        };
    }

    function generateNightstand(params) {
        const L = nightstandLayout(params);
        const { p, g } = L;
        const { T, mat } = g;
        const { materialId } = p;
        const elements = [];
        let num = 1;
        const nextNumber = () => num++;
        const shelfCount = Math.max(0, Math.round(p.shelfCount) || 0);

        pushCarcassBox(elements, p, g, nextNumber);

        const horizontal = (name, type, y, width, z) => elements.push(createElement({
            name, type,
            length: g.innerW, width, thickness: T,
            x: g.x0 + T, y, z,
            materialId, color: mat.color,
            edges: defaultEdges(),
            grain: 'R',
            elementNumber: nextNumber(),
        }));
        // Fixed panel over the drawer = floor of the niche. It stops at the back panel,
        // which runs the full inner height behind it.
        horizontal('Wieniec środkowy', 'bottom', L.middleY, g.depthWithBack, g.frontD);
        // Optional shelves, spread evenly in the niche
        const step = L.nicheHeight / (shelfCount + 1);
        for (let i = 0; i < shelfCount; i++) {
            horizontal(`Półka ${i + 1}`, 'shelf', Math.round(L.nicheBottomY + step * (i + 1) - T / 2), g.depthWithBack - p.backOffset, g.frontD + p.backOffset);
        }

        pushCarcassBack(elements, p, g, nextNumber);
        pushCarcassCovers(elements, p, g, nextNumber);

        // Keep the geometry drawable even when validation will reject the layout
        pushDrawer(elements, {
            k: 1, T, materialId, color: mat.color, nextNumber,
            slideNote: L.slideLength ? `Prowadnica kulkowa ${L.slideLength} mm` : 'Brak pasującej prowadnicy',
            front: { x: L.frontX, y: L.frontY, z: 0, w: Math.max(L.frontW, 10), h: Math.max(L.frontH, 10) },
            box: { x: L.boxX, y: L.boxY, z: L.boxZ, w: Math.max(L.boxW, 2 * T + 10), d: Math.max(L.boxD, 2 * T + 10), h: Math.max(L.boxH, 10) },
        });

        return {
            name: p.name, type: 'nightstand',
            width: p.width, height: p.height, depth: p.depth,
            materialId, thickness: T,
            hasBack: p.hasBack, backMaterial: p.backMaterial, backOffset: p.backOffset, backInset: p.backInset,
            hasBaseboard: p.hasBaseboard,
            baseboardType: p.baseboardType || (p.hasBaseboard ? 'maskownica' : 'none'),
            baseboardHeight: p.baseboardHeight,
            topOption: p.topOption || 'none',
            sideOption: p.sideOption || 'none',
            drawerFrontH: L.frontH, slideClearance: p.slideClearance, doorGap: p.doorGap,
            shelfCount,
            elements, brackets: [], locked: false,
        };
    }

    // The slide of furniture with drawers, for drawing it: nominal length, room per side and
    // where the carcass lets it start. null = no drawers.
    function slideInfo(furniture) {
        if (furniture.type === 'drawer_unit') {
            const L = drawerLayout(furniture);
            return { length: L.slideLength, gap: L.p.slideClearance, cabinetFront: L.g.frontD };
        }
        if (furniture.type === 'nightstand') {
            const L = nightstandLayout(furniture);
            return { length: L.slideLength, gap: L.p.slideClearance, cabinetFront: L.boxZ };   // behind the inset front
        }
        return null;
    }

    // Furniture types whose carcass can take loose shelves
    function hasShelves(type) {
        return isCabinetType(type) || type === 'shelf' || type === 'nightstand';
    }

    // ═══════════════════════════════════════════════════════
    // SINGLE PANEL GENERATOR (Pojedyncza płyta)
    // ═══════════════════════════════════════════════════════
    function generatePanel(params) {
        const {
            name = 'Płyta',
            width = 800,
            height = 400,
            materialId = 'lam_bialy_18',
            thickness = 18,
        } = params;

        const mat = Store.getMaterial(materialId) || MATERIALS[0];
        const elements = [];

        elements.push(createElement({
            name: name,
            type: 'panel',
            length: width,
            width: height,
            thickness: thickness,
            x: 0, y: 0, z: 0,
            materialId, color: mat.color,
            edges: allEdges(),
            grain: 'R',
            elementNumber: 1,
        }));

        return {
            name, type: 'panel',
            width, height, depth: thickness,
            materialId, thickness,
            hasBack: false, backMaterial: 'hdf3', backOffset: 0,
            hasBaseboard: false, baseboardHeight: 0,
            shelfCount: 0,
            elements, brackets: [], locked: false,
        };
    }

    // ═══════════════════════════════════════════════════════
    // Collisions
    // ═══════════════════════════════════════════════════════
    // Pairs of carcass elements whose boxes overlap (touching is fine): [a, b, depth], where
    // depth = how far they reach into each other, in mm. Even 1 mm counts — a board made
    // 1 mm too long on each side does not fit its opening.
    // `override` replaces the element with the same id — used to check a change that is
    // still being dragged and not yet in the Store.
    const COLLISION_TYPES = new Set(['side_left', 'side_right', 'top', 'bottom', 'shelf', 'back_panel',
        'divider', 'door', 'drawer_front', 'drawer_side', 'drawer_back', 'drawer_bottom']);
    const COLLISION_EPS = 0.05;   // mm — only rounding noise is ignored

    function findCollisions(furniture, override) {
        const els = furniture.elements
            .map(e => (override && e.id === override.id ? override : e))
            .filter(e => !e.deleted && e.visible && COLLISION_TYPES.has(e.type));
        const boxes = els.map(elementBox);
        const pairs = [];
        for (let i = 0; i < els.length; i++) {
            for (let j = i + 1; j < els.length; j++) {
                const depth = Math.min(...AXES.map(axis => axisOverlap(boxes[i], boxes[j], axis)));
                if (depth > COLLISION_EPS) pairs.push([els[i], els[j], round1(depth)]);
            }
        }
        return pairs;
    }

    const AXES = ['x', 'y', 'z'];
    // How much two boxes share along one axis; negative = the gap between them
    function axisOverlap(a, b, axis) {
        const s = 's' + axis;
        return Math.min(a[axis] + a[s], b[axis] + b[s]) - Math.max(a[axis], b[axis]);
    }

    // Narrow gaps: two fixed boards that face each other but stop less than GAP_WARN mm
    // short of touching — typically a board added by hand that was not pulled all the way to
    // its neighbour. Returns [{ a, b, gap, axis }].
    // Left out on purpose: doors and drawer parts (they need their clearances), thin HDF
    // backs (cut smaller than the carcass by design) and the kerf between two parts of a
    // split board.
    const GAP_WARN = 10;          // mm
    const GAP_MIN_FACING = 5;     // mm the boards must share on both other axes to "face" each other
    const GAP_MOVING_TYPES = new Set(['door', 'drawer_front', 'drawer_side', 'drawer_back', 'drawer_bottom']);
    const GAP_AXIS_LABEL = { x: 'w poziomie', y: 'w pionie', z: 'w głąb' };

    function findNarrowGaps(furniture) {
        const els = furniture.elements.filter(e => !e.deleted && e.visible
            && !GAP_MOVING_TYPES.has(e.type)
            && !(e.type === 'back_panel' && e.thickness < 10));
        const boxes = els.map(elementBox);
        // Is the face of `el` looking along `axis` (toward + or −) an edge made by the split tool?
        const isCutFace = (el, axis, positive) => {
            const side = faceSides(el.type)[AXES.indexOf(axis) * 2 + (positive ? 0 : 1)];
            return !!side && (el.cutEdges || []).includes(side);
        };
        const gaps = [];
        for (let i = 0; i < els.length; i++) {
            for (let j = i + 1; j < els.length; j++) {
                const over = AXES.map(axis => axisOverlap(boxes[i], boxes[j], axis));
                const apart = AXES.filter((axis, k) => over[k] < -COLLISION_EPS);
                if (apart.length !== 1) continue;                      // touching, overlapping or diagonal
                const axis = apart[0];
                const gap = -over[AXES.indexOf(axis)];
                if (gap >= GAP_WARN) continue;
                if (AXES.some((other, k) => other !== axis && over[k] < GAP_MIN_FACING)) continue;
                const iFirst = boxes[i][axis] < boxes[j][axis];        // which one sits lower on the axis
                if (isCutFace(els[i], axis, iFirst) && isCutFace(els[j], axis, !iFirst)) continue;
                gaps.push({ a: els[i], b: els[j], gap: round1(gap), axis });
            }
        }
        return gaps;
    }

    // Real outer size of the furniture: the box around all its boards as they are now.
    // furniture.width/height/depth are the PARAMETERS it was generated from; once boards
    // are moved, resized or added by hand the two can differ.
    // Hidden and deleted boards are left out, like in the cutting list.
    function outerSize(furniture) {
        const boxes = (furniture.elements || []).filter(e => !e.deleted && e.visible).map(elementBox);
        if (!boxes.length) return { width: furniture.width, height: furniture.height, depth: furniture.depth, tuned: false };
        const span = (axis) => round1(Math.max(...boxes.map(b => b[axis] + b['s' + axis])) - Math.min(...boxes.map(b => b[axis])));
        // A single board ("Płyta") lies flat: its second dimension runs into the depth and its
        // thickness is the height, while its parameters read length × width × thickness
        const size = furniture.type === 'panel'
            ? { width: span('x'), height: span('z'), depth: span('y') }
            : { width: span('x'), height: span('y'), depth: span('z') };
        size.tuned = size.width !== furniture.width || size.height !== furniture.height || size.depth !== furniture.depth;
        return size;
    }

    // Elements reaching outside the furniture's own width × height × depth, e.g. a door made
    // longer than the cabinet: nothing is there to collide with, so it needs its own check.
    // Returns [{ el, sides: [{ label, by }] }].
    const OUTLINE_EPS = 0.5;
    const OUTLINE_SIDES = [
        ['x', 'sx', 'width', 'lewo', 'prawo'],
        ['y', 'sy', 'height', 'dół', 'góra'],
        ['z', 'sz', 'depth', 'przód', 'tył'],
    ];

    function findOutsideOutline(furniture) {
        if (furniture.type === 'panel') return [];   // a single board has no carcass outline
        const out = [];
        furniture.elements.filter(e => !e.deleted && e.visible).forEach(el => {
            const b = elementBox(el);
            const sides = [];
            OUTLINE_SIDES.forEach(([axis, size, dim, low, high]) => {
                if (b[axis] < -OUTLINE_EPS) sides.push({ label: low, by: round1(-b[axis]) });
                const over = b[axis] + b[size] - furniture[dim];
                if (over > OUTLINE_EPS) sides.push({ label: high, by: round1(over) });
            });
            if (sides.length) out.push({ el, sides });
        });
        return out;
    }

    // ═══════════════════════════════════════════════════════
    // Validation
    // ═══════════════════════════════════════════════════════
    function validateFurniture(furniture) {
        const warnings = [];
        const errors = [];
        const { width, height, depth, elements, thickness } = furniture;

        if (width < 100) errors.push('Szerokość mniejsza niż 100mm');
        if (width > 3000) warnings.push('Szerokość przekracza 3000mm - trudne w transporcie');
        if (height < 100) errors.push('Wysokość mniejsza niż 100mm');
        if (height > 3000) warnings.push('Wysokość przekracza 3000mm');
        if (furniture.type !== 'panel') {
            if (depth < 100) errors.push('Głębokość mniejsza niż 100mm');
            if (depth > 1200) warnings.push('Głębokość przekracza 1200mm');
        }

        const activeElements = elements.filter(e => !e.deleted && e.visible);

        // Check shelf fits inside cabinet
        activeElements.forEach(el => {
            if (el.type === 'shelf') {
                if (el.length > width - 2 * thickness + 1) {
                    warnings.push(`${el.name}: szerokość półki (${el.length}mm) przekracza wymiar wewnętrzny`);
                }
                if (el.y < thickness || el.y + el.thickness > height - thickness) {
                    warnings.push(`${el.name}: pozycja poza bryłą mebla`);
                }
            }
            if (el.type === 'drawer_front') {
                if (el.width < 80) warnings.push(`${el.name}: zbyt niskie czoło szuflady`);
            }
        });

        // Cabinet: divider and doors must leave usable widths
        if (isCabinetType(furniture.type)) {
            const C = cabinetLayout(furniture);
            if (C.divider && (C.divider.leftClear < DIVIDER_MIN_CLEAR || C.divider.rightClear < DIVIDER_MIN_CLEAR)) {
                errors.push(`Przegroda za blisko boku: komory mają ${C.divider.leftClear} i ${C.divider.rightClear} mm w świetle (min. ${DIVIDER_MIN_CLEAR} mm)`);
            }
            if (C.doors.some(d => d.width < DOOR_MIN_WIDTH)) {
                errors.push(`Drzwi za wąskie: ${C.doors.map(d => `${d.width} mm`).join(' i ')} (min. ${DOOR_MIN_WIDTH} mm) — zmień szerokość lewych drzwi`);
            }
        }

        // Cabinet on a shelf unit: both parts need a usable height
        if (furniture.type === 'niche_cabinet') {
            const N = nicheLayout(furniture);
            if (N.nicheHeight < NICHE_MIN_HEIGHT) {
                errors.push(`Regał za niski: ${N.nicheHeight} mm w świetle (min. ${NICHE_MIN_HEIGHT} mm)`);
            }
            if (N.cabinetInside < NICHE_MIN_CABINET_INSIDE) {
                errors.push(`Regał za wysoki: na wnętrze szafki zostaje ${Math.max(0, Math.floor(N.cabinetInside))} mm (min. ${NICHE_MIN_CABINET_INSIDE} mm)`);
            }
        }

        // Drawer unit: do the slides and boxes fit at all?
        if (furniture.type === 'drawer_unit') {
            const L = drawerLayout(furniture);
            if (!L.slideLength) {
                errors.push(`Komoda za płytka na prowadnice: na skrzynkę zostaje ${Math.max(0, Math.floor(L.maxLen))} mm, najkrótsza prowadnica ma ${SLIDE_LENGTHS[0]} mm`);
            }
            if (L.boxW < BOX_MIN_WIDTH) {
                errors.push(`Komoda za wąska na szuflady: skrzynka miałaby ${Math.floor(L.boxW)} mm szerokości`);
            }
            if (L.boxH < 20) {
                errors.push(`Za dużo szuflad na tę wysokość: na skrzynkę zostaje ${Math.max(0, L.boxH)} mm`);
            } else if (L.boxH < BOX_MIN_HEIGHT) {
                warnings.push(`Niskie szuflady: skrzynka ma ${L.boxH} mm, prowadnica kulkowa potrzebuje ok. ${BOX_MIN_HEIGHT} mm`);
            }
        }

        // Nightstand: the drawer and the niche above it both need room
        if (furniture.type === 'nightstand') {
            const L = nightstandLayout(furniture);
            if (!L.slideLength) {
                errors.push(`Szafka za płytka na prowadnicę: na skrzynkę zostaje ${Math.max(0, Math.floor(L.maxLen))} mm, najkrótsza prowadnica ma ${SLIDE_LENGTHS[0]} mm`);
            }
            if (L.boxW < BOX_MIN_WIDTH) {
                errors.push(`Szafka za wąska na szufladę: skrzynka miałaby ${Math.floor(L.boxW)} mm szerokości`);
            }
            if (L.nicheHeight < NIGHTSTAND_MIN_NICHE) {
                errors.push(`Czoło szuflady za wysokie: na wnękę zostaje ${Math.max(0, Math.floor(L.nicheHeight))} mm (min. ${NIGHTSTAND_MIN_NICHE} mm)`);
            }
            if (L.boxH < 20) {
                errors.push(`Czoło szuflady za niskie: na skrzynkę zostaje ${Math.max(0, L.boxH)} mm`);
            } else if (L.boxH < BOX_MIN_HEIGHT) {
                warnings.push(`Niska szuflada: skrzynka ma ${L.boxH} mm, prowadnica kulkowa potrzebuje ok. ${BOX_MIN_HEIGHT} mm`);
            }
        }

        // 3D collisions between elements
        findCollisions(furniture).forEach(([a, b, depth]) => {
            errors.push(`Kolizja 3D: "${a.name}" i "${b.name}" nachodzą na siebie o ${depth} mm`);
        });

        // Boards that stop just short of a neighbour (not pulled all the way)
        findNarrowGaps(furniture).forEach(({ a, b, gap, axis }) => {
            warnings.push(`Szczelina ${gap} mm ${GAP_AXIS_LABEL[axis]} między "${a.name}" i "${b.name}" — poniżej ${GAP_WARN} mm, płyta niedociągnięta?`);
        });

        // Elements sticking out of the furniture's outline (too long doors, moved panels)
        findOutsideOutline(furniture).forEach(({ el, sides }) => {
            warnings.push(`${el.name}: wystaje poza obrys mebla (${sides.map(s => `${s.label} +${s.by} mm`).join(', ')})`);
        });

        return { warnings, errors, isValid: errors.length === 0 };
    }

    // ═══════════════════════════════════════════════════════
    // Re-generate elements (rebuild after parameter changes)
    // ═══════════════════════════════════════════════════════
    function regenerateFurniture(furniture, preserveEdges = true) {
        // Snapshot manually-edited edges keyed by "type|name" before regeneration
        const edgeSnapshot = new Map();
        if (preserveEdges) {
            (furniture.elements || []).forEach(el => {
                if (!el.deleted) {
                    edgeSnapshot.set(`${el.type}|${el.name}`, el.edges);
                }
            });
        }

        const params = {
            name: furniture.name,
            width: furniture.width,
            height: furniture.height,
            depth: furniture.depth,
            materialId: furniture.materialId,
            thickness: furniture.thickness,
            shelfCount: furniture.shelfCount || 0,
            hasBack: furniture.hasBack,
            backMaterial: furniture.backMaterial,
            backOffset: furniture.backOffset || 0,
            backInset: furniture.backInset || 0,   // absent in older projects = flush, as they were drawn
            hasBaseboard: furniture.hasBaseboard,
            baseboardType: furniture.baseboardType || (furniture.hasBaseboard ? 'maskownica' : 'none'),
            topOption: furniture.topOption || 'none',
            sideOption: furniture.sideOption || 'none',
            baseboardHeight: furniture.baseboardHeight || 100,
            hasTop: furniture.hasTop !== undefined ? furniture.hasTop : true,
            hasBottom: furniture.hasBottom !== undefined ? furniture.hasBottom : true,
            drawerCount: furniture.drawerCount || 3,
            slideClearance: furniture.slideClearance || 13,
            drawerFrontH: furniture.drawerFrontH,
            nicheHeight: furniture.nicheHeight,
            divider: furniture.divider,
            dividerPos: furniture.dividerPos,
            shelfCountRight: furniture.shelfCountRight,
            doorLeftWidth: furniture.doorLeftWidth,
            hasDoors: furniture.hasDoors || false,
            doorCount: furniture.doorCount || 1,
            doorGap: furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 },
        };

        let result;
        switch (furniture.type) {
            case 'cabinet':     result = generateCabinet(params); break;
            case 'niche_cabinet': result = generateNicheCabinet(params); break;
            case 'shelf':       result = generateShelf(params); break;
            case 'drawer_unit': result = generateDrawerUnit(params); break;
            case 'nightstand':  result = generateNightstand(params); break;
            case 'panel':       result = generatePanel(params); break;
            default:            result = generateCabinet(params);
        }

        // Restore manually-edited edges: match new elements by "type|name"
        result.elements = result.elements.map(el => {
            const key = `${el.type}|${el.name}`;
            if (edgeSnapshot.has(key)) {
                return { ...el, edges: edgeSnapshot.get(key) };
            }
            return el;
        });

        return result;
    }

    // Export
    FP.Models = {
        generateCabinet,
        generateShelf,
        generateNicheCabinet,
        cabinetLayout,
        findOutsideOutline,
        outerSize,
        findNarrowGaps,
        nicheLayout,
        isCabinetType,
        generateDrawerUnit,
        drawerLayout,
        generateNightstand,
        nightstandLayout,
        slideInfo,
        hasShelves,
        generatePanel,
        regenerateFurniture,
        DOOR_STANDOFF,
        validateFurniture,
        findCollisions,
        elementAxes,
        faceSides,
        elementBox,
        createElement,
        defaultEdges,
        allEdges,
        noEdges,
    };

})(window.FP);
