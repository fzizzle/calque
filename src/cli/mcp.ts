import { createInterface } from "node:readline";
import { createMcpServer } from "../mcp";

/** Serve the notes over MCP: one JSON-RPC message per line in, one per line out. Resolves 0 when the input closes. */
export async function runMcp(designsDir: string, input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Promise<number> {
  const server = createMcpServer({ designsDir, send: (msg) => void output.write(`${JSON.stringify(msg)}\n`) });
  const inFlight = new Set<Promise<void>>();
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    const p = server.handle(line).catch((e) => console.error(e));
    inFlight.add(p);
    void p.finally(() => inFlight.delete(p));
  });
  await new Promise<void>((done) => lines.once("close", done));
  server.close();
  await Promise.all(inFlight);
  return 0;
}
