output "public_ip" {
  value = aws_eip.quickbite.public_ip
}

output "gateway_url" {
  description = "Base URL to put into Postman (baseUrl) and the web frontend (NEXT_PUBLIC_API_BASE)"
  value       = "http://${aws_eip.quickbite.public_ip}:8080"
}

output "eureka_url" {
  value = "http://${aws_eip.quickbite.public_ip}:8761"
}
