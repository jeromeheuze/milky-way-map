// Orbit maths, free of three.js so it can be tested.

/** Point on an ellipse with the star at one focus, for a mean anomaly in radians. */
export function orbitPoint(semiMajorAxis, eccentricity, meanAnomaly) {
    let angle = eccentricity < 0.8 ? meanAnomaly : Math.PI;
    for (let step = 0; step < 30; step++) {
        const change = (angle - eccentricity * Math.sin(angle) - meanAnomaly) / (1 - eccentricity * Math.cos(angle));
        angle -= change;
        if (Math.abs(change) < 1e-9) {
            break;
        }
    }
    return [
        semiMajorAxis * (Math.cos(angle) - eccentricity),
        semiMajorAxis * Math.sqrt(1 - eccentricity ** 2) * Math.sin(angle),
    ];
}

/** What can honestly be drawn: no size means no orbit, and a missing shape is drawn as a circle and said so. */
export function drawableOrbit(planet) {
    const axis = planet.semi_major_axis_au?.value;
    if (!(axis > 0)) {
        return null;
    }
    const eccentricity = planet.eccentricity?.value;
    const known = eccentricity >= 0 && eccentricity < 1;
    return { axis, eccentricity: known ? eccentricity : 0, assumedCircle: !known };
}

/** Archive "Msini" masses are lower limits set by the unknown tilt of the orbit. */
export function massTitle(planet) {
    return planet.mass_kind?.toLowerCase() === 'msini' ? 'Minimum mass' : 'Mass';
}
