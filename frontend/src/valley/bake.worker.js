import { band } from "./bake.js";
import { plants } from "./plants.js";

self.onmessage = ({ data: { M, from, to } }) => {
  if (from === undefined) { self.postMessage(plants()); return; }
  const b = band(M, from, to);
  self.postMessage(b, [b.H.buffer, b.D.buffer, b.OFF.buffer, b.AO.buffer, b.GRAIN.buffer]);
};
