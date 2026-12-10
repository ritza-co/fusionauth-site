import { writeFileSync } from "node:fs";
import { createHash, createHmac, randomUUID } from "node:crypto";

const userPoolId = process.env.USER_POOL_ID || "eu-north-1_Ba3hpygkO";
const awsRegion = "eu-north-1";
const fusionAuthHost = "http://localhost:9011";
const fusionAuthApiKey = "this_really_should_be_a_long_random_alphanumeric_value_but_this_still_works";
const fusionAuthTenantId = "d7d09513-a3f5-401c-9685-34ab6c552453";
const fusionAuthApplicationId = "e9fdb985-9173-4e01-9d73-ac2d60d1dc8e";
const awsAccessKeyId = process.env.AWS_ACCESS_KEY_ID || "REPLACE_WITH_ACCESS_KEY_ID";
const awsSecretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || "REPLACE_WITH_SECRET_ACCESS_KEY"; // AWS keys can also come from the environment variables AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY
const cognitoEndpoint = process.env.COGNITO_ENDPOINT || `https://cognito-idp.${awsRegion}.amazonaws.com`; // tests point this at a fake

await go();

async function go() {
  const cognitoUsers = await getUsersFromAwsInLoop();
  console.log(`Exported ${cognitoUsers.length} users from Cognito.`);
  const fusionAuthUsers = cognitoUsers.map(getFusionauthUserFromAwsUser);
  writeFileSync("users.json", JSON.stringify({ users: fusionAuthUsers }, null, 2));
  console.log(`Wrote ${fusionAuthUsers.length} converted users to users.json.`);
  await importUsers(fusionAuthUsers);
  console.log(`Imported ${fusionAuthUsers.length} users into FusionAuth. Send password reset emails next.`);
}

function getSignedHeaders(host, target, body) {
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const headers = {
        "content-type": "application/x-amz-json-1.1",
        host,
        "x-amz-date": amzDate,
        "x-amz-target": `AWSCognitoIdentityProviderService.${target}`
    };
    const signedNames = Object.keys(headers).sort();
    const canonicalHeaders = signedNames.map((name) => `${name}:${headers[name].trim()}\n`).join("");
    const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedNames.join(";"), sha256Hex(body)].join("\n");
    const credentialScope = `${dateStamp}/${awsRegion}/cognito-idp/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${awsSecretAccessKey}`, dateStamp), awsRegion), "cognito-idp"), "aws4_request");
    const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
    headers.Authorization = `AWS4-HMAC-SHA256 Credential=${awsAccessKeyId}/${credentialScope}, SignedHeaders=${signedNames.join(";")}, Signature=${signature}`;
    return headers;
}

async function callAwsListUsersEndpoint(paginationToken) {
    const host = new URL(cognitoEndpoint).host;
    const body = JSON.stringify({ UserPoolId: userPoolId, Limit: 60, ...(paginationToken ? { PaginationToken: paginationToken } : {}) });
    const response = await fetch(`${cognitoEndpoint}/`, {
        method: "POST",
        headers: getSignedHeaders(host, "ListUsers", body),
        body
    });
    if (!response.ok) throw new Error(`ListUsers failed with status ${response.status}: ${await response.text()}`);
    return response.json();
}

async function getUsersFromAwsInLoop() {
    const users = [];
    let token;
    do {
        const output = await callAwsListUsersEndpoint(token);
        users.push(...(output.Users || []));
        token = output.PaginationToken;
    } while (token);
    return users;
}

function getFusionauthUserFromAwsUser(cognitoUser) {
    const attributes = cognitoUser.Attributes || [];
    const email = attributeValue(attributes, "email");
    if (!email) {
        throw new Error(`User ${cognitoUser.Username} has no email address, so FusionAuth can't import them.`);
    }
    const sub = attributeValue(attributes, "sub");
    const user = {
        active: cognitoUser.Enabled !== false,
        data: { migratedFrom: "cognito" },
        email,
        firstName: attributeValue(attributes, "given_name"),
        id: isUuid(sub) ? sub : randomUUID(),
        lastName: attributeValue(attributes, "family_name"),
        middleName: attributeValue(attributes, "middle_name"),
        mobilePhone: attributeValue(attributes, "phone_number"),
        password: randomUUID(),
        passwordChangeRequired: true,
        tenantId: fusionAuthTenantId,
        username: email,
        verified: attributeValue(attributes, "email_verified") === "true",
        registrations: [{ applicationId: fusionAuthApplicationId }]
    };
    const birthdate = attributeValue(attributes, "birthdate");
    if (birthdate && /^\d{4}-\d{2}-\d{2}$/.test(birthdate)) {
        user.birthDate = birthdate;
    }
    return user;
}

async function importUsers(users) {
    const response = await fetch(`${fusionAuthHost}/api/user/import`, {
        method: "POST",
        headers: { Authorization: fusionAuthApiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ users })
    });
    if (!response.ok) {
        console.error(`Import failed with status ${response.status}:`);
        console.error(await response.text());
        process.exit(1);
    }
}

function sha256Hex(data) { return createHash("sha256").update(data, "utf8").digest("hex"); }

function hmac(key, data) { return createHmac("sha256", key).update(data, "utf8").digest(); }

function attributeValue(attributes, name) {
    const found = (attributes || []).find((attribute) => attribute.Name === name);
    return found ? found.Value : undefined;
}

function isUuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || ""); }