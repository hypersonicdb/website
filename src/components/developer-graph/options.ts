// Typy i ustawienia domyślne. Osobno od silnika, żeby silnik mógł się doczytać dopiero wtedy, gdy jest potrzebny.

/** Jedno zdjęcie z pliku objects.json */
export interface MemoryObject {
  id: string;
  name: string;
  /** szerokość i wysokość obiektu jako część kadru 3:2 */
  w: number;
  h: number;
  /** zdjęcie 1500 × 1000 w odcieniach szarości z przezroczystym tłem (adres względem pliku objects.json albo data URI) */
  photo: string;
  /**
   * Dla zdjęcia z animacją: `photo` to arkusz `frames` klatek ułożonych rzędami po `columns`.
   * Każda klatka zajmuje dokładnie prostokąt `w` × `h`.
   */
  frames?: number;
  columns?: number;
  /** wielkość kresek tego zdjęcia: mniej niż 1 = drobniejsze, dla postaci z wieloma szczegółami */
  dashScale?: number;
  /** czas od pierwszej do ostatniej klatki; bez tego pola obowiązuje połowa `timings.turn` */
  seconds?: number;
}

export interface MemoryGraphData {
  objects: MemoryObject[];
}

/** Czas etapów w sekundach */
export interface MemoryGraphTimings {
  /** kreski starej rzeźby grubieją */
  coarsen: number;
  /** grube kreski odlatują, a nowe budują następną postać */
  flight: number;
  /** kreski stopniowo się zagęszczają i widać coraz więcej szczegółów */
  refine: number;
  /** jak długo widać gotową rzeźbę; przez cały czas się rusza */
  object: number;
  /** jeden obrót tam i z powrotem */
  turn: number;
}

export interface MemoryGraphOptions {
  /** kolor, do którego zbliżają się kreski, gdy obraz staje się szczegółowy */
  color: string;
  background: string;
  timings: MemoryGraphTimings;
  /** false = każde zdjęcie pojawia się raz, a ostatnie zostaje na ekranie; true = w kółko */
  loop: boolean;
  /** kolory kresek od lewej do prawej, 2–6 odcieni */
  dashColors: string[];
  /** ile rzędów kresek mieści się na wysokości ekranu */
  dashRows: number;
  /** szerokość i gęstość kresek */
  dashWidth: number;
  dashDensity: number;
  /** szczegółowość końcowego obrazu: 1 = domyślnie, więcej = drobniejsze kreski */
  detail: number;
  /** różnice grubości: 0 = wszystkie takie same, 1 = od bardzo cienkich do grubych */
  dashVariation: number;
  maxPixelRatio: number;
  /** górna granica klatek na sekundę */
  maxFps: number;
  /** sam zmniejsza rozdzielczość, gdy urządzenie nie nadąża */
  adaptive: boolean;
}

export const DEFAULT_OPTIONS: MemoryGraphOptions = {
  color: "#efc9ff",
  background: "#110b15",
  timings: { coarsen: 1.5, flight: 2.2, refine: 4, object: 0.3, turn: 6 },
  dashColors: ["#b93be0", "#dd86f5", "#efc9ff", "#efc9ff", "#a98bff", "#6a48f5"],
  loop: true,
  dashRows: 32,
  dashWidth: 1,
  dashDensity: 1,
  dashVariation: 1,
  detail: 1,
  maxPixelRatio: 2,
  maxFps: 60,
  adaptive: true,
};

export interface MemoryGraphEngine {
  /** Zmienia ustawienia bez restartu animacji */
  setOptions(options: MemoryGraphOptions): void;
  /** Włącza i wyłącza pętlę rysowania */
  setRunning(running: boolean): void;
  /** Rysuje jedną nieruchomą klatkę z gotowym zdjęciem */
  drawStill(): void;
  destroy(): void;
}
