/* ═══════════════════════════════════════════════════════
   FurniturePro — Element operations (pure, no DOM)
   Resize / split / merge / duplicate / add shelf.
   Every function returns new data; committing is the caller's job.
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Models } = FP;

    const MIN_SIZE = 10;                      // mm — smallest formatka dimension we allow
    const ALIGN_EPS = 0.5;                    // mm — tolerance when matching split parts
    const FACE_INDEX = { x: 0, y: 2, z: 4 };  // index of the +axis face in BoxGeometry order
    const NO_EDGE = { has: false, bandId: 'none' };

    function round1(v) {
        return Math.round(v * 10) / 10;
    }

    // Edge sides bounding a formatka dimension: { min, max } along its world axis.
    // e.g. shelf 'length' -> { min: 'left', max: 'right' }
    function edgeSidesOnAxis(type, dim) {
        const axis = Models.elementAxes(type)[dim];
        const faces = Models.faceSides(type);
        const i = FACE_INDEX[axis];
        return { max: faces[i], min: faces[i + 1] };
    }

    // Which edges sit at the ends of each formatka dimension, e.g. for a carcass side
    // (length = depth): lengthEnds = front/back, widthEnds = bottom/top edge.
    // An edge band at the end of a dimension shortens THAT dimension's cut size and runs
    // along the other one. Cutting list and properties panel both use this.
    function edgeRoles(type) {
        const l = edgeSidesOnAxis(type, 'length');
        const w = edgeSidesOnAxis(type, 'width');
        return { lengthEnds: [l.min, l.max], widthEnds: [w.min, w.max] };
    }

    function nextElementNumber(furniture) {
        return furniture.elements.reduce((max, e) => Math.max(max, e.elementNumber || 0), 0) + 1;
    }

    // ─── Resize ───
    // anchor = which side stays put: 'min' (grows toward +axis), 'max' or 'center'.
    // Returns the updates to apply to the element.
    function resizeElement(el, dim, value, anchor = 'min') {
        const axis = Models.elementAxes(el.type)[dim];
        const next = Math.max(MIN_SIZE, round1(value));
        const delta = next - el[dim];
        const updates = { [dim]: next };
        if (anchor === 'max') updates[axis] = round1(el[axis] - delta);
        else if (anchor === 'center') updates[axis] = round1(el[axis] - delta / 2);
        return updates;
    }

    // ─── Split ───
    // Cuts `el` across dimension `along` at `at` mm from its min side, leaving `gap` mm
    // between the parts. Part A keeps the element id. Returns { a, b } or null if a part
    // would be smaller than MIN_SIZE.
    function splitElement(furniture, el, opts) {
        const along = opts.along === 'width' ? 'width' : 'length';
        const gap = Math.max(0, round1(opts.gap || 0));
        const aSize = round1(opts.at);
        const bSize = round1(el[along] - aSize - gap);
        if (!(aSize >= MIN_SIZE) || !(bSize >= MIN_SIZE)) return null;

        const axis = Models.elementAxes(el.type)[along];
        const sides = edgeSidesOnAxis(el.type, along);
        const cutEdge = opts.bandId && opts.bandId !== 'none'
            ? { has: true, bandId: opts.bandId }
            : NO_EDGE;
        const withCut = (side) => Array.from(new Set([...(el.cutEdges || []), side]));

        const a = Store.deepClone(el);
        a.name = `${el.name} (A)`;
        a[along] = aSize;
        a.edges[sides.max] = { ...cutEdge };
        a.cutEdges = withCut(sides.max);

        const b = Store.deepClone(el);
        b.id = Store.uid();
        b.name = `${el.name} (B)`;
        b[along] = bSize;
        b[axis] = round1(el[axis] + aSize + gap);
        b.edges[sides.min] = { ...cutEdge };
        b.cutEdges = withCut(sides.min);
        b.elementNumber = nextElementNumber(furniture);

        return { a, b };
    }

    // ─── Merge ───
    // Finds the part sitting across one of `el`'s cut edges: same type, material and
    // thickness, same cross-section, lined up on the other two axes.
    // Returns { partner, dim, side: 'min' | 'max' } or null.
    function findMergePartner(furniture, el) {
        const cuts = el.cutEdges || [];
        if (cuts.length === 0) return null;
        const axes = Models.elementAxes(el.type);
        let best = null;

        ['length', 'width'].forEach(dim => {
            const otherDim = dim === 'length' ? 'width' : 'length';
            const axis = axes[dim];
            const sides = edgeSidesOnAxis(el.type, dim);

            ['min', 'max'].forEach(side => {
                if (!cuts.includes(sides[side])) return;
                const opposite = sides[side === 'min' ? 'max' : 'min'];

                furniture.elements.forEach(c => {
                    if (c === el || c.deleted) return;
                    if (c.type !== el.type || c.materialId !== el.materialId) return;
                    if (Math.abs(c.thickness - el.thickness) > ALIGN_EPS) return;
                    if (!(c.cutEdges || []).includes(opposite)) return;
                    if (Math.abs(c[otherDim] - el[otherDim]) > ALIGN_EPS) return;
                    if (Math.abs(c[axes[otherDim]] - el[axes[otherDim]]) > ALIGN_EPS) return;
                    if (Math.abs(c[axes.thickness] - el[axes.thickness]) > ALIGN_EPS) return;

                    const gap = side === 'max'
                        ? c[axis] - (el[axis] + el[dim])
                        : el[axis] - (c[axis] + c[dim]);
                    if (gap < -ALIGN_EPS) return;
                    if (!best || gap < best.gap) best = { partner: c, dim, side, gap };
                });
            });
        });

        return best ? { partner: best.partner, dim: best.dim, side: best.side } : null;
    }

    // Joins `el` with the partner found by findMergePartner. The result keeps el's id and
    // spans both parts including any gap between them.
    function mergeElements(el, match) {
        const { partner, dim, side } = match;
        const axis = Models.elementAxes(el.type)[dim];
        const sides = edgeSidesOnAxis(el.type, dim);
        const first = side === 'max' ? el : partner;     // part on the min side
        const second = side === 'max' ? partner : el;

        const merged = Store.deepClone(el);
        merged[axis] = first[axis];
        merged[dim] = round1(second[axis] + second[dim] - first[axis]);
        merged.edges[sides.min] = { ...first.edges[sides.min] };
        merged.edges[sides.max] = { ...second.edges[sides.max] };

        const firstCuts = first.cutEdges || [];
        const secondCuts = second.cutEdges || [];
        const cuts = new Set([...firstCuts, ...secondCuts]);
        if (!firstCuts.includes(sides.min)) cuts.delete(sides.min);
        if (!secondCuts.includes(sides.max)) cuts.delete(sides.max);
        merged.cutEdges = Array.from(cuts);

        const baseName = (n) => n.replace(/ \((A|B)\)$/, '');
        if (baseName(first.name) === baseName(second.name)) merged.name = baseName(el.name);
        merged.elementNumber = Math.min(el.elementNumber || 0, partner.elementNumber || 0) || el.elementNumber;

        return merged;
    }

    // ─── Duplicate ───
    // Copy offset by 100 mm along the board's thickness axis so it never hides inside the original.
    function duplicateElement(furniture, el) {
        const copy = Store.deepClone(el);
        copy.id = Store.uid();
        copy.name = `${el.name} (kopia)`;
        copy.elementNumber = nextElementNumber(furniture);
        delete copy.cutEdges;
        const axis = Models.elementAxes(el.type).thickness;
        copy[axis] = round1(el[axis] + 100);
        return copy;
    }

    // ─── New shelf ───
    // `centerY` (mm) = height of the shelf's middle; defaults to the middle of the furniture.
    // Geometry is copied from an existing shelf when there is one, so the new shelf lines
    // up with doors, back panel and shelf setback.
    function makeShelf(furniture, centerY) {
        const T = furniture.thickness || 18;
        const shelves = furniture.elements.filter(e => e.type === 'shelf' && !e.deleted);
        const template = shelves.find(s => !(s.cutEdges || []).length) || shelves[0];
        // Default spot: the middle of the furniture — or of the cabinet part when it stands on a niche
        // Default spot: the middle of the furniture — of the cabinet part when it stands on a
        // shelf unit, of the niche in a nightstand
        let middle = furniture.height / 2;
        if (furniture.type === 'niche_cabinet') {
            middle = Models.nicheLayout(furniture).cabinetInsideCenterY - T / 2;
        } else if (furniture.type === 'nightstand') {
            const L = Models.nightstandLayout(furniture);
            middle = L.nicheBottomY + L.nicheHeight / 2 - T / 2;
        }
        const y = centerY === undefined ? middle : centerY - T / 2;
        const clampedY = Math.round(Math.min(Math.max(y, 0), Math.max(0, furniture.height - T)));
        const name = `Półka ${shelves.length + 1}`;

        let shelf;
        if (template) {
            shelf = Store.deepClone(template);
            shelf.id = Store.uid();
            shelf.name = name;
            shelf.visible = true;
            shelf.notes = '';
            delete shelf.cutEdges;
        } else {
            const backT = furniture.hasBack ? (furniture.backMaterial === 'hdf3' ? 3 : T) : 0;
            // Side maskownice narrow the carcass by T each
            const side = furniture.sideOption || 'none';
            const maskL = (side === 'left' || side === 'both') ? T : 0;
            const maskR = (side === 'right' || side === 'both') ? T : 0;
            // Behind the doors (door + standoff), then set back like the generated shelves
            const frontD = (Models.isCabinetType(furniture.type) && furniture.hasDoors) ? T + Models.DOOR_STANDOFF : 0;
            const setback = furniture.backOffset || 0;
            shelf = Models.createElement({
                name,
                type: 'shelf',
                length: furniture.width - maskL - maskR - 2 * T,
                width: furniture.depth - frontD - setback - backT,
                thickness: T,
                x: maskL + T,
                z: frontD + setback,
                materialId: furniture.materialId,
                color: Store.getMaterial(furniture.materialId)?.color || '#CCC',
                edgeBandId: furniture.edgeBandId,
            });
        }
        shelf.y = clampedY;
        shelf.elementNumber = nextElementNumber(furniture);
        return shelf;
    }

    FP.Ops = {
        MIN_SIZE,
        round1,
        edgeSidesOnAxis,
        edgeRoles,
        nextElementNumber,
        resizeElement,
        splitElement,
        findMergePartner,
        mergeElements,
        duplicateElement,
        makeShelf,
    };

})(window.FP);
