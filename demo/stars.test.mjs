// node --test demo/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchStars, starColour } from './stars.js';

const star = (id, name, x = 1, extra = {}) => ({ id, name, position_pc: { value: [x, 0, 0] }, ...extra });

const stars = [
    star('star:hip-1', 'Barnard Beta', 9),
    star('star:hip-70890', 'Proxima Centauri', 1.3),
    star('star:hip-2', 'Beta', 20),
    star('star:hip-3', 'Beta Hydri', 7),
];

test('exact names come before prefixes, then other matches', () => {
    assert.deepEqual(searchStars(stars, 'beta').map((s) => s.name), ['Beta', 'Beta Hydri', 'Barnard Beta']);
});

test('a catalogue number finds the star, whatever the spacing', () => {
    assert.equal(searchStars(stars, 'HIP 70890')[0].name, 'Proxima Centauri');
});

test('other names are searched too', () => {
    const rigil = star('star:hip-71683', 'Rigil Kentaurus', 1.3, { aliases: ['Alpha Centauri'] });
    assert.equal(searchStars([...stars, rigil], 'alpha centauri')[0].name, 'Rigil Kentaurus');
});

test('an empty or punctuation-only query matches nothing', () => {
    assert.deepEqual(searchStars(stars, ' - '), []);
});

test('a star with no colour index is grey, not guessed', () => {
    assert.deepEqual(starColour(star('star:x', 'X')), [0.45, 0.47, 0.52]);
});
