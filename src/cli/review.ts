import { fileURLToPath } from "node:url";
import { createReviewServer } from "../server";

/** Start the review page over a folder of designs. */
export function runReview(designsDir: string, port: number): void {
  const pageDir = fileURLToPath(new URL("../page", import.meta.url));
  createReviewServer({ designsDir, pageDir })
    .on("error", (e: NodeJS.ErrnoException) => {
      console.error(e.code === "EADDRINUSE" ? `Port ${port} is in use. Pass --port <n> to use another.` : e.message);
      process.exit(1);
    })
    .listen(port, "127.0.0.1", () => console.log(`calque: http://localhost:${port}  (${designsDir})`));
}
