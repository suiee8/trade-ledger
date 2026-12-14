import { analyze } from "./engine.ts";
self.onmessage = ({ data }) => {
  try {
    postMessage({ result: analyze(data, (status) => postMessage({ status })) });
  } catch {
    postMessage({ error: true });
  }
};
