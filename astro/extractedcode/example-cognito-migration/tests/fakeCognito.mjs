import http from "node:http";
import { createHash, createHmac } from "node:crypto";

// Test double for Cognito ListUsers. Mirrors the contract of the real API
// without AWS access: SigV4-signed POST with X-Amz-Target
// AWSCognitoIdentityProviderService.ListUsers, paginated Users shaped like
// Cognito, 403 when the signature does not verify. Lets the bulk import
// script run end to end.
const userPoolId = process.env.FAKE_USER_POOL_ID;
const accessKeyId = process.env.FAKE_AWS_ACCESS_KEY_ID;
const secretAccessKey = process.env.FAKE_AWS_SECRET_ACCESS_KEY;

const users = [
  {
    Username: "bulk-user-1",
    Attributes: [
      { Name: "sub", Value: "11111111-2222-4333-8444-555555555555" },
      { Name: "email_verified", Value: "true" },
      { Name: "given_name", Value: "Bulk" },
      { Name: "family_name", Value: "One" },
      { Name: "phone_number", Value: "+15550001111" },
      { Name: "birthdate", Value: "1990-01-15" },
      { Name: "email", Value: "bulk1@example.com" }
    ],
    Enabled: true,
    UserStatus: "CONFIRMED"
  },
  {
    Username: "bulk-user-2",
    Attributes: [
      { Name: "sub", Value: "not-a-uuid" },
      { Name: "email_verified", Value: "false" },
      { Name: "given_name", Value: "Bulk" },
      { Name: "family_name", Value: "Two" },
      { Name: "email", Value: "bulk2@example.com" }
    ],
    Enabled: true,
    UserStatus: "CONFIRMED"
  },
  {
    Username: "bulk-user-3",
    Attributes: [
      { Name: "sub", Value: "33333333-4444-4555-8666-777777777777" },
      { Name: "middle_name", Value: "T" },
      { Name: "given_name", Value: "Bulk" },
      { Name: "family_name", Value: "Three" },
      { Name: "email", Value: "bulk3@example.com" }
    ],
    Enabled: false,
    UserStatus: "FORCE_CHANGE_PASSWORD"
  }
];

let listUsersCalls = 0;

function sha256Hex(data) {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

function hmac(key, data) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

// Recomputes the SigV4 signature from the received request and compares it
// with the sent one, the same check AWS performs.
function signatureValid(req, body) {
  const authorization = req.headers["authorization"] || "";
  const match = authorization.match(/^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/cognito-idp\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/);
  if (!match || match[1] !== accessKeyId) {
    return false;
  }
  const dateStamp = match[2];
  const region = match[3];
  const signedHeaderNames = match[4];
  const signature = match[5];
  const signedNames = signedHeaderNames.split(";");
  const canonicalHeaders = signedNames.map((name) => `${name}:${(req.headers[name] || "").trim()}\n`).join("");
  const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedHeaderNames, sha256Hex(body)].join("\n");
  const credentialScope = `${dateStamp}/${region}/cognito-idp/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", req.headers["x-amz-date"], credentialScope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), "cognito-idp"), "aws4_request");
  return createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex") === signature;
}

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    if (req.method === "GET" && req.url === "/__calls") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ listUsersCalls }));
    }
    if (req.method !== "POST" || req.url !== "/") {
      res.writeHead(400, { "Content-Type": "text/plain" });
      return res.end("Invalid request");
    }
    listUsersCalls += 1;
    console.log(JSON.stringify({ target: req.headers["x-amz-target"], listUsersCalls }));
    if (req.headers["x-amz-target"] !== "AWSCognitoIdentityProviderService.ListUsers") {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ message: "Unknown target." }));
    }
    if (!signatureValid(req, body)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ message: "The security token included in the request is invalid." }));
    }
    const incoming = JSON.parse(body);
    if (incoming.UserPoolId !== userPoolId) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ __type: "ResourceNotFoundException", message: "User pool does not exist." }));
    }
    if (!incoming.PaginationToken) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ Users: users.slice(0, 2), PaginationToken: "page2" }));
    }
    if (incoming.PaginationToken === "page2") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ Users: users.slice(2) }));
    }
    res.writeHead(400, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ __type: "InvalidParameterException", message: "Invalid pagination token." }));
  });
});

server.listen(Number(process.env.FAKE_COGNITO_PORT || "3200"), "0.0.0.0");
