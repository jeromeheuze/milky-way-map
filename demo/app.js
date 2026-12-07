import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { massTitle } from './orbit.js';
import { clearOfCard, disposeView, planetView, systemView } from './views.js';
import { LIGHT_YEARS_PER_PARSEC, absoluteMagnitude, distanceLy, scenePosition, searchStars, starColour } from './stars.js';

const byId = (id) => document.getElementById(id);
const HOME = new THREE.Vector3(0, 18, 34);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
byId('scene').append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.01, 1000);
camera.position.copy(HOME);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.3;
controls.maxDistance = 150;

const labels = [];
let stars = [];
let cloud = null;
let hostCloud = null;
let selected = null;
let flight = null;
// Which level is on screen. "inner" is the system or planet view; null means the neighbourhood.
let inner = null;
let shown = { level: 'neighbourhood' };

function addLabel(text, position, className = '') {
    const element = document.createElement('div');
    element.className = `label ${className}`;
    element.textContent = text;
    byId('labels').append(element);
    const label = { element, position };
    labels.push(label);
    return label;
}

const selectionLabel = addLabel('', new THREE.Vector3());
selectionLabel.element.hidden = true;

function addRings() {
    for (const lightYears of [25, 50, 75, 100]) {
        const radius = lightYears / LIGHT_YEARS_PER_PARSEC;
        const points = Array.from({ length: 128 }, (_, i) => {
            const angle = (i / 128) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        });
        scene.add(new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color: 0x25304a }),
        ));
        addLabel(`${lightYears} ly`, new THREE.Vector3(radius, 0, 0), 'ring');
    }
}

/** Round dots with a size per star, drawn in screen pixels so distant stars stay visible. */
function pointCloud(list, sizeOf, ringOnly) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(scenePosition), 3));
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap(starColour), 3));
    geometry.setAttribute('size', new THREE.Float32BufferAttribute(list.map(sizeOf), 1));
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ratio: { value: window.devicePixelRatio } },
        vertexShader: `
            attribute vec3 tint;
            attribute float size;
            uniform float ratio;
            varying vec3 colour;
            void main() {
                colour = tint;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = size * ratio;
            }`,
        fragmentShader: ringOnly
            ? `void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                if (d > 1.0 || d < 0.78) discard;
                gl_FragColor = vec4(0.36, 0.68, 1.0, 0.9);
            }`
            : `varying vec3 colour;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                if (d > 1.0) discard;
                gl_FragColor = vec4(colour, 1.0 - smoothstep(0.7, 1.0, d));
            }`,
    });
    return new THREE.Points(geometry, material);
}

function dotSize(star) {
    const magnitude = absoluteMagnitude(star);
    return magnitude === null ? 3 : THREE.MathUtils.clamp(9 - magnitude * 0.5, 2.5, 10);
}

function visibleStars() {
    return byId('hosts').checked ? stars.filter((star) => star.planet_count > 0) : stars;
}

function drawStars() {
    for (const old of [cloud, hostCloud]) {
        if (old) {
            scene.remove(old);
            old.geometry.dispose();
            old.material.dispose();
        }
    }
    cloud = pointCloud(visibleStars(), dotSize, false);
    hostCloud = pointCloud(stars.filter((star) => star.planet_count > 0), (star) => dotSize(star) + 8, true);
    scene.add(cloud, hostCloud);
}

function flyTo(target, offset) {
    flight = {
        start: performance.now(),
        fromTarget: controls.target.clone(),
        fromCamera: camera.position.clone(),
        toTarget: target,
        toCamera: target.clone().add(offset),
    };
}

function line(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
}

/** One labelled fact. Every value shows whether it was measured or estimated, and by whom. */
function fact(list, title, entry, format = String) {
    line(list, 'dt', title);
    const value = line(list, 'dd', entry ? format(entry.value) : 'unknown');
    if (entry) {
        const tag = line(value, 'span', entry.provenance);
        tag.className = `tag ${entry.provenance}`;
        tag.title = `Source: ${entry.source}`;
    }
}

function action(parent, text, run) {
    const button = line(parent, 'button', text);
    button.type = 'button';
    button.addEventListener('click', run);
    return button;
}

async function showCard(star) {
    const card = byId('card');
    card.hidden = false;
    card.replaceChildren();
    line(card, 'h2', star.name);
    if (star.aliases?.length) {
        line(card, 'p', `Also: ${star.aliases.join(', ')}`);
    }

    const response = await fetch(`../data/systems/${star.id.replace(':', '-')}.json`);
    if (selected !== star) {
        return;
    }
    if (!response.ok) {
        line(card, 'p', 'Could not load the details for this star.');
        return;
    }
    const system = await response.json();
    if (selected !== star) {
        return;
    }

    const list = line(card, 'dl', '');
    if (star.id !== 'star:sol') {
        fact(list, 'Distance', system.distance_ly, (value) => `${value.toFixed(2)} light years`);
    }
    fact(list, 'Spectral type', system.spectral_type);
    fact(list, 'Luminosity', system.luminosity_solar, (value) => `${Number(value.toPrecision(3))} × Sun`);

    const twins = stars.filter((other) => other !== star
        && other.position_pc.value.every((axis, i) => axis === star.position_pc.value[i]));
    if (twins.length) {
        line(card, 'h3', 'Same position in the data');
        for (const twin of twins) {
            action(card, twin.name, () => select(twin));
        }
    }

    line(card, 'h3', system.planets.length ? `Known planets (${system.planets.length})` : 'No known planets in this dataset');
    const planets = line(card, 'ul', '');
    for (const planet of system.planets) {
        action(line(planets, 'li', ''), planet.name, () => showPlanet(star, system, planet));
    }
    if (system.planets.length) {
        action(card, 'View system', () => showSystem(star, system));
    }
    line(card, 'p', `ID: ${star.id}`).className = 'tag';
}

/** Fade out, swap what is drawn, fade in. */
let changing = 0;
function changeLevel(swap) {
    const ticket = ++changing;
    byId('fade').classList.add('on');
    setTimeout(() => {
        if (ticket !== changing) {
            return;
        }
        swap();
        byId('fade').classList.remove('on');
    }, 250);
}

function setInner(view) {
    if (inner) {
        inner.labels.forEach((label) => label.element.remove());
        disposeView(inner);
    }
    inner = view;
    controls.enabled = !view;
    for (const label of labels) {
        label.element.hidden = Boolean(view) || (label === selectionLabel && !selected);
    }
    for (const label of view?.labels ?? []) {
        label.element = document.createElement('div');
        label.element.className = `label ${label.className ?? ''}`;
        label.element.textContent = label.text;
        byId('labels').append(label.element);
    }
    byId('controls').hidden = Boolean(view);
    byId('guide').hidden = Boolean(view);
}

function breadcrumb(steps) {
    const trail = byId('trail');
    trail.hidden = !steps.length;
    trail.replaceChildren();
    steps.forEach(([text, run]) => {
        if (run) {
            action(trail, text, run);
            line(trail, 'span', '›');
        } else {
            line(trail, 'strong', text);
        }
    });
}

function showNeighbourhood() {
    changeLevel(() => {
        shown = { level: 'neighbourhood' };
        setInner(null);
        breadcrumb([]);
        byId('caveat').hidden = true;
        if (selected) {
            showCard(selected);
        }
    });
}

function showSystem(star, system) {
    changeLevel(() => {
        shown = { level: 'system', star, system };
        setInner(systemView(renderer.domElement, star, system));
        breadcrumb([['Neighbourhood', showNeighbourhood], [system.name]]);
        const missing = system.planets.length - inner.targets.length;
        byId('caveat').textContent = 'Illustration. Orbit size and shape come from the data; tilt, direction and where each planet is now do not. Dots are not to scale. Grey orbits have an unknown shape and are drawn as circles.'
            + (missing ? ` ${missing} planet(s) with no known orbit size are not drawn.` : '');
        byId('caveat').hidden = false;

        const card = byId('card');
        card.hidden = false;
        card.replaceChildren();
        line(card, 'h2', system.name);
        line(card, 'h3', 'Planets');
        const list = line(card, 'ul', '');
        for (const planet of system.planets) {
            action(line(list, 'li', ''), planet.name, () => showPlanet(star, system, planet));
        }
    });
}

function showPlanet(star, system, planet) {
    changeLevel(() => {
        shown = { level: 'planet', star, system, planet };
        setInner(planetView(renderer.domElement, planet));
        breadcrumb([
            ['Neighbourhood', showNeighbourhood],
            [system.name, () => showSystem(star, system)],
            [planet.name],
        ]);
        byId('caveat').textContent = 'Illustration. Only the size is drawn, where known. The surface, colour and lighting are not data.';
        byId('caveat').hidden = false;

        const card = byId('card');
        card.hidden = false;
        card.replaceChildren();
        line(card, 'h2', planet.name);
        const list = line(card, 'dl', '');
        const rounded = (unit) => (value) => `${Number(value.toPrecision(4))}${unit}`;
        fact(list, 'Radius', planet.radius_earth, rounded(' × Earth'));
        fact(list, massTitle(planet), planet.mass_earth, rounded(' × Earth'));
        fact(list, 'Orbit period', planet.orbital_period_days, rounded(' days'));
        fact(list, 'Orbit size (semi-major axis)', planet.semi_major_axis_au, rounded(' AU'));
        fact(list, 'Eccentricity', planet.eccentricity, rounded(''));
        if (planet.discovery_year) {
            fact(list, 'Discovered', planet.discovery_year);
        }
        if (planet.elements_epoch) {
            line(card, 'p', `Orbit values for ${planet.elements_epoch}.`);
        }
        line(card, 'p', `ID: ${planet.id}`).className = 'tag';
    });
}

function select(star) {
    selected = star;
    if (byId('hosts').checked && !star.planet_count) {
        byId('hosts').checked = false;
        drawStars();
    }
    const position = new THREE.Vector3(...scenePosition(star));
    selectionLabel.position.copy(position);
    selectionLabel.element.textContent = `◎ ${star.name}`;
    selectionLabel.element.hidden = false;
    const direction = camera.position.clone().sub(controls.target).normalize();
    flyTo(position, direction.multiplyScalar(2.5));
    showCard(star);
}

/** Nearest dot to the pointer on screen, within a few pixels. */
function pick(x, y) {
    const point = new THREE.Vector3();
    let best = null;
    let bestScore = 12;
    for (const star of visibleStars()) {
        point.set(...scenePosition(star)).project(camera);
        if (point.z > 1) {
            continue;
        }
        const dx = ((point.x + 1) / 2) * window.innerWidth - x;
        const dy = ((1 - point.y) / 2) * window.innerHeight - y;
        const score = Math.hypot(dx, dy);
        if (score < bestScore) {
            best = star;
            bestScore = score;
        }
    }
    return best;
}

function pickPlanet(x, y) {
    const point = new THREE.Vector3();
    let best = null;
    let bestScore = 18;
    for (const { planet, position } of inner.targets) {
        point.copy(position).project(inner.camera);
        const score = Math.hypot(((point.x + 1) / 2) * window.innerWidth - x, ((1 - point.y) / 2) * window.innerHeight - y);
        if (score < bestScore) {
            best = planet;
            bestScore = score;
        }
    }
    return best;
}

let pressedAt = null;
renderer.domElement.addEventListener('pointerdown', (event) => {
    pressedAt = [event.clientX, event.clientY];
    flight = null;
});
renderer.domElement.addEventListener('pointerup', (event) => {
    if (pressedAt && Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) < 5) {
        if (shown.level === 'neighbourhood') {
            const star = pick(event.clientX, event.clientY);
            if (star) {
                select(star);
            }
        } else if (shown.level === 'system') {
            const planet = pickPlanet(event.clientX, event.clientY);
            if (planet) {
                showPlanet(shown.star, shown.system, planet);
            }
        }
    }
});
renderer.domElement.addEventListener('wheel', () => { flight = null; }, { passive: true });

function listResults() {
    const found = searchStars(stars, byId('search').value);
    byId('results').replaceChildren(...found.map((star) => {
        const item = document.createElement('li');
        const button = line(item, 'button', `${star.name} · ${distanceLy(star).toFixed(1)} ly`);
        button.type = 'button';
        button.addEventListener('click', () => {
            byId('results').replaceChildren();
            select(star);
        });
        return item;
    }));
    if (!found.length && byId('search').value.trim()) {
        line(byId('results'), 'li', 'No star by that name or number.');
    }
}

byId('search').addEventListener('input', listResults);
byId('search').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        byId('results').querySelector('button')?.click();
    }
});
byId('hosts').addEventListener('change', drawStars);
byId('home').addEventListener('click', () => {
    selected = null;
    byId('card').hidden = true;
    selectionLabel.element.hidden = true;
    flyTo(new THREE.Vector3(), HOME.clone());
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (inner) {
        if (shown.level === 'planet') {
            clearOfCard(inner.camera);
        } else {
            inner.camera.aspect = camera.aspect;
            inner.camera.updateProjectionMatrix();
        }
    }
});

function placeLabels(list, view) {
    const point = new THREE.Vector3();
    for (const { element, position } of list) {
        point.copy(position).project(view);
        element.style.visibility = point.z > 1 ? 'hidden' : 'visible';
        element.style.left = `${((point.x + 1) / 2) * window.innerWidth}px`;
        element.style.top = `${((1 - point.y) / 2) * window.innerHeight}px`;
    }
}

renderer.setAnimationLoop(() => {
    if (inner) {
        inner.update(performance.now() / 1000);
        inner.controls.update();
        placeLabels(inner.labels, inner.camera);
        renderer.render(inner.scene, inner.camera);
        return;
    }
    if (flight) {
        const progress = Math.min(1, (performance.now() - flight.start) / 1200);
        const eased = progress * progress * (3 - 2 * progress);
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
        camera.position.lerpVectors(flight.fromCamera, flight.toCamera, eased);
        if (progress === 1) {
            flight = null;
        }
    }
    controls.update();
    placeLabels(labels, camera);
    renderer.render(scene, camera);
});

try {
    const response = await fetch('../data/index.json');
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    stars = await response.json();
    addRings();
    drawStars();
    addLabel('Sun', new THREE.Vector3(), '');
    const hosts = stars.filter((star) => star.planet_count > 0).length;
    byId('status').textContent = `${stars.length.toLocaleString('en')} stars, ${hosts} with known planets`;
    listResults();
} catch (error) {
    byId('status').textContent = `Could not load the star list (${error.message}). Run: python -m pipeline all`;
}
