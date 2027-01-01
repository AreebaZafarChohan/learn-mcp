/**
 * Environment-source safety for scripts that write to a database.
 *
 * A shell variable and `.dev.vars` can both define the same name. Silently
 * preferring either one can point a script at the wrong database, so a
 * disagreement is refused, and tenant URLs must come from `.dev.vars` at all.
 * Messages name the variable, never its value.
 */

/** A refused environment combination. */
export class EnvSafetyError extends Error {
  readonly variable: string;

  constructor(variable: string, message: string) {
    super(message);
    this.name = "EnvSafetyError";
    this.variable = variable;
  }
}

export type ManagedEnvOptions = {
  /** The current process environment. */
  environment: Record<string, string | undefined>;
  /** The values parsed from `.dev.vars`. */
  fileValues: Record<string, string>;
  /** Names this caller cares about. Other names are ignored. */
  managed: readonly string[];
  /** Names that must be defined in `.dev.vars`, not only in the shell. */
  requiredFromFile?: readonly string[];
};

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

/**
 * Decides the value for every managed name, refusing ambiguity.
 *
 * - A name required from the file must exist there, even if the shell has one.
 * - A shell value and a different file value are a conflict.
 * - Otherwise the shell value (if any) wins over an absent file value, and
 *   the file value is used when the shell has none.
 */
export function planManagedEnv(
  options: ManagedEnvOptions,
): Record<string, string> {
  const required = new Set(options.requiredFromFile ?? []);
  const planned: Record<string, string> = {};

  for (const name of options.managed) {
    const fromEnvironment = nonEmpty(options.environment[name]);
    const fromFile = nonEmpty(options.fileValues[name]);

    if (required.has(name) && fromFile === undefined) {
      throw new EnvSafetyError(
        name,
        `${name} must be set in the local .dev.vars file.`,
      );
    }

    if (
      fromEnvironment !== undefined &&
      fromFile !== undefined &&
      fromEnvironment !== fromFile
    ) {
      throw new EnvSafetyError(
        name,
        `${name} is set differently in the environment and in .dev.vars. ` +
          "Remove one so the target is unambiguous.",
      );
    }

    const value = fromEnvironment ?? fromFile;
    if (value !== undefined) planned[name] = value;
  }

  return planned;
}
