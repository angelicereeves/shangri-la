import config from "../../../../firebase.growth-server-test.json";

const { auth, firestore } = config.emulators;

for (const { host, port } of [auth, firestore]) {
  if (
    host !== "127.0.0.1" || !Number.isInteger(port) ||
    port < 1024 || port > 65535 || [8085, 9099, 8185].includes(port)
  ) {
    throw new Error("Growth tests require isolated loopback ports.");
  }
}

export const testFirestorePort = firestore.port;
export const testFirestoreHost = `127.0.0.1:${firestore.port}`;
export const testAuthHost = `127.0.0.1:${auth.port}`;

if (process.env.GROWTH_EMULATOR_TESTS === "1" ||
    process.env.GROWTH_API_EMULATOR_TESTS === "1") {
  if (process.env.NODE_ENV === "production" ||
      process.env.FIRESTORE_EMULATOR_HOST !== testFirestoreHost ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== testAuthHost) {
    throw new Error("Run Growth integration tests via npm run test:growth:server.");
  }
}
