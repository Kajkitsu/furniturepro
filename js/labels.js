/* ═══════════════════════════════════════════════════════
   FurniturePro — Formatka names (pure, no DOM)
   The name a formatka carries into the meble.pl cutting file, and therefore onto the
   sticker on the cut board:  furniture no. / element no. / FURNITURE / ELEMENT
   e.g.  17/3/PRZEDS/BOKL.  meble.pl takes at most 20 characters.
   The cutting list, the CSV, the panels and the 3D labels all ask this module, so what is
   on screen is exactly what ends up on the board.
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const MAX_LABEL = 20;            // meble.pl limit for the whole name
    const MAX_FURNITURE_NAME = 6;    // letters and digits of a furniture name; leaves the element
                                     // at least 7 even when both numbers have two digits

    const DIACRITICS = { 'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z' };

    // Upper-case ASCII; everything that is not a letter or a digit is left in as it was
    function plain(str) {
        return String(str || '')
            .toLowerCase()
            .replace(/[ąćęłńóśźż]/g, ch => DIACRITICS[ch])
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toUpperCase();
    }

    // The form a name takes inside a formatka name: letters and digits only
    function ascii(str) {
        return plain(str).replace(/[^A-Z0-9]/g, '');
    }

    // ─── Furniture name ───
    // { full, short, tooLong }: `short` is what goes into the formatka names. A name longer
    // than the limit can only come from an older project; it is cut here and flagged.
    function furnitureName(name) {
        const full = ascii(name);
        return {
            full,
            short: full.slice(0, MAX_FURNITURE_NAME) || 'MEBEL',
            tooLong: full.length > MAX_FURNITURE_NAME,
        };
    }

    // Can this be the name of a piece of furniture? Spaces, "_" and "-" are free: only what
    // reaches the formatka name counts. Returns { ok, label, error }.
    function checkFurnitureName(name) {
        const label = ascii(name);
        if (!label) return { ok: false, label, error: 'Nazwa mebla musi zawierać literę lub cyfrę' };
        if (label.length > MAX_FURNITURE_NAME) {
            return {
                ok: false, label,
                error: `Nazwa mebla może mieć najwyżej ${MAX_FURNITURE_NAME} liter i cyfr — „${label}” ma ${label.length}. Trafia do nazwy formatki (limit ${MAX_LABEL} znaków)`,
            };
        }
        return { ok: true, label, error: '' };
    }

    // Name for a copy of a piece of furniture: the next free number on the end, with the
    // text shortened as far as the limit asks ("Szafka" → "Szafk2", "Nocna1" → "Nocna2").
    function copyName(name, taken) {
        const used = new Set((taken || []).map(ascii));
        const source = String(name || '');
        const numbered = source.match(/^(.*?)(\d+)$/);
        const base = numbered ? numbered[1] : source;
        for (let n = numbered ? parseInt(numbered[2], 10) + 1 : 2; n < 10000; n++) {
            let text = base;
            while (text && ascii(text + n).length > MAX_FURNITURE_NAME) text = text.slice(0, -1);
            if (!used.has(ascii(text + n))) return text + n;
        }
        return source;
    }

    // ─── Element name ───
    // Words are abbreviated rather than the whole name being cut off, so that what differs
    // between two boards survives: "Maskownica górna" / "Maskownica dolna" → MASKG / MASKD,
    // not MASKOW twice. '' = the word is left out.
    const WORDS = {
        LEWY: 'L', LEWA: 'L', LEWE: 'L',
        PRAWY: 'P', PRAWA: 'P', PRAWE: 'P',
        GORNY: 'G', GORNA: 'G', GORNE: 'G',
        DOLNY: 'D', DOLNA: 'D', DOLNE: 'D',
        MASKOWNICA: 'MASK',
        SZUFLADA: 'SZ',
        SZUFLADY: '',          // "Czoło szuflady 2" → CZOLO2
        REGAL: 'REG',
        PRZEGRODA: 'PRZEGR',
        PRZOD: 'PRZ',
        SRODKOWY: '',          // "Wieniec środkowy" → WIENIEC
        KOPIA: 'K',
    };

    function shortElementName(name) {
        const short = plain(name).split(/[^A-Z0-9]+/).filter(Boolean)
            .map(word => (word in WORDS ? WORDS[word] : word))
            .join('');
        return short || ascii(name) || 'EL';
    }

    // ─── Element numbers ───
    // Map(element id → number) for every element that is not deleted. The number is the
    // element's own `elementNumber`: it stays with the board when others are hidden, deleted
    // or added, so a sticker printed earlier still points at the right one. Elements without
    // a number, or with one already taken, get the next free ones.
    function elementNumbers(furniture) {
        const numbers = new Map();
        const used = new Set();
        const unnumbered = [];
        (furniture.elements || []).forEach(el => {
            if (el.deleted) return;
            const n = Math.floor(Number(el.elementNumber)) || 0;
            if (n > 0 && !used.has(n)) {
                used.add(n);
                numbers.set(el.id, n);
            } else {
                unnumbered.push(el);
            }
        });
        let next = used.size ? Math.max(...used) + 1 : 1;
        unnumbered.forEach(el => numbers.set(el.id, next++));
        return numbers;
    }

    // ─── Formatka names of one piece of furniture ───
    // Map(element id → { label, number, short, cut }):
    //   label  — the full name, at most MAX_LABEL characters
    //   number — the element number shown everywhere in the app
    //   short  — the element part of the label
    //   cut    — the element name did not fit and lost its end
    // `furnitureNo` defaults to the furniture's place in the project.
    function forFurniture(furniture, furnitureNo) {
        const no = furnitureNo || FP.Store.furnitureNumber(furniture.id) || 1;
        const fname = furnitureName(furniture.name).short;
        const numbers = elementNumbers(furniture);
        const out = new Map();
        (furniture.elements || []).forEach(el => {
            if (!numbers.has(el.id)) return;
            const number = numbers.get(el.id);
            const head = `${no}/${number}/${fname}/`;
            const full = shortElementName(el.name);
            const short = full.slice(0, Math.max(0, MAX_LABEL - head.length));
            out.set(el.id, { label: head + short, number, short, cut: short.length < full.length });
        });
        return out;
    }

    FP.Labels = {
        MAX_LABEL,
        MAX_FURNITURE_NAME,
        ascii,
        furnitureName,
        checkFurnitureName,
        copyName,
        shortElementName,
        elementNumbers,
        forFurniture,
    };

})(window.FP);
