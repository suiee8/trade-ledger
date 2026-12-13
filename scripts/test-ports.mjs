import { createServer } from "node:net";

// Hold all reservations until distinct loopback ports have been selected.
export async function testPorts(names) {
  const servers = [];
  try {
    const result = {};
    for (const name of names) {
      const port = Number(process.env[name] || 0);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error("Invalid "+name);
      const server = createServer();
      await new Promise((resolve,reject) => {
        server.once("error",reject);
        server.listen(port,"127.0.0.1",resolve);
      });
      servers.push(server);
      result[name] = String(server.address().port);
    }
    return result;
  } finally {
    await Promise.all(servers.map(s => new Promise(resolve => s.close(resolve))));
  }
}
