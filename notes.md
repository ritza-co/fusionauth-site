# Cognito Guide Work Notes

## Session goal
Update `astro/src/content/docs/migrate/provider-specific/cognito.mdx`.
Step 1 done: Oxford comma, Title Case headings (4+ letter rule: From/With upper), simple present tense, no will/shall. No commits.

## Bridge feedback (f0cbd6fc, checked 25 Nov 2026)
Source: https://bridge.ritza.co/share/f0cbd6fc-3130-45e7-9ddb-ae55303757cc/
Page importance 0.74, accuracy 0.50. Both migration paths stop partway.

1. Bulk API key wrong permission: guide says POST `/api/user/import` + `/api/user/change-password`, but reset script calls `/api/user/forgot-password` -> 401. Fix to `/api/user/forgot-password` like azureadb2c.mdx. Screenshot `migration-api-key-permissions-change-password` also wrong. Lines ~505-510.
2. Scripts swallow status code: `curl -s -w "%{http_code}"` puts body+code in RES, e.g. `{"changePasswordId":"..."}200`, breaks `[ "$RES" -ne "200" ]`. Fix: add `-o /dev/null` so RES holds only code. Two places (import + reset scripts). Same pattern in 2 other guides.
3. Slow migration Lambda runtime dead: guide says node 14, warns against node 18+. AWS blocks new Node 14 since Jan 2024. Lambda uses aws-sdk v2 (not bundled in Node 18+). Fix: port to SDK v3 `@aws-sdk/client-cognito-identity-provider` on current Node (20/22), update wording + caution.
4. Sample Cognito JSON wrong key: guide shows `"Attributes"`, but GetUser returns `UserAttributes` (which Lambda reads as `json.UserAttributes`). Fix sample at ~line 225 + lines 531/568 (list-users output also uses Attributes? verify: ListUsers uses Attributes, GetUser uses UserAttributes - samples may mix APIs).

## Files to edit (docs repo only, external repo syncs automatically)
- `astro/src/content/docs/migrate/provider-specific/cognito.mdx`: problems 1,2,4 + runtime wording
- `astro/extractedcode/example-cdk-cognito-migration/resources/index.js`: v2 -> v3 port
- `astro/extractedcode/example-cdk-cognito-migration/cloudformation/cloudformation.yaml:60`: Runtime nodejs14.x -> current
- `astro/extractedcode/example-cdk-cognito-migration/src/main/java/io/fusionauth/aws/cdk/connector/CognitoMigrationStack.java:31`: Runtime.NODEJS_14_X -> current
- `tests/test.sh` is todo stub, manual test needed against real pool
- Screenshot pipeline regenerates API key screenshot after fix
- prod-publish-artifact-repos workflow copies example dir to FusionAuth/fusionauth-example-cdk-cognito-migration on push to main

## AWS test setup needed
- User Pool + App Client (no secret, USER_PASSWORD_AUTH) + test user
- Lambda (Node 22, SDK v3) + HTTP API Gateway
- aws cli v2 configured
- Local FusionAuth for end-to-end: bulk import + reset, slow login via Connector

## Accompanying repo: example-cdk-cognito-migration
Location: `astro/extractedcode/example-cdk-cognito-migration/`
Mirrors to: `github.com/FusionAuth/fusionauth-example-cdk-cognito-migration.git` (see `repositoryUrl.txt`, overwritten by `prod-publish-artifact-repos` workflow, edit here not there).

Contents:
- `resources/index.js` (138 lines): full Lambda. `require('aws-sdk')` v2, `new AWS.CognitoIdentityServiceProvider(region)` — note: region passed as string, v2 expects `{region}` object, another latent bug. `initiateAuth(USER_PASSWORD_AUTH)` + `getUser(AccessToken)` then `processUserJSON` reads `json.UserAttributes` + `json.Username`. Returns Connector JSON with user.data.migratedFrom, website, email, id=sub fallback Username, first/lastName, verified, active, registrations[0].applicationId. Auth via `Authorization` header, 401/400/404 paths. This is what `<ExtractedCode src="example-cdk-cognito-migration/resources/index.js">` pulls into guide.
- `cloudformation/cloudformation.yaml`: API Gateway RestApi + POST method + Deployment + Lambda Function (inline minified `ZipFile`, `Runtime: nodejs14.x`, Timeout 10, 128MB) + Invoke permission + IAM role (logs only) + LogGroup. Output: invoke URL.
- `src/main/java/io/fusionauth/aws/cdk/connector/CognitoMigrationStack.java`: CDK equivalent, `Runtime.NODEJS_14_X`, `Code.fromAsset("resources")`, POST /. `CognitoMigrationApp.java` is standard CDK entrypoint. `cdk.json` runs via `mvn exec:java`.
- `tests/test.sh`: stub (`echo todo`), no CI coverage.
- `pom.xml` / `.gitignore` / `README.md` (generated-repo warning).

CDK repo: gateway removed everywhere. `CognitoMigrationStack.java` rewritten to Function URL via `CfnResource` (`AWS::Lambda::Url` AuthType NONE + `AWS::Lambda::Permission` InvokeFunctionUrl). Runtime is `new Runtime("nodejs26.x", RuntimeFamily.NODEJS)`; the 2-arg constructor was verified public in the real v1.204.0 jar, since CDK v1 statics stop at `NODEJS_16_X`. `cloudformation.yaml` rewritten to Lambda + Url + outputs `functionUrl`; inline code unchanged (2436 chars). Verified `index.js` with `node --check` and gate/mapping tests inside `node:26` (`--network none`).

## Style rules applied
- AGENTS.md: imperative, active, short sentences, Oxford comma, Title Case (capitalize 4+ letter words, so From/With upper, for/the/to/or/in lower)
- No will/shall, prefer present


## full explanation summary we might want to add to the guide at the end

 What you are building

 A slow migration works like this. A user types their Cognito email and password into the FusionAuth login page. FusionAuth does not know
 the password, because Cognito never exports password hashes. So FusionAuth forwards the credentials to a small translator service that
 you run in AWS. That service logs in to Cognito on the user's behalf. If Cognito accepts the password, the service returns the user's
 profile in FusionAuth's JSON shape, and FusionAuth creates the user locally. The next login happens directly against FusionAuth. That is
 the entire trick.

 The five pieces and why each one exists

 1. The Cognito User Pool. This is where your existing users and passwords already live. Users belong to the Pool. Nothing in your testing
 changes the Pool itself.

 2. The migration App Client. An App Client is not your application. It is a set of login settings for accessing the Pool, identified by a
 Client ID. Your production app keeps its own Traditional web app client with its secret. You created a second, separate client for
 migration only: no secret, with ALLOW_USER_PASSWORD_AUTH enabled. The Lambda uses this client to call Cognito. Your production client is
 untouched, and you delete the migration client when the migration is done. Your real values are client 75hqh9ekgoa5n04a24lqhb1khs in
 region eu-north-1.

 3. The Lambda function. This is resources/index.js. It receives {loginId, password}, calls Cognito InitiateAuth with USER_PASSWORD_AUTH,
 then calls GetUser with the returned access token, then maps Cognito attributes to FusionAuth fields and returns them. The Authorization
 header check at the top is a shared password between FusionAuth and the Lambda. It is not an AWS credential. Its value must match in both
 places: the authorizationHeaderValue constant in the code and the header configured on the FusionAuth Connector later.

 4. The API Gateway. A Lambda function cannot receive HTTPS requests on its own. It only runs when something invokes it. The API Gateway
 gives the Lambda a public HTTPS URL and converts incoming POST requests into the event object the handler reads (event.httpMethod,
 event.path, event.headers, event.body). This answers your event-versus-web question. An event invocation is triggered by internal AWS
 happenings such as file uploads or queue messages. A web invocation arrives over HTTPS from outside AWS. FusionAuth is outside AWS, so
 you need the web shape: Lambda plus API Gateway.

 5. The FusionAuth Connector. In the FusionAuth Admin UI you create a Generic Connector holding the gateway URL and the Authorization
 header value, then attach a Connector policy to your test tenant. From then on, any unknown user who logs in is checked against Cognito
 through the gateway and created locally on success. Connectors require a licensed instance, which is why you activated the Reactor
 license.

 The order to do it in

 Step 1. Create the Lambda function in the console. Go to Lambda, create a function from scratch, runtime nodejs26.x, architecture x86_64,
 handler index.handler. Paste the full contents of your resources/index.js, which already holds your real client ID, region, and
 application ID. The v3 SDK is preinstalled in the runtime, so there is nothing to install. Deploy the code.

 Step 2. Test the code with a fake event. This is the tip you quoted. Open the Test tab of the function, create a test event with the
 shown JSON, replacing the Authorization value and the loginId and password with your real test user. This JSON is a simulation of what
 the gateway will send later, which is why it carries path, httpMethod, headers, and body. Run it. A wrong header returns 401. Correct
 credentials return 200 with the FusionAuth user JSON. A wrong password returns an error. No gateway is needed for this step, and nothing
 touches FusionAuth yet.

 Step 3. Put the gateway in front. This is the Deploying the AWS Lambda section of the guide. The CloudFormation template creates the API
 Gateway REST API, the POST method, the invoke permission, and a Lambda with the current minified code, which now contains your real
 settings. Deploy the stack and copy the invoke URL from its outputs. If you prefer the console, add an API Gateway trigger to the
 function you already tested instead. Either way you end up with one HTTPS URL.

 Step 4. Prove the URL with curl. Send the same body as the test event over HTTPS with the Authorization header. Expect the same 200 JSON
 as in step 2. This confirms the whole AWS side before FusionAuth enters the picture.

 Step 5. Connect FusionAuth. Create the Generic Connector with the gateway URL and header, add the tenant Connector policy at the top of
 the list, open the test application login URL in an incognito window, and log in as the Cognito test user. FusionAuth migrates the user
 transparently. Confirm the user in the Admin UI under the test tenant.