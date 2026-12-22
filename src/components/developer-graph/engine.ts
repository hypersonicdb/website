import type { MemoryGraphData, MemoryGraphEngine, MemoryGraphOptions, MemoryObject } from "./options";
import { FK, FP, VK, VP } from "./shaders";

interface Program {
  handle: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

/** Postęp etapów zmiany; `flight` w skali shadera (0.27-0.75), reszta 0-1 */
interface Moment {
  coarsen: number;
  flight: number;
  refine: number;
}

/** Kreski jednej postaci: ich liczba jest stała, zmienia się tylko położenie w kolejnych klatkach */
interface Dashes {
  vao: WebGLVertexArrayObject;
  /** po 3 liczby na kreskę (położenie, miejsce w sylwetce, grubość), klatka po klatce */
  poses: WebGLBuffer;
  /** rząd i numer kreski */
  ids: WebGLBuffer;
  count: number;
}

interface Scene {
  source: MemoryObject;
  photo: WebGLTexture;
  photoWidth: number;
  /** jasność punktów siatki 270 × 180 w każdej klatce, z niej powstają kreski */
  light: (Float32Array | undefined)[];
  readLight(frame: number): Float32Array;
  dashes: Dashes | null;
  /** dla jakiego rozmiaru i gęstości ułożone są kreski */
  layout: string;
}

const GRID_W = 270;
const GRID_H = 180;
/** Najwięcej pikseli, jakie rysujemy (2560 × 1440); większe ekrany skalują obraz */
const MAX_PIXELS = 2560 * 1440;
/** Część lotu, po której z dołu nadlatują kreski nowej postaci; od niej startuje pierwsza rzeźba */
const ARRIVAL = 0.29;
/** Komórki drobnych kresek na kolejnych poziomach, jako część wysokości ekranu: szerokość i wysokość */
const GRID: readonly (readonly [number, number])[] = [
  [0.0125, 0.0225],
  [0.0088, 0.015],
  [0.0056, 0.0088],
  [0.0032, 0.0046],
];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Przyjmuje #rgb i #rrggbb */
function parseHex(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = Number.parseInt(h, 16);
  if (h.length !== 6 || Number.isNaN(n)) return [1, 1, 1];
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Stała „losowa” liczba 0-1: ta sama kreska ma tę samą grubość w każdej klatce obrotu */
function chance(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + 4.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Czy ustawienia są takie same: React podaje nowy obiekt przy każdym renderze */
function sameOptions(a: MemoryGraphOptions, b: MemoryGraphOptions): boolean {
  const { timings: ta, ...restA } = a;
  const { timings: tb, ...restB } = b;
  const equal = (x: object, y: object) => {
    const other = y as Record<string, unknown>;
    return Object.entries(x).every(([key, value]) => String(other[key]) === String(value));
  };
  return equal(ta, tb) && equal(restA, restB);
}

/** Rozkłada dowolną liczbę kolorów na 6 równych przystanków gradientu */
function gradient(colors: string[]): Float32Array {
  const list = (colors.length > 0 ? colors : ["#ffffff"]).map(parseHex);
  const stops: number[] = [];
  for (let i = 0; i < 6; i++) {
    const at = (i / 5) * (list.length - 1);
    const a = list[Math.floor(at)]!;
    const b = list[Math.ceil(at)]!;
    a.forEach((v, c) => stops.push(v + (b[c]! - v) * (at % 1)));
  }
  return new Float32Array(stops);
}

/** Pobiera obraz i rozpakowuje go raz, poza głównym wątkiem, więc animacja się przy tym nie zacina */
async function loadBitmap(src: string): Promise<ImageBitmap> {
  let blob: Blob;
  if (src.startsWith("data:")) {
    // Bez fetch, bo zasady bezpieczeństwa strony (CSP) mogą go blokować dla data:
    const comma = src.indexOf(",");
    const bytes = Uint8Array.from(atob(src.slice(comma + 1)), (c) => c.charCodeAt(0));
    blob = new Blob([bytes], { type: src.slice(5, src.indexOf(";")) });
  } else {
    const response = await fetch(src);
    if (!response.ok) throw new Error(`MemoryGraph: nie udało się wczytać ${src} (${response.status})`);
    blob = await response.blob();
  }
  return createImageBitmap(blob, { premultiplyAlpha: "premultiply" });
}

/**
 * Tworzy animację na podanym canvasie. Rzuca błąd, gdy przeglądarka nie ma WebGL 2.
 */
export async function createMemoryGraph(
  canvas: HTMLCanvasElement,
  data: MemoryGraphData,
  initial: MemoryGraphOptions,
  onObjectChange?: (object: MemoryObject) => void,
): Promise<MemoryGraphEngine> {
  const { objects } = data;
  if (objects.length === 0) throw new Error("MemoryGraph: brak obiektów");
  const context = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
  });
  if (!context) throw new Error("MemoryGraph: WebGL 2 jest niedostępny");
  const gl: WebGL2RenderingContext = context;
  let options = initial;
  // Kolor tła od razu, zanim pojawi się pierwsza kreska
  gl.clearColor(...parseHex(options.background), 1);
  gl.clear(gl.COLOR_BUFFER_BIT);

  /** Zleca kompilację, ale na nią nie czeka: przeglądarka kompiluje shadery równolegle, w tle */
  function compile(vertex: string, fragment: string): WebGLProgram {
    const handle = gl.createProgram() as WebGLProgram;
    const sources: [number, string][] = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ];
    for (const [type, source] of sources) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(handle);
    return handle;
  }

  function finish(handle: WebGLProgram): Program {
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`MemoryGraph: błąd shadera\n${gl.getProgramInfoLog(handle) ?? ""}`);
    }
    const uniforms: Program["uniforms"] = {};
    const total = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < total; i++) {
      const info = gl.getActiveUniform(handle, i);
      if (info) uniforms[info.name] = gl.getUniformLocation(handle, info.name);
    }
    return { handle, uniforms };
  }

  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const compiled = [compile(VP, FP), compile(VK, FK)] as const;
  if (parallel) {
    const waiting = () => compiled.some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR));
    while (!gl.isContextLost() && waiting()) await new Promise((resolve) => setTimeout(resolve, 16));
  }

  function deleteDashes(dashes: Dashes | null) {
    if (!dashes) return;
    gl.deleteVertexArray(dashes.vao);
    gl.deleteBuffer(dashes.poses);
    gl.deleteBuffer(dashes.ids);
  }

  function createPhotoTexture(): WebGLTexture {
    const photo = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, photo);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return photo;
  }

  /** `photo`: gotowa tekstura; `rows`: rzędy klatek, z których czytamy jasność */
  function createScene(source: MemoryObject, photo: WebGLTexture, rows: ImageBitmap[]): Scene {
    const sampler = document.createElement("canvas");
    sampler.width = GRID_W;
    sampler.height = GRID_H;
    const ctx = sampler.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("MemoryGraph: canvas 2D jest niedostępny");
    const { frames = 1, columns = 1 } = source;
    const light: (Float32Array | undefined)[] = [];
    const readLight = (frame: number): Float32Array => {
      const ready = light[frame];
      if (ready) return ready;
      ctx.clearRect(0, 0, GRID_W, GRID_H);
      if (frames === 1) {
        ctx.drawImage(rows[0]!, 0, 0, GRID_W, GRID_H);
      } else {
        const sheet = rows[Math.floor(frame / columns)]!;
        const fw = sheet.width / columns;
        const w = source.w * GRID_W;
        const h = source.h * GRID_H;
        const x = (frame % columns) * fw;
        ctx.drawImage(sheet, x, 0, fw, sheet.height, (GRID_W - w) / 2, (GRID_H - h) / 2, w, h);
      }
      const pixels = ctx.getImageData(0, 0, GRID_W, GRID_H).data;
      const values = new Float32Array(GRID_W * GRID_H);
      for (let i = 0; i < values.length; i++) {
        if (pixels[i * 4 + 3]! > 140) values[i] = 0.02 + pixels[i * 4]! / 255;
      }
      return (light[frame] = values);
    };
    return { source, photo, photoWidth: rows[0]!.width, light, readLight, dashes: null, layout: "" };
  }

  /** Skala zdjęcia w pikselach: zawsze mieści się w kontenerze w całości */
  const scaleOf = ({ w, h }: MemoryObject) => Math.min((height * 0.86) / h, (width * 0.88) / (1.5 * w));

  /** Wąska postać dostaje drobniejsze kreski, żeby było widać jej kształt */
  const dashScaleOf = ({ w, dashScale }: MemoryObject) =>
    dashScale ?? Math.max(0.6, Math.min(1, Math.sqrt(w / 0.6)));

  /** Szerokość i wysokość komórki w pełnych pikselach, żeby krawędzie kresek były ostre */
  function cellSize(source: MemoryObject): [number, number] {
    const fine = dashScaleOf(source);
    const size = Math.min(height, width * 1.1) * fine;
    return [Math.max(2, Math.round(size * 0.0062 * options.dashWidth)), Math.max(4, Math.round(size / options.dashRows))];
  }

  const layoutKey = (scene: Scene) =>
    [width, height, ...cellSize(scene.source), options.dashDensity, options.dashVariation].join();

  /**
   * Układa kreski w równych rzędach, tylko w obrysie postaci: w jasnych miejscach ciasno, w ciemnych rzadko.
   * Każdy rząd ma stałą liczbę kresek. W kolejnych klatkach te same kreski tylko się przesuwają, więc nic nie miga.
   * Oddaje sterowanie po każdej klatce, żeby dało się liczyć po kawałku, bez zacięć.
   */
  function* layoutSteps(scene: Scene): Generator<void> {
    const layout = layoutKey(scene);
    if (scene.layout === layout) return;
    const [cw, ch] = cellSize(scene.source);
    const k = scaleOf(scene.source);
    const frames = scene.source.frames ?? 1;
    const columns = Math.ceil(width / cw);
    const rows = Math.ceil(height / ch);
    const samples = 6;
    let low = 0;
    let high = 1;
    /** narastająca liczba kresek od lewej do każdej komórki */
    const sums: Float32Array[] = [];
    const edges: Float32Array[] = [];
    for (let frame = 0; frame < frames; frame++) {
      const light = scene.readLight(frame);
      /** jasność komórek; 0 = tło */
      const cells = new Float32Array(columns * rows);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const gx = Math.floor((((column + 0.5) * cw - width / 2) / k / 1.5 + 0.5) * GRID_W);
          if (gx < 0 || gx >= GRID_W) continue;
          let sum = 0;
          let filled = 0;
          for (let i = 0; i < samples; i++) {
            const gy = Math.floor((((row + (i + 0.5) / samples) * ch - height / 2) / k + 0.5) * GRID_H);
            const v = gy < 0 || gy >= GRID_H ? 0 : light[gy * GRID_W + gx]!;
            sum += v;
            if (v > 0) filled++;
          }
          if (filled * 2 > samples) cells[row * columns + column] = sum / filled;
        }
      }
      if (frame === 0) {
        // Pełny zakres odstępów dla każdej postaci, także ciemnej: od jej cieni do jej świateł
        const tones = Array.from(cells).filter((v) => v > 0).sort((a, b) => a - b);
        low = tones[Math.floor(tones.length * 0.08)] ?? 0;
        high = tones[Math.floor(tones.length * 0.9)] ?? 1;
      }
      const sum = new Float32Array(columns * rows);
      const edge = new Float32Array(rows * 2);
      for (let row = 0; row < rows; row++) {
        let total = 0;
        let left = Infinity;
        let right = -Infinity;
        for (let column = 0; column < columns; column++) {
          const v = cells[row * columns + column]!;
          if (v > 0) {
            const dark = 1 - clamp01((v - low) / Math.max(0.05, high - low));
            total += 1 / (0.68 + (0.9 + 3.3 * dark ** 1.25) / options.dashDensity);
            left = Math.min(left, column);
            right = column + 1;
          }
          sum[row * columns + column] = total;
        }
        edge[row * 2] = left * cw;
        edge[row * 2 + 1] = right * cw;
      }
      sums.push(sum);
      edges.push(edge);
      yield;
    }

    const spread = Math.max(0, options.dashVariation);
    const ids: number[] = [];
    const base: number[] = [];
    const place: number[] = [];
    const amounts: number[] = [];
    for (let row = 0; row < rows; row++) {
      const totals = sums.map((sum) => sum[(row + 1) * columns - 1]!).filter((total) => total > 0);
      if (totals.length === 0) continue;
      const amount = Math.max(2, Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) + 1);
      for (let id = 0; id < amount; id++) {
        ids.push(row, id);
        // Większość kresek jest cienka lub średnia, co któraś wyraźnie grubsza
        base.push(Math.max(1, cw * 0.62 * (1 + spread * (2.1 * chance(row, id) ** 2.2 - 0.6))));
        // Pierwsza i ostatnia kreska stoją na brzegach sylwetki, reszta z lekką nieregularnością
        const inside = id > 0 && id < amount - 1;
        place.push((id + (inside ? 0.6 * (chance(id, row) - 0.5) : 0)) / (amount - 1));
        amounts.push(amount);
      }
    }
    const count = base.length;
    const poses = new Float32Array(count * 3 * frames);
    for (let frame = 0; frame < frames; frame++) {
      const sum = sums[frame]!;
      const edge = edges[frame]!;
      for (let i = 0; i < count; i++) {
        const o = (frame * count + i) * 3;
        const row = ids[i * 2]!;
        const start = row * columns;
        const total = sum[start + columns - 1]!;
        if (total <= 0) {
          // Rząd bez postaci w tej klatce: kreska znika w miejscu
          poses[o] = frame > 0 ? poses[o - count * 3]! : width / 2;
          poses[o + 1] = frame > 0 ? poses[o - count * 3 + 1]! : 0.5;
          continue;
        }
        const target = Math.min(total * 0.9999, Math.max(total * 0.0001, place[i]! * total));
        let from = 0;
        let to = columns - 1;
        while (from < to) {
          const middle = (from + to) >> 1;
          if (sum[start + middle]! < target) from = middle + 1;
          else to = middle;
        }
        const before = from > 0 ? sum[start + from - 1]! : 0;
        const inCell = (target - before) / Math.max(1e-6, sum[start + from]! - before);
        const thick = base[i]! * Math.min(1, (1.1 * total) / (amounts[i]! - 1));
        // Kolory liczą brzegi także z sąsiednich rzędów, żeby na wąskich fragmentach się nie mieszały
        let left = Infinity;
        let right = -Infinity;
        for (let r = Math.max(0, row - 2); r <= Math.min(rows - 1, row + 2); r++) {
          left = Math.min(left, edge[r * 2]!);
          right = Math.max(right, edge[r * 2 + 1]!);
        }
        const x = (from + inCell) * cw - thick * place[i]!;
        poses[o] = frames === 1 ? Math.round(x) : x;
        poses[o + 1] = clamp01((x - left) / Math.max(1, right - left));
        poses[o + 2] = frames === 1 ? Math.round(thick) : thick;
      }
    }

    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    const idBuffer = gl.createBuffer() as WebGLBuffer;
    const poseBuffer = gl.createBuffer() as WebGLBuffer;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, idBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ids), gl.STATIC_DRAW);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, poseBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, poses, gl.STATIC_DRAW);
    for (const index of [0, 1, 2]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribDivisor(index, 1);
    }
    gl.bindVertexArray(null);
    deleteDashes(scene.dashes);
    scene.dashes = { vao, poses: poseBuffer, ids: idBuffer, count };
    scene.layout = layout;
  }

  function layoutDashes(scene: Scene): Dashes {
    if (scene.layout !== layoutKey(scene) || !scene.dashes) for (const _ of layoutSteps(scene)) void _;
    return scene.dashes!;
  }

  const photoProgram = finish(compiled[0]);
  const dashProgram = finish(compiled[1]);
  const emptyVao = gl.createVertexArray();

  const scenes: (Scene | undefined)[] = objects.map(() => undefined);
  const sceneAt = (i: number): Scene => scenes[i]!;
  const isReady = (i: number) => {
    const scene = scenes[i];
    return scene !== undefined && scene.layout === layoutKey(scene);
  };

  /** Pracuje w wolnych chwilach między klatkami: kilka milisekund naraz, potem oddaje czas animacji */
  let sliceEnd = 0;
  const idle = async () => {
    if (performance.now() < sliceEnd) return;
    const spare = await new Promise<number>((resolve) => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback((deadline) => resolve(deadline.timeRemaining()), { timeout: 60 });
      } else window.setTimeout(() => resolve(4), 12);
    });
    sliceEnd = performance.now() + Math.max(2, Math.min(7, spare - 2));
  };

  /**
   * Przygotowuje rzeźbę: obraz trafia na kartę graficzną rzędami klatek, a kreski liczą się po jednej klatce.
   * `pause` oddaje czas animacji między krokami, więc poprzednia rzeźba rusza się bez przycięć.
   */
  async function build(i: number, pause: () => Promise<void>) {
    const rows: ImageBitmap[] = [];
    try {
      if (!scenes[i]) {
        const source = objects[i]!;
        const image = await loadBitmap(source.photo);
        const { width: w, height: h } = image;
        const count = Math.ceil((source.frames ?? 1) / (source.columns ?? 1));
        const rowHeight = h / count;
        for (let r = 0; r < count; r++) {
          rows.push(await createImageBitmap(image, 0, r * rowHeight, w, rowHeight, { premultiplyAlpha: "premultiply" }));
          await pause();
        }
        image.close();
        if (destroyed) return;
        const photo = createPhotoTexture();
        // Zdjęcie jest w odcieniach szarości, więc wystarczy jasność i przezroczystość: połowa pamięci
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, w, h, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, null);
        for (let r = 0; r < count; r++) {
          await pause();
          if (destroyed) return;
          gl.bindTexture(gl.TEXTURE_2D, photo);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r * rowHeight, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, rows[r]!);
        }
        await pause();
        if (destroyed) return;
        gl.bindTexture(gl.TEXTURE_2D, photo);
        gl.generateMipmap(gl.TEXTURE_2D);
        const scene = createScene(source, photo, rows);
        for (let frame = 0; frame < (source.frames ?? 1); frame++) {
          scene.readLight(frame);
          await pause();
        }
        if (destroyed) return;
        scenes[i] = scene;
      }
      if (width > 1) {
        for (const _ of layoutSteps(scenes[i]!)) {
          void _;
          await pause();
          if (destroyed) return;
        }
      }
    } finally {
      for (const row of rows) row.close();
    }
  }

  let preparing = false;
  async function prepare(i: number) {
    if (preparing || isReady(i)) return;
    preparing = true;
    try {
      await build(i, idle);
    } catch {
      // Przerwa w sieci: bieżąca rzeźba rusza się dalej, a my próbujemy ponownie
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    preparing = false;
  }

  let width = 1;
  let height = 1;
  let clock = options.timings.coarsen + options.timings.flight * ARRIVAL;
  /** od ilu sekund rusza się bieżąca i poprzednia rzeźba */
  let age = 0;
  let previousAge = 0;
  let current = 0;
  let previous = -1;
  let running = false;
  let still = false;
  let destroyed = false;
  let raf = 0;
  let last = 0;
  /** na ekranie stoi rzeźba bez animacji, więc nie ma czego rysować */
  let settled = false;
  let quality = 1;
  let slowTime = 0;
  let slowFrames = -30;
  let color = parseHex(options.color);
  let stops = gradient(options.dashColors);
  let background = parseHex(options.background);

  type SetUniform = (name: string, ...values: number[]) => void;

  /** Rzeźba, która znika, i ta, która się pojawia */
  const OLD = 1;
  const NEW = 2;

  function use(program: Program, scene: Scene, mode: number, moment: Moment): SetUniform {
    gl.useProgram(program.handle);
    const set: SetUniform = (name, ...v) => {
      const location = program.uniforms[name];
      if (!location) return;
      if (v.length === 1) gl.uniform1f(location, v[0]!);
      else if (v.length === 2) gl.uniform2f(location, v[0]!, v[1]!);
      else gl.uniform3f(location, v[0]!, v[1]!, v[2]!);
    };
    const half = (scaleOf(scene.source) * scene.source.h) / 2;
    gl.uniform1i(program.uniforms.uMode!, mode);
    gl.uniform3fv(program.uniforms["uStops[0]"]!, stops);
    set("uView", width, height);
    set("uSpan", height / 2 - half, height / 2 + half);
    set("uT", moment.flight);
    set("uQ", mode === OLD ? moment.coarsen : moment.refine);
    set("uColor", ...color);
    return set;
  }

  const changeTime = () => {
    const { coarsen, flight, refine } = options.timings;
    return coarsen + flight + refine;
  };
  function momentAt(seconds: number): Moment {
    const { coarsen, flight, refine } = options.timings;
    return {
      coarsen: clamp01(seconds / coarsen),
      flight: 0.27 + 0.48 * clamp01((seconds - coarsen) / flight),
      refine: clamp01((seconds - coarsen - flight) / refine),
    };
  }

  /**
   * Klatka animacji. Postać rusza się bez przerwy, tam i z powrotem, od pierwszej do ostatniej kreski:
   * także jako gotowy obraz i gdy odlatuje. Grube i drobne kreski biorą klatkę z tego samego zegara.
   */
  function poseOf({ source }: Scene, mode: number): number {
    const last = (source.frames ?? 1) - 1;
    if (last === 0 || still) return 0;
    const period = source.seconds ? source.seconds * 2 : options.timings.turn;
    const seconds = mode === OLD ? previousAge : age;
    // Równe tempo z krótkim, miękkim nawrotem na końcach
    const bend = 0.93;
    const swing = Math.asin(bend * Math.cos((seconds / period) * Math.PI * 2)) / Math.asin(bend);
    return last * clamp01(0.5 - swing / 2);
  }

  /** Rozmiary drobnych kresek w pełnych pikselach, żeby siatka była równa */
  function gridSizes(source: MemoryObject): Float32Array {
    const size = (Math.min(height, width * 1.1) * dashScaleOf(source)) / Math.max(0.2, options.detail);
    return new Float32Array(GRID.flatMap(([w, h]) => [Math.max(3, Math.round(size * w)), Math.max(4, Math.round(size * h))]));
  }

  function drawFine(scene: Scene, mode: number, moment: Moment) {
    use(photoProgram, scene, mode, moment);
    const { uniforms } = photoProgram;
    const k = scaleOf(scene.source);
    const { frames = 1, columns = 1, w, h } = scene.source;
    const sheet = frames > 1;
    const boxWidth = k * 1.5 * (sheet ? w : 1);
    gl.uniform4f(uniforms.uBox!, width / 2, height / 2, boxWidth, k * (sheet ? h : 1));
    gl.uniform2f(uniforms.uSheet!, columns, Math.ceil(frames / columns));
    gl.uniform1f(uniforms.uPose!, poseOf(scene, mode));
    gl.uniform1f(uniforms.uTexel!, scene.photoWidth / columns / boxWidth);
    gl.uniform2fv(uniforms["uGrid[0]"]!, gridSizes(scene.source));
    gl.bindTexture(gl.TEXTURE_2D, scene.photo);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawDashes(scene: Scene, mode: number, moment: Moment) {
    const { vao, poses, count } = layoutDashes(scene);
    const pose = poseOf(scene, mode);
    const first = Math.floor(pose);
    const second = Math.min(first + 1, (scene.source.frames ?? 1) - 1);
    const set = use(dashProgram, scene, mode, moment);
    set("uMix", pose - first);
    set("uCell", ...cellSize(scene.source));
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, poses);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, first * count * 12);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, second * count * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  function draw(moment: Moment) {
    gl.viewport(0, 0, width, height);
    gl.clearColor(...background, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const scene = sceneAt(current);
    const old = previous >= 0 && moment.flight < 0.7 ? sceneAt(previous) : null;
    if (old && moment.coarsen < 1) drawFine(old, OLD, moment);
    if (old && moment.coarsen > 0.5) drawDashes(old, OLD, moment);
    if (moment.flight > 0.35 && moment.refine < 0.5) drawDashes(scene, NEW, moment);
    if (moment.refine > 0) drawFine(scene, NEW, moment);
    gl.bindVertexArray(null);
  }

  function drawNow() {
    draw(momentAt(clock));
  }

  function drawStill() {
    if (destroyed) return;
    still = true;
    draw({ coarsen: 1, flight: 0.75, refine: 1 });
  }

  function frame(now: number) {
    if (!running || destroyed) return;
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    // Na ekranach 120 i 144 Hz nie ma sensu rysować każdego odświeżenia
    if (gap < 1000 / options.maxFps - 3) return;
    last = now;
    const dt = Math.min(0.05, gap / 1000);
    clock += dt;
    age += dt;
    previousAge += dt;
    const more = options.loop || current < objects.length - 1;
    const next = (current + 1) % objects.length;
    if (more && clock >= changeTime() + options.timings.object && isReady(next)) {
      clock = 0;
      previousAge = age;
      age = 0;
      previous = current;
      current = next;
      onObjectChange?.(objects[current]!);
      // Zdjęcia spoza kolejki zwalniają pamięć karty graficznej
      const following = (next + 1) % objects.length;
      scenes.forEach((scene, i) => {
        if (!scene || i === current || i === previous || i === following) return;
        gl.deleteTexture(scene.photo);
        deleteDashes(scene.dashes);
        scenes[i] = undefined;
      });
    }
    if (more) void prepare((current + 1) % objects.length);
    // Tylko rzeźba bez animacji może stać: wtedy nie ma czego rysować
    const quiet = clock >= changeTime() && (objects[current]!.frames ?? 1) === 1;
    if (quiet && settled) return;
    drawNow();
    settled = quiet;
    watchSpeed(gap);
  }

  /** Gdy przez dłuższą chwilę brakuje klatek, zmniejsza rozdzielczość */
  function watchSpeed(gap: number) {
    if (!options.adaptive || quality <= 0.5 || gap > 250) return;
    if (++slowFrames <= 0) return;
    slowTime += gap;
    if (slowFrames < 45) return;
    const average = slowTime / slowFrames;
    slowTime = 0;
    slowFrames = 0;
    if (average > (1000 / Math.min(60, options.maxFps)) * 1.4) {
      quality = Math.max(0.5, quality * 0.8);
      resize();
    }
  }

  function resize() {
    if (destroyed) return;
    const area = Math.max(1, canvas.clientWidth * canvas.clientHeight);
    const full = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio, Math.sqrt(MAX_PIXELS / area));
    // Poniżej gęstości 1 zdjęcie i cienkie kreski tracą ostrość, więc niżej nie schodzimy
    const ratio = Math.max(full * quality, Math.min(1, full));
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (w === width && h === height) return;
    width = canvas.width = w;
    height = canvas.height = h;
    settled = false;
    // Zmiana rozmiaru czyści canvas, więc rysujemy od razu, żeby nie mignął
    if (still) drawStill();
    else drawNow();
  }

  await build(0, async () => undefined);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  onObjectChange?.(objects[current]!);

  return {
    setOptions(next) {
      if (sameOptions(options, next)) return;
      options = next;
      color = parseHex(next.color);
      stops = gradient(next.dashColors);
      background = parseHex(next.background);
      settled = false;
      resize();
      if (still) drawStill();
    },
    setRunning(next) {
      if (destroyed || next === running) return;
      running = next;
      cancelAnimationFrame(raf);
      if (next) {
        still = false;
        settled = false;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    },
    drawStill,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      running = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      // Zwalnia bufory i shadery razem z kontekstem
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
