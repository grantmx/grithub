import { createPracticeWs } from "./server.js";
const port = Number(process.env.PORT) || 8080;
const relay = createPracticeWs();
relay.server.listen(port, "0.0.0.0", () => {
    // Never log messages, room names or addresses.
    console.log(`Practice WebSocket relay listening on port ${port}`);
});
for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
        console.log(`${signal}: closing ${relay.connections()} connection(s)`);
        void relay.close().then(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref();
    });
}
