package io.fusionauth.aws.cdk.connector;

import java.util.HashMap;
import java.util.Map;
import software.amazon.awscdk.core.CfnResource;
import software.amazon.awscdk.core.Construct;
import software.amazon.awscdk.core.Duration;
import software.amazon.awscdk.core.Stack;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.lambda.RuntimeFamily;

public class CognitoMigrationStack extends Stack {
  public CognitoMigrationStack(final Construct scope, final String id) {
    super(scope, id, null);

    Function lambdaFunction = Function.Builder.create(this, "ConnectorHandler")
      .code(Code.fromAsset("resources"))
      .handler("index.handler")
      .timeout(Duration.seconds(10))
      .runtime(new Runtime("nodejs26.x", RuntimeFamily.NODEJS))
      .build();

    Map<String, Object> urlProps = new HashMap<String, Object>();
    urlProps.put("TargetFunctionArn", lambdaFunction.getFunctionArn());
    urlProps.put("AuthType", "NONE");
    urlProps.put("InvokeMode", "BUFFERED");
    CfnResource.Builder.create(this, "ConnectorUrl")
      .type("AWS::Lambda::Url")
      .properties(urlProps)
      .build();

    Map<String, Object> permissionProps = new HashMap<String, Object>();
    permissionProps.put("Action", "lambda:InvokeFunctionUrl");
    permissionProps.put("FunctionName", lambdaFunction.getFunctionArn());
    permissionProps.put("Principal", "*");
    permissionProps.put("FunctionUrlAuthType", "NONE");
    CfnResource.Builder.create(this, "ConnectorUrlPermission")
      .type("AWS::Lambda::Permission")
      .properties(permissionProps)
      .build();
  }
}
