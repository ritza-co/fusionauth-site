import http from "node:http";

// Test double for the AWS Web Function. Mirrors the contract of
// slowMigration/index.js without calling Cognito: 401 without the shared
// header, 404 for unknown credentials, 200 with FusionAuth-shaped user
// JSON for the test user. Lets the Connector flow run with no AWS access.
const headerValue = process.env.FAKE_AUTH_HEADER;
const loginId = process.env.FAKE_LOGIN_ID;
const password = process.env.FAKE_PASSWORD;
const applicationId = process.env.FAKE_APPLICATION_ID;

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    const authorized = req.headers["authorization"] === headerValue;
    console.log(JSON.stringify({ method: req.method, authorized, body }));
    if (!authorized) {
      res.writeHead(401);
      return res.end();
    }
    if (req.method === "POST") {
      const incoming = JSON.parse(body);
      if (incoming.loginId === loginId && incoming.password === password) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({
          user: {
            data: { migratedDate: new Date(), migratedFrom: "cognito" },
            username: loginId,
            email: loginId,
            firstName: "Test",
            fullName: "Test User",
            lastName: "User",
            id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
            verified: true,
            active: true,
            registrations: [{ applicationId }]
          }
        }));
      }
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("Invalid request");
  });
});

server.listen(Number(process.env.FAKE_PORT || "3100"), "0.0.0.0");
