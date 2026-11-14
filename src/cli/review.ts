import { fileURLToPath } from "node:url";
import { createReviewServer } from "../server";

/** Start the review page over a folder of designs. */
export function runReview(stylesDir: string, port = Number(process.env.PORT ?? 4800)): void {
  const pageDir = fileURLToPath(new URL("../page", import.meta.url));
  createReviewServer({ stylesDir, pageDir })
    .on("error", (e: NodeJS.ErrnoException) => {
      console.error(e.code === "EADDRINUSE" ? `Port ${port} is in use. Set PORT to use another.` : e.message);
      process.exit(1);
    })
    .listen(port, "127.0.0.1", () => console.log(`calque: http://localhost:${port}  (${stylesDir})`));
}
