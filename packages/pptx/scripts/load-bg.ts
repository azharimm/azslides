import { readFile } from "node:fs/promises";

/** Load decorative theme backgrounds as pptxgenjs data URIs (Node/Bun only). */
export async function loadBgData(): Promise<{
  pitch: string;
  technical: string;
}> {
  const load = async (name: string) => {
    const path = new URL(`../src/assets/${name}.png`, import.meta.url).pathname;
    const buf = await readFile(path);
    return `image/png;base64,${buf.toString("base64")}`;
  };
  return { pitch: await load("bg-pitch"), technical: await load("bg-technical") };
}
