# Se usa con `source scripts/localstack-env.sh`. Apunta todo el AWS SDK/CLI a LocalStack con credenciales
# FICTICIAS y anula ~/.aws para que ninguna llamada pueda llegar a una cuenta real por accidente.
export ZULEMOM_TARGET=localstack
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1 AWS_REGION=us-east-1
unset AWS_SESSION_TOKEN AWS_PROFILE
export AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_CONFIG_FILE=/dev/null
export AWS_ENDPOINT_URL="${AWS_ENDPOINT_URL:-http://localhost.localstack.cloud:4566}"
# S3 con estilo "virtual-hosted": el nombre del host debe contener "s3" para que LocalStack lo reconozca.
export AWS_ENDPOINT_URL_S3="${AWS_ENDPOINT_URL_S3:-http://s3.localhost.localstack.cloud:4566}"
