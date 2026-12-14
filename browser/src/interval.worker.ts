// Bootstrap the change for each trade, including skipped opportunities.
// Only numeric differences leave the main thread.
self.onmessage = ({ data: delta }: { data: Float64Array }) => {
  let seed = 79;
  const estimates = new Float64Array(1000);
  for (let i = 0; i < estimates.length; i++) {
    let sum = 0;
    for (let j = 0; j < delta.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sum += delta[Math.floor((seed / 4294967296) * delta.length)];
    }
    estimates[i] = sum / delta.length;
  }
  estimates.sort();
  postMessage([estimates[25], estimates[974]]);
};
