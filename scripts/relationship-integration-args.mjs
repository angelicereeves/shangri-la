const RELATIONSHIP_INTEGRATION_FILE =
  /^src\/features\/relationship\/.+\.integration\.(?:ts|tsx)$/;

const TEST_FILTER_FLAGS = new Set([
  "-t",
  "--testNamePattern",
]);

function isSupportedFile(value) {
  return RELATIONSHIP_INTEGRATION_FILE.test(
    value.replaceAll("\\", "/"),
  );
}

export function validateRelationshipIntegrationArgs(
  args,
) {
  const forwarded = [];

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (isSupportedFile(argument)) {
      forwarded.push(argument);
      continue;
    }

    const inlineFilter =
      [...TEST_FILTER_FLAGS].find(
        (flag) => argument.startsWith(`${flag}=`),
      );

    if (inlineFilter !== undefined) {
      const value = argument.slice(inlineFilter.length + 1);

      if (value.length === 0) {
        throw new Error(
          `Expected a test-name value after ${inlineFilter}=.`,
        );
      }

      forwarded.push(argument);
      continue;
    }

    if (TEST_FILTER_FLAGS.has(argument)) {
      const value = args[index + 1];

      if (
        typeof value !== "string" ||
        value.length === 0 ||
        value.startsWith("-")
      ) {
        throw new Error(
          `Expected a test-name value after ${argument}.`,
        );
      }

      forwarded.push(argument, value);
      index += 1;
      continue;
    }

    throw new Error(
      `Unsupported Relationship integration argument: ${argument}`,
    );
  }

  return forwarded;
}
