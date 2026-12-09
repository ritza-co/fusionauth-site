# My FusionAuth Connector Service

> [!WARNING]
> This repository is generated from content that lives at [github.com/FusionAuth/fusionauth-site](https://github.com/FusionAuth/fusionauth-site/tree/main/astro/extractedcode/example-cognito-migration). Changes to files here _will be overwritten by that automation_. File an issue or pull request with [fusionauth-site](https://github.com/FusionAuth/fusionauth-site) instead.


This example uses a lambda to authenticate users against Cognito. It returns the values in a format expected by a FusionAuth Connector.

## Deploying

The simplest option is a Lambda Function URL. Create a Web Function in the AWS console on the `nodejs26.x` runtime, paste in [`resources/index.js`](./resources/index.js) with your settings, and set endpoint authentication to `NONE`.

## CloudFormation

An equivalent CloudFormation template is available under the `cloudformation` directory. It creates the Lambda function with a Function URL.

## More

Learn more about migrating from Amazon Cognito to FusionAuth here: https://fusionauth.io/docs/migrate/provider-specific/cognito
