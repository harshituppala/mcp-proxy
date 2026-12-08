output "bucket_name" {
  value = aws_s3_bucket.console.bucket
}

output "cloudfront_domain_name" {
  value = aws_cloudfront_distribution.console.domain_name
}
