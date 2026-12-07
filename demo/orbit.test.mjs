// node --test demo/*.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawableOrbit, massTitle, orbitPoint } from './orbit.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test('the closest and farthest points are measured from the star, not the centre', () => {
    close(orbitPoint(2, 0.5, 0)[0], 1);
    close(orbitPoint(2, 0.5, Math.PI)[0], -3);
});

test('a very stretched orbit still lands on its ellipse', () => {
    const [x, y] = orbitPoint(1, 0.95, 0.3);
    close((x + 0.95) ** 2 + y ** 2 / (1 - 0.95 ** 2), 1);
});

test('an orbit with no size is not drawn', () => {
    assert.equal(drawableOrbit({ semi_major_axis_au: null }), null);
});

test('a missing eccentricity is drawn as a circle and flagged', () => {
    assert.deepEqual(
        drawableOrbit({ semi_major_axis_au: { value: 0.05 }, eccentricity: null }),
        { axis: 0.05, eccentricity: 0, assumedCircle: true },
    );
});

test('an Msini mass is called a minimum mass', () => {
    assert.equal(massTitle({ mass_kind: 'Msini' }), 'Minimum mass');
    assert.equal(massTitle({ mass_kind: 'Mass' }), 'Mass');
});
