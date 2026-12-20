# Cloud Lab - Commands

## Step 0 - Start Floci and set environment

```powershell
docker compose up -d

$env:AWS_ENDPOINT_URL = 'http://localhost:4566'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
```

## Step 1 - Create bucket

```powershell
aws s3 mb s3://inventory-product-images
```

## Step 2 - Create queues, topic, and subscriptions

```powershell
$URL1 = aws sqs create-queue --queue-name inventory-admin-queue --query QueueUrl --output text
$URL2 = aws sqs create-queue --queue-name inventory-warehouse-queue --query QueueUrl --output text

$ARN1 = aws sqs get-queue-attributes --queue-url $URL1 --attribute-names QueueArn --query 'Attributes.QueueArn' --output text
$ARN2 = aws sqs get-queue-attributes --queue-url $URL2 --attribute-names QueueArn --query 'Attributes.QueueArn' --output text

$TOPIC = aws sns create-topic --name inventory-product-image-events --query TopicArn --output text

aws sns subscribe --topic-arn $TOPIC --protocol sqs --notification-endpoint $ARN1
aws sns subscribe --topic-arn $TOPIC --protocol sqs --notification-endpoint $ARN2
```

## Step 3 - Connect S3 to SNS

```powershell
$URL1 = aws sqs get-queue-url --queue-name inventory-admin-queue --query QueueUrl --output text
$URL2 = aws sqs get-queue-url --queue-name inventory-warehouse-queue --query QueueUrl --output text

$TOPIC = aws sns create-topic --name inventory-product-image-events --query TopicArn --output text

aws sns set-topic-attributes --topic-arn $TOPIC --attribute-name Policy --attribute-value file://policies/sns-topic-policy.json

aws sqs set-queue-attributes --queue-url $URL1 --attributes file://policies/admin-queue-attributes.json
aws sqs set-queue-attributes --queue-url $URL2 --attributes file://policies/warehouse-queue-attributes.json

aws s3api put-bucket-notification-configuration --bucket inventory-product-images --notification-configuration file://policies/s3-notification.json
```

## Step 4 - Create IAM users, policies, and access keys

```powershell
$POL1 = aws iam create-policy --policy-name InventoryProductImageUploaderPolicy --policy-document file://policies/uploader-policy.json --query 'Policy.Arn' --output text

$POL2 = aws iam create-policy --policy-name InventoryProductImageReaderPolicy --policy-document file://policies/reader-policy.json --query 'Policy.Arn' --output text

aws iam create-user --user-name inventory-image-uploader
aws iam create-user --user-name inventory-image-reader

aws iam attach-user-policy --user-name inventory-image-uploader --policy-arn $POL1
aws iam attach-user-policy --user-name inventory-image-reader --policy-arn $POL2

aws iam create-access-key --user-name inventory-image-uploader
aws iam create-access-key --user-name inventory-image-reader
```

## Step 5 - Upload with uploader keys and receive events

```powershell
$env:AWS_ACCESS_KEY_ID = '<UPLOADER_KEY>'
$env:AWS_SECRET_ACCESS_KEY = '<UPLOADER_SECRET>'

aws s3 cp image1.png s3://inventory-product-images/products/image1.png

$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'

aws sqs receive-message --queue-url $URL1
aws sqs receive-message --queue-url $URL2
```

## Step 6 - Reader upload denied and reader download allowed

```powershell
$env:AWS_ACCESS_KEY_ID = '<READER_KEY>'
$env:AWS_SECRET_ACCESS_KEY = '<READER_SECRET>'

aws s3 cp image2.png s3://inventory-product-images/products/image2.png

aws s3 cp s3://inventory-product-images/products/image1.png reader-download.png

$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
```
