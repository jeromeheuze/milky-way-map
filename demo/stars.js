// Pure helpers for the viewer, kept free of three.js so they can be tested.

export const LIGHT_YEARS_PER_PARSEC = 3.261563777;

const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Match on name, other names or ID ("proxima", "alpha centauri", "hip 70890"). Exact matches first, then prefixes, then the rest. */
export function searchStars(stars, query, limit = 8) {
    const wanted = squash(query);
    if (!wanted) {
        return [];
    }
    const ranked = [];
    for (const star of stars) {
        const candidates = [star.name, star.id.replace(/^star:/, ''), ...(star.aliases ?? [])].map(squash);
        const rank = candidates.includes(wanted) ? 0
            : candidates.some((text) => text.startsWith(wanted)) ? 1
            : candidates.some((text) => text.includes(wanted)) ? 2
            : null;
        if (rank !== null) {
            ranked.push({ star, rank });
        }
    }
    ranked.sort((a, b) => a.rank - b.rank || distanceLy(a.star) - distanceLy(b.star));
    return ranked.slice(0, limit).map((entry) => entry.star);
}

export function distanceLy(star) {
    return Math.hypot(...star.position_pc.value) * LIGHT_YEARS_PER_PARSEC;
}

/** HYG axes have z towards the celestial pole; three.js has y up. */
export function scenePosition(star) {
    const [x, y, z] = star.position_pc.value;
    return [x, z, -y];
}

/** Brightness as seen from 10 parsecs, used only to size the dots. Null when unknown. */
export function absoluteMagnitude(star) {
    if (star.id === 'star:sol') {
        return 4.83;
    }
    const distance = Math.hypot(...star.position_pc.value);
    if (!star.apparent_magnitude || distance === 0) {
        return null;
    }
    return star.apparent_magnitude.value - 5 * Math.log10(distance / 10);
}

const COLOUR_STOPS = [
    [-0.3, [0.61, 0.70, 1.0]],
    [0.0, [0.80, 0.85, 1.0]],
    [0.4, [0.97, 0.97, 1.0]],
    [0.65, [1.0, 0.95, 0.88]],
    [1.0, [1.0, 0.84, 0.66]],
    [1.5, [1.0, 0.70, 0.45]],
    [2.0, [1.0, 0.55, 0.35]],
];

/** Approximate screen colour from the B-V colour index. Unknown stays grey rather than being guessed. */
export function starColour(star) {
    if (star.id === 'star:sol') {
        return [1.0, 0.95, 0.88];
    }
    if (!star.colour_index) {
        return [0.45, 0.47, 0.52];
    }
    const index = Math.min(2, Math.max(-0.3, star.colour_index.value));
    const upper = Math.max(1, COLOUR_STOPS.findIndex(([stop]) => stop >= index));
    const [low, from] = COLOUR_STOPS[upper - 1];
    const [high, to] = COLOUR_STOPS[upper];
    const mix = (index - low) / (high - low);
    return from.map((channel, i) => channel + (to[i] - channel) * mix);
}
