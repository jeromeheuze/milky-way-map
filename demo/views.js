// The system and planet levels. Each has its own scene, camera and units.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { drawableOrbit, orbitPoint } from './orbit.js';
import { starColour } from './stars.js';

const SECONDS_FOR_FASTEST_ORBIT = 8;

function newView(dom, radius) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, radius / 1000, radius * 100);
    const controls = new OrbitControls(camera, dom);
    controls.enableDamping = true;
    controls.enablePan = false;
    return { scene, camera, controls, labels: [], targets: [], update() {} };
}

/** Draw away from the fact card so it does not cover the picture. */
export function clearOfCard(camera) {
    const { innerWidth: width, innerHeight: height } = window;
    camera.aspect = width / height;
    if (width > 720) {
        camera.setViewOffset(width, height, 166, 0, width, height);
    } else {
        // The card sits along the bottom on phones, so draw above centre.
        camera.setViewOffset(width, height, 0, height * 0.15, width, height);
    }
    camera.updateProjectionMatrix();
}

function disc(colour, pixels) {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]);
    const material = new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
            tint: { value: new THREE.Color(...colour) },
            size: { value: pixels * window.devicePixelRatio },
        },
        vertexShader: `uniform float size;
            void main() {
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = size;
            }`,
        fragmentShader: `uniform vec3 tint;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                if (d > 1.0) discard;
                gl_FragColor = vec4(tint, 1.0 - smoothstep(0.8, 1.0, d));
            }`,
    });
    return new THREE.Points(geometry, material);
}

/** Units are astronomical units. Dots are not to scale, and the orbits' tilt and direction are not in the data. */
export function systemView(dom, star, system) {
    const orbits = system.planets.map((planet) => ({ planet, orbit: drawableOrbit(planet) })).filter((entry) => entry.orbit);
    const reach = Math.max(0.05, ...orbits.map(({ orbit }) => orbit.axis * (1 + orbit.eccentricity)));
    const view = newView(dom, reach);
    const narrow = Math.min(1, window.innerWidth / window.innerHeight);
    view.camera.position.set(0, reach * 2.4 / narrow, reach * 2 / narrow);
    view.controls.minDistance = reach / 100;
    view.controls.maxDistance = reach * 12;

    view.scene.add(disc(starColour(star), 18));
    view.labels.push({ text: system.name, position: new THREE.Vector3() });

    const periods = orbits.map(({ planet }) => planet.orbital_period_days?.value).filter((days) => days > 0);
    const daysPerSecond = periods.length ? Math.min(...periods) / SECONDS_FOR_FASTEST_ORBIT : 0;
    const moving = [];

    orbits.forEach(({ planet, orbit }, index) => {
        const at = (anomaly) => {
            const [x, y] = orbitPoint(orbit.axis, orbit.eccentricity, anomaly);
            return new THREE.Vector3(x, 0, -y);
        };
        const path = Array.from({ length: 256 }, (_, i) => at((i / 256) * Math.PI * 2));
        view.scene.add(new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(path),
            new THREE.LineBasicMaterial({ color: orbit.assumedCircle ? 0x4b5570 : 0x3d6ea8 }),
        ));
        const marker = disc([0.75, 0.8, 0.9], 10);
        const start = index * 2.4;
        marker.position.copy(at(start));
        view.scene.add(marker);
        view.labels.push({ text: planet.name, position: marker.position });
        view.targets.push({ planet, position: marker.position });
        moving.push({ marker, at, start, period: planet.orbital_period_days?.value });
    });

    view.update = (seconds) => {
        for (const { marker, at, start, period } of moving) {
            if (period > 0) {
                const turns = (seconds * daysPerSecond) / period;
                marker.position.copy(at((start + turns * Math.PI * 2) % (Math.PI * 2)));
            }
        }
    };
    return view;
}

/**
 * Units are Earth radii. Only size is shown: nothing is known here about what the surface looks like.
 * The wire sphere beside the planet is Earth, for comparison.
 */
export function planetView(dom, planet) {
    const radius = planet.radius_earth?.value;
    const size = radius > 0 ? radius : 1;
    const compare = planet.id !== 'planet:earth';
    const width = compare ? size * 2 + 3 : size * 2;
    const view = newView(dom, Math.max(width, 2));
    const narrow = Math.min(1, window.innerWidth / window.innerHeight);
    const room = window.innerWidth > 720 ? window.innerWidth / (window.innerWidth - 332) : 1;
    const distance = (Math.max(width, size * 2.4, 3) * 1.25 * Math.max(1, room * 0.85)) / narrow;
    clearOfCard(view.camera);
    view.camera.position.set(0, distance * 0.15, distance);
    view.controls.minDistance = size * 1.3;
    view.controls.maxDistance = distance * 4;

    view.scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(-1, 0.6, 1);
    view.scene.add(light);

    const centre = compare ? new THREE.Vector3(-1.5, 0, 0) : new THREE.Vector3();
    const body = new THREE.Mesh(
        new THREE.SphereGeometry(size, 64, 48),
        radius > 0
            ? new THREE.MeshStandardMaterial({ color: 0x8c93a3, roughness: 1 })
            : new THREE.MeshBasicMaterial({ color: 0x4b5570, wireframe: true }),
    );
    body.position.copy(centre);
    view.scene.add(body);
    view.labels.push({
        text: radius > 0 ? planet.name : `${planet.name}: size unknown`,
        position: centre.clone().setY(-size * 1.15),
        className: 'under',
    });

    if (compare) {
        const earth = new THREE.LineSegments(
            new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 16, 12)),
            new THREE.LineBasicMaterial({ color: 0x3d6ea8 }),
        );
        earth.position.set(size + 0.5, 0, 0);
        view.scene.add(earth);
        view.labels.push({ text: 'Earth, for size', position: new THREE.Vector3(size + 0.5, -1.3, 0), className: 'under' });
        view.controls.target.set((earth.position.x + 1 + centre.x - size) / 2, 0, 0);
        view.camera.position.x = view.controls.target.x;
    }
    return view;
}

export function disposeView(view) {
    view.controls.dispose();
    view.scene.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
    });
}
