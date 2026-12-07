import type { Dials, Spot } from "./places";

export type Stage = { set: (wanted: Partial<Dials>) => void; focus: (spot: Spot | null, zoom: number) => void; stop: () => void };
type Point = object;
export function at(spot: Spot): Point;
export function start(canvas: HTMLCanvasElement, onFrame: (project: (p: Point) => [number, number]) => void): Promise<Stage>;
