import http from "node:http";

const clientId = "75hqh9ekgoa5n04a24lqhb1khs";
const region = "eu-north-1";
const fusionAuthApplicationId = "25c9d123-8a79-4edd-9f76-8dd9c806b0f3";
const authorizationHeaderValue = "2687EE95-AF19-4CE6-A8BD-963139DED32E"; // make this a random value

const cognitoEndpoint = "https://cognito-idp." + region + ".amazonaws.com/";

// Calls Cognito with plain fetch so the function needs no dependencies.
async function cognitoCall(target, payload) {
    const res = await fetch(cognitoEndpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-amz-json-1.1",
            "X-Amz-Target": "AWSCognitoIdentityProviderService." + target
        },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
        const err = new Error(data.message || data.__type || ("Cognito " + target + " failed"));
        err.name = (data.__type || "").split("#").pop();
        throw err;
    }
    return data;
}

function processOneAttribute(attributes, name) {
    if (attributes && attributes.filter(obj => obj.Name == name).length > 0)
        return attributes.filter(obj => obj.Name == name)[0].Value;
    return null;
}

function processUserJSON(json) {
    // map the json returned by cognito to FusionAuth compatible json
    // see https://fusionauth.io/docs/migrate/provider-specific/cognito for more
    // example GetUser JSON: {"Username":"06744664-df6e-48cc-9421-3d56a9732172","UserAttributes":[{"Name":"sub","Value":"06744664-df6e-48cc-9421-3d56a9732172"},{"Name":"website","Value":"http://example.com"},{"Name":"given_name","Value":"Test"},{"Name":"middle_name","Value":"T"},{"Name":"family_name","Value":"Testerson"},{"Name":"email","Value":"test@example.com"}]}

    const userJSON = {};
    userJSON.user = {};
    userJSON.user.data = {};

    // add migration metadata for future queries
    userJSON.user.data.migratedDate = new Date();
    userJSON.user.data.migratedFrom = "cognito";

    // map cognito attributes if present to FusionAuth attributes
    const attributes = json.UserAttributes;
    const website = processOneAttribute(attributes, "website");
    if (website != null) userJSON.user.data.website = website;
    userJSON.user.username = json.Username;

    const email = processOneAttribute(attributes, "email");
    if (email != null) userJSON.user.email = email;

    userJSON.user.id = json.Username; // prefer the sub claim as the id, but fall back to username
    const sub = processOneAttribute(attributes, "sub");
    if (sub != null) userJSON.user.id = sub;

    const firstName = processOneAttribute(attributes, "given_name");
    if (firstName != null) userJSON.user.firstName = firstName;

    const lastName = processOneAttribute(attributes, "family_name");
    if (lastName != null) userJSON.user.lastName = lastName;

    const emailVerified = processOneAttribute(attributes, "email_verified");
    if (emailVerified != null) userJSON.user.verified = (emailVerified == "true");

    userJSON.user.active = true;
    userJSON.user.registrations = [];
    userJSON.user.registrations[0] = { applicationId: fusionAuthApplicationId };

    return userJSON;
}

// ***********
// you shouldn't need to modify anything below this
// ***********

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", () => resolve(Buffer.concat(chunks).toString()));
        req.on("error", reject);
    });
}

async function handleRequest(req, res) {
    try {
        if (req.headers["authorization"] !== authorizationHeaderValue) {
            res.writeHead(401);
            res.end();
            return;
        }

        const path = new URL(req.url, "http://localhost").pathname;
        if (req.method === "POST" && path === "/") {
            const incomingBody = JSON.parse(await readBody(req));
            if (incomingBody.loginId && incomingBody.password) {
                const authRes = await cognitoCall("InitiateAuth", {
                    AuthFlow: "USER_PASSWORD_AUTH",
                    ClientId: clientId,
                    AuthParameters: {
                        USERNAME: incomingBody.loginId,
                        PASSWORD: incomingBody.password
                    }
                });
                if (authRes.AuthenticationResult && authRes.AuthenticationResult.AccessToken) {
                    const userRes = await cognitoCall("GetUser", {
                        AccessToken: authRes.AuthenticationResult.AccessToken
                    });
                    const jsonResponse = processUserJSON(userRes);

                    res.writeHead(200, { "Content-Type": "application/json" });
                    res.end(JSON.stringify(jsonResponse));
                    return;
                }
                else if (authRes.ChallengeName) {
                    console.log("Unable to log user in. Got response: " + authRes.ChallengeName + " and am unsure how to handle.");
                }
            }
        }
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Invalid request");
    }
    catch (error) {
        console.log("Error in authenticating");
        console.log(error.stack || JSON.stringify(error, null, 2));
        res.writeHead(404);
        res.end();
    }
}

const server = http.createServer(handleRequest);

// Lambda sets AWS_LAMBDA_HTTP_ENDPOINT to the host and port the server must use.
// Falls back to 0.0.0.0:3000 for local runs with `node index.js`.
const endpoint = (process.env.AWS_LAMBDA_HTTP_ENDPOINT || "0.0.0.0:3000").replace(/^https?:\/\//, "");
const [host, port] = endpoint.split(":");
server.listen(Number(port), host);

// Exported for local testing.
export { processUserJSON };
