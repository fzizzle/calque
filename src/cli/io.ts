/** Where a command writes its output; tests pass their own. */
export type CliIO = { log: (m: string) => void; error: (m: string) => void };

export const consoleIO: CliIO = { log: (m) => console.log(m), error: (m) => console.error(m) };
