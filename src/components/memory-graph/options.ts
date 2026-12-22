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
  discreteFrames?: boolean;
  columns?: number;
  /**
   * Minimalny czas ekspozycji od odsłonięcia. Klatki odtwarzane są przez cały czas widoczności.
   * Bez tego pola postać obraca się na bok i z powrotem.
   */
  seconds?: number;
}

export interface MemoryGraphData {
  objects: MemoryObject[];
}

/** Czas etapów w sekundach */
export interface MemoryGraphTimings {
  /** zmiana zdjęcia: portret z kresek, odlot, nowy portret, odsłonięcie */
  wave: number;
  /** gotowe zdjęcie */
  object: number;
  /** ile dłużej stoi portret z kresek, jeśli postać się obraca */
  spin: number;
}

export interface MemoryGraphOptions {
  /** jedyny kolor zdjęcia: jego światła; cienie przechodzą w tło */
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
  timings: { wave: 4.4, object: 2.8, spin: 1.2 },
  dashColors: ["#b93be0", "#dd86f5", "#efc9ff", "#efc9ff", "#a98bff", "#6a48f5"],
  loop: true,
  dashRows: 32,
  dashWidth: 1,
  dashDensity: 1,
  dashVariation: 1,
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
